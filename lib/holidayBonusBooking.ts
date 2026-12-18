/**
 * Booking the holiday bonus online (John 12/17/2026): the guest enters their bonus code, picks a
 * 30-minute express facial or massage and a time, and the website books it with nothing left for the
 * desk to apply. Server only.
 *
 * How one booking goes (bookBonus):
 *   1. The code is read from the shared bonus database (the same one Atlas reads; contract:
 *      ~/spavia-website/docs/holiday-bonus-codes.md) and must belong to one of the Sway spas below.
 *   2. The guest's Mindbody profile is found by email, or made.
 *   3. The code is redeemed with the contract's own REDEEM script (status -> used). John: once booked
 *      the code is used, no-shows included. A unique `used_by` marks it as ours.
 *   4. Mindbody: a $0 checkout puts the spa's "Holiday Bonus" session on the guest's account, then
 *      addappointment with ApplyPayment uses it, so the visit shows as paid at the desk.
 *      If Mindbody refuses, the code is put back (RELEASE_SCRIPT, only while used_by is still ours).
 *   5. booked_* fields are added to the code record for Atlas, and a flagged code (field `desk_flag`, e.g.
 *      the Jalan Facial Spa codes) adds a Mindbody red alert to the profile and emails John + the spa.
 *
 * Demo codes (demo = 1, written by scripts/bonus-demo-codes.mts) run every step except the writes:
 * the preview page works before Jan 1 without touching Mindbody or a real code.
 */
import { randomBytes } from "crypto";
import { sharedBonusDb, type SharedBonusDb } from "@/lib/giftCards/bonus";
import { giftSite, type GiftSite } from "@/lib/giftCards/sites";
import { addBuyer } from "@/lib/giftCards/mindbody";
import { getMindbodyStaffToken } from "@/lib/mindbodyStaffToken";
import { HOLIDAY_BONUS } from "@/lib/holidayBonus";

export type BonusKind = "massage" | "facial";
export const BONUS_KINDS: BonusKind[] = ["massage", "facial"];
export const BONUS_KIND_LABEL: Record<BonusKind, string> = {
  massage: "30-minute express massage",
  facial: "30-minute express facial",
};

type SpaBooking = {
  slug: "denver-larimer" | "denver-rino" | "denver-central-park";
  siteId: string;
  locationId: number;
  /** Express session type per kind (the IDs differ per Mindbody site) */
  sessionType: Record<BonusKind, number>;
  /** The $0 "Holiday Bonus" pricing option per kind (one per service category). null = not set up yet. */
  pricingOption: Record<BonusKind, number | null>;
};

/** The $0 pricing option's exact name in Mindbody (the same at every spa) */
export const BONUS_OPTION_NAME: Record<BonusKind, string> = {
  massage: "Holiday Bonus 2027 | Express Massage",
  facial: "Holiday Bonus 2027 | Express Facial",
};

// Express session types read from each site 12/17/2026 (/site/sessiontypes).
// Pricing options: "Holiday Bonus 2027 | Express Massage/Facial", $0, 1 session, not sold online, 6 months from sale,
// each tied to its express appointment type only. Created in Mindbody 12/17 (corporate login). null = the guest is told to call.
export const BONUS_BOOK_SPAS: SpaBooking[] = [
  {
    slug: "denver-larimer",
    siteId: process.env.MINDBODY_SITE_ID || "5739770",
    locationId: 1,
    sessionType: { massage: 2952, facial: 2954 },
    pricingOption: { massage: 103706, facial: 103707 },
  },
  {
    slug: "denver-rino",
    siteId: "5754020",
    locationId: 1,
    sessionType: { massage: 2951, facial: 2952 },
    pricingOption: { massage: 103696, facial: 103697 },
  },
  {
    slug: "denver-central-park",
    siteId: "5754021",
    locationId: 1,
    sessionType: { massage: 2952, facial: 2951 },
    pricingOption: { massage: 103696, facial: 103697 },
  },
];

const spaFor = (siteId: string, locationId: string) =>
  BONUS_BOOK_SPAS.find((s) => s.siteId === siteId && String(s.locationId) === locationId) ?? null;
export const spaBySlug = (slug: string) => BONUS_BOOK_SPAS.find((s) => s.slug === slug) ?? null;

export class BonusError extends Error {
  constructor(public reason: string, message: string, public status = 400) {
    super(message);
  }
}

/** "fwxt quvd" / "FWXTQUVD" -> "FWXT-QUVD" (the contract: accept with or without the dash) */
export function normalizeCode(raw: unknown): string | null {
  const s = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[ACDEFGHJKMNPQRTUVWXY34679]{8}$/.test(s)) return null;
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

