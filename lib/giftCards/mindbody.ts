/**
 * Every Mindbody call the gift checkout makes (staff token per site, lib/mindbodyStaffToken.ts).
 *
 * Writes are never retried automatically: a gift sale that didn't answer may still have charged,
 * so it's settled by looking it up (checkout.ts recover / the reconcile job), never by sending it
 * again. The real charge waits up to 45 s (Mindbody finished Spavia gift sales 35-45 s after they
 * were sent, 10/19); every other call gives up sooner.
 */
import { randomInt } from "crypto";
import { getMindbodyStaffToken } from "@/lib/mindbodyStaffToken";
import { GiftError } from "./store";
import { WEBSITE_SUPPORT, type GiftSite } from "./sites";

const BASE = "https://api.mindbodyonline.com/public/v6";
type Row = Record<string, unknown>;

async function mb(
  site: GiftSite,
  path: string,
  opts: { params?: Record<string, string>; body?: unknown; timeoutMs?: number; bareToken?: boolean } = {},
): Promise<Row> {
  const token = await getMindbodyStaffToken(site.siteId);
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.body === undefined ? "GET" : "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Api-Key": process.env.MINDBODY_API_KEY!,
        SiteId: site.siteId,
        // addclient is sent the bare token, as the site's working add-client route does
        Authorization: opts.bareToken ? token : `Bearer ${token}`,
      },
      ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 20000),
    });
  } catch {
    throw new GiftError("upstream", "The spa's system didn't answer in time.", 503);
  }
  const data = (await res.json().catch(() => ({}))) as Row;
  if (!res.ok) {
    const reason = String((data?.Error as Row | undefined)?.Message ?? (data?.Error as Row | undefined)?.Code ?? "");
    const e = new GiftError("refused", "The spa's system refused this request.", res.status >= 500 ? 503 : 409);
    e.refusedStatus = res.status;
    e.refusal = reason;
    throw e;
  }
  return data;
}

/** Every gift card sold online at this site (all pages) */
export async function giftCardRows(site: GiftSite): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let offset = 0; offset < 1000; offset += 200) {
    const r = await mb(site, "/sale/giftcards", {
      params: {
        "request.soldOnline": "true",
        "request.includeCustomLayouts": "false",
        "request.locationId": String(site.locationId),
        "request.limit": "200",
        "request.offset": String(offset),
      },
    });
    if (!Array.isArray(r.GiftCards)) throw new GiftError("catalog", "We couldn't load the gift cards.", 503);
    rows.push(...r.GiftCards);
    if (r.GiftCards.length < 200) break;
  }
  return rows;
}

export function purchaseGiftCard(site: GiftSite, payload: Row, charge: boolean) {
  return mb(site, "/sale/purchasegiftcard", { body: payload, timeoutMs: charge ? 45000 : 20000 });
}

export async function giftCardBalance(site: GiftSite, barcode: string): Promise<number> {
  const r = await mb(site, "/sale/giftcardbalance", { params: { barcodeId: barcode } });
  if (r.BarcodeId !== barcode || typeof r.RemainingBalance !== "number" || !Number.isFinite(r.RemainingBalance) || r.RemainingBalance < 0)
    throw new GiftError("balance", "The gift card balance needs review.", 503);
  return r.RemainingBalance;
}

export type BuyerProfile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  hasCard: boolean;
  lastFour: string | null;
  active: boolean;
};

export async function buyerProfile(site: GiftSite, clientId: string): Promise<BuyerProfile> {
  const r = await mb(site, "/client/clients", { params: { "request.clientIds": clientId, "request.limit": "1" } });
  const c = Array.isArray(r.Clients) ? (r.Clients[0] as Row | undefined) : undefined;
  if (!c || String(c.Id) !== clientId) throw new GiftError("session", "We couldn't find your account. Please verify your email again.", 403);
  const card = c.ClientCreditCard as Row | null | undefined;
  return {
    id: String(c.Id),
    firstName: String(c.FirstName ?? "").trim(),
    lastName: String(c.LastName ?? "").trim(),
    email: String(c.Email ?? "").trim().toLowerCase(),
    hasCard: Boolean(card?.LastFour),
    lastFour: card?.LastFour ? String(card.LastFour) : null,
    active: c.Active !== false,
  };
}

