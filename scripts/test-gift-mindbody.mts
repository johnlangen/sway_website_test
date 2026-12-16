// The gift checkout against a stand-in Mindbody (12/15/2026): the card number the website gives a
// new card, the look-up 10 minutes after the sale, and the note on the buyer's profile. Nothing here
// reaches the real Mindbody, mail service or Redis: any request the stand-ins don't know fails the run.
// Run: npx tsx scripts/test-gift-mindbody.mts
import assert from "node:assert/strict";

for (const k of Object.keys(process.env)) if (/^(KV_|UPSTASH_|OPS_KV_|BONUS_|VERCEL|MINDBODY_|GIFT_)/.test(k)) delete process.env[k];
Object.assign(process.env, {
  RESEND_API_KEY: "test",
  OPS_KEY: "test-ops-key-0123456789abcdef0123",
  MINDBODY_API_KEY: "stand-in",
  MINDBODY_SITE_ID: "5739770",
  MINDBODY_STAFF_USER: "stand-in",
  MINDBODY_STAFF_PASS: "stand-in",
  MINDBODY_STAFF_USER2: "stand-in",
  MINDBODY_STAFF_PASS2: "stand-in",
});
const { giftStore } = await import("../lib/giftCards/store");
const { giftSite } = await import("../lib/giftCards/sites");
const { giftCardExists, newBarcode, contactLogType, logOnBuyer, fillBuyerName } = await import("../lib/giftCards/mindbody");
const { quoteGift, commitGift, giftStatus } = await import("../lib/giftCards/checkout");
const { fulfillGift, checkGiftCard, cardsToCheck } = await import("../lib/giftCards/delivery");
const { writeBuyerNote, runBuyerNotes, buyerNoteFor, backfillBuyerNotes } = await import("../lib/giftCards/buyerNote");
const { findGiftOrders, allGiftPurchases } = await import("../lib/giftCards/lookup");
const { uncertainGifts } = await import("../lib/giftCards/alerts");
const { giftDesigns } = await import("../lib/giftCards/artwork");
const { giftDate } = await import("../lib/giftCards/schedule");