const utcNow = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

export type BonusRecordRead = Record<string, string>;

async function readCode(db: SharedBonusDb, code: string): Promise<BonusRecordRead | null> {
  const flat = await db<string[] | null>(["HGETALL", `bonus:code:${code}`]);
  if (!flat || !flat.length) return null;
  const r: BonusRecordRead = {};
  for (let i = 0; i + 1 < flat.length; i += 2) r[flat[i]] = flat[i + 1];
  return r;
}

/** Spa-local "January 3" from a UTC contract time */
function denverDay(utc: string): string {
  return new Date(utc).toLocaleDateString("en-US", { timeZone: "America/Denver", month: "long", day: "numeric" });
}

export type CheckedCode = {
  code: string;
  record: BonusRecordRead;
  spa: SpaBooking;
  site: GiftSite;
  demo: boolean;
};

/**
 * Everything that decides whether this code can be booked online, before anything is written.
 * Never says anything about another business's code (a Spavia code reads "not found" here).
 */
export async function checkCode(rawCode: unknown, now = new Date()): Promise<CheckedCode> {
  const code = normalizeCode(rawCode);
  if (!code) throw new BonusError("format", "That doesn't look like a bonus code. It's 8 letters and numbers, like ABCD-EFGH.");
  const db = sharedBonusDb();
  if (!db) throw new BonusError("setup", "Online booking for the bonus isn't available right now. Please call the spa to book.", 503);
  const record = await readCode(db, code);
  const spa = record ? spaFor(record.site_id ?? "", record.location_id ?? "") : null;
  const site = spa ? giftSite(spa.slug) : null;
  if (!record || !spa || !site || record.campaign !== HOLIDAY_BONUS.campaign)
    throw new BonusError("not_found", "We couldn't find that code. Check it against your bonus email, or call the spa.", 404);
  const demo = record.demo === "1";
  if (record.status === "used") {
    const when = record.booked_start ? ` It's booked for ${bookedLabel(record.booked_start)}.` : "";
    throw new BonusError("used", `This bonus has already been used.${when} Questions? Call ${site.name} at ${site.phone}.`, 409);
  }
  if (record.status === "void") throw new BonusError("void", `This bonus is no longer valid. Please call ${site.name} at ${site.phone}.`, 409);
  const t = utcNow(now);
  if (record.expires_at && t > record.expires_at) throw new BonusError("expired", `This bonus expired on ${HOLIDAY_BONUS.expiresLabel}.`, 409);
  if (!demo && record.active_from && t < record.active_from)
    throw new BonusError("on_hold", `Bonus booking opens ${denverDay(record.active_from)}. Come back then to book your ${HOLIDAY_BONUS.treatment}.`, 409);
  return { code, record, spa, site, demo };
}

/** "-07:00" / "-06:00": Denver's UTC offset at that spa-local wall time (Atlas asked for the offset on booked_start) */
export function denverOffset(wall: string): string {
  const guess = new Date(`${wall.slice(0, 19)}Z`);
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", timeZoneName: "longOffset" }).formatToParts(guess).find((p) => p.type === "timeZoneName")?.value ?? "GMT-07:00";
  const m = /GMT([+-]\d{2}):?(\d{2})?/.exec(name);
  return m ? `${m[1]}:${m[2] ?? "00"}` : "-07:00";
}

/** "2027-01-14T15:30:00" (spa wall clock) -> "Thursday, January 14 at 3:30 PM" */
export function bookedLabel(wall: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(wall);
  if (!m) return wall;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  const day = d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
  const h = +m[4];
  return `${day} at ${h % 12 || 12}:${m[5]} ${h < 12 ? "AM" : "PM"}`;
}

// ---------------------------------------------------------------- open times
const BASE = "https://api.mindbodyonline.com/public/v6";

export type BonusSlot = { start: string; staffId: number };

const wallToMs = (w: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(w);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
};
const msToWall = (ms: number) => new Date(ms).toISOString().slice(0, 19);

