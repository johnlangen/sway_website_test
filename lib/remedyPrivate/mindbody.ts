/**
 * The Mindbody calls behind private Remedy Room invites (server-side only; Larimer's staff token,
 * lib/mindbodyStaffToken.ts). Reads: the host's appointment (staffappointments), the host's
 * profile, the friend's profile by email. Writes, each sent ONCE and never retried (Mindbody's
 * updateclient / updateappointment can answer 500 after they wrote): a new profile for a friend
 * with none (addclient, no card), and one line appended to the host appointment's notes
 * (updateappointment, Notes only).
 */
import { getMindbodyStaffToken } from "@/lib/mindbodyStaffToken";
import { findClientsByEmail } from "@/lib/membershipVerify";
import { InviteError, SPA_PHONE } from "./store";

const BASE = "https://api.mindbodyonline.com/public/v6";
/** Remedy Room Private Experience (the Larimer flow's PRIVATE_SESSION_ID) */
export const PRIVATE_SESSION_TYPE = 97;
/** The Remedy Room "staff" both 96 and 97 are booked on (book-appointment resolveStaffId) */
export const REMEDY_STAFF_ID = 100000014;
export const LARIMER_LOCATION_ID = 1;
export const ZONE = "America/Denver";

const siteId = () => process.env.MINDBODY_SITE_ID!;
type Row = Record<string, unknown>;

async function mb(path: string, opts: { params?: Record<string, string>; body?: unknown; bareToken?: boolean; timeoutMs?: number } = {}) {
  const token = await getMindbodyStaffToken(siteId());
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method: opts.body === undefined ? "GET" : "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "Api-Key": process.env.MINDBODY_API_KEY!,
      SiteId: siteId(),
      // addclient takes the bare token, as the site's working add-client routes send it
      Authorization: opts.bareToken ? token : `Bearer ${token}`,
    },
    ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
    cache: "no-store",
    signal: AbortSignal.timeout(opts.timeoutMs ?? 15000),
  });
  const data = (await res.json().catch(() => ({}))) as Row;
  return { ok: res.ok, status: res.status, data };
}

export type Appointment = {
  id: string;
  clientId: string;
  sessionTypeId: number;
  locationId: number;
  staffId: number;
  status: string;
  /** Mindbody's wall-clock time at the spa, e.g. 2026-12-19T14:00:00 */
  start: string;
  end: string;
  notes: string;
};

/** Today in Denver, YYYY-MM-DD, plus or minus days */
function denverDay(offsetDays: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date(Date.now() + offsetDays * 86400000));
}

/**
 * One appointment by id, as Mindbody has it now. null = Mindbody answered and it isn't there
 * (cancelled ones are listed with their status). Throws InviteError "upstream" when Mindbody
 * didn't answer, so a caller never reads "not found" into an outage.
 */
export async function readAppointment(appointmentId: string, staffId: number = REMEDY_STAFF_ID): Promise<Appointment | null> {
  const r = await mb("/appointment/staffappointments", {
    params: {
      "request.appointmentIds": appointmentId,
      "request.staffIds": String(staffId),
      "request.locationIds": String(LARIMER_LOCATION_ID),
      // Mindbody reads only today without a range
      "request.startDate": `${denverDay(-2)}T00:00:00`,
      "request.endDate": `${denverDay(400)}T23:59:59`,
      "request.limit": "20",
    },
  }).catch(() => null);
  if (!r || !r.ok) throw new InviteError("upstream", `We couldn't reach the spa's booking system. Please try again in a minute, or call us at ${SPA_PHONE}.`, 503);
  const list = (Array.isArray(r.data.Appointments) ? r.data.Appointments : Array.isArray(r.data.StaffAppointments) ? r.data.StaffAppointments : []) as Row[];
  const a = list.find((x) => String(x?.Id) === appointmentId);
  if (!a) return null;
  return toAppointment(a);
}