// ---------------------------------------------------------------- the stand-in Mindbody
type Call = { method: string; path: string; site: string; params: Record<string, string>; body?: any };
const calls: Call[] = [];
/** Mindbody's own text for a card's balance: "0.0" = no such card, "0.00" = a real card at $0 */
const balances = new Map<string, string>();
/** What the next balance look-ups answer, before the map is read (for the numbering checks) */
const nextBalance: string[] = [];
let balanceFails = false;
let saleMode: "ok" | "timeout-sold" | "timeout-unsold" | "refuse" = "ok";
let nextSale = 7000;
const purchases: any[] = [];
const NOTES = [
  { Id: 1, Name: "Orientation                                       " },
  { Id: 2, Name: "Billing                                           " },
  { Id: 3, Name: "Upsell                                            " },
  { Id: 4, Name: "Notes                                             " },
  { Id: 5, Name: "SalesFollowupTask                                 " },
  { Id: 6, Name: "LeadNote                                          " },
];
/** Contact log types per Mindbody site (what Sway's four sites have, read 12/15/2026) */
const logTypes = new Map<string, { Id: number; Name: string }[]>();
let logMode: "ok" | "refuse" | "timeout" = "ok";
/** The profiles the stand-in holds (null = the one fixed Sam Field profile the older checks use) */
let clients: Record<string, any>[] | null = null;
let updateMode: "ok" | "500-after-write" | "500" | "drop" = "ok";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const sent: { to: string[]; subject: string; text: string }[] = [];

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  if (url.host === "api.resend.com") {
    if (init?.method === "POST") {
      sent.push(JSON.parse(String(init.body)));
      return json({ id: `em_${sent.length}` });
    }
    return json({ last_event: "delivered" });
  }
  if (url.host !== "api.mindbodyonline.com") throw new Error(`the test reached for ${url.host}`);
  const path = url.pathname.replace("/public/v6", "");
  const headers = (init?.headers ?? {}) as Record<string, string>;
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  const params = Object.fromEntries(url.searchParams);
  if (path === "/usertoken/issue") return json({ AccessToken: "token", Expires: new Date(Date.now() + 3600000).toISOString() });
  calls.push({ method: init?.method ?? "GET", path, site: headers.SiteId, params, body });
  if (path === "/sale/giftcards")
    return json({ GiftCards: [{ Id: 100030, SoldOnline: true, LocationIds: [], MembershipRestrictionIds: [], CardValue: 0, SalePrice: 0, EditableByConsumer: true, Description: "Gift Card (Custom Amount)", GiftCardTerms: "" }] });
  if (path === "/client/clients") {
    if (!clients) return json({ Clients: [{ Id: "100", FirstName: "Sam", LastName: "Field", Email: "sam@example.com", Active: true, ClientCreditCard: null }] });
    const ids = params["request.clientIds"];
    const search = params["request.searchText"];
    return json({ Clients: clients.filter((c) => (ids ? String(c.Id) === ids : search ? c.Email === search : true)).map((c) => ({ ...c })) });
  }
  if (path === "/client/updateclient") {
    // updateMode: "ok" writes and answers; "500-after-write" writes, then fails (Mindbody, more than once);
    // "500" fails without writing; "drop" answers 200 and writes nothing
    const c = clients?.find((x) => String(x.Id) === String(body.Client.Id));
    if (c && (updateMode === "ok" || updateMode === "500-after-write")) Object.assign(c, Object.fromEntries(Object.entries(body.Client).filter(([k]) => k !== "Id")));
    if (updateMode === "500" || updateMode === "500-after-write") return json({ Error: { Message: "Internal error" } }, 500);
    return json({ Client: c });
  }
  if (path === "/sale/giftcardbalance") {
    if (balanceFails) return json({ Error: { Message: "down" } }, 500);
    const raw = nextBalance.shift() ?? balances.get(params.barcodeId) ?? "0.0";
    return new Response(`{"BarcodeId":"${params.barcodeId}","RemainingBalance":${raw}}`);
  }
  if (path === "/client/clientpurchases") return json({ Purchases: purchases });
  if (path === "/sale/purchasegiftcard") {
    const amount = Number(body.PaymentInfo.Metadata.amount);
    if (body.Test) return json({ SaleId: 0, Value: amount, AmountPaid: amount, TransactionFee: 0, Status: "Success" });
    if (saleMode === "refuse") return json({ Error: { Message: "Card was declined", Code: "PaymentProcessingFailure" } }, 400);
    if (saleMode === "timeout-unsold") throw new Error("timeout");
    const saleId = ++nextSale;
    // Mindbody keeps the number it is given, and makes up its own when given none
    const barcode = body.BarcodeId ?? `55${saleId}00`;
    balances.set(barcode, amount.toFixed(2));
    purchases.push({ Sale: { Id: saleId, SaleDateTime: new Date().toISOString(), PurchasedItems: [{ GiftCardBarcodeId: barcode, TotalAmount: amount, Returned: false }] } });
    if (saleMode === "timeout-sold") throw new Error("timeout");
    return json({ SaleId: saleId, BarcodeId: barcode, Value: amount, AmountPaid: amount, TransactionFee: 0, Status: "Success", PurchaserClientId: body.PurchaserClientId, LayoutId: 0 });
  }
  if (path === "/client/contactlogtypes") return json({ ContactLogTypes: logTypes.get(headers.SiteId) ?? NOTES });
  if (path === "/client/addcontactlog") {
    if (logMode === "timeout") throw new Error("timeout");
    if (logMode === "refuse") return json({ Error: { Message: "Permission denied for Pat Marlowe pat@example.com" } }, 403);
    return json({ Id: 1 });
  }
  throw new Error(`the stand-in Mindbody has no ${path}`);
}) as typeof fetch;

// Alerts (kind + subject are logged; the test reads them from there)
const alerts: { kind: string; subject: string }[] = [];
const realWarn = console.warn;
console.warn = (...a: unknown[]) => {
  if (a[0] === "[gift-cards] alert") alerts.push({ kind: String(a[1]), subject: String(a[2]) });
};
const realError = console.error;
console.error = () => undefined;

const store = giftStore();
const larimer = giftSite("denver-larimer")!;
const rino = giftSite("denver-rino")!;
let n = 0;
const ok = async (name: string, fn: () => Promise<void>) => { await fn(); n++; console.log("ok ", name); };
const design = giftDesigns()[0];
const card = { number: "4242424242424242", month: "12", year: String(new Date().getUTCFullYear() + 3), cvv: "123", holder: "Sam Field", address: "1 Main St", city: "Denver", state: "CO", postalCode: "80202" };
const sales = () => calls.filter((c) => c.path === "/sale/purchasegiftcard" && !c.body.Test);
const lookups = () => calls.filter((c) => c.path === "/sale/giftcardbalance");
let orderN = 0;
/** A buyer with a quote, ready to purchase */
async function ready(amount = 250) {
  const order = `${String(++orderN).padStart(8, "0")}-aaaa-4bbb-8ccc-dddddddddddd`;
  const session = { id: `s${orderN}`, slug: larimer.slug, email: "sam@example.com", clientId: "100", identity: "guest" as const, expires: Date.now() + 3600000 };
  const q = await quoteGift(store, larimer, session, order, {
    productId: 100030, amount, designId: design.id, recipient: "Anna <Lee>", recipientEmail: "anna@example.com", sender: "Sam & Co", title: "For you", message: "", deliveryDate: giftDate(larimer.timezone), payment: "new",
  });
  return { order, session, q };
}
const record = (order: string) => store.get<any>(`purchase:${order}`);

