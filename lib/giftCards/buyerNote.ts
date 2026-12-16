/**
 * Who a website gift went to, noted on the buyer's Mindbody profile (Contact Logs), with a link that
 * opens the gift card (12/15/2026, John: "add those as well"; the Spavia site's logOnBuyer, 9339e8b,
 * 51a5375, 5a5ac81, f9613c2 and the 4bd1350 backfill).
 *
 * Why: website gifts don't send Mindbody the recipient (it would email them a second time), so the
 * desk had no way to look up who a gift went to (Cinco Ranch, 11/1), and could not pull up the
 * graphic the way Mindbody's own store allowed (Blue Oaks, 12/8). The desk finds the guest in
 * Mindbody, not in the location's inbox.
 *
 * THE RULES (don't remove)
 *  - Only after the sale is confirmed, and never in the guest's request: fulfillGift only puts the
 *    order on the "buyer-notes" list (two small store writes). The reconcile job, every 5 minutes,
 *    writes the note. A note that fails never fails or delays a purchase or an email.
 *  - Once per order: `buyer-note:<order>` is saved when Mindbody takes the note and nothing is written
 *    for that order again; a 2-minute lock keeps two runs from writing at once. (If Mindbody takes
 *    the note and its answer is lost on the way back, the retry can leave a second copy of the same
 *    note. Mindbody has no way to ask "did you get it"; a duplicate note harms nobody.)
 *  - Retried at most 6 times, 10 minutes apart, then one alert and it stops (the lookup shows why).
 *  - A site with no contact log type that fits (mindbody.ts contactLogType) gets no note: nothing is
 *    written there, the lookup says so, and one alert a week names the site.
 *  - GIFT_BUYER_NOTE=off in Vercel stops all of it (nothing is queued or written).
 *  - The note holds what the desk already sees on the sale note in its inbox: names, addresses and
 *    the gift link. It goes to Mindbody only. Never to logs, alert subjects or analytics.
 */
import type { GiftStore } from "./store";
import { GiftError } from "./store";
import { RECORD_TTL, type PurchaseRecord } from "./checkout";
import { giftCheckoutPath, giftSite, publicOrigin, type GiftSite } from "./sites";
import { giftDeliveryLabel } from "./schedule";
import { esc, money } from "./emails";
import { contactLogType, logOnBuyer } from "./mindbody";
import { alert } from "./alerts";

const LIST = "buyer-notes";
const MAX_TRIES = 6;
const RETRY_AFTER = 10 * 60000;

export const buyerNoteOn = () => process.env.GIFT_BUYER_NOTE !== "off";

type Written = { at: number; typeId: number };
type Attempt = { queuedAt: number; tries: number; last?: number; reason?: string; stopped?: "failed" | "no-type" };

export type BuyerNoteView = {
  /** written: on the profile. queued: the job writes it within minutes. retrying: failed, tries again.
   *  failed: gave up after 6 tries. no-type: the site has no contact log type for it. none: never
   *  queued (bought before 12/15/2026, or the switch was off): the backfill adds it. */
  state: "written" | "queued" | "retrying" | "failed" | "no-type" | "none";
  at?: string;
  tries?: number;
  reason?: string;
};

/** Contact Logs notes are HTML: one click opens the gift card in a new tab (the Spavia site's 5a5ac81) */
const giftLinkHtml = (link: string) => `<a href="${esc(link)}" target="_blank">View, download or print the gift card</a>`;

/** The note itself: everything but the link is escaped */
export function buyerNoteText(r: PurchaseRecord & { receipt: NonNullable<PurchaseRecord["receipt"]> }, site: GiftSite): string {
  const q = r.gift;
  const bonus = q.giftBonus;
  const link = `${publicOrigin()}${giftCheckoutPath(site.slug)}#gift=${r.token}`;
  const bought = new Date(r.startedAt).toLocaleDateString("en-US", { timeZone: site.timezone });
  const when = q.scheduledAt ? `scheduled for ${giftDeliveryLabel(q.deliveryDate, true, site.zone)}` : "sent right away";
  const bonusWhen = bonus?.scheduledAt ? `on ${giftDeliveryLabel(bonus.date, true, site.zone)}` : "right away";
  return `${esc(
    `Online gift card ${bought}: ${money(r.receipt.value)} to ${q.recipient} (${q.recipientEmail}), from ${q.sender}, ${when}. Mindbody sale ${r.receipt.saleId}. The website sent this gift email, not Mindbody.${
      bonus ? ` Holiday bonus to ${bonus.name} (${bonus.email}), ${bonusWhen}.` : ""
    }`,
  )} ${giftLinkHtml(link)}`;
}

