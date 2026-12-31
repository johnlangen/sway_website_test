/**
 * Private Remedy Room friend invites (John 12/16/2026: friend invites before Private goes live).
 *
 * A Private booking (Mindbody session type 97, "for you and a friend") is one appointment, on the
 * host. Their friend gets on it like this:
 *   setup  (done screen, right after booking): checks with Mindbody that the appointment is the
 *          caller's, is a 97 at Larimer and is still ahead; makes the host's private link (one per
 *          appointment) and emails it to the address on the HOST'S Mindbody profile, once.
 *   invite (host): emails a friend an accept link. 5 sends per booking, 1 per address per 10 min.
 *   link   (host): one shareable accept link per booking, to text instead.
 *   view   (friend's page): who invited them and when, or why the link no longer works.
 *   accept (friend): their name, email and mobile; their Mindbody profile is found by email or made
 *          (no card); one line is appended to the host appointment's notes for the desk; and
 *          (since 12/30/2026) the friend gets their own $0 "Remedy Room Private Guest" appointment
 *          at the same time on the guest column (mindbody.ts bookGuestAppointment), so the visit is
 *          in their own history and Mindbody sends them its confirmation. The host is emailed once.
 *          Up to MAX_GUESTS friends per booking.
 *
 * Why a separate column: a Private booking (97) fills the Remedy Room staff's capacity, so Mindbody
 * refuses any other appointment on it ("exceeds max capacity", dry-run 12/30). The guest column is
 * its own staff, so the guest sits next to the host and blocks nothing; its service isn't online.
 * Failing either write, website support is alerted with what to do by hand.
 *
 * Every link is a random token in the URL's #fragment (never sent to the server in a page request,
 * never in a referrer). Records live until a day after the visit.
 */
import { randomBytes, randomUUID } from "crypto";
import { fromZonedTime } from "date-fns-tz";
import type { GiftStore } from "@/lib/giftCards/store";
import { sha256 } from "@/lib/giftCards/store";
import { FROM, sendOnce } from "@/lib/giftCards/delivery";
import { publicOrigin } from "@/lib/giftCards/sites";
import { normalizeEmail } from "@/lib/membershipVerify";
import { recordAlert } from "@/lib/ops/record";
import { sendOpsAlertEmail } from "@/lib/ops/alertEmail";
import { InviteError, SPA_PHONE } from "./store";
import {
  appendAppointmentNote,
  bookGuestAppointment,
  findOrCreateFriend,
  LARIMER_LOCATION_ID,
  PRIVATE_SESSION_TYPE,
  readAppointment,
  readProfile,
  ZONE,
  type Appointment,
  type FriendDetails,
} from "./mindbody";
import { friendAcceptedEmail, friendInviteEmail, hostInviteEmail } from "./emails";

export const HOST_PATH = "/locations/denver-larimer/remedy-room/invite/";
export const JOIN_PATH = "/locations/denver-larimer/remedy-room/join/";
export const MAX_SENDS = 5;
export const RESEND_WAIT_SECONDS = 600;
export const MAX_ACCEPT_TRIES = 10;
const REPLY_TO = "contact@swaywellnessspa.com";

export type InviteSent = { token: string; firstName: string; emailHash: string; to: string; at: number };
export type Accepted = {
  token: string;
  firstName: string;
  lastName: string;
  clientId: string;
  newClient: boolean;
  emailHash: string;
  at: number;
  /** The desk line on the host appointment: pending (about to write), ok (read back), failed */
  noted: "pending" | "ok" | "failed";
  /** The friend's own guest appointment (12/30/2026 on): pending, ok, failed; absent on older records */
  booked?: "pending" | "ok" | "failed";
  guestAppointmentId?: string;
  /** What the guest sync (sync.ts) did when the host's booking changed: cancelled / moved with it, or failed (alerted) */
  followed?: "cancelled" | "cancel-failed" | "moved" | "move-failed";
};
export type PrivateRecord = {
  appointmentId: string;
  clientId: string;
  hostFirstName: string;
  /** From the host's Mindbody profile; "" when it has none */
  hostEmail: string;
  start: string;
  startMs: number;
  minutes: number;
  hostToken: string;
  shareToken?: string;
  invites: InviteSent[];
  /** The first friend to accept. Records made before 12/16/2026 (one friend only) have just this. */
  accepted?: Accepted;
  /** Every friend who accepted, in order (up to MAX_GUESTS; John 12/16/2026: "you and up to two friends") */
  guests?: Accepted[];
  createdAt: number;
};
type TokenRecord = { appointmentId: string; via: "email" | "link" };