/**
 * The buyer's phone, read-only, for the spa to reach a buyer whose own email bounced
 * (delivery.ts checkReceiptBounced, 12/16/2026). Mobile first, then home, then work; "" if none.
 */
export async function buyerPhone(site: GiftSite, clientId: string): Promise<string> {
  const r = await mb(site, "/client/clients", { params: { "request.clientIds": clientId, "request.limit": "1" }, timeoutMs: 10000 });
  const c = Array.isArray(r.Clients) ? (r.Clients[0] as Row | undefined) : undefined;
  if (!c || String(c.Id) !== clientId) return "";
  for (const k of ["MobilePhone", "HomePhone", "WorkPhone"]) {
    const v = String(c[k] ?? "").trim();
    if (v.replace(/\D/g, "").length >= 7) return v;
  }
  return "";
}

/** A new guest's profile, with no card (the gift's card is charged once and never saved) */
export async function addBuyer(
  site: GiftSite,
  p: { firstName: string; lastName: string; email: string; mobilePhone: string },
): Promise<string> {
  const r = await mb(site, "/client/addclient", {
    bareToken: true,
    body: {
      FirstName: p.firstName,
      LastName: p.lastName,
      Email: p.email,
      MobilePhone: p.mobilePhone,
      SendAccountEmails: true,
      SendScheduleEmails: true,
      SendPromotionalEmails: false,
      Test: false,
    },
  });
  const c = r.Client as Row | undefined;
  // Mindbody can answer 200 with the names dropped (lib add-client-with-card, May 2026)
  if (!c?.Id || !String(c.FirstName ?? "").trim() || !String(c.LastName ?? "").trim())
    throw new GiftError("profile", `We couldn't save your details. Please try again, or email ${WEBSITE_SUPPORT} if it keeps happening.`, 409);
  return String(c.Id);
}

/**
 * An existing profile with no name on it (an account made at the desk or by an import with an email
 * only) gets the buyer's name, so the sale isn't recorded on a blank profile (the Spavia site's
 * 59623b8, Cinco Ranch 11/1/2026). Only a BLANK first or last name is written: a name already on
 * the profile is never changed, and nothing else on it is touched. The profile must still carry
 * `email`. Mindbody's updateclient can answer 500 after it wrote (Sway, update-client-notifications):
 * the write is never retried, the profile is read back once and the names it holds decide.
 * Returns the profile's names after the write.
 */
export async function fillBuyerName(
  site: GiftSite,
  clientId: string,
  email: string,
  name: { firstName: string; lastName: string },
): Promise<{ firstName: string; lastName: string; written: boolean }> {
  const before = await buyerProfile(site, clientId);
  if (before.email !== email.trim().toLowerCase()) throw new GiftError("session", "Please choose your account again.", 403);
  const set: Row = {};
  if (!before.firstName) set.FirstName = name.firstName.trim();
  if (!before.lastName) set.LastName = name.lastName.trim();
  if (!Object.keys(set).length) return { firstName: before.firstName, lastName: before.lastName, written: false };
  try {
    await mb(site, "/client/updateclient", { body: { Client: { Id: clientId, ...set }, CrossRegionalUpdate: false, Test: false } });
  } catch {
    // Read once below; never write again
  }
  const after = await buyerProfile(site, clientId).catch(() => null);
  if (!after || after.email !== before.email || (set.FirstName && after.firstName !== set.FirstName) || (set.LastName && after.lastName !== set.LastName))
    throw new GiftError("profile", `We couldn't save your name just now. Please try again, or email ${WEBSITE_SUPPORT} if it keeps happening.`, 409);
  return { firstName: after.firstName, lastName: after.lastName, written: true };
}