function toAppointment(a: Row): Appointment {
  return {
    id: String(a.Id),
    clientId: String(a.ClientId ?? ""),
    sessionTypeId: Number(a.SessionTypeId),
    locationId: Number(a.LocationId),
    staffId: Number(a.StaffId),
    status: String(a.Status ?? ""),
    start: String(a.StartDateTime ?? ""),
    end: String(a.EndDateTime ?? ""),
    notes: typeof a.Notes === "string" ? a.Notes : "",
  };
}

/** The host's first name and email, read from their own Mindbody profile (never from the browser) */
export async function readProfile(clientId: string): Promise<{ firstName: string; email: string } | null> {
  const r = await mb("/client/clients", { params: { "request.clientIds": clientId, "request.limit": "1" } }).catch(() => null);
  if (!r || !r.ok) throw new InviteError("upstream", `We couldn't reach the spa's booking system. Please try again in a minute, or call us at ${SPA_PHONE}.`, 503);
  const c = Array.isArray(r.data.Clients) ? (r.data.Clients[0] as Row | undefined) : undefined;
  if (!c || String(c.Id) !== clientId) return null;
  return { firstName: String(c.FirstName ?? "").trim(), email: String(c.Email ?? "").trim().toLowerCase() };
}

export type FriendDetails = { firstName: string; lastName: string; email: string; mobilePhone: string; promotions: boolean };

/**
 * The friend's profile at Larimer: the one with this exact email (inactive ones too, so a returning
 * guest isn't duplicated), or a new one. Several profiles on one email: the one whose name matches
 * what they typed, else the first (card-on-file profiles sort first, lib/membershipVerify.ts). An
 * existing profile is never changed. A new one gets the same fields the booking flow's new account
 * does, minus the card: the host's booking holds the no-show protection, the friend books nothing.
 */
export async function findOrCreateFriend(d: FriendDetails): Promise<{ clientId: string; newClient: boolean; matches: number }> {
  let matches;
  try {
    matches = await findClientsByEmail(siteId(), d.email, true);
  } catch {
    throw new InviteError("upstream", `We couldn't reach the spa's booking system. Please try again in a minute, or call us at ${SPA_PHONE}.`, 503);
  }
  if (matches.length) {
    const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    const pick = matches.find((m) => same(m.firstName, d.firstName) && same(m.lastName, d.lastName)) ?? matches[0];
    return { clientId: pick.id, newClient: false, matches: matches.length };
  }
  const r = await mb("/client/addclient", {
    bareToken: true,
    body: {
      FirstName: d.firstName,
      LastName: d.lastName,
      Email: d.email,
      MobilePhone: d.mobilePhone,
      SendAccountEmails: true,
      SendAccountTexts: true,
      SendScheduleEmails: true,
      SendScheduleTexts: true,
      SendPromotionalEmails: d.promotions,
      SendPromotionalTexts: d.promotions,
      Test: false,
    },
    timeoutMs: 20000,
  }).catch(() => null);
  const c = r?.data?.Client as Row | undefined;
  // Mindbody can answer 200 with the names dropped (add-client-with-card, May 2026)
  if (!r || !r.ok || !c?.Id || !String(c.FirstName ?? "").trim() || !String(c.LastName ?? "").trim())
    throw new InviteError("profile", `We couldn't save your details just now. Please try again, or call us at ${SPA_PHONE}.`, r && r.status < 500 ? 409 : 503);
  return { clientId: String(c.Id), newClient: true, matches: 0 };
}

/**
 * Appends `line` to the appointment's notes: the notes as they stand plus " | " plus the line,
 * never replacing what is there. Sent once. Mindbody can answer an error after it wrote, so the
 * appointment is read back once and that decides: true only when the new notes hold the line AND
 * everything that was there before.
 */
export async function appendAppointmentNote(appt: Appointment, line: string): Promise<{ ok: boolean; status: number | null }> {
  const before = appt.notes.trim();
  const notes = before ? `${before} | ${line}` : line;
  let status: number | null = null;
  try {
    const r = await mb("/appointment/updateappointment", {
      body: { AppointmentId: Number(appt.id), Notes: notes, SendEmail: false, Test: false },
      timeoutMs: 20000,
    });
    status = r.status;
  } catch {
    // No answer: read once below, never write again
  }
  const after = await readAppointment(appt.id).catch(() => null);
  const ok = !!after && after.notes.includes(line) && (!before || after.notes.includes(before));
  return { ok, status };
}