await ok("Mindbody's two ways of writing $0: a number it doesn't have, and a real card that is spent (Spavia 12/2)", async () => {
  nextBalance.push("0.0");
  assert.equal(await giftCardExists(larimer, "111111111111"), false);
  nextBalance.push("0.00");
  assert.equal(await giftCardExists(larimer, "111111111111"), true);
  nextBalance.push("150.00");
  assert.equal(await giftCardExists(larimer, "111111111111"), true);
  nextBalance.push("0");
  assert.equal(await giftCardExists(larimer, "111111111111"), undefined, "an answer that reads neither way");
});

await ok("the website numbers each new card itself: 12 digits, never a number the location already has", async () => {
  calls.length = 0;
  nextBalance.push("25.00", "0.0");
  const fresh = await newBarcode(larimer);
  assert.match(fresh!, /^[1-9]\d{11}$/);
  assert.equal(lookups().length, 2, "a number already in use is skipped");
  assert.equal(fresh, lookups()[1].params.barcodeId);
  assert.notEqual(lookups()[0].params.barcodeId, lookups()[1].params.barcodeId);
  // three numbers in use in a row: stop, and let Mindbody number it
  nextBalance.push("25.00", "0.00", "9.00");
  assert.equal(await newBarcode(larimer), undefined);
  // can't tell: Mindbody numbers the card, as before
  nextBalance.push("0");
  assert.equal(await newBarcode(larimer), undefined);
  balanceFails = true;
  assert.equal(await newBarcode(larimer), undefined, "Mindbody down: never throws, never blocks the sale");
  balanceFails = false;
  // every number is different
  const many = new Set<string>();
  for (let i = 0; i < 50; i++) many.add((await newBarcode(larimer))!);
  assert.equal(many.size, 50);
});

let firstOrder = "";
await ok("a purchase: the no-charge test sale carries no number, the real sale carries the website's, and the receipt has it", async () => {
  const x = await ready();
  firstOrder = x.order;
  const test = calls.filter((c) => c.path === "/sale/purchasegiftcard" && c.body.Test).pop()!;
  assert.equal("BarcodeId" in test.body, false);
  calls.length = 0;
  const result = await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  assert.equal(result.state, "purchased");
  assert.equal(sales().length, 1);
  const sale = sales()[0].body;
  assert.match(sale.BarcodeId, /^[1-9]\d{11}$/);
  // Everything else in the sale is what it was before
  assert.deepEqual(Object.keys(sale).sort(), ["BarcodeId", "GiftCardId", "LayoutId", "LocationId", "PaymentInfo", "PurchaserClientId", "SendEmailReceipt", "Test"]);
  assert.deepEqual([sale.Test, sale.LocationId, sale.PurchaserClientId, sale.GiftCardId, sale.LayoutId, sale.SendEmailReceipt], [false, 1, "100", 100030, 0, false]);
  // The number was looked up first, at this location, and Mindbody had no card under it
  const before = calls.slice(0, calls.indexOf(sales()[0])).filter((c) => c.path === "/sale/giftcardbalance");
  assert.equal(before[before.length - 1].params.barcodeId, sale.BarcodeId);
  const r = await record(x.order);
  assert.equal(r.receipt.barcode, sale.BarcodeId);
  assert.equal(r.sentBarcode, sale.BarcodeId);
  assert.equal(result.balance, 250, "the balance check after the sale reads the new card");
  // A second tap, another tab: the first answer, never a second sale or a second number
  const again = await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  assert.equal(again.replay, true);
  assert.equal(sales().length, 1);
  const view = (await findGiftOrders(store, { order: x.order, live: false })).orders[0];
  assert.equal(view.card.numberedBy, "website");
});

await ok("GIFT_CARD_NUMBERING=mindbody: no number is sent and no look-up is made, exactly as before", async () => {
  process.env.GIFT_CARD_NUMBERING = "mindbody";
  const x = await ready();
  calls.length = 0;
  const result = await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  delete process.env.GIFT_CARD_NUMBERING;
  assert.equal(result.state, "purchased");
  assert.equal("BarcodeId" in sales()[0].body, false);
  assert.equal(calls.slice(0, calls.indexOf(sales()[0])).filter((c) => c.path === "/sale/giftcardbalance").length, 0);
  const r = await record(x.order);
  assert.equal(r.sentBarcode, undefined);
  assert.ok(r.receipt.barcode, "Mindbody's own number");
  assert.equal((await findGiftOrders(store, { order: x.order, live: false })).orders[0].card.numberedBy, "mindbody");
});