type Purchase = {
  Sale?: {
    Id?: unknown;
    SaleDateTime?: unknown;
    PurchasedItems?: { GiftCardBarcodeId?: unknown; TotalAmount?: unknown; Returned?: unknown }[];
  };
};

/**
 * The guest's sales from `since` (ms). Mindbody stamps sale times "Z" though some read as local
 * time; with `strict` off a sale counts if either reading is after `since`, so an uncertain one
 * never lifts a purchase lock. `strict` (matching a specific sale) reads them as UTC and closes
 * the window at `until`.
 */
export async function purchasesSince(site: GiftSite, clientId: string, since: number, strict = false, until = Infinity): Promise<Purchase[]> {
  const day = 86400000;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 19);
  const r = await mb(site, "/client/clientpurchases", {
    params: { "request.clientId": clientId, "request.startDate": iso(since - day), "request.endDate": iso(Date.now() + day) },
  });
  if (!Array.isArray(r.Purchases)) throw new GiftError("purchases", "Purchase history unavailable.", 503);
  const offset = (() => {
    const at = new Date(since);
    return (
      new Date(at.toLocaleString("en-US", { timeZone: site.timezone })).getTime() -
      new Date(at.toLocaleString("en-US", { timeZone: "UTC" })).getTime()
    );
  })();
  return (r.Purchases as Purchase[]).filter((p) => {
    const raw = p?.Sale?.SaleDateTime;
    const t = typeof raw === "string" ? Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(raw) ? raw : `${raw}Z`) : NaN;
    return strict ? Number.isFinite(t) && t >= since && t <= until : !Number.isFinite(t) || t >= since || t - offset >= since;
  });
}

/** The one gift card sale for this guest at this amount in the window, or null (none, or more than one) */
export async function giftSaleSince(site: GiftSite, clientId: string, since: number, until: number, amount: number, value: number) {
  const cards = (await purchasesSince(site, clientId, since, true, until)).flatMap((p) =>
    (Array.isArray(p.Sale?.PurchasedItems) ? p.Sale!.PurchasedItems! : [])
      .filter((i) => typeof i?.GiftCardBarcodeId === "string" && i.GiftCardBarcodeId.trim() && !i.Returned && i.TotalAmount === amount)
      .map((i) => ({ saleId: p.Sale!.Id, barcode: String(i.GiftCardBarcodeId).trim() })),
  );
  if (cards.length !== 1 || !Number.isSafeInteger(cards[0].saleId) || (cards[0].saleId as number) <= 0) return null;
  // A new card's balance is its value; one already spent, or of another value, isn't this purchase
  const balance = await giftCardBalance(site, cards[0].barcode);
  if (balance !== value) return null;
  return { saleId: cards[0].saleId as number, barcode: cards[0].barcode, value: balance, amount };
}

// ---------------------------------------------------------------- the card's own number (12/15/2026)
/**
 * A staff read kept as Mindbody's own text, for the one answer whose number formatting carries
 * meaning (the Spavia site's staffText, 940969e). Reads only; never retried here.
 */
async function mbText(site: GiftSite, path: string, params: Record<string, string>): Promise<string> {
  const token = await getMindbodyStaffToken(site.siteId);
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Accept: "application/json", "Api-Key": process.env.MINDBODY_API_KEY!, SiteId: site.siteId, Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const body = await res.text();
  if (!res.ok) throw new GiftError("upstream", "The spa's system didn't answer as expected.", 503);
  return body;
}

/**
 * Whether this location's Mindbody has a card under the number (the Spavia site's giftCardExists,
 * 940969e, 12/2/2026). Its balance lookup answers $0 for a number it doesn't have, but writes it 0.0,
 * where a real card at $0 reads 0.00: checked there against Mindbody's own lookup ("not found or is
 * not activated" vs "Balance: $0.00"), and the 0.0 for an unknown number read at all four Sway sites
 * on 12/15/2026. Undefined when the answer reads neither way. Read-only.
 */
