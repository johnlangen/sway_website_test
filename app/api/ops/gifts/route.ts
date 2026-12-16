// Website gift card orders for staff (12/15/2026): find an order, see what was emailed and what the
// mail service says, send an email again, correct a scheduled or bounced one. John: "normally like
// with spavia we have a resend option!!!". Rules and reasons: lib/giftCards/corrections.ts (sends and
// corrections), lib/giftCards/lookup.ts (the search), lib/giftCards/README.md (how to use it).
//
// Ops key via ?key= or the dashboard cookie (sameSite strict); anything else is a 404.
//
//   GET  …/api/ops/gifts/?key=…[&order=GIFT-1A2B3C4D][&sale=13563][&loc=denver-larimer][&day=YYYY-MM-DD]
//        No names or addresses in a GET (addresses land in request logs): search those with POST.
//   POST …/api/ops/gifts/?key=…   JSON body, one action:
//        { "action": "find", "q": "name or email words", "loc": "…", "day": "…", "order": "…", "sale": "…" }
//        { "action": "copy-gift",  "order": "GIFT-…", "email": "…", "confirmed": "buyer", "typo": "ok", "preview": "staff@…" }
//        { "action": "copy-bonus", … the same … }
//        { "action": "fix-gift",   "order": "…", "name": "…", "email": "…", "date": "YYYY-MM-DD", "confirmed": "buyer", "typo": "ok", "preview": "…" }
//        { "action": "fix-bonus",  "order": "…", "email": "…", "confirmed": "buyer", "typo": "ok", "preview": "…" }
//        { "action": "fix-buyer",  "order": "…", "email": "…", "confirmed": "buyer", "typo": "ok", "preview": "…" }
//          the BUYER's own address, only after their receipt bounced: the same receipt goes to the right
//          address, and a bonus that was going to the buyer follows (same code).
//        { "action": "note-backfill" }                 DRY RUN: counts the orders with no note on the buyer's
//        { "action": "note-backfill", "run": "yes" }   Mindbody profile and lists their references; with
//          run "yes" it queues them and the 5-minute job writes the notes (lib/giftCards/buyerNote.ts).
//        { "action": "bounce-note" | "bonus-bounce-note", "order": "…", "preview": "…" }
//          with preview: the note the buyer would get, to a staff address only. Without: the same
//          check the site runs by itself (tells the buyer only if that email really bounced, once).
//        { "action": "due", "day": "2026-12-25", "live": true, "offset": 0, "limit": 30 }
//          READ-ONLY: every gift and bonus email due that day and whether each is waiting at the mail
//          service (giftEmailsDue in lookup.ts). live reads the mail service one email at a time, a
//          page per call; follow "next". Addresses only on the problems.
//        { "action": "bonus-why", "order": "GIFT-…" }
//          READ-ONLY: whether this order's gift page shows the holiday bonus code, and why (giftPageBonus).
//
// FAILS CLOSED: an unknown action, an unknown or misspelled field, a field of the wrong type, or any
// query parameter but ?key= on a POST is a 400 and nothing is sent. A call written for a newer
// version of this route can never send real mail by accident on an older one.
// Nothing here is logged: the answers hold names, addresses, the gift link and the bonus code.
import { NextResponse, type NextRequest } from "next/server";
import { OPS_COOKIE, opsKeyMatches } from "@/lib/ops/report";
import { giftStore, GiftError, sha256 } from "@/lib/giftCards/store";
import { giftSite } from "@/lib/giftCards/sites";
import { allGiftPurchases, findGiftOrders, giftEmailsDue, orderPrefix, resolveOrder } from "@/lib/giftCards/lookup";
import { backfillBuyerNotes } from "@/lib/giftCards/buyerNote";
import { correctBuyerEmail, correctScheduledBonus, correctScheduledGift, sendBonusCopy, sendGiftCopy, staffAddress, type OpsOutcome, type OpsSendOptions } from "@/lib/giftCards/corrections";
import { checkBonusBounced, confirmGiftDelivered, giftPageBonus, notifyBuyerBonusBounced, notifyBuyerBounced, type IssuedGift } from "@/lib/giftCards/delivery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };
const authorized = (req: NextRequest) => opsKeyMatches(req.nextUrl.searchParams.get("key") || req.cookies.get(OPS_COOKIE)?.value);
const bad = (message: string) => NextResponse.json({ ok: false, message }, { status: 400, headers });

const FIND = ["q", "loc", "day", "order", "sale", "live"];
const SEND = ["confirmed", "typo", "preview"];
const FIELDS: Record<string, string[]> = {
  find: FIND,
  "copy-gift": ["order", "email", ...SEND],
  "copy-bonus": ["order", "email", ...SEND],
  "fix-gift": ["order", "name", "email", "date", ...SEND],
  "fix-bonus": ["order", "email", ...SEND],
  "fix-buyer": ["order", "email", ...SEND],
  "note-backfill": ["run"],
  "bounce-note": ["order", "preview"],
  "bonus-bounce-note": ["order", "preview"],
  due: ["day", "live", "offset", "limit"],
  "bonus-why": ["order"],
};