await ok("the look-up can't tell (or Mindbody is down): the sale still goes, with Mindbody numbering the card", async () => {
  const x = await ready();
  calls.length = 0;
  nextBalance.push("0");
  const result = await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  assert.equal(result.state, "purchased");
  assert.equal("BarcodeId" in sales()[0].body, false);
  assert.equal(sales().length, 1);
});

await ok("Mindbody answers late: never treated as not charged, the same sale is found by its look-up, and there is one card and one charge", async () => {
  const x = await ready(175);
  calls.length = 0;
  saleMode = "timeout-sold";
  const result = await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  saleMode = "ok";
  assert.equal(result.state, "unconfirmed");
  const sentNumber = sales()[0].body.BarcodeId;
  assert.match(sentNumber, /^\d{12}$/);
  const held = await record(x.order);
  assert.ok(held && !held.receipt, "the order stays locked, with no receipt");
  assert.equal(held.sentBarcode, sentNumber);
  assert.ok((await uncertainGifts(store)).some((u) => u.item.id === x.order), "on the settle list");
  // A second tap while it is unconfirmed sends nothing
  const tap = await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  assert.equal(sales().length, 1, "never charged again");
  // (that tap's own status check already found the sale)
  assert.equal(tap.state, "purchased");
  const found = await giftStatus(store, larimer, x.session, x.order);
  assert.equal(found!.state, "purchased");
  const r = await record(x.order);
  assert.equal(r.receipt.barcode, sentNumber, "the card the website numbered is the card that is delivered");
  assert.equal(r.receipt.saleId, purchases[purchases.length - 1].Sale.Id);
  assert.equal(purchases.filter((p) => p.Sale.PurchasedItems[0].GiftCardBarcodeId === sentNumber).length, 1, "one card");
  assert.equal(sales().length, 1, "one charge");
});

await ok("no answer and no sale: still unconfirmed and locked, released only once Mindbody shows nothing after 3 minutes", async () => {
  const x = await ready(60);
  const kept = purchases.splice(0);
  calls.length = 0;
  saleMode = "timeout-unsold";
  const result = await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  saleMode = "ok";
  assert.equal(result.state, "unconfirmed");
  assert.equal((await giftStatus(store, larimer, x.session, x.order))!.state, "unconfirmed", "not released early");
  assert.ok(await record(x.order));
  assert.equal((await commitGift(store, larimer, x.session, x.order, x.q.id, true, card)).state, "unconfirmed");
  assert.equal(sales().length, 1, "the uncertain charge is never sent again");
  assert.equal((await giftStatus(store, larimer, x.session, x.order, Date.now() + 4 * 60000))!.state, "released");
  purchases.push(...kept);
});

await ok("a clear refusal: nothing was charged, the order is freed, and the number is simply dropped", async () => {
  const x = await ready();
  saleMode = "refuse";
  await assert.rejects(commitGift(store, larimer, x.session, x.order, x.q.id, true, card), (e: any) => e.code === "payment" && /declined/.test(e.message));
  saleMode = "ok";
  assert.equal(await record(x.order), null);
});

await ok("the card is looked up in Mindbody after the sale: found, spent within minutes (not missing), not there (missing)", async () => {
  await fulfillGift(store, firstOrder);
  const queued = (await cardsToCheck(store)).filter((c) => c.item.order === firstOrder);
  assert.equal(queued.length, 1);
  assert.ok(queued[0].item.at > Date.now() + 9 * 60000 && queued[0].item.at <= Date.now() + 10 * 60000, "10 minutes after the sale");
  await fulfillGift(store, firstOrder);
  assert.equal((await cardsToCheck(store)).filter((c) => c.item.order === firstOrder).length, 1, "queued once");
  const number = (await record(firstOrder)).receipt.barcode;
  calls.length = 0;
  assert.equal((await checkGiftCard(store, firstOrder)).outcome, "ok");
  assert.ok(calls.every((c) => c.method === "GET"), "read-only");
  balances.set(number, "0.00");
  assert.equal((await checkGiftCard(store, firstOrder)).outcome, "ok", "a card spent at the desk within minutes is a real card (Pleasant Hill 12/2)");
  balances.set(number, "0.0");
  const missing = await checkGiftCard(store, firstOrder);
  assert.deepEqual([missing.outcome, missing.barcode, missing.balance], ["missing", number, 0]);
  balances.set(number, "0");
  assert.equal((await checkGiftCard(store, firstOrder)).outcome, "missing", "an answer that can't tell is looked at by a person");
  assert.equal((await checkGiftCard(store, "no-such-order")).outcome, "gone");
});