/**
 * Private guest appointments (John 12/30/2026, from Heavon's note: guests should be "on the books"
 * so their visit history is kept). Set up in Larimer's Mindbody 12/30:
 *   appointment type 2955 "Remedy Room Private Guest": $0, capacity 3, NOT bookable online
 *   staff 100000078 "RR -Remedy Room Guest Z": its own column, schedule hidden from clients
 * A Private booking (97) fills the Remedy Room staff's capacity, so a guest can't be booked there;
 * on its own column the guest sits right next to the host at the same time and blocks nothing.
 * Checked with Mindbody's dry run (Test:true) on top of real private bookings before going live.
 */
export const GUEST_SESSION_TYPE = 2955;
export const GUEST_STAFF_ID = 100000078;

/** The friend's guest appointment at this start, if one is already there (a retry never books twice) */
export async function findGuestAppointment(clientId: string, start: string): Promise<string | null | undefined> {
  const day = start.slice(0, 10);
  const r = await mb("/appointment/staffappointments", {
    params: {
      "request.staffIds": String(GUEST_STAFF_ID),
      "request.clientId": clientId,
      "request.locationIds": String(LARIMER_LOCATION_ID),
      "request.startDate": `${day}T00:00:00`,
      "request.endDate": `${day}T23:59:59`,
      "request.limit": "50",
    },
  }).catch(() => null);
  if (!r || !r.ok) return undefined;
  const list = (Array.isArray(r.data.Appointments) ? r.data.Appointments : []) as Row[];
  const hit = list.find(
    (a) =>
      String(a.ClientId) === clientId &&
      Number(a.SessionTypeId) === GUEST_SESSION_TYPE &&
      String(a.StartDateTime ?? "").slice(0, 16) === start.slice(0, 16) &&
      !/cancel/i.test(String(a.Status ?? "")),
  );
  return hit ? String(hit.Id) : null;
}

/**
 * Books the friend's $0 guest appointment at the host's time, on the guest column. Sent once; if
 * Mindbody errors or doesn't answer, it is looked up once (it can write and still answer an error).
 * SendEmail: Mindbody's own confirmation + reminders go to the friend, like any booking.
 */
export async function bookGuestAppointment(
  clientId: string,
  host: Appointment,
  note: string,
): Promise<{ ok: boolean; appointmentId: string | null; status: number | null; message: string }> {
  const already = await findGuestAppointment(clientId, host.start);
  if (already) return { ok: true, appointmentId: already, status: null, message: "already booked" };
  let status: number | null = null;
  let message = "";
  try {
    const r = await mb("/appointment/addappointment", {
      body: {
        ClientId: clientId,
        SessionTypeId: GUEST_SESSION_TYPE,
        StaffId: GUEST_STAFF_ID,
        LocationId: LARIMER_LOCATION_ID,
        StartDateTime: host.start.slice(0, 19),
        ...(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(host.end) ? { EndDateTime: host.end.slice(0, 19) } : {}),
        ApplyPayment: false,
        SendEmail: true,
        Notes: note,
        Test: false,
      },
      timeoutMs: 20000,
    });
    status = r.status;
    const id = (r.data.Appointment as Row | undefined)?.Id;
    if (r.ok && id) return { ok: true, appointmentId: String(id), status, message: "" };
    message = String((r.data.Error as Row | undefined)?.Message ?? "");
  } catch {
    // No answer: look once below, never send again
  }
  const found = await findGuestAppointment(clientId, host.start);
  return found ? { ok: true, appointmentId: found, status, message: "" } : { ok: false, appointmentId: null, status, message };
}