/** Friends per Private booking: the room holds three, so the guest and up to two friends */
export const MAX_GUESTS = 2;
/** Private bookings with a guest appointment on them: watched by sync.ts so the guests follow a cancel or a move */
export const FOLLOW = "rr-follow";
export const guestsOf = (rec: Pick<PrivateRecord, "accepted" | "guests">): Accepted[] => rec.guests ?? (rec.accepted ? [rec.accepted] : []);
const fullMessage = (rec: PrivateRecord) => {
  const names = guestsOf(rec).map((g) => g.firstName || "A friend");
  return `${names.join(" and ")} already accepted. That's two friends, the most a private room holds.`;
};

const newToken = () => randomBytes(24).toString("base64url");
const validToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{20,64}$/.test(t);
const isEmail = (s: string) => s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const clean = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n) : "");

/** The visit's wall-clock time at the spa as an instant */
export const startInstant = (local: string) => fromZonedTime(local, ZONE).getTime();

/** "Saturday, December 19 at 2:00 PM", read straight from the spa's wall-clock time */
export function whenLabel(local: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return local;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  const date = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return { date, time, full: `${date} at ${time}` };
}
const when = (local: string) => {
  const w = whenLabel(local);
  return typeof w === "string" ? { date: w, time: "", full: w } : w;
};

/** j***@gmail.com: enough for the host to recognize an address they typed */
export const maskEmail = (e: string) => {
  const [user, domain] = e.split("@");
  return `${user.slice(0, 1)}${"*".repeat(Math.min(3, Math.max(1, user.length - 1)))}@${domain}`;
};

const ttlFor = (rec: Pick<PrivateRecord, "startMs">) => Math.max(3600, Math.ceil((rec.startMs + 86400000 - Date.now()) / 1000));
const logoUrl = () => `${publicOrigin()}/gift-cards/sway-logo-white.png`;
export const hostUrl = (token: string) => `${publicOrigin()}${HOST_PATH}#t=${token}`;
export const joinUrl = (token: string) => `${publicOrigin()}${JOIN_PATH}#t=${token}`;

const expired = (rec: PrivateRecord) => rec.startMs <= Date.now();
const save = (store: GiftStore, rec: PrivateRecord) => store.put(`appt:${rec.appointmentId}`, rec, ttlFor(rec));

/** Is this appointment a live Private booking at Larimer, still ahead, on this client? */
export function eligible(a: Appointment | null, clientId: string): a is Appointment {
  return (
    !!a &&
    a.clientId === clientId &&
    a.sessionTypeId === PRIVATE_SESSION_TYPE &&
    a.locationId === LARIMER_LOCATION_ID &&
    ["Booked", "Confirmed"].includes(a.status) &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(a.start) &&
    startInstant(a.start) > Date.now()
  );
}

/** What the host's screens show */
export function hostView(rec: PrivateRecord) {
  const w = when(rec.start);
  return {
    hostFirstName: rec.hostFirstName,
    date: w.date,
    time: w.time,
    minutes: rec.minutes,
    expired: expired(rec),
    invites: rec.invites.map((i) => ({ firstName: i.firstName, to: maskEmail(i.to) })),
    accepted: guestsOf(rec)[0] ? { firstName: guestsOf(rec)[0].firstName } : null,
    guests: guestsOf(rec).map((g) => ({ firstName: g.firstName })),
    spotsLeft: Math.max(0, MAX_GUESTS - guestsOf(rec).length),
  };
}
export type HostView = ReturnType<typeof hostView>;

async function sendMail(store: GiftStore, key: string, to: string, mail: { subject: string; html: string; text: string }, tag: string) {
  const d = await sendOnce(store, key, { from: FROM, reply_to: REPLY_TO, to: [to], ...mail, tags: [{ name: "type", value: tag }] });
  return Boolean(d?.id);
}

/** Problems a person has to fix: the /ops/ Alerts panel (no names there) + the website support inbox (with them) */
async function alertOps(store: GiftStore, kind: string, subject: string, emailLines: string[], opsLines: string[]) {
  console.warn("[remedy-private] alert", kind, subject);
  try {
    if (!(await store.put(`alerted:${kind}`, 1, 1800, true))) return;
  } catch {
    /* send anyway */
  }
  await recordAlert(kind, subject, opsLines).catch(() => {});
  await sendOpsAlertEmail(subject, emailLines, "the Sway website's private Remedy Room invites (lib/remedyPrivate)");
}

