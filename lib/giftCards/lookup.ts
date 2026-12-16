/**
 * "Find a website gift card order" for staff (12/15/2026; the Spavia site's ops search, 668a32d and
 * db5219a "did my gift go out?"). Behind the ops key only: /api/ops/gifts/ and the Gift cards panel
 * on /ops/. READ-ONLY: it changes nothing in the store, at the mail service, in Mindbody or in the
 * bonus database.
 *
 * Finds orders by buyer or recipient name or email, location, day, order reference (GIFT-xxxxxxxx or
 * the first 8 of the order) or Mindbody sale number, and says for each what was sent, to whom, when,
 * and what the mail service reports for it now (read live for the first few results). The mail
 * service keeps about 30 days of history: an older email reads "status no longer available" with
 * the last status the site saw, never an error.
 *
 * The answer holds names, addresses, the gift's private link and the bonus code: staff only, never
 * logged, never cached.
 */
import { giftScan, type GiftStore } from "./store";
import type { PurchaseRecord } from "./checkout";
import { giftCheckoutPath, giftSite, giftSites, publicOrigin } from "./sites";
import { bonusCodeForCard } from "./bonus";
import { COPY_LIMIT, opsLogFor, type OpsLogEntry } from "./corrections";
import { buyerAddress, type Delivery } from "./delivery";
import { buyerNoteFor, type BuyerNoteView } from "./buyerNote";

export type MailView = {
  /** "delivered", "bounced", "scheduled", "sent", … as the mail service names it; "" when never sent */
  status: string;
  /** Read from the mail service just now (false: the last status the site saw) */
  live: boolean;
  /** Plain words when there is something to say: not sent yet, status no longer available… */
  note?: string;
  to?: string;
  /** When the site handed it to the mail service */
  handedOver?: string;
  /** When it goes (or went) out: an ISO time for a scheduled email, else "at purchase" */
  sendAt?: string;
};

export type GiftOrderView = {
  /** The full order id (what the actions take) and its GIFT- reference */
  order: string;
  ref: string;
  state: string;
  location: { slug: string; name: string };
  /** Charged, and the card's value */
  amount: number;
  value: number;
  /** When it was bought (ISO), and that day in the location's own time zone */
  date: string;
  day: string;
  saleId?: number;
  look: "one" | "steps";
  /** `email`: where the site writes to the buyer now. `emailAtPurchase`: only when staff corrected it. */
  buyer: { name: string; email: string; emailAtPurchase?: string };
  /** The buyer's own receipt bounced: nothing the site sends the buyer reaches them. A person must. */
  buyerUnreachable: boolean;
  /** The card in Mindbody: who numbered it, and the look-up made 10 minutes after the sale */
  card: { numberedBy: "website" | "mindbody"; check: "ok" | "missing" | "queued" | "none"; checkedAt?: string; balance?: number };
  /** The note on the buyer's Mindbody profile (lib/giftCards/buyerNote.ts) */
  buyerNote: BuyerNoteView;
  recipient: { name: string; email: string };
  delivery: { mode: "now" | "scheduled"; date: string; scheduledAt?: string };
  giftEmail: MailView;
  receiptEmail: MailView;
  bonus?: { who: "recipient" | "self"; name: string; email: string; date: string; code?: string; mail: MailView };
  /** The buyer's own "send it to a different email" uses, and staff copies, with their limits */
  counts: { buyerResends: number; giftCopies: number; bonusCopies: number; copyLimit: number };
  /** Everything staff sent or corrected from here, oldest first */
  sends: { at: string; kind: OpsLogEntry["kind"]; to?: string; toHash: string; mail?: MailView }[];
  /** The gift's private page, for staff to give the buyer to forward. Treat like the card itself. */
  giftUrl?: string;
  /** Which buttons make sense right now */
  can: { copyGift: boolean; copyBonus: boolean; fixGift: boolean; fixBonus: boolean; fixBuyer: boolean };
};

export type GiftLookupQuery = { q?: string; loc?: string; day?: string; order?: string; sale?: string; live?: boolean; limit?: number };

const BOUNCED = ["bounced", "failed", "suppressed"];
const LIVE_ORDERS = 10;

/** GIFT-1A2B3C4D, 1a2b3c4d or a longer piece of the order id → the lowercase start of the id, or "" */
export function orderPrefix(raw: unknown): string {
  const s = String(raw ?? "")
    .trim()
    .replace(/^gift-/i, "")
    .toLowerCase();
  return /^[a-f0-9-]{8,36}$/.test(s) ? s : "";
}

async function purchases(start: string) {
  return (await giftScan<PurchaseRecord>(`purchase:${start}`))
    .map(({ key, value }) => ({ order: key.slice("purchase:".length), record: value }))
    .filter((x) => !x.order.includes(":") && x.record && typeof x.record === "object" && x.record.result && x.record.gift);
}

/** Every website gift order on record, for the buyer-note backfill (read-only) */
export const allGiftPurchases = () => purchases("");