/** Spa-local wall clock now, "YYYY-MM-DDTHH:MM:SS" */
export function denverWallNow(now = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00`;
}

/** The days a bonus can be booked on: Jan 1 (or today) through Apr 30. A demo code starts today, so the preview shows real times in December. */
export function bookableRange(now = new Date(), demo = false): { first: string; last: string } {
  const today = denverWallNow(now).slice(0, 10);
  return { first: demo || today > HOLIDAY_BONUS.validFrom ? today : HOLIDAY_BONUS.validFrom, last: HOLIDAY_BONUS.expires };
}

/**
 * Open start times for one day, on :00 and :30 (each Mindbody window gives a latest start,
 * BookableEndDateTime, so any start between its first and latest start fits). One staff per time.
 */
export async function bonusSlots(spa: SpaBooking, kind: BonusKind, date: string, now = new Date(), demo = false): Promise<BonusSlot[]> {
  const { first, last } = bookableRange(now, demo);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < first || date > last) return [];
  const url = new URL(BASE + "/appointment/bookableitems");
  url.searchParams.set("request.sessionTypeIds[0]", String(spa.sessionType[kind]));
  url.searchParams.set("request.locationIds[0]", String(spa.locationId));
  url.searchParams.set("request.startDate", `${date}T00:00:00`);
  url.searchParams.set("request.endDate", `${date}T23:59:59`);
  url.searchParams.set("request.limit", "200");
  const res = await fetch(url, {
    headers: { Accept: "application/json", "Api-Key": process.env.MINDBODY_API_KEY!, SiteId: spa.siteId },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new BonusError("upstream", "We couldn't load times just now. Please try again, or call the spa.", 503);
  const data = (await res.json()) as { Availabilities?: { StartDateTime?: string; BookableEndDateTime?: string; EndDateTime?: string; Staff?: { Id?: number } }[] };
  // Not before now + 2 hours (the desk needs a moment to see it)
  const earliest = wallToMs(denverWallNow(now)) + 2 * 3600_000;
  const byStart = new Map<string, BonusSlot>();
  for (const a of data.Availabilities ?? []) {
    const staffId = Number(a.Staff?.Id);
    const s = wallToMs(a.StartDateTime ?? "");
    const e = wallToMs(a.BookableEndDateTime ?? a.EndDateTime ?? "");
    if (!Number.isFinite(staffId) || !Number.isFinite(s) || !Number.isFinite(e)) continue;
    const half = 30 * 60_000;
    for (let t = Math.ceil(s / half) * half; t <= e; t += half) {
      if (t < earliest) continue;
      const start = msToWall(t);
      if (start.slice(0, 10) !== date) continue;
      if (!byStart.has(start)) byStart.set(start, { start, staffId });
    }
  }
  return [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start));
}

// ---------------------------------------------------------------- Mindbody writes
async function mbPost(spa: SpaBooking, path: string, body: unknown, timeoutMs = 30000) {
  const token = await getMindbodyStaffToken(spa.siteId);
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "Api-Key": process.env.MINDBODY_API_KEY!, SiteId: spa.siteId, Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { ok: res.ok, status: res.status, data };
}

async function mbGet(spa: SpaBooking, path: string, params: Record<string, string>) {
  const token = await getMindbodyStaffToken(spa.siteId);
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Accept: "application/json", "Api-Key": process.env.MINDBODY_API_KEY!, SiteId: spa.siteId, Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new BonusError("upstream", "The spa's system didn't answer. Please try again.", 503);
  return (await res.json()) as Record<string, any>;
}

/** The guest's profile at this spa by exact email (the first active one), else a new one */
async function findOrAddClient(spa: SpaBooking, site: GiftSite, g: Guest): Promise<{ id: string; created: boolean }> {
  const r = await mbGet(spa, "/client/clients", { "request.searchText": g.email, "request.limit": "25" });
  const same = ((r.Clients ?? []) as Record<string, any>[]).filter((c) => String(c.Email ?? "").trim().toLowerCase() === g.email);
  const pick = same.find((c) => c.Active !== false) ?? same[0];
  if (pick?.Id) return { id: String(pick.Id), created: false };
  const id = await addBuyer(site, { firstName: g.firstName, lastName: g.lastName, email: g.email, mobilePhone: g.phone });
  return { id, created: true };
}

/** Adds `text` to the profile's red alert (after what's there, never replacing it). Read back once. */
export async function addRedAlert(spa: SpaBooking, clientId: string, text: string): Promise<boolean> {
  const read = async () => {
    const r = await mbGet(spa, "/client/clients", { "request.clientIds": clientId, "request.limit": "1" });
    const c = (r.Clients ?? [])[0];
    return c && String(c.Id) === clientId ? String(c.RedAlert ?? "").trim() : null;
  };
  const before = await read();
  if (before === null) return false;
  if (before.includes(text)) return true;
  const next = before ? `${before} | ${text}` : text;
  // updateclient can answer 500 after it wrote: never retried, read back once
  await mbPost(spa, "/client/updateclient", { Client: { Id: clientId, RedAlert: next }, CrossRegionalUpdate: false, Test: false }).catch(() => null);
  const after = await read().catch(() => null);
  return Boolean(after && after.includes(text));
}

// ---------------------------------------------------------------- the shared database writes
// Copied word for word from the contract's Redeem script. Do not edit alone.
const REDEEM_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 0 then return 'not_found' end
local f = redis.call('HMGET', KEYS[1], 'status', 'site_id', 'location_id', 'expires_at', 'active_from', 'demo')
if f[2] ~= ARGV[1] or f[3] ~= ARGV[2] then return 'wrong_spa' end
if f[6] == '1' and ARGV[5] ~= '1' then return 'demo' end
if f[1] == 'used' then return 'used' end
if f[1] == 'void' then return 'void' end
if ARGV[3] > f[4] then return 'expired' end
if ARGV[3] < f[5] then return 'on_hold' end
redis.call('HSET', KEYS[1], 'status', 'used', 'used_at', ARGV[3], 'used_by', ARGV[4], 'used_at_spa', ARGV[1] .. ':' .. ARGV[2])
return 'ok'
`;

// Website only (added to the contract 12/17/2026): puts a code back after a failed online booking,
// and only if this booking's own marker is still on it. KEYS code key. ARGV used_by marker.
export const RELEASE_SCRIPT = `
if redis.call('HGET', KEYS[1], 'used_by') ~= ARGV[1] then return 'not_ours' end
redis.call('HSET', KEYS[1], 'status', 'active')
redis.call('HDEL', KEYS[1], 'used_at', 'used_by', 'used_at_spa', 'booked_via', 'booked_appointment_id', 'booked_client_id', 'booked_start', 'booked_service', 'booked_at')
return 'released'
`;

// ---------------------------------------------------------------- one booking
export type Guest = { firstName: string; lastName: string; email: string; phone: string };

export type BookInput = { code: unknown; kind: unknown; start: unknown; staffId: unknown; guest: Guest };

export type BookResult = {
  ok: true;
  demo: boolean;
  spa: { slug: string; name: string; address: string; phone: string };
  kind: BonusKind;
  start: string;
  when: string;
  appointmentId: string | null;
  flagged: boolean;
  redAlert: boolean | null;
  clientCreated: boolean;
  /** The $0 bonus session was applied to the appointment (false = the desk applies it at checkout) */
  paid?: boolean;
};

const REFUSED: Record<string, string> = {
  used: "This bonus has already been used.",
  void: "This bonus is no longer valid.",
  expired: `This bonus expired on ${HOLIDAY_BONUS.expiresLabel}.`,
  on_hold: "Bonus booking isn't open yet.",
};

export async function bookBonus(i: BookInput, notify: (b: BookResult, record: BonusRecordRead, guest: Guest) => Promise<void>, now = new Date()): Promise<BookResult> {
  const checked = await checkCode(i.code, now);
  const { code, record, spa, site, demo } = checked;
  const kind = BONUS_KINDS.includes(i.kind as BonusKind) ? (i.kind as BonusKind) : null;
  if (!kind) throw new BonusError("kind", "Choose a facial or a massage.");
  const start = String(i.start ?? "");
  const staffId = Number(i.staffId);
  const { first, last } = bookableRange(now, demo);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/.test(start) || start.slice(0, 10) < first || start.slice(0, 10) > last || !Number.isFinite(staffId))
    throw new BonusError("time", "Please pick a time again.");
  const open = await bonusSlots(spa, kind, start.slice(0, 10), now, demo);
  const slot = open.find((s) => s.start === start && s.staffId === staffId) ?? open.find((s) => s.start === start);
  if (!slot) throw new BonusError("taken", "That time was just taken. Please pick another.", 409);
  const flagged = Boolean(record.desk_flag);
  const base = { spa: { slug: site.slug, name: site.name, address: site.address, phone: site.phone }, kind, start, when: bookedLabel(start) };

  if (demo) {
    const result: BookResult = { ok: true, demo: true, ...base, appointmentId: null, flagged, redAlert: null, clientCreated: false };
    return result;
  }

  const option = spa.pricingOption[kind];
  if (!option) throw new BonusError("setup", `Online booking for the bonus isn't ready yet at ${site.name}. Please call ${site.phone} to book.`, 503);
  const db = sharedBonusDb();
  if (!db) throw new BonusError("setup", "Online booking for the bonus isn't available right now. Please call the spa to book.", 503);

  const client = await findOrAddClient(spa, site, i.guest);

  // Redeem first, so two tabs can never book one code twice
  const marker = `Online booking web-${randomBytes(4).toString("hex")}`;
  const redeemed = await db<string>(["EVAL", REDEEM_SCRIPT, 1, `bonus:code:${code}`, spa.siteId, String(spa.locationId), utcNow(now), marker, "0"]);
  if (redeemed !== "ok") throw new BonusError(redeemed, REFUSED[redeemed] ?? "We couldn't use that code. Please call the spa.", 409);
  const release = () => db(["EVAL", RELEASE_SCRIPT, 1, `bonus:code:${code}`, marker]).catch(() => null);

  const notes = `Holiday bonus ${code} (booked online)${flagged ? `. ${record.desk_flag}` : ""}`;
  // Tested on RiNo 12/17 (Bearer Test, appts 4004/4005): AppointmentBookingRequests in the checkout books
  // the visit but leaves the session unapplied. What works: the $0 session onto the account, then
  // addappointment with ApplyPayment (the session is used at booking; the desk can still move it).
  const sessionName = BONUS_OPTION_NAME[kind];
  const unused = async () =>
    ((await mbGet(spa, "/client/clientservices", { "request.clientId": client.id, "request.showActiveOnly": "true", "request.limit": "100" })).ClientServices ?? [])
      .filter((x: Record<string, any>) => x.Name === sessionName && Number(x.Remaining) > 0).length as number;
  // A session left from an earlier try that didn't book is used again, never sold twice
  const before = await unused().catch(() => 0);
  if (!before) {
    let sale: Awaited<ReturnType<typeof mbPost>>;
    try {
      sale = await mbPost(spa, "/sale/checkoutshoppingcart", {
        ClientId: client.id,
        Test: false,
        LocationId: spa.locationId,
        SendEmail: false,
        Items: [{ Item: { Type: "Service", Metadata: { Id: option } }, Quantity: 1 }],
        Payments: [{ Type: "Comp", Metadata: { Amount: 0 } }],
      }, 45000);
    } catch {
      sale = { ok: false, status: 0, data: {} };
    }
    if (!sale.ok && !(await unused().catch(() => 0))) {
      await release();
      throw new BonusError("refused", `We couldn't book that just now. Please try again, or call ${site.name} at ${site.phone}.`, 502);
    }
  }
  let add: Awaited<ReturnType<typeof mbPost>>;
  try {
    add = await mbPost(spa, "/appointment/addappointment", {
      ClientId: client.id,
      SessionTypeId: spa.sessionType[kind],
      StaffId: slot.staffId,
      LocationId: spa.locationId,
      StartDateTime: start,
      ApplyPayment: true,
      SendEmail: false,
      Notes: notes,
    });
  } catch {
    // No answer: it may have booked. The code stays used; a person checks (the route alerts).
    throw new BonusError("uncertain", `We couldn't confirm your booking. Please call ${site.name} at ${site.phone} before booking again.`, 503);
  }
  if (!add.ok) {
    // The $0 session stays on the account (the next try uses it); the code goes back
    await release();
    const msg = String(add.data?.Error?.Message ?? "");
    if (/not available|unavailable|conflict|booked|scheduled/i.test(msg)) throw new BonusError("taken", "That time was just taken. Please pick another.", 409);
    throw new BonusError("refused", `We couldn't book that just now. Please try again, or call ${site.name} at ${site.phone}.`, 502);
  }
  const appointmentId = add.data?.Appointment?.Id ? String(add.data.Appointment.Id) : null;
  // Paid = the bonus session was used by this booking (the count of unused ones went down)
  const after = await unused().catch(() => -1);
  const paid = after >= 0 && after < Math.max(before, 1);

  await db([
    "HSET", `bonus:code:${code}`,
    "booked_via", "website",
    ...(appointmentId ? ["booked_appointment_id", appointmentId] : []),
    "booked_client_id", client.id,
    "booked_start", `${start}${denverOffset(start)}`,
    "booked_service", BONUS_KIND_LABEL[kind],
    "booked_at", utcNow(now),
    "booked_paid", paid ? "1" : "0",
  ]).catch(() => null);

  let redAlert: boolean | null = null;
  if (flagged) redAlert = await addRedAlert(spa, client.id, String(record.desk_flag)).catch(() => false);

  const result: BookResult = { ok: true, demo: false, ...base, appointmentId, flagged, redAlert, clientCreated: client.created, paid };
  await notify(result, record, i.guest).catch(() => null);
  return result;
}