// ---------------------------------------------------------------- setup (done screen)
export async function setupHost(store: GiftStore, appointmentIdRaw: unknown, clientIdRaw: unknown) {
  const appointmentId = String(appointmentIdRaw ?? "");
  const clientId = String(clientIdRaw ?? "");
  if (!/^\d{1,15}$/.test(appointmentId) || !/^[A-Za-z0-9_-]{1,40}$/.test(clientId)) throw new InviteError("request", "Invalid request.");
  const refuse = () => new InviteError("not_eligible", `We couldn't set up an invite for this booking. Call us at ${SPA_PHONE} and we'll add your friend.`, 403);

  let rec = await store.get<PrivateRecord>(`appt:${appointmentId}`);
  if (rec && rec.clientId !== clientId) throw refuse();
  if (!rec) {
    const appt = await readAppointment(appointmentId);
    if (!eligible(appt, clientId)) throw refuse();
    const profile = await readProfile(clientId);
    const startMs = startInstant(appt.start);
    const endMs = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(appt.end) ? startInstant(appt.end) : NaN;
    const fresh: PrivateRecord = {
      appointmentId,
      clientId,
      hostFirstName: clean(profile?.firstName, 40),
      hostEmail: profile && isEmail(profile.email) ? profile.email : "",
      start: appt.start.slice(0, 19),
      startMs,
      minutes: Number.isFinite(endMs) && endMs > startMs ? Math.round((endMs - startMs) / 60000) : 40,
      hostToken: newToken(),
      invites: [],
      createdAt: Date.now(),
    };
    // Two tabs at once: the first record wins and both get its link
    if (await store.put(`appt:${appointmentId}`, fresh, ttlFor(fresh), true)) {
      await store.put(`host:${fresh.hostToken}`, appointmentId, ttlFor(fresh));
      rec = fresh;
    } else rec = await store.get<PrivateRecord>(`appt:${appointmentId}`);
    if (!rec || rec.clientId !== clientId) throw refuse();
  }
  // The host's own link, to the email on their Mindbody profile only. Once per booking.
  let hostEmailSent = false;
  if (rec.hostEmail && !expired(rec)) {
    hostEmailSent = await sendMail(
      store,
      `mail:host:${appointmentId}`,
      rec.hostEmail,
      hostInviteEmail({ hostFirstName: rec.hostFirstName, when: when(rec.start).full, hostUrl: hostUrl(rec.hostToken), logoUrl: logoUrl() }),
      "rr-private-host",
    ).catch(() => false);
  }
  return { hostToken: rec.hostToken, hostEmailSent, view: hostView(rec) };
}

async function recordForHost(store: GiftStore, hostToken: unknown) {
  if (!validToken(hostToken)) throw new InviteError("invalid", "This link isn't valid. Please use the link in your email.", 404);
  const id = await store.get<string>(`host:${hostToken}`);
  const rec = id ? await store.get<PrivateRecord>(`appt:${id}`) : null;
  if (!rec || rec.hostToken !== hostToken) throw new InviteError("invalid", `This link has expired or isn't valid. Questions? Call us at ${SPA_PHONE}.`, 404);
  return rec;
}

export async function hostPage(store: GiftStore, hostToken: unknown) {
  const rec = await recordForHost(store, hostToken);
  // Cancelled in Mindbody (desk or guest)? Then invites are closed. Mindbody not answering leaves
  // the page as it was; sending and accepting check again anyway.
  let cancelled = false;
  if (!expired(rec)) {
    const appt = await readAppointment(rec.appointmentId).catch(() => undefined);
    cancelled = appt !== undefined && !eligible(appt, rec.clientId);
  }
  return { ...hostView(rec), cancelled };
}