await ok("the 5-minute job: a charged card Mindbody doesn't have alerts the team once, and the staff lookup shows it", async () => {
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/gift-cards/reconcile/route");
  const run = async () => (await (await route.GET(new NextRequest(`https://swaywellnessspa.com/api/gift-cards/reconcile/?key=${process.env.OPS_KEY}`))).json()).results as any[];
  const number = (await record(firstOrder)).receipt.barcode;
  balances.set(number, "0.0");
  alerts.length = 0;
  let results = await run();
  assert.ok(!results.some((r) => r.cardCheck), "not before it is due");
  // ten minutes later
  for (const { raw, item } of await cardsToCheck(store)) {
    await store.srem("card-checks", raw);
    await store.sadd("card-checks", JSON.stringify({ ...item, at: Date.now() - 1000 }));
  }
  calls.length = 0;
  results = await run();
  assert.equal(results.find((r) => r.cardCheck === firstOrder.slice(0, 8))?.outcome, "missing");
  assert.ok(sales().length === 0 && calls.every((c) => c.method === "GET" || c.path === "/client/addcontactlog"), "the check itself only reads; no sale is ever sent from here");
  const mine = alerts.filter((a) => a.kind === `gift-card-missing:${firstOrder}`);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].subject, "Gift card at Sway Larimer: Mindbody has no card for a website gift");
  results = await run();
  assert.ok(!results.some((r) => r.cardCheck === firstOrder.slice(0, 8)), "once per order");
  assert.equal(alerts.filter((a) => a.kind === `gift-card-missing:${firstOrder}`).length, 1);
  const view = (await findGiftOrders(store, { order: firstOrder, live: false })).orders[0];
  assert.deepEqual([view.card.check, view.card.balance], ["missing", 0]);
  balances.set(number, "250.00");
});

await ok("the note goes to Contact Logs under a type the site has, never a billing or sales type (Spavia 9339e8b, f9613c2)", async () => {
  logTypes.set("t1", [{ Id: 2, Name: "Guest Issues   " }, { Id: 5, Name: "Recommendations   " }]);
  logTypes.set("t2", [{ Id: 9, Name: "Reccomendations" }]);
  logTypes.set("t3", [{ Id: 2, Name: "Billing" }, { Id: 3, Name: "Upsell" }, { Id: 6, Name: "LeadNote" }, { Id: 7, Name: "Release Notes" }]);
  assert.equal(await contactLogType({ ...larimer, siteId: "t1" }), 5);
  assert.equal(await contactLogType({ ...larimer, siteId: "t2" }), 9, "the misspelled one that silently lost 56 notes at a Spavia site");
  assert.equal(await contactLogType({ ...larimer, siteId: "t3" }), undefined);
  // Sway's own sites (read 12/15/2026): "Notes", id 4, name padded with spaces
  assert.equal(await contactLogType(larimer), 4);
  assert.equal(await contactLogType(rino), 4);
  calls.length = 0;
  await assert.rejects(logOnBuyer({ ...larimer, siteId: "t3" }, "100", "x"), (e: any) => e.code === "contact_log");
  assert.ok(!calls.some((c) => c.path === "/client/addcontactlog"), "no type, no write");
  await logOnBuyer(larimer, "100", "Online gift card");
  const log = calls.find((c) => c.path === "/client/addcontactlog")!.body;
  assert.deepEqual([log.ClientId, log.Text, log.Types, log.ContactName, log.Test], ["100", "Online gift card", [{ Id: 4, SubTypes: [] }], "Sway website", false]);
});

let noteOrder = "";
await ok("a purchase's note: queued by the gift's delivery, written by the job, once, with the gift link as a real link", async () => {
  const x = await ready();
  noteOrder = x.order;
  await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  calls.length = 0;
  const result = await fulfillGift(store, x.order);
  assert.ok(result.giftToken);
  assert.equal(calls.length, 0, "delivering the gift never waits on Mindbody for the note");
  assert.equal((await buyerNoteFor(store, x.order)).state, "queued");
  const ran = await runBuyerNotes(store);
  assert.equal(ran.find((r) => r.order === x.order)?.outcome, "written");
  const logs = calls.filter((c) => c.path === "/client/addcontactlog");
  assert.equal(logs.length, 1);
  const text: string = logs[0].body.Text;
  const r = await record(x.order);
  assert.ok(text.startsWith("Online gift card ") && text.includes("$250 to Anna ‹Lee› (anna@example.com), from Sam &amp; Co, sent right away") && text.includes(`Mindbody sale ${r.receipt.saleId}.`));
  assert.ok(text.includes("The website sent this gift email, not Mindbody."));
  assert.ok(text.endsWith(`<a href="https://swaywellnessspa.com/locations/denver-larimer/gift-cards/checkout/#gift=${r.token}" target="_blank">View, download or print the gift card</a>`));
  assert.equal((text.match(/</g) || []).length, 2, "everything but the link is escaped");
  assert.equal(logs[0].body.ClientId, "100");
  // Again, by the job, by the delivery, by hand: never a second note
  await fulfillGift(store, x.order);
  await runBuyerNotes(store);
  assert.equal(await writeBuyerNote(store, x.order), "already");
  assert.equal(calls.filter((c) => c.path === "/client/addcontactlog").length, 1);
  const view = (await findGiftOrders(store, { order: x.order, live: false })).orders[0];
  assert.equal(view.buyerNote.state, "written");
});