/** Puts a confirmed order on the list the reconcile job writes notes from. Once per order. */
export async function queueBuyerNote(store: GiftStore, order: string): Promise<boolean> {
  if (!buyerNoteOn()) return false;
  if (!(await store.put(`buyer-note-try:${order}`, { queuedAt: Date.now(), tries: 0 } satisfies Attempt, RECORD_TTL, true))) return false;
  await store.sadd(LIST, order);
  return true;
}

export type BuyerNoteOutcome = "written" | "already" | "not-purchased" | "no-type" | "failed" | "retry" | "wait" | "off";

/**
 * Writes the note for one order, if it is due. "retry" and "wait" stay on the list; everything else
 * leaves it. Never throws.
 */
export async function writeBuyerNote(store: GiftStore, order: string, now = Date.now()): Promise<BuyerNoteOutcome> {
  if (!buyerNoteOn()) return "off";
  try {
    if (await store.get<Written>(`buyer-note:${order}`)) return "already";
    const r = await store.get<PurchaseRecord>(`purchase:${order}`);
    const site = r && giftSite(r.gift.slug);
    if (!r?.receipt || r.result.state !== "purchased" || !r.clientId || !site) return "not-purchased";
    const attempt = (await store.get<Attempt>(`buyer-note-try:${order}`)) ?? { queuedAt: now, tries: 0 };
    if (attempt.last && now - attempt.last < RETRY_AFTER) return "wait";
    const lock = `buyer-note:${order}:lock`;
    if (!(await store.put(lock, 1, 120, true))) return "wait";
    try {
      // Read first, so a site without a type is never sent a write at all
      if (!(await contactLogType(site))) {
        await store.put(`buyer-note-try:${order}`, { ...attempt, last: now, reason: "this location's Mindbody has no contact log type for gift notes", stopped: "no-type" } satisfies Attempt, RECORD_TTL);
        // One alert a week per site, not one per sale
        if (await store.put(`buyer-note-no-type:${site.slug}`, 1, 7 * 86400, true).catch(() => false))
          await alert(store, `gift-note-type:${site.slug}`, `Gift cards: no note can be written on buyers' Mindbody profiles (${site.name})`, [
            `${site.name}'s Mindbody has no contact log type the website can file a gift note under (it looks for "Notes", "Recommendations" or "Guest Requests"), so website gifts there get no note on the buyer's profile. Gifts, emails and the sale itself are not affected.`,
            `Fix: add a contact log type named "Notes" in that Mindbody (Settings, Contact Logs), then run the backfill: node scripts/ops.mjs --gift-notes (it lists what it would add; --run adds them).`,
          ]);
        return "no-type";
      }
      const typeId = await logOnBuyer(site, r.clientId, buyerNoteText({ ...r, receipt: r.receipt }, site));
      await store.put(`buyer-note:${order}`, { at: Date.now(), typeId } satisfies Written, RECORD_TTL);
      return "written";
    } catch (e) {
      // Only what kind of failure, never Mindbody's own text (it can quote the note)
      const reason = e instanceof GiftError ? (e.refusedStatus ? `Mindbody refused the note (${e.refusedStatus})` : e.code === "contact_log" ? "no contact log type" : "Mindbody did not answer") : "the note could not be sent";
      const tries = attempt.tries + 1;
      const stopped = tries >= MAX_TRIES;
      await store.put(`buyer-note-try:${order}`, { ...attempt, tries, last: now, reason, ...(stopped ? { stopped: "failed" as const } : {}) } satisfies Attempt, RECORD_TTL).catch(() => false);
      if (!stopped) return "retry";
      await alert(store, `gift-note:${order}`, `Gift card: the note on the buyer's Mindbody profile couldn't be written (${site.name})`, [
        `Order ${r.result.reference}, Mindbody sale #${r.receipt.saleId}: the website tried ${MAX_TRIES} times to add its note (who the gift went to, and the gift card link) to the buyer's Contact Logs and stopped. Last reason: ${reason}.`,
        "The gift card, its emails and the sale are fine. The desk can still open the gift from the sale note in the location's inbox, or from Gift cards on /ops/. If Mindbody refused it, check that the website's staff login at this location may add contact logs, then run: node scripts/ops.mjs --gift-notes --run",
      ]);
      return "failed";
    } finally {
      await store.remove(lock).catch(() => undefined);
    }
  } catch {
    return "wait";
  }
}