/** The one order a reference or id stands for: null when none, or more than one, match */
export async function resolveOrder(raw: unknown): Promise<{ order: string; record: PurchaseRecord } | null> {
  const prefix = orderPrefix(raw);
  if (!prefix) return null;
  const found = await purchases(prefix);
  return found.length === 1 ? found[0] : null;
}

/** What the mail service says about one email now. Never sends, never writes. */
async function mailView(d: Delivery | null, live: boolean): Promise<MailView> {
  if (!d) return { status: "", live: false, note: "not sent" };
  const to = String((d.payload?.to as string[] | undefined)?.[0] || "") || undefined;
  const sendAt = typeof d.payload?.scheduled_at === "string" ? d.payload.scheduled_at : "at purchase";
  const base = { to, sendAt, handedOver: d.firstAttempt ? new Date(d.firstAttempt).toISOString() : undefined };
  if (!d.id) return { ...base, status: "", live: false, note: d.state === "needs_help" ? "did not send: gave up after 23 hours" : "not sent yet: the site retries it every 5 minutes" };
  const known = d.lastEvent || "";
  if (!live || !process.env.RESEND_API_KEY) return { ...base, status: known || "sent", live: false };
  try {
    const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(d.id)}`, {
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const event = String(((await res.json()) as { last_event?: unknown }).last_event || "");
      return { ...base, status: event || known || "sent", live: Boolean(event) };
    }
    // The mail service keeps about 30 days: an older email is simply no longer there
    if (res.status === 404 || res.status === 410)
      return { ...base, status: known || "sent", live: false, note: `status no longer available at the mail service (it keeps about 30 days)${known ? `; last seen: ${known}` : ""}` };
    return { ...base, status: known || "sent", live: false, note: "the mail service didn't answer just now; this is the last status the site saw" };
  } catch {
    return { ...base, status: known || "sent", live: false, note: "the mail service didn't answer just now; this is the last status the site saw" };
  }
}

async function view(store: GiftStore, order: string, r: PurchaseRecord, live: boolean): Promise<GiftOrderView> {
  const q = r.gift;
  const site = giftSite(q.slug);
  const bonus = q.giftBonus;
  const [gift, receipt, bonusMail, buyerResends, giftCopies, bonusCopies, log, code, cardCheck, buyerNote] = await Promise.all([
    store.get<Delivery>(`delivery:${order}`),
    store.get<Delivery>(`receipt:${order}`),
    bonus ? store.get<Delivery>(`bonusmail:${order}`) : null,
    store.get<number>(`resend-count:${order}`),
    store.get<number>(`copy-count:${order}:gift`),
    store.get<number>(`copy-count:${order}:bonus`),
    opsLogFor(store, order).catch(() => [] as OpsLogEntry[]),
    bonus && site && r.receipt ? bonusCodeForCard(store, site, r.receipt.barcode).catch(() => undefined) : undefined,
    store.get<{ checkedAt?: number; outcome?: "ok" | "missing"; balance?: number }>(`card-check:${order}`).catch(() => null),
    buyerNoteFor(store, order).catch((): BuyerNoteView => ({ state: "none" })),
  ]);
  const [giftEmail, receiptEmail, bonusEmail] = await Promise.all([mailView(gift, live), mailView(receipt, live), bonus ? mailView(bonusMail, live) : null]);
  const sends = await Promise.all(
    log.map(async (e) => {
      const d = e.key ? await store.get<Delivery>(e.key) : null;
      const mail = d ? await mailView(d, live) : undefined;
      return { at: new Date(e.at).toISOString(), kind: e.kind, toHash: e.toHash, ...(mail?.to ? { to: mail.to } : {}), ...(mail ? { mail } : {}) };
    }),
  );
  const purchased = r.result.state === "purchased" && Boolean(r.receipt);
  // Still waiting to go out (with the 15 minutes a correction needs), or bounced
  const waiting = (d: Delivery | null, m: MailView | null) => Boolean(d?.id && typeof d.payload?.scheduled_at === "string" && Date.parse(d.payload.scheduled_at) > Date.now() + 15 * 60000 && m?.status !== "canceled");
  const fixable = (d: Delivery | null, m: MailView | null) => Boolean(d?.id) && (waiting(d, m) || BOUNCED.includes(m?.status || "") || m?.status === "canceled");
  const out = (d: Delivery | null, m: MailView | null) =>
    Boolean(d?.id) && !BOUNCED.includes(m?.status || "") && m?.status !== "canceled" && !(typeof d?.payload?.scheduled_at === "string" && Date.parse(d.payload.scheduled_at) > Date.now());
  return {
    order,
    ref: r.result.reference,
    state: r.result.state,
    location: { slug: q.slug, name: site?.name ?? q.slug },
    amount: r.receipt?.amount ?? q.amount,
    value: r.receipt?.value ?? q.value,
    date: new Date(r.startedAt).toISOString(),
    day: new Intl.DateTimeFormat("en-CA", { timeZone: site?.timezone ?? "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(r.startedAt)),
    ...(r.receipt ? { saleId: r.receipt.saleId } : {}),
    look: r.look === "one" ? "one" : "steps",
    buyer: { name: q.sender, email: buyerAddress(r), ...(r.buyerEmail && buyerAddress(r) !== r.email.trim().toLowerCase() ? { emailAtPurchase: r.email } : {}) },
    buyerUnreachable: purchased && BOUNCED.includes(receiptEmail.status),
    card: {
      numberedBy: r.sentBarcode && r.receipt?.barcode === r.sentBarcode ? "website" : "mindbody",
      check: cardCheck?.outcome ?? (cardCheck ? "queued" : "none"),
      ...(cardCheck?.checkedAt ? { checkedAt: new Date(cardCheck.checkedAt).toISOString() } : {}),
      ...(typeof cardCheck?.balance === "number" ? { balance: cardCheck.balance } : {}),
    },
    buyerNote,
    recipient: { name: q.recipient, email: q.recipientEmail },
    delivery: { mode: q.scheduledAt ? "scheduled" : "now", date: q.deliveryDate, ...(q.scheduledAt ? { scheduledAt: q.scheduledAt } : {}) },
    giftEmail,
    receiptEmail,
    ...(bonus && bonusEmail ? { bonus: { who: bonus.who, name: bonus.name, email: bonus.email, date: bonus.date, ...(code ? { code } : {}), mail: bonusEmail } } : {}),
    counts: { buyerResends: buyerResends || 0, giftCopies: giftCopies || 0, bonusCopies: bonusCopies || 0, copyLimit: COPY_LIMIT },
    sends,
    ...(purchased && site ? { giftUrl: `${publicOrigin()}${giftCheckoutPath(site.slug)}#gift=${r.token}` } : {}),
    can: {
      copyGift: purchased && out(gift, giftEmail) && (giftCopies || 0) < COPY_LIMIT,
      copyBonus: purchased && Boolean(bonus) && out(bonusMail, bonusEmail) && (bonusCopies || 0) < COPY_LIMIT,
      fixGift: purchased && fixable(gift, giftEmail),
      fixBonus: purchased && Boolean(bonus) && fixable(bonusMail, bonusEmail),
      fixBuyer: purchased && Boolean(receipt?.id) && BOUNCED.includes(receiptEmail.status),
    },
  };
}