await ok("a note that fails never touches the purchase or its emails, is retried 10 minutes apart, and alerts once when it stops", async () => {
  const x = await ready();
  await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  logMode = "refuse";
  alerts.length = 0;
  const mails = sent.length;
  const result = await fulfillGift(store, x.order);
  assert.ok(result.delivery?.includes("anna@example.com") && result.state === "purchased");
  assert.ok(sent.length > mails, "the gift's emails went out");
  assert.equal((await runBuyerNotes(store)).find((r) => r.order === x.order)?.outcome, "retry");
  assert.equal((await record(x.order)).result.state, "purchased");
  calls.length = 0;
  assert.equal((await runBuyerNotes(store)).find((r) => r.order === x.order)?.outcome, "wait", "not again within 10 minutes");
  assert.equal(calls.filter((c) => c.path === "/client/addcontactlog").length, 0);
  const view = (await findGiftOrders(store, { order: x.order, live: false })).orders[0];
  assert.deepEqual([view.buyerNote.state, view.buyerNote.tries, view.buyerNote.reason], ["retrying", 1, "Mindbody refused the note (403)"]);
  assert.ok(!JSON.stringify(view.buyerNote).includes("Marlowe"), "Mindbody's own words are not kept");
  let outcome = "";
  logMode = "timeout";
  for (let i = 1; i <= 5; i++) outcome = await writeBuyerNote(store, x.order, Date.now() + i * 11 * 60000);
  assert.equal(outcome, "failed");
  const mine = alerts.filter((a) => a.kind === `gift-note:${x.order}`);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].subject, "Gift card: the note on the buyer's Mindbody profile couldn't be written (Sway Larimer)");
  assert.equal((await buyerNoteFor(store, x.order)).state, "failed");
  // It worked after all on a later try: the backfill starts it over, and it is written once
  logMode = "ok";
  const dry = await backfillBuyerNotes(store, await allGiftPurchases());
  assert.ok(dry.dryRun && dry.toAdd.includes((await record(x.order)).result.reference));
});

await ok("a site with no contact log type that fits: nothing is written there, the lookup says so, one alert names the site", async () => {
  const x = await ready();
  await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  await fulfillGift(store, x.order);
  // An hour later (the type list is read again) the site has lost its "Notes" type
  const realNow = Date.now;
  Date.now = () => realNow() + 2 * 3600000;
  logTypes.set(larimer.siteId, [{ Id: 2, Name: "Billing" }, { Id: 3, Name: "Upsell" }]);
  alerts.length = 0;
  calls.length = 0;
  try {
    assert.equal(await writeBuyerNote(store, x.order), "no-type");
    const y = await ready();
    await store.put(`purchase:${y.order}`, { ...(await record(x.order)), token: "c".repeat(64) }, 400 * 86400);
    assert.equal(await writeBuyerNote(store, y.order), "no-type");
  } finally {
    Date.now = realNow;
  }
  assert.equal(calls.filter((c) => c.path === "/client/addcontactlog").length, 0);
  const typeAlerts = alerts.filter((a) => a.kind === "gift-note-type:denver-larimer");
  assert.equal(typeAlerts.length, 1, "one alert for the site, not one per sale");
  assert.equal(typeAlerts[0].subject, "Gift cards: no note can be written on buyers' Mindbody profiles (Sway Larimer)");
  const view = (await findGiftOrders(store, { order: x.order, live: false })).orders[0];
  assert.equal(view.buyerNote.state, "no-type");
  logTypes.delete(larimer.siteId);
});

await ok("the backfill: a dry run only counts and lists order references; a real run queues, and the job writes each note once", async () => {
  const all = await allGiftPurchases();
  const snapshot = JSON.stringify(await store.smembers("buyer-notes"));
  calls.length = 0;
  const dry = await backfillBuyerNotes(store, all);
  assert.equal(dry.dryRun, true);
  assert.ok(dry.toAdd.length >= 3 && dry.toAdd.every((ref) => /^GIFT-[0-9A-F]{8}$/.test(ref)), "references only: no names or addresses");
  assert.equal(dry.queued, 0);
  assert.equal(dry.alreadyWritten, 2, "the two orders whose notes were written above");
  assert.equal(calls.length, 0, "a dry run never talks to Mindbody");
  assert.equal(JSON.stringify(await store.smembers("buyer-notes")), snapshot, "and changes nothing");
  const run = await backfillBuyerNotes(store, all, true);
  assert.equal(run.queued, dry.toAdd.length);
  const realNow = Date.now;
  Date.now = () => realNow() + 4 * 3600000;
  try {
    await runBuyerNotes(store, 100);
    const written = calls.filter((c) => c.path === "/client/addcontactlog").length;
    assert.equal(written, dry.toAdd.length);
    assert.equal((await backfillBuyerNotes(store, all, true)).queued, 0, "nothing left to add");
    await runBuyerNotes(store, 100);
    assert.equal(calls.filter((c) => c.path === "/client/addcontactlog").length, written, "each written once");
  } finally {
    Date.now = realNow;
  }
});