/**
 * Several Remedy Room appointments in ONE call (the guest sync, sync.ts): Mindbody takes the id
 * repeated (request.appointmentIds=1&request.appointmentIds=2; a comma list returns nothing),
 * checked 12/31/2026. A cancelled appointment is left out of the answer, so "not in the map" =
 * cancelled. undefined = Mindbody didn't answer (never read as cancelled).
 */
export async function readAppointments(ids: string[]): Promise<Map<string, Appointment> | undefined> {
  if (!ids.length) return new Map();
  const url = new URL(BASE + "/appointment/staffappointments");
  for (const id of ids) url.searchParams.append("request.appointmentIds", id);
  url.searchParams.set("request.staffIds", String(REMEDY_STAFF_ID));
  url.searchParams.set("request.locationIds", String(LARIMER_LOCATION_ID));
  url.searchParams.set("request.startDate", `${denverDay(-2)}T00:00:00`);
  url.searchParams.set("request.endDate", `${denverDay(400)}T23:59:59`);
  url.searchParams.set("request.limit", "200");
  try {
    const token = await getMindbodyStaffToken(siteId());
    const res = await fetch(url, {
      headers: { Accept: "application/json", "Api-Key": process.env.MINDBODY_API_KEY!, SiteId: siteId(), Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as Row;
    if (!Array.isArray(data.Appointments)) return undefined;
    const map = new Map<string, Appointment>();
    for (const a of data.Appointments as Row[]) if (ids.includes(String(a.Id))) map.set(String(a.Id), toAppointment(a));
    return map;
  } catch {
    return undefined;
  }
}

/**
 * Cancels a friend's guest appointment (the host cancelled). Sent once; Mindbody emails the friend
 * its cancellation. Read back: done when the appointment is gone from the guest column or reads
 * cancelled (Mindbody answered "NoShow" in the 12/31 test and the appointment was gone).
 */
export async function cancelGuestAppointment(id: string): Promise<{ ok: boolean; status: number | null; message: string }> {
  let status: number | null = null;
  let message = "";
  try {
    const r = await mb("/appointment/updateappointment", {
      body: { AppointmentId: Number(id), Execute: "Cancel", SendEmail: true, Test: false },
      timeoutMs: 20000,
    });
    status = r.status;
    message = String((r.data.Error as Row | undefined)?.Message ?? "");
  } catch {
    // No answer: read once below, never send again
  }
  const after = await readAppointment(id, GUEST_STAFF_ID).catch(() => undefined);
  const ok = after === null || (!!after && /cancel/i.test(after.status));
  return { ok, status, message };
}

/**
 * Moves a friend's guest appointment to the host's new time (the desk moved the private booking).
 * Already there (an earlier run, or they accepted after the move): nothing is sent. Sent once,
 * read back; Mindbody emails the friend the new time.
 */
export async function moveGuestAppointment(id: string, start: string, end: string): Promise<{ ok: boolean; status: number | null; message: string; skipped?: boolean }> {
  const at = (s: string) => s.slice(0, 16);
  const before = await readAppointment(id, GUEST_STAFF_ID).catch(() => undefined);
  if (before === undefined) return { ok: false, status: null, message: "Mindbody didn't answer" };
  if (before === null) return { ok: false, status: null, message: "the guest appointment is no longer in Mindbody" };
  if (at(before.start) === at(start)) return { ok: true, status: null, message: "", skipped: true };
  let status: number | null = null;
  let message = "";
  try {
    const r = await mb("/appointment/updateappointment", {
      body: {
        AppointmentId: Number(id),
        StaffId: GUEST_STAFF_ID,
        StartDateTime: start.slice(0, 19),
        ...(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(end) ? { EndDateTime: end.slice(0, 19) } : {}),
        SendEmail: true,
        Test: false,
      },
      timeoutMs: 20000,
    });
    status = r.status;
    message = String((r.data.Error as Row | undefined)?.Message ?? "");
  } catch {
    // No answer: read once below
  }
  const after = await readAppointment(id, GUEST_STAFF_ID).catch(() => undefined);
  return { ok: !!after && at(after.start) === at(start), status, message };
}
