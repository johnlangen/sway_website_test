/**
 * Partner tag for bookings that start on a partner's page (first: The Maven Hotel, /themavenhotel/).
 *
 * The partner page sends guests into the normal booking flows with `?partner=maven`. The tag (and an
 * optional guest code) is kept for the browser tab's session, sent with the booking request next to
 * the gclid, and on the server it does exactly two things:
 *   1. adds `partner` to the first-party ledger row (lib/ops), and
 *   2. appends a front-desk line to the appointment's notes in Mindbody.
 * It never changes price, availability, the card, the client or the booking call itself.
 *
 * Everything is allow-listed. The server writes only text built in this file: the partner's name and
 * the canonical code from PARTNER_CODES, never what the browser sent. With no partner tag the notes
 * come back untouched (same value, byte for byte); scripts/test-partner-note.mts pins that.
 */

export const PARTNERS = ["maven"] as const;
export type Partner = (typeof PARTNERS)[number];

/** Guest codes per partner, matched case-insensitively. A code is a note for the desk, not a discount. */
export const PARTNER_CODES: Record<Partner, readonly string[]> = {
  maven: ["MavenHotelGuest"],
};

const PARTNER_NAMES: Record<Partner, string> = {
  maven: "Maven Hotel",
};

/** What the desk note calls the service, for the session types the partner page links to. */
const NOTE_SERVICE: Record<number, string> = {
  2951: "Brady Protocol",
  2822: "Salt Stone Massage",
  2832: "Salt Stone Massage",
  96: "Remedy Room",
  97: "Remedy Room Private",
};

export function asPartner(value: unknown): Partner | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  return (PARTNERS as readonly string[]).includes(v) ? (v as Partner) : null;
}

/** The canonical spelling of a valid code, or null. */
export function matchPartnerCode(partner: Partner, code: unknown): string | null {
  if (typeof code !== "string") return null;
  const v = code.trim().toLowerCase();
  if (!v || v.length > 40) return null;
  return PARTNER_CODES[partner].find((c) => c.toLowerCase() === v) ?? null;
}

/* ------------------------------------------------------------------ server */

export type PartnerTag = { partner: Partner; code: string | null };

/** Reads the allow-listed partner tag off a booking request body. Anything else is no tag. */
export function partnerFromBody(body: { partner?: unknown; partnerCode?: unknown } | null | undefined): PartnerTag | null {
  const partner = asPartner(body?.partner);
  if (!partner) return null;
  return { partner, code: matchPartnerCode(partner, body?.partnerCode) };
}

/** The front-desk line for a tagged booking. Built only from constants in this file. */
export function partnerNote(tag: PartnerTag, sessionTypeId?: unknown): string {
  const name = PARTNER_NAMES[tag.partner];
  const service = NOTE_SERVICE[Number(sessionTypeId)];
  if (!tag.code) return `Booked from the ${name} guest page`;
  return (
    `${name.toUpperCase()} GUEST · code entered: ${tag.code} · VERIFY guest's ${name} confirmation at check-in` +
    `${service ? ` (${service})` : ""}. If unverified, charge normally. Note only, not a price change.`
  );
}

/**
 * The notes to send to Mindbody. No tag: the caller's value is returned as is (so the request is
 * what it always was). With a tag: the existing notes, then the partner line.
 */
export function withPartnerNote<T>(notes: T, tag: PartnerTag | null, sessionTypeId?: unknown): T | string {
  if (!tag) return notes;
  const line = partnerNote(tag, sessionTypeId);
  const existing = typeof notes === "string" ? notes.trim() : "";
  return existing ? `${existing} | ${line}` : line;
}

/** For the ledger row's `extra`: nothing without a tag. */
export function partnerExtra(tag: PartnerTag | null): { partner?: Partner; partner_code?: boolean } {
  return tag ? { partner: tag.partner, partner_code: !!tag.code } : {};
}

/* ----------------------------------------------------------------- browser */

const STORE_KEY = "sway_partner";

/** Remember the partner (and a valid code) for this tab's session. Invalid input is ignored. */
export function savePartner(partner: unknown, code?: unknown): void {
  if (typeof window === "undefined") return;
  const p = asPartner(partner);
  if (!p) return;
  try {
    const kept = readPartner();
    const c = matchPartnerCode(p, code) ?? (kept.partner === p ? kept.partnerCode ?? null : null);
    window.sessionStorage.setItem(STORE_KEY, JSON.stringify({ p, ...(c ? { c } : {}) }));
  } catch {
    /* storage blocked: the booking still works, just untagged */
  }
}

/** Forget a saved code (the guest cleared the field); the partner tag stays. */
export function clearPartnerCode(partner: unknown): void {
  if (typeof window === "undefined") return;
  const p = asPartner(partner);
  if (!p) return;
  try {
    if (readPartner().partner === p) window.sessionStorage.setItem(STORE_KEY, JSON.stringify({ p }));
  } catch {
    /* ignore */
  }
}

/**
 * Fields to spread into a booking request body: `{}` when the tab has no partner tag, so an
 * untagged request is unchanged. Re-validated against the allow-list on every read.
 */
export function readPartner(): { partner?: Partner; partnerCode?: string } {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    if (!raw) return {};
    const saved = JSON.parse(raw) as { p?: unknown; c?: unknown };
    const partner = asPartner(saved?.p);
    if (!partner) return {};
    const partnerCode = matchPartnerCode(partner, saved?.c);
    return { partner, ...(partnerCode ? { partnerCode } : {}) };
  } catch {
    return {};
  }
}

/** For dataLayer completion events: `{ partner: "maven" }` or `{}`. */
export function partnerParam(): { partner?: Partner } {
  const { partner } = readPartner();
  return partner ? { partner } : {};
}

/** Reads `?partner=…&code=…` off the current URL (deep links from a partner page) and saves it. */
export function capturePartner(): void {
  if (typeof window === "undefined") return;
  try {
    const qs = new URLSearchParams(window.location.search);
    const p = asPartner(qs.get("partner"));
    if (p) savePartner(p, qs.get("code"));
  } catch {
    /* never affects the page */
  }
}