/**
 * Website gift orders matching the search, newest first. With nothing to search for: the newest
 * orders. `q` is words that must all appear among the buyer's and recipient's names and addresses,
 * the bonus's, the reference and the sale number.
 */
export async function findGiftOrders(store: GiftStore, query: GiftLookupQuery): Promise<{ orders: GiftOrderView[]; matched: number; shown: number }> {
  const limit = Math.min(Math.max(1, query.limit || 25), 50);
  const words = (query.q || "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  const prefix = query.order ? orderPrefix(query.order) : "";
  if (query.order && !prefix) return { orders: [], matched: 0, shown: 0 };
  const sale = (query.sale || "").replace(/^#/, "").trim();
  let found: { order: string; record: PurchaseRecord }[];
  if (sale && /^\d{1,12}$/.test(sale)) {
    // sale-claim:<siteId>:<saleId> → the order (written when the sale is confirmed or recovered)
    const orders = (await Promise.all(giftSites().map((s) => store.get<string>(`sale-claim:${s.siteId}:${sale}`)))).filter((o): o is string => typeof o === "string" && !!o);
    found = [];
    for (const order of [...new Set(orders)]) {
      const record = await store.get<PurchaseRecord>(`purchase:${order}`);
      if (record) found.push({ order, record });
    }
    // An order whose claim is missing is still found by its receipt
    if (!found.length) found = (await purchases("")).filter((x) => String(x.record.receipt?.saleId ?? x.record.result.saleId ?? "") === sale);
  } else if (sale) return { orders: [], matched: 0, shown: 0 };
  else found = await purchases(prefix);
  const dayOf = (r: PurchaseRecord) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: giftSite(r.gift.slug)?.timezone ?? "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(r.startedAt));
  const matches = found
    .filter(({ order, record: r }) => {
      if (query.loc && r.gift.slug !== query.loc) return false;
      if (query.day && dayOf(r) !== query.day) return false;
      if (!words.length) return true;
      const q = r.gift;
      const hay = [q.sender, r.email, r.buyerEmail, q.recipient, q.recipientEmail, q.giftBonus?.name, q.giftBonus?.email, r.result.reference, order.slice(0, 8), r.receipt?.saleId, r.result.saleId]
        .filter((x) => x !== undefined && x !== null)
        .join(" \n ")
        .toLowerCase();
      return words.every((w) => hay.includes(w.replace(/^#/, "")));
    })
    .sort((a, b) => b.record.startedAt - a.record.startedAt);
  const page = matches.slice(0, limit);
  const live = query.live !== false;
  // Mail-service reads only for the first few orders: a broad search stays fast
  const orders = await Promise.all(page.map((x, i) => view(store, x.order, x.record, live && i < LIVE_ORDERS)));
  return { orders, matched: matches.length, shown: orders.length };
}