/** The search fields, checked. A string is what's wrong with them. */
function findQuery(b: Record<string, unknown>) {
  const text = (k: string, max: number) => (b[k] === undefined || b[k] === "" ? undefined : typeof b[k] === "string" && (b[k] as string).length <= max ? (b[k] as string).trim() : null);
  const q = text("q", 120);
  const loc = text("loc", 40);
  const day = text("day", 10);
  const order = text("order", 45);
  const sale = text("sale", 14);
  if (q === null || loc === null || day === null || order === null || sale === null) return "Check the search: one of its fields is too long or isn't text.";
  if (loc && !giftSite(loc)) return `"${loc}" is not a location that sells gift cards on the site.`;
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "The day is written YYYY-MM-DD.";
  if (order && !orderPrefix(order)) return "The order is its GIFT- reference (GIFT-1A2B3C4D) or the first 8 characters of the order.";
  if (sale && !/^#?\d{1,12}$/.test(sale)) return "The Mindbody sale number is digits only.";
  if (b.live !== undefined && b.live !== true && b.live !== false && b.live !== "0" && b.live !== "1") return "live is true or false.";
  return { q, loc, day, order, sale, live: !(b.live === false || b.live === "0") };
}

async function find(b: Record<string, unknown>) {
  const query = findQuery(b);
  if (typeof query === "string") return bad(query);
  const found = await findGiftOrders(giftStore(), query);
  return NextResponse.json({ ok: true, ...found }, { headers });
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const b: Record<string, unknown> = {};
  for (const [k, v] of req.nextUrl.searchParams) {
    if (k === "key") continue;
    if (k === "q") return bad("Search a name or an email address with POST (action: find), so it never lands in a request log.");
    if (!FIND.includes(k)) return bad(`Unknown parameter "${k}". Nothing was done.`);
    b[k] = v;
  }
  try {
    return await find(b);
  } catch (e) {
    return NextResponse.json({ ok: false, message: e instanceof GiftError ? e.message : "The gift orders couldn't be read just now." }, { status: e instanceof GiftError ? e.status : 500, headers });
  }
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "not found" }, { status: 404 });
  for (const k of req.nextUrl.searchParams.keys()) if (k !== "key") return bad(`Unknown query parameter "${k}": a POST takes its fields in the JSON body. Nothing was done.`);
  let b: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse((await req.text()).slice(0, 4000));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error();
    b = parsed as Record<string, unknown>;
  } catch {
    return bad("Send one JSON object. Nothing was done.");
  }
  const action = typeof b.action === "string" ? b.action : "";
  const allowed = FIELDS[action];
  if (!allowed) return bad(`Unknown action "${action.slice(0, 40)}". Nothing was done.`);
  for (const k of Object.keys(b)) if (k !== "action" && !allowed.includes(k)) return bad(`Unknown field "${k.slice(0, 40)}" for ${action}. Nothing was done.`);
  try {
    if (action === "find") return await find(b);
    if (action === "note-backfill") {
      if (b.run !== undefined && b.run !== "yes") return bad(`run can only be "yes" (leave it out for a dry run). Nothing was done.`);
      const out = await backfillBuyerNotes(giftStore(), await allGiftPurchases(), b.run === "yes");
      return NextResponse.json(
        {
          ok: true,
          ...out,
          message: out.off
            ? "Notes on the buyer's profile are switched off (GIFT_BUYER_NOTE=off). Nothing was queued."
            : out.dryRun
              ? `Dry run: ${out.toAdd.length} of ${out.purchased} purchased orders have no note on the buyer's Mindbody profile (${out.alreadyWritten} have one, ${out.waiting} are waiting). Nothing was written. Send run: "yes" to queue them.`
              : `${out.queued} orders queued. The 5-minute job writes the notes, about 20 per run.`,
        },
        { headers },
      );
    }

    if (action === "due") {
      const day = typeof b.day === "string" ? b.day.trim() : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return bad("The day is written YYYY-MM-DD. Nothing was done.");
      if (b.live !== undefined && b.live !== true && b.live !== false && b.live !== "0" && b.live !== "1") return bad("live is true or false. Nothing was done.");
      const num = (k: string) => (b[k] === undefined ? undefined : typeof b[k] === "number" || (typeof b[k] === "string" && /^\d{1,5}$/.test(b[k] as string)) ? Number(b[k]) : NaN);
      const offset = num("offset");
      const limit = num("limit");
      if (Number.isNaN(offset) || Number.isNaN(limit) || (offset ?? 0) < 0 || (limit ?? 1) < 1) return bad("offset and limit are whole numbers. Nothing was done.");
      const out = await giftEmailsDue(giftStore(), day, { live: b.live === true || b.live === "1", offset, limit });
      return NextResponse.json({ ok: true, ...out }, { headers });
    }

    for (const k of allowed) if (b[k] !== undefined && typeof b[k] !== "string") return bad(`"${k}" must be text. Nothing was done.`);
    const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string).trim() : "");
    if (b.confirmed !== undefined && b.confirmed !== "buyer") return bad(`confirmed can only be "buyer" (the buyer confirmed the address). Nothing was done.`);
    if (b.typo !== undefined && b.typo !== "ok") return bad(`typo can only be "ok" (keep the address as typed). Nothing was done.`);
    let previewTo: string | undefined;
    if (b.preview !== undefined) {
      previewTo = staffAddress(b.preview) ?? undefined;
      if (!previewTo) return bad("A preview goes to a staff address at swaywellnessspa.com or spaviadayspa.com. Nothing was done.");
    }
    if (s("email").length > 254 || s("name").length > 80) return bad("Check the name and email. Nothing was done.");
    if (b.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(s("date"))) return bad("The date is written YYYY-MM-DD. Nothing was done.");
    if (!orderPrefix(b.order)) return bad("Give the order: its GIFT- reference (GIFT-1A2B3C4D) or the first 8 characters of the order. Nothing was done.");
    const target = await resolveOrder(b.order);
    if (!target) return NextResponse.json({ ok: false, message: "No single gift order matches that reference. Nothing was done." }, { status: 404, headers });
    const { order, record } = target;
    const store = giftStore();
    const o: OpsSendOptions = { confirmed: b.confirmed as string | undefined, typoOk: b.typo === "ok", previewTo };
    const ref = record.result.reference;

    if (action === "bonus-why") {
      // Whether this order's gift page shows the holiday bonus code, and why or why not. Read-only.
      const issued = await store.get<IssuedGift>(`issued:${sha256(record.token)}`);
      let reason = "no gift page for this order yet (not purchased, or not delivered yet)";
      const shown = issued
        ? await giftPageBonus(store, issued, (why) => (reason = why)).catch((e) => ((reason = `could not read it just now (${e instanceof Error ? e.message.slice(0, 80) : "error"})`), null))
        : null;
      return NextResponse.json({ ok: true, ref, shown: Boolean(shown), reason, ...(record.gift.giftBonus ? { bonusFor: record.gift.giftBonus.who } : {}) }, { headers });
    }

    if (action === "bounce-note" || action === "bonus-bounce-note") {
      if (record.result.state !== "purchased") return NextResponse.json({ ok: false, ref, message: "This order is not a confirmed purchase." }, { status: 409, headers });
      const gift = action === "bounce-note";
      if (previewTo) {
        const sent = gift ? await notifyBuyerBounced(store, order, previewTo) : await notifyBuyerBonusBounced(store, order, previewTo);
        return NextResponse.json(
          { ok: sent, ref, preview: true, message: sent ? `Preview of the note sent to ${previewTo}. Nothing else was sent or changed.` : "No preview was sent (the order has no such email on record, or the mail service didn't take it)." },
          { status: sent ? 200 : 409, headers },
        );
      }
      const outcome = gift ? await confirmGiftDelivered(store, order) : await checkBonusBounced(store, order);
      const words: Record<string, string> = {
        failed: gift ? "An email for this order bounced: the buyer has been told (once per address) and the team alerted." : "The bonus email bounced, but the buyer was not told (it went to the buyer's own address, or the note didn't send).",
        told: "The bonus email bounced: the buyer has the bonus code to forward.",
        ok: "The bonus email has not bounced. Nothing was sent.",
        none: "No bonus email has gone out for this order. Nothing was sent.",
        gone: "No gift email has gone out for this order. Nothing was sent.",
        waiting: "The gift email has not bounced; the mail service hasn't confirmed it arrived yet. Nothing was sent.",
        delivered: "The gift email was delivered and has not bounced. Nothing was sent.",
        notified: "The gift email was delivered and the buyer has their delivered note. Nothing new was sent.",
      };
      return NextResponse.json({ ok: true, ref, outcome, message: words[outcome] ?? outcome }, { headers });
    }

    let out: OpsOutcome;
    if (action === "copy-gift") out = await sendGiftCopy(store, order, s("email") || undefined, o);
    else if (action === "copy-bonus") out = await sendBonusCopy(store, order, s("email") || undefined, o);
    else if (action === "fix-buyer") {
      if (!s("email")) return bad("Give the buyer's corrected email address. Nothing was done.");
      out = await correctBuyerEmail(store, order, s("email"), o);
    } else if (action === "fix-bonus") {
      if (!s("email")) return bad("Give the corrected email address. Nothing was done.");
      out = await correctScheduledBonus(store, order, s("email"), o);
    } else {
      if (!s("name") && !s("email") && !s("date")) return bad("Give what to correct: name, email or date. Nothing was done.");
      out = await correctScheduledGift(store, order, { recipient: s("name") || undefined, recipientEmail: s("email") || undefined, deliveryDate: s("date") || undefined }, o);
    }
    const { status, note, ...rest } = out;
    return NextResponse.json({ ...rest, ref, message: note }, { status, headers });
  } catch (e) {
    // No detail: an error's text could carry an address
    return NextResponse.json({ ok: false, message: e instanceof GiftError ? e.message : "That didn't work just now. Look the order up again before trying once more." }, { status: e instanceof GiftError ? e.status : 500, headers });
  }
}
