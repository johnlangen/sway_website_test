import { NextResponse, type NextRequest } from "next/server";
import { OPS_COOKIE, opsKeyMatches } from "@/lib/ops/report";
import { giftStore } from "@/lib/giftCards/store";
import { giftSite } from "@/lib/giftCards/sites";
import { alert, clearUncertain, uncertainGifts } from "@/lib/giftCards/alerts";
import { recoverGift, releaseOrder, type PurchaseRecord } from "@/lib/giftCards/checkout";
import { giftSaleSince, purchasesSince } from "@/lib/giftCards/mindbody";
import { cardsToCheck, checkGiftCard, checkReceiptBounced, confirmGiftDelivered, dropCardToCheck, dropGiftToConfirm, dropReceiptToCheck, fulfillGift, giftsToConfirm, receiptsToCheck } from "@/lib/giftCards/delivery";
import { runBuyerNotes } from "@/lib/giftCards/buyerNote";
import { countSale, liveSiteRequest } from "@/lib/giftCards/count";
import { recordServerError } from "@/lib/ops/record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * GET /api/gift-cards/reconcile/  (Vercel cron every 5 minutes, vercel.json; or by hand with the
 * /ops/ key: ?key=… or the ops cookie)
 *
 * Settles gift purchases Mindbody left uncertain, without waiting for the guest (the Spavia site's
 * /api/ops/reconcile/, 10/19-20). For each order on the settle list (lib/giftCards/alerts.ts):
 *   found in Mindbody → completed: the gift and receipt go out, the sale is counted, an email says so;
 *   no sale at all for the guest after 3 minutes → nothing was charged: the order is released (the
 *     guest's status check says they can buy again);
 *   neither after 2 hours → one alert to check Mindbody, and it leaves the list.
 * Then it retries any purchased gift whose email hasn't gone out, and checks every gift email once
 * it was due: a bounce tells the buyer and alerts the team, a gift sent on a later date gets the
 * buyer their "it was delivered" note, and anything unconfirmed after 2 days alerts.
 *
 * Since 12/15/2026 (from the Spavia site; none of it touches how a payment is settled):
 *   - the buyer's own receipt is checked in the same pass: a bounce means the buyer can't be reached
 *     by email at all, and alerts the team once (checkReceiptBounced). Since 12/16 (Spavia 2181155) an
 *     obvious typo (gmail.con) is fixed instead: the same receipt goes once to the corrected address;
 *   - each new card is looked up in Mindbody 10 minutes after the sale, read-only, and a charged card
 *     Mindbody doesn't have alerts the team once (checkGiftCard; Spavia 7b9bb8d, 940969e);
 *   - the note on the buyer's Mindbody profile is written here, never in the guest's request
 *     (lib/giftCards/buyerNote.ts; Spavia 9339e8b).
 */
const CONFIRM_GIVE_UP = 2 * 86400000;
const GIVE_UP = 2 * 3600000;
const RELEASE_AFTER = 3 * 60000;

async function authorized(req: NextRequest) {
  const cron = process.env.CRON_SECRET;
  if (cron && req.headers.get("authorization") === `Bearer ${cron}`) return true;
  if (opsKeyMatches(req.nextUrl.searchParams.get("key") || req.cookies.get(OPS_COOKIE)?.value)) return true;
  // Without CRON_SECRET in Vercel, the cron is recognized by its user agent. That can be faked, but
  // the job only settles existing orders, so a fake call can at most run it once a minute.
  return !cron && /^vercel-cron\//.test(req.headers.get("user-agent") || "") && giftStore().put("reconcile-lock", 1, 60, true);
}

export async function GET(req: NextRequest) {
  if (!(await authorized(req))) return NextResponse.json({ error: "not found" }, { status: 404 });
  const store = giftStore();
  const results: Record<string, unknown>[] = [];

  for (const { raw, item } of await uncertainGifts(store)) {
    const site = giftSite(item.slug);
    const ref = item.id.slice(0, 8).toUpperCase();
    let outcome = "open";
    try {
      const record = await store.get<PurchaseRecord>(`purchase:${item.id}`);
      if (!record || !site) outcome = "gone";
      else {
        const result = record.result.state === "purchased" ? record.result : await recoverGift(store, site, item.id);
        if (result?.state === "purchased") {
          await countSale(liveSiteRequest(), store, item.id);
          await fulfillGift(store, item.id);
          outcome = "found";
        } else if (
          Date.now() - record.startedAt >= RELEASE_AFTER &&
          (await purchasesSince(site, record.clientId, record.startedAt - 30 * 60000)).length === 0 &&
          (await releaseOrder(store, item.id, record))
        ) {
          outcome = "released";
        }
      }
    } catch (e) {
      outcome = `error: ${e instanceof Error ? e.message : "unknown"}`;
      await recordServerError("gift", item.slug, "reconcile", outcome);
    }
    const age = Date.now() - item.at;
    if (outcome === "found" || outcome === "released") {
      await clearUncertain(store, item);
      await store.srem("uncertain", raw);
      await alert(store, `settled:${ref}`, `Gift card at ${site?.name ?? item.slug}: settled, nothing to do`, [
        outcome === "found"
          ? `The gift card purchase GIFT-${ref} that Mindbody didn't confirm in time did go through. The site found the sale in Mindbody, sent the gift and the buyer's receipt, and counted it.`
          : `The gift card purchase GIFT-${ref} that Mindbody didn't confirm never went through: Mindbody has no sale for the guest, so nothing was charged. The guest can buy again.`,
      ]);
    } else if (outcome === "gone") {
      await store.srem("uncertain", raw);
    } else if (age > GIVE_UP) {
      await store.srem("uncertain", raw);
      await alert(store, `unsettled:${ref}`, `Gift card at ${site?.name ?? item.slug}: still not settled after 2 hours`, [
        `The gift card purchase GIFT-${ref} still can't be matched in Mindbody after 2 hours, so the site stopped looking.`,
        "The guest has a sale in Mindbody since the attempt that isn't an exact match (or Mindbody couldn't be read). Check the guest's sales in Mindbody: if a gift card was sold, email them its number.",
      ]);
    }
    results.push({ ref, slug: item.slug, ageMin: Math.round(age / 60000), outcome });
  }

  for (const order of await store.smembers("deliveries")) {
    try {
      const r = await fulfillGift(store, order);
      results.push({ delivery: order.slice(0, 8), retried: true, stillPending: Boolean(r.deliveryCheckNeeded) });
    } catch (e) {
      // Only an order that isn't (or is no longer) a purchase leaves the list; a passing error retries next run
      const record = await store.get<PurchaseRecord>(`purchase:${order}`).catch(() => undefined);
      if (record === null || (record && record.result.state !== "purchased")) await store.srem("deliveries", order);
      else
        await alert(store, `delivery-error:${order}`, "Gift card email retry failing", [
          `Retrying the emails for gift order GIFT-${order.slice(0, 8).toUpperCase()} failed: ${e instanceof Error ? e.message : "unknown"}. It keeps retrying every 5 minutes.`,
        ]);
    }
  }

  // Gift emails that were due: did they arrive? (lib/giftCards/delivery.ts confirmGiftDelivered)
  for (const { raw, item } of await giftsToConfirm(store)) {
    if (Date.now() < item.at) continue;
    let outcome: string;
    try {
      outcome = await confirmGiftDelivered(store, item.order);
    } catch (e) {
      outcome = `error: ${e instanceof Error ? e.message : "unknown"}`;
    }
    const open = outcome === "waiting" || outcome.startsWith("error");
    if (open && Date.now() - item.at > CONFIRM_GIVE_UP) {
      await dropGiftToConfirm(store, raw);
      await alert(store, `gift-unconfirmed:${item.order}`, `Gift card email: delivery not confirmed after 2 days (${giftSite(item.slug)?.name ?? item.slug})`, [
        `The gift email for order GIFT-${item.order.slice(0, 8).toUpperCase()} was sent, but the recipient's mail server never confirmed it arrived (last check: ${outcome}).`,
        "The gift card is purchased in Mindbody. Check with the buyer that the recipient got it; the buyer's receipt has the gift link.",
      ]);
    } else if (!open) await dropGiftToConfirm(store, raw);
    results.push({ confirm: item.order.slice(0, 8), slug: item.slug, outcome });
  }

  // The buyer's own receipt: did it bounce? "unreachable" has alerted the team (once); a receipt
  // not confirmed either way after 2 days just leaves the list
  for (const { raw, item } of await receiptsToCheck(store)) {
    if (Date.now() < item.at) continue;
    let outcome: string;
    try {
      outcome = await checkReceiptBounced(store, item.order);
    } catch {
      outcome = "error";
    }
    if ((outcome !== "waiting" && outcome !== "error") || Date.now() - item.at > CONFIRM_GIVE_UP) await dropReceiptToCheck(store, raw);
    results.push({ receipt: item.order.slice(0, 8), slug: item.slug, outcome });
  }

  // Is each new card there in Mindbody? Looked up 10 minutes after the sale (read-only), a few per run
  let cardsChecked = 0;
  for (const { raw, item } of await cardsToCheck(store)) {
    if (Date.now() < item.at || cardsChecked >= 25) continue;
    cardsChecked++;
    let outcome: string;
    try {
      const card = await checkGiftCard(store, item.order);
      outcome = card.outcome;
      const name = giftSite(item.slug)?.name ?? item.slug;
      if (card.outcome === "missing")
        await alert(store, `gift-card-missing:${item.order}`, `Gift card at ${name}: Mindbody has no card for a website gift`, [
          `A $${card.value} gift card purchased on the website at ${name} (order GIFT-${item.order.slice(0, 8).toUpperCase()}, Mindbody sale #${card.saleId}, card ${card.barcode}) was charged, but 10 minutes later Mindbody has no card under that number: its lookup says "not found or is not activated".`,
          "Mindbody saved the card with no number (its sale screen shows Gift Card ID blank), or never created it, so the desk can't find the number that is in the guest's email. Send Mindbody support the sale and card number to put the number on the card, and ask the location to honor the value in the meantime. Don't return or void the sale: that refunds the buyer and cancels any holiday bonus.",
        ]);
    } catch {
      outcome = "error: Mindbody could not be read";
    }
    // Checked once: only a lookup that failed is tried again, for 2 days at most
    if (!outcome.startsWith("error") || Date.now() - item.at > CONFIRM_GIVE_UP) await dropCardToCheck(store, raw);
    results.push({ cardCheck: item.order.slice(0, 8), slug: item.slug, outcome });
  }

  // The note on the buyer's Mindbody profile (who the gift went to, and the gift link): written here, a few per run
  try {
    for (const note of await runBuyerNotes(store)) if (note.outcome !== "wait") results.push({ buyerNote: note.order.slice(0, 8), outcome: note.outcome });
  } catch {
    /* next run */
  }

  // Released orders (nothing found after 3 minutes): watched for 24 h in case Mindbody lists the sale late
  for (const order of await store.smembers("released")) {
    try {
      const r = await store.get<PurchaseRecord>(`released:${order}`);
      const site = r && giftSite(r.gift.slug);
      if (!r || !site || Date.now() - r.startedAt > 86400000) {
        await store.srem("released", order);
        continue;
      }
      const sale = await giftSaleSince(site, r.clientId, r.startedAt - 60000, r.startedAt + 3 * 60000, r.gift.amount, r.gift.value);
      if (!sale || (await store.get<string>(`sale-claim:${site.siteId}:${sale.saleId}`))) continue;
      await store.srem("released", order);
      await alert(store, `late-sale:${order}`, `Gift card sale found after it was released (${site.name})`, [
        `Gift order GIFT-${order.slice(0, 8).toUpperCase()} was released because Mindbody had no sale for the buyer after 3 minutes, but the sale has now appeared: Mindbody sale #${sale.saleId}, gift card ${sale.barcode}, $${sale.amount}.`,
        `The buyer (${r.email}) was charged but no gift went out. Email the buyer and the recipient (${r.gift.recipient}, ${r.gift.recipientEmail}) the gift card number, or refund it in Mindbody if they bought again.`,
      ]);
      results.push({ lateSale: order.slice(0, 8), saleId: sale.saleId });
    } catch {
      /* next run */
    }
  }

  return NextResponse.json({ results }, { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
}