await ok("GIFT_BUYER_NOTE=off: nothing is queued or written", async () => {
  process.env.GIFT_BUYER_NOTE = "off";
  const x = await ready();
  await commitGift(store, larimer, x.session, x.order, x.q.id, true, card);
  calls.length = 0;
  await fulfillGift(store, x.order);
  assert.deepEqual(await runBuyerNotes(store), []);
  assert.equal(await writeBuyerNote(store, x.order), "off");
  assert.equal((await buyerNoteFor(store, x.order)).state, "none");
  assert.equal(calls.filter((c) => c.path.includes("contactlog")).length, 0);
  assert.equal((await backfillBuyerNotes(store, await allGiftPurchases(), true)).queued, 0);
  delete process.env.GIFT_BUYER_NOTE;
});

await ok("the staff route's backfill action is a dry run unless run is exactly \"yes\"", async () => {
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/ops/gifts/route");
  const post = async (body: unknown) => {
    const res = await route.POST(new NextRequest(`https://swaywellnessspa.com/api/ops/gifts/?key=${process.env.OPS_KEY}`, { method: "POST", body: JSON.stringify(body) }));
    return { status: res.status, body: (await res.json()) as any };
  };
  calls.length = 0;
  const dry = await post({ action: "note-backfill" });
  assert.deepEqual([dry.status, dry.body.dryRun, dry.body.queued], [200, true, 0]);
  assert.ok(dry.body.message.startsWith("Dry run: ") && dry.body.message.includes("Nothing was written."));
  for (const run of [true, "1", "true", "YES"]) assert.equal((await post({ action: "note-backfill", run })).status, 400);
  assert.equal(calls.length, 0);
});

// ---------------------------------------------------------------- an account with no name on it (12/16/2026)
const blank = () => ({ Id: "300", FirstName: "", LastName: "", Email: "nina@example.com", MobilePhone: "3035550100", Active: true, ClientCreditCard: null });
const updates = () => calls.filter((c) => c.path === "/client/updateclient");

await ok("a blank name is filled in, and only the blank part: a name already on the profile is never changed", async () => {
  clients = [blank(), { Id: "301", FirstName: "Lee", LastName: "", Email: "lee@example.com", Active: true, ClientCreditCard: null }, { Id: "302", FirstName: "Max", LastName: "Ray", Email: "max@example.com", Active: true, ClientCreditCard: null }];
  updateMode = "ok";
  calls.length = 0;
  assert.deepEqual(await fillBuyerName(larimer, "300", "Nina@Example.com", { firstName: " Nina ", lastName: "Park" }), { firstName: "Nina", lastName: "Park", written: true });
  assert.deepEqual(updates().map((c) => c.body), [{ Client: { Id: "300", FirstName: "Nina", LastName: "Park" }, CrossRegionalUpdate: false, Test: false }]);
  assert.deepEqual(await fillBuyerName(larimer, "301", "lee@example.com", { firstName: "Someone", lastName: "Else" }), { firstName: "Lee", lastName: "Else", written: true });
  assert.deepEqual(updates()[1].body.Client, { Id: "301", LastName: "Else" }, "only the blank last name");
  assert.deepEqual(await fillBuyerName(larimer, "302", "max@example.com", { firstName: "X", lastName: "Y" }), { firstName: "Max", lastName: "Ray", written: false });
  assert.equal(updates().length, 2, "a named profile isn't written to");
  // Another email's profile: refused, nothing written
  await assert.rejects(fillBuyerName(larimer, "302", "nina@example.com", { firstName: "X", lastName: "Y" }), (e: any) => e.code === "session");
  assert.equal(updates().length, 2);
});