// ---------------------------------------------------------------- invite by email
export async function sendInvite(store: GiftStore, hostToken: unknown, friendNameRaw: unknown, friendEmailRaw: unknown) {
  const rec = await recordForHost(store, hostToken);
  if (expired(rec)) throw new InviteError("expired", "This booking has already started, so invites are closed.", 410);
  if (guestsOf(rec).length >= MAX_GUESTS) throw new InviteError("accepted", fullMessage(rec), 409);
  const email = normalizeEmail(friendEmailRaw);
  if (!isEmail(email)) throw new InviteError("email", "Enter your friend's email address.");
  if (rec.hostEmail && email === rec.hostEmail) throw new InviteError("email", "That's your own email. Enter your friend's email address.");
  const firstName = clean(friendNameRaw, 40);
  const emailHash = sha256(email).slice(0, 24);

  const waitKey = `wait:${rec.appointmentId}:${emailHash}`;
  if (!(await store.put(waitKey, 1, RESEND_WAIT_SECONDS, true)))
    throw new InviteError("wait", "An invite just went to this email. Please wait 10 minutes before sending it again.", 429);
  // Counted before sending (two taps at once can't both slip under the limit); a send that fails
  // below gives its place back
  if ((await store.incr(`sends:${rec.appointmentId}`, ttlFor(rec))) > MAX_SENDS) {
    await store.remove(waitKey).catch(() => {});
    throw new InviteError("send_limit", `You've sent ${MAX_SENDS} invites for this booking. Share the link instead, or call us at ${SPA_PHONE}.`, 429);
  }
  const giveBack = async () => {
    await store.remove(waitKey).catch(() => {});
    const n = await store.get<number>(`sends:${rec.appointmentId}`).catch(() => null);
    if (typeof n === "number" && n > 0) await store.put(`sends:${rec.appointmentId}`, n - 1, ttlFor(rec)).catch(() => {});
  };

  // Still booked? (a cancelled booking gets no new invites). Mindbody not answering doesn't stop it:
  // the accept checks again.
  const appt = await readAppointment(rec.appointmentId).catch(() => undefined);
  if (appt !== undefined && !eligible(appt, rec.clientId)) {
    await giveBack();
    throw new InviteError("not_eligible", `This booking has changed, so we can't send invites for it. Questions? Call us at ${SPA_PHONE}.`, 409);
  }

  const token = newToken();
  await store.put(`invite:${token}`, { appointmentId: rec.appointmentId, via: "email" } satisfies TokenRecord, ttlFor(rec));
  const sent = await sendMail(
    store,
    `mail:invite:${rec.appointmentId}:${token}`,
    email,
    friendInviteEmail({ hostFirstName: rec.hostFirstName, friendFirstName: firstName, when: when(rec.start).full, acceptUrl: joinUrl(token), logoUrl: logoUrl() }),
    "rr-private-invite",
  ).catch(() => false);
  if (!sent) {
    await giveBack();
    await store.remove(`invite:${token}`).catch(() => {});
    throw new InviteError("send_failed", "We couldn't send the invite just now. Please try again, or share the link instead.", 502);
  }
  const latest = (await store.get<PrivateRecord>(`appt:${rec.appointmentId}`)) ?? rec;
  latest.invites = [...latest.invites, { token, firstName, emailHash, to: email, at: Date.now() }];
  await save(store, latest);
  return { sentTo: email, view: hostView(latest) };
}

// ---------------------------------------------------------------- shareable link
export async function shareLink(store: GiftStore, hostToken: unknown) {
  const rec = await recordForHost(store, hostToken);
  if (expired(rec)) throw new InviteError("expired", "This booking has already started, so invites are closed.", 410);
  if (guestsOf(rec).length >= MAX_GUESTS) throw new InviteError("accepted", fullMessage(rec), 409);
  if (!rec.shareToken) {
    const token = newToken();
    await store.put(`invite:${token}`, { appointmentId: rec.appointmentId, via: "link" } satisfies TokenRecord, ttlFor(rec));
    const latest = (await store.get<PrivateRecord>(`appt:${rec.appointmentId}`)) ?? rec;
    if (!latest.shareToken) {
      latest.shareToken = token;
      await save(store, latest);
    }
    rec.shareToken = latest.shareToken;
  }
  const w = when(rec.start);
  return { url: joinUrl(rec.shareToken!), hostFirstName: rec.hostFirstName, date: w.date, time: w.time };
}

// ---------------------------------------------------------------- the friend's page
async function recordForInvite(store: GiftStore, inviteToken: unknown) {
  if (!validToken(inviteToken)) return null;
  const t = await store.get<TokenRecord>(`invite:${inviteToken}`);
  const rec = t ? await store.get<PrivateRecord>(`appt:${t.appointmentId}`) : null;
  return rec && t ? { rec, via: t.via, token: inviteToken } : null;
}

export type InviteState = "open" | "accepted" | "used" | "expired" | "invalid";