/** The reconcile job's pass: the notes that are due, a few per run so the job stays inside its time limit */
export async function runBuyerNotes(store: GiftStore, limit = 20): Promise<{ order: string; outcome: BuyerNoteOutcome }[]> {
  if (!buyerNoteOn()) return [];
  const out: { order: string; outcome: BuyerNoteOutcome }[] = [];
  for (const order of await store.smembers(LIST)) {
    if (out.filter((x) => x.outcome !== "wait").length >= limit) break;
    const outcome = await writeBuyerNote(store, order);
    if (outcome !== "retry" && outcome !== "wait") await store.srem(LIST, order).catch(() => undefined);
    out.push({ order, outcome });
  }
  return out;
}

/** For the staff lookup. Read-only. */
export async function buyerNoteFor(store: GiftStore, order: string): Promise<BuyerNoteView> {
  const [written, attempt] = await Promise.all([store.get<Written>(`buyer-note:${order}`), store.get<Attempt>(`buyer-note-try:${order}`)]);
  if (written) return { state: "written", at: new Date(written.at).toISOString() };
  if (!attempt) return { state: "none" };
  const base = { tries: attempt.tries, ...(attempt.reason ? { reason: attempt.reason } : {}), ...(attempt.last ? { at: new Date(attempt.last).toISOString() } : {}) };
  if (attempt.stopped) return { state: attempt.stopped, ...base };
  return { state: attempt.tries ? "retrying" : "queued", ...base };
}

/**
 * The backfill for orders bought before the note existed, or whose note stopped (the Spavia site's
 * 4bd1350). DRY RUN unless `run` is true: it only counts, and lists order references. A real run
 * writes nothing itself: it puts each order on the same list, and the reconcile job writes the notes
 * a few per run, under the same once-per-order rule.
 */
export async function backfillBuyerNotes(
  store: GiftStore,
  orders: { order: string; record: PurchaseRecord }[],
  run = false,
): Promise<{ dryRun: boolean; purchased: number; alreadyWritten: number; waiting: number; toAdd: string[]; queued: number; bySite: Record<string, number>; off?: boolean }> {
  const toAdd: string[] = [];
  const bySite: Record<string, number> = {};
  let purchased = 0;
  let alreadyWritten = 0;
  let waiting = 0;
  let queued = 0;
  for (const { order, record: r } of orders) {
    if (!r?.receipt || r.result?.state !== "purchased") continue;
    purchased++;
    const note = await buyerNoteFor(store, order);
    if (note.state === "written") alreadyWritten++;
    else if (note.state === "queued" || note.state === "retrying") waiting++;
    else {
      toAdd.push(r.result.reference);
      bySite[r.gift.slug] = (bySite[r.gift.slug] || 0) + 1;
      if (run && buyerNoteOn()) {
        // A note that stopped starts over with a fresh count
        await store.put(`buyer-note-try:${order}`, { queuedAt: Date.now(), tries: 0 } satisfies Attempt, RECORD_TTL);
        await store.sadd(LIST, order);
        queued++;
      }
    }
  }
  return { dryRun: !run, purchased, alreadyWritten, waiting, toAdd, queued, bySite, ...(buyerNoteOn() ? {} : { off: true }) };
}