export async function giftCardExists(site: GiftSite, barcode: string): Promise<boolean | undefined> {
  const body = await mbText(site, "/sale/giftcardbalance", { barcodeId: barcode });
  let r: { BarcodeId?: unknown };
  try {
    r = JSON.parse(body);
  } catch {
    return undefined;
  }
  const amount = body.match(/"RemainingBalance"\s*:\s*(\d+(?:\.\d+)?)/)?.[1];
  if (!r || r.BarcodeId !== barcode || !amount) return undefined;
  if (amount === "0.0") return false;
  return /^\d+\.\d\d$/.test(amount) ? true : undefined;
}

/** On unless GIFT_CARD_NUMBERING=mindbody in Vercel: then Mindbody numbers every card, as before 12/15/2026 */
export const cardNumberingOn = () => process.env.GIFT_CARD_NUMBERING !== "mindbody";

/**
 * The new card's number (the Spavia site's newBarcode, 940969e). A card Mindbody numbers itself is
 * now and then saved with no number at all, so the guest's card can't be found at the desk: 21 of
 * ~2,800 website cards at the Spavia spas (10/18 to 12/2), none of ~7,000 numbered at the desk. So
 * the website numbers it: 12 random digits no card at this location has, checked first, since
 * Mindbody reloads an existing card given its number. Undefined (Mindbody numbers it, as before)
 * when the lookup can't tell, after three numbers in use, or with the switch off. Never throws.
 */
export async function newBarcode(site: GiftSite): Promise<string | undefined> {
  if (!cardNumberingOn()) return undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    const barcode = String(randomInt(100_000_000_000, 1_000_000_000_000));
    const exists = await giftCardExists(site, barcode).catch(() => undefined);
    if (exists === false) return barcode;
    if (exists === undefined) return undefined;
  }
  return undefined;
}

// ---------------------------------------------------------------- a note on the buyer's profile (12/15/2026)
const noteTypes = new Map<string, { id: number; at: number }>();

/**
 * The contact log type a gift note is filed under at this site, or undefined when it has none that
 * fits. Mindbody requires a type and has none for gifts. The Spavia spas use "Recommendations"
 * (spelled "Reccomendations" at one site: f9613c2, 56 notes silently never written) or "Guest
 * Requests". Sway's four gift sites have neither: each has Orientation, Billing, Upsell, Notes,
 * SalesFollowupTask and LeadNote (read 12/15/2026), so here it is "Notes". Never Billing, Upsell or
 * the sales and lead types, which feed the desk's follow-up lists. Read-only.
 */
export async function contactLogType(site: GiftSite): Promise<number | undefined> {
  const known = noteTypes.get(site.siteId);
  if (known && Date.now() - known.at < 3600000) return known.id;
  const r = await mb(site, "/client/contactlogtypes", { params: { limit: "50" } });
  const all = (Array.isArray(r.ContactLogTypes) ? r.ContactLogTypes : []) as { Id?: unknown; Name?: unknown }[];
  const named = (re: RegExp) => all.find((t) => re.test(String(t?.Name ?? "").trim()) && Number.isSafeInteger(t?.Id) && (t.Id as number) > 0);
  const id = (named(/rec+om+endation/i) || named(/guest request/i) || named(/^notes?$/i))?.Id as number | undefined;
  if (id) noteTypes.set(site.siteId, { id, at: Date.now() });
  return id;
}

/**
 * A dated entry on the buyer's Contact Logs tab (the Spavia site's logOnBuyer, 9339e8b). The text is
 * HTML (5a5ac81). GiftError "contact_log" when the site has no type to file it under: nothing is
 * written. Not retried here (buyerNote.ts decides).
 */
export async function logOnBuyer(site: GiftSite, clientId: string, text: string): Promise<number> {
  const typeId = await contactLogType(site);
  if (!typeId) throw new GiftError("contact_log", "No contact log type for gift notes.", 409);
  await mb(site, "/client/addcontactlog", {
    body: { ClientId: clientId, ContactMethod: "Email", ContactName: "Sway website", Text: text, Types: [{ Id: typeId, SubTypes: [] }], Test: false },
  });
  return typeId;
}