export async function inviteView(store: GiftStore, inviteToken: unknown) {
  const found = await recordForInvite(store, inviteToken);
  if (!found) return { state: "invalid" as InviteState };
  const { rec, token } = found;
  const w = when(rec.start);
  // start: the spa's wall-clock time (for the guest's add-to-calendar), no personal data
  const base = { hostFirstName: rec.hostFirstName, date: w.date, time: w.time, minutes: rec.minutes, start: rec.start };
  const invited = rec.invites.find((i) => i.token === token);
  const guests = guestsOf(rec);
  // An emailed invite is one person's; the shared link can be accepted by each friend
  const mine = invited ? guests.find((g) => g.token === token) : undefined;
  if (mine) return { state: "accepted" as InviteState, ...base, firstName: mine.firstName };
  if (guests.length >= MAX_GUESTS) return { state: "used" as InviteState, ...base };
  if (expired(rec)) return { state: "expired" as InviteState, ...base };
  return { state: "open" as InviteState, ...base, friendFirstName: invited?.firstName ?? "" };
}

export type AcceptResult = {
  firstName: string;
  date: string;
  time: string;
  newClient: boolean;
  daysBefore: number;
  noted: boolean;
  booked: boolean;
  already: boolean;
  appointmentId: string;
  start: string;
};