await ok("Mindbody answers 500 after writing: read back once, the name is there, it counts; never written twice", async () => {
  clients = [blank()];
  calls.length = 0;
  updateMode = "500-after-write";
  assert.deepEqual(await fillBuyerName(larimer, "300", "nina@example.com", { firstName: "Nina", lastName: "Park" }), { firstName: "Nina", lastName: "Park", written: true });
  assert.equal(updates().length, 1);
  // A failure that wrote nothing, or a 200 that dropped the names: a clear message, still one write
  for (const mode of ["500", "drop"] as const) {
    clients = [blank()];
    calls.length = 0;
    updateMode = mode;
    await assert.rejects(fillBuyerName(larimer, "300", "nina@example.com", { firstName: "Nina", lastName: "Park" }), (e: any) => e.code === "profile" && /couldn't save your name/.test(e.message));
    assert.equal(updates().length, 1, mode);
  }
  updateMode = "ok";
});

await ok("the checkout's account step: a chosen account with no name asks for it and saves it; the one-page checkout fills it from the name typed", async () => {
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/gift-cards/[action]/route");
  const { saveSession } = await import("../lib/giftCards/auth");
  const { randomUUID } = await import("crypto");
  const cookie = (k: string) => `sway_gc_${k}_denver_larimer`;
  const call = async (action: string, body: Record<string, unknown>, jar: Record<string, string> = {}) => {
    const res = await route.POST(
      new NextRequest(`https://swaywellnessspa.com/api/gift-cards/${action}/`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://swaywellnessspa.com", host: "swaywellnessspa.com", cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ") },
        body: JSON.stringify({ slug: "denver-larimer", ...body }),
      }),
      { params: Promise.resolve({ action }) },
    );
    return { status: res.status, body: (await res.json()) as any };
  };
  // A buyer who verified their email (the code step) on a nameless account
  clients = [blank()];
  calls.length = 0;
  const session = { id: randomUUID(), slug: "denver-larimer", email: "nina@example.com", expires: Date.now() + 3600000 };
  await saveSession(store, session);
  const order = randomUUID();
  await store.put(`order-owner:${order}`, { email: "nina@example.com", slug: "denver-larimer" }, 3600);
  const jar = { [cookie("session")]: session.id, [cookie("order")]: order };
  const acct = await call("account", {}, jar);
  assert.deepEqual(acct.body.profiles.map((p: any) => [p.id, p.firstName, p.lastName]), [["300", "", ""]]);
  const chosen = await call("choose", { clientId: "300" }, jar);
  assert.deepEqual([chosen.status, chosen.body.profile.firstName, chosen.body.profile.lastName], [200, "", ""], "the page sees no name and asks for it");
  // Both names needed (no phone: this is not a new account)
  assert.equal((await call("profile", { profile: { firstName: "Nina", lastName: " " } }, jar)).body.error, "details");
  const saved = await call("profile", { profile: { firstName: "Nina", lastName: "Park" } }, jar);
  assert.deepEqual([saved.status, saved.body.profile], [200, { id: "300", firstName: "Nina", lastName: "Park", hasCard: false, cardLastFour: null }]);
  assert.deepEqual([clients[0].FirstName, clients[0].LastName, clients[0].MobilePhone], ["Nina", "Park", "3035550100"], "nothing else on the profile changed");
  // Now it has a name: the step can't rename it
  const again = await call("profile", { profile: { firstName: "Someone", lastName: "Else" } }, jar);
  assert.deepEqual([again.status, again.body.error], [409, "profile"]);
  assert.equal(updates().length, 1);
  assert.equal(calls.filter((c) => c.path === "/client/addclient").length, 0, "never a second account");

  // The one-page checkout (no code): the profile it finds has no name, the name typed goes on it
  clients = [blank()];
  calls.length = 0;
  const guest = await call("guest", { email: "nina@example.com", profile: { firstName: "Nina", lastName: "Park", mobilePhone: "303 555 0100" } });
  assert.deepEqual([guest.status, guest.body], [200, { active: true, existing: true, named: true }]);
  assert.deepEqual([clients[0].FirstName, clients[0].LastName], ["Nina", "Park"]);
  // A profile with a name keeps it (no write), and a failed write never stops the purchase
  calls.length = 0;
  const named = await call("guest", { email: "nina@example.com", profile: { firstName: "Other", lastName: "Name", mobilePhone: "303 555 0100" } });
  assert.deepEqual([named.status, named.body.named, updates().length, clients[0].FirstName], [200, undefined, 0, "Nina"]);
  clients = [blank()];
  updateMode = "500";
  const failed = await call("guest", { email: "nina@example.com", profile: { firstName: "Nina", lastName: "Park", mobilePhone: "303 555 0100" } });
  assert.deepEqual([failed.status, failed.body.active, failed.body.named], [200, true, undefined]);
  updateMode = "ok";
  clients = null;
});

await ok("no alert subject carries a name, an address or a card number", async () => {
  for (const a of alerts) assert.ok(!/@|Anna|Sam\b|\d{12}/.test(a.subject), a.subject);
});

console.warn = realWarn;
console.error = realError;
console.log(`\n${n} checks passed`);