function readDetails(raw: Record<string, unknown>): FriendDetails {
  // "emily" → "Emily" (typed all lowercase); a name typed with capitals is kept as typed
  const tidy = (n: string) => (n && n === n.toLowerCase() ? n.replace(/(^|[\s'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()) : n);
  const firstName = tidy(clean(raw.firstName, 40));
  const lastName = tidy(clean(raw.lastName, 40));
  const email = normalizeEmail(raw.email);
  const mobilePhone = clean(raw.mobilePhone, 20).replace(/[^\d+()\-. ]/g, "");
  if (!firstName || !lastName) throw new InviteError("details", "Please enter your first and last name.");
  if (!isEmail(email)) throw new InviteError("details", "Please enter a valid email address.");
  if (mobilePhone.replace(/\D/g, "").length < 10) throw new InviteError("details", "Please enter your mobile number.");
  return { firstName, lastName, email, mobilePhone, promotions: raw.promotions === true };
}

export async function acceptInvite(store: GiftStore, inviteToken: unknown, raw: Record<string, unknown>): Promise<AcceptResult> {
  const found = await recordForInvite(store, inviteToken);
  if (!found) throw new InviteError("invalid", `This invite link isn't valid. Questions? Call us at ${SPA_PHONE}.`, 404);
  const d = readDetails(raw);
  const emailHash = sha256(d.email).slice(0, 24);
  const id = found.rec.appointmentId;
  const w = when(found.rec.start);
  const daysBefore = () => Math.max(0, Math.floor((found.rec.startMs - Date.now()) / 86400000));

  if ((await store.incr(`accept-tries:${id}`, 3600)) > MAX_ACCEPT_TRIES)
    throw new InviteError("rate_limit", `Too many tries. Please call us at ${SPA_PHONE} and we'll add you.`, 429);

  const owner = randomUUID();
  if (!(await store.put(`lock:accept:${id}`, owner, 60, true)))
    throw new InviteError("busy", "This invite is being accepted right now. Please try again in a minute.", 409);
  try {
    const rec = (await store.get<PrivateRecord>(`appt:${id}`)) ?? found.rec;
    const guests = guestsOf(rec);
    // The same person again (a reload, a second tap): they're in
    const again = guests.find((g) => g.emailHash === emailHash);
    if (again)
      return { firstName: again.firstName, date: w.date, time: w.time, newClient: again.newClient, daysBefore: daysBefore(), noted: again.noted === "ok", booked: again.booked === "ok", already: true, appointmentId: id, start: found.rec.start };
    // An emailed invite someone else already used, or both spots taken
    const emailed = rec.invites.some((i) => i.token === found.token);
    if ((emailed && guests.some((g) => g.token === found.token)) || guests.length >= MAX_GUESTS)
      throw new InviteError("used", `This invite has already been accepted. Questions? Call us at ${SPA_PHONE}.`, 409);
    if (expired(rec)) throw new InviteError("expired", `This invite has expired. Questions? Call us at ${SPA_PHONE}.`, 410);
    if (rec.hostEmail && d.email === rec.hostEmail)
      throw new InviteError("details", "That's the email the booking is under. Please enter your own email.");

    const appt = await readAppointment(id);
    if (!eligible(appt, rec.clientId)) throw new InviteError("not_eligible", `This booking has changed, so the invite can't be accepted. Questions? Call us at ${SPA_PHONE}.`, 410);

    const friend = await findOrCreateFriend(d);
    if (friend.clientId === rec.clientId) throw new InviteError("details", "That's the email the booking is under. Please enter your own email.");

    // On record BEFORE the note is written, so nothing ever writes it twice
    if (guests.some((g) => g.clientId === friend.clientId))
      throw new InviteError("details", "That person is already on this booking.");
    const guest: Accepted = { token: found.token, firstName: d.firstName, lastName: d.lastName, clientId: friend.clientId, newClient: friend.newClient, emailHash, at: Date.now(), noted: "pending", booked: "pending" };
    rec.guests = [...guests, guest];
    if (!rec.accepted) rec.accepted = guest;
    await save(store, rec);

    const line = `Guest: ${d.firstName} ${d.lastName.slice(0, 1)}. #${friend.clientId}`;
    let noted: { ok: boolean; status: number | null };
    if (appt.notes.includes(`#${friend.clientId}`) || appt.notes.includes(`(Mindbody client ${friend.clientId})`)) noted = { ok: true, status: null };
    else noted = await appendAppointmentNote(appt, line).catch(() => ({ ok: false, status: null }));
    guest.noted = noted.ok ? "ok" : "failed";
    if (rec.accepted && rec.accepted.emailHash === guest.emailHash) rec.accepted = guest;
    await save(store, rec);

    // The friend's own $0 guest appointment, next to the host's (once; read back on any error)
    const booking = await bookGuestAppointment(
      friend.clientId,
      appt,
      `PRIVATE GUEST of ${rec.hostFirstName || "host"} (private appt ${id}). Not a shared booking.`,
    ).catch(() => ({ ok: false, appointmentId: null, status: null, message: "" }));
    guest.booked = booking.ok ? "ok" : "failed";
    if (booking.appointmentId) guest.guestAppointmentId = booking.appointmentId;
    if (rec.accepted && rec.accepted.emailHash === guest.emailHash) rec.accepted = guest;
    await save(store, rec);
    // The guest now follows the host: a cancel or a new time in Mindbody carries over (sync.ts)
    if (booking.ok && booking.appointmentId) await store.sadd(FOLLOW, id).catch(() => {});
    if (!booking.ok)
      await alertOps(
        store,
        `rr-private-book:${id}:${friend.clientId}`,
        "Private Remedy Room guest not booked: add by hand",
        [
          `A friend accepted a private Remedy Room invite, but their guest appointment couldn't be booked in Mindbody (Larimer).`,
          `Host appointment ${id}, ${w.full}. Guest: ${d.firstName} ${d.lastName}, Mindbody client ${friend.clientId}.`,
          `Please book them on "RR -Remedy Room Guest" as "Remedy Room Private Guest" ($0) at the same time (Mindbody said: ${booking.message || `status ${booking.status ?? "no answer"}`}).`,
        ],
        [`Appointment ${id}, ${w.full}: the guest appointment wasn't booked (status ${booking.status ?? "no answer"}). The email to website support has the details.`],
      );

    if (!noted.ok)
      await alertOps(
        store,
        `rr-private-note:${id}:${friend.clientId}`,
        "Private Remedy Room guest not on the booking: add by hand",
        [
          `A friend accepted a private Remedy Room invite, but their name couldn't be added to the host's appointment notes in Mindbody (Larimer).`,
          `Appointment ${id}, ${w.full} (Mindbody status ${noted.status ?? "no answer"}).`,
          `Please add this line to the appointment's notes: ${line}`,
        ],
        [`Appointment ${id}, ${w.full}: the guest line wasn't saved (Mindbody status ${noted.status ?? "no answer"}). The email to website support has the line to add.`],
      );

    if (rec.hostEmail)
      await sendMail(
        store,
        guests.length ? `mail:accepted:${id}:${emailHash}` : `mail:accepted:${id}`,
        rec.hostEmail,
        friendAcceptedEmail({ hostFirstName: rec.hostFirstName, friendFirstName: d.firstName, when: w.full, hostUrl: hostUrl(rec.hostToken), logoUrl: logoUrl() }),
        "rr-private-accepted",
      ).catch(() => false);

    return { firstName: d.firstName, date: w.date, time: w.time, newClient: friend.newClient, daysBefore: daysBefore(), noted: noted.ok, booked: booking.ok, already: false, appointmentId: id, start: found.rec.start };
  } finally {
    await store.release(`lock:accept:${id}`, owner).catch(() => {});
  }
}
