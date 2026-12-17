// Gift card emails end to end, with a stand-in for the mail service (Resend): what is sent, to whom, when,
// that nothing is ever sent twice, and what happens after (delivered, bounced, not sent).
// Run: npx tsx scripts/test-gift-delivery.mts
import assert from "node:assert/strict";

process.env.RESEND_API_KEY = "test";
// Mindbody is stubbed below (fetch); made-up staff credentials so a token is asked for
process.env.MINDBODY_STAFF_USER = "test";
process.env.MINDBODY_STAFF_PASS = "test";
process.env.MINDBODY_API_KEY = "test";
// The staff tools below (12/15/2026) are reached with the ops key; a made-up one for this run
process.env.OPS_KEY = "test-ops-key-0123456789abcdef0123";
for (const k of Object.keys(process.env)) if (/^(KV_|UPSTASH_|OPS_KV_|BONUS_|VERCEL)/.test(k)) delete process.env[k];
const { giftStore, sha256 } = await import("../lib/giftCards/store");
const { fulfillGift, confirmGiftDelivered, giftsToConfirm, receiptsToCheck, checkReceiptBounced, resendBouncedGift, giftResendFor } = await import("../lib/giftCards/delivery");
const { sendGiftCopy, sendBonusCopy, correctScheduledGift, correctScheduledBonus, correctBuyerEmail, opsLogFor, COPY_LIMIT } = await import("../lib/giftCards/corrections");
const { alert } = await import("../lib/giftCards/alerts");
const { opsAlertRecipients, OPS_ALERT_FALLBACK } = await import("../lib/ops/alertEmail");
const { findGiftOrders } = await import("../lib/giftCards/lookup");
const { issueBonusCode } = await import("../lib/giftCards/bonus");
const { giftBouncedEmail } = await import("../lib/giftCards/emails");
const { giftScheduledAt, giftDate } = await import("../lib/giftCards/schedule");
const { giftSite } = await import("../lib/giftCards/sites");

// ---------------------------------------------------------------- the stand-in mail service
type Sent = { id: string; key: string; to: string[]; subject: string; html: string; text: string; scheduled_at?: string; reply_to?: string };
const sent: Sent[] = [];
const events = new Map<string, string>();
let failNext = 0;
/** The mail service refuses to cancel a scheduled email */
let cancelFails = false;
/** Emails the mail service no longer has (it keeps about 30 days) */
const forgotten = new Set<string>();
/** Status reads the mail service answers 429 (rate limited) once; and when each status read arrived */
const limited = new Set<string>();
const reads: { id: string; at: number }[] = [];
const realFetch = globalThis.fetch;
/** The buyer's phone on their Mindbody profile ("" = none) */
let mbPhone = "720-555-0142";
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  // Mindbody, read-only here: the staff token and the buyer's profile (for the spa's "please call" note)
  if (url.startsWith("https://api.mindbodyonline.com/")) {
    if (url.includes("/usertoken/")) return new Response(JSON.stringify({ AccessToken: "test-token" }), { status: 200 });
    if (url.includes("/client/clients")) {
      const id = new URL(url).searchParams.get("request.clientIds") || "";
      return new Response(JSON.stringify({ Clients: [{ Id: id, MobilePhone: mbPhone, HomePhone: "" }] }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  }
  if (!url.startsWith("https://api.resend.com/")) return realFetch(input, init);
  if (init?.method === "POST" && url.endsWith("/cancel")) {
    const id = decodeURIComponent(url.split("/").slice(-2)[0]);
    if (cancelFails || events.get(id) !== "scheduled") return new Response(JSON.stringify({ message: "cannot cancel" }), { status: 422 });
    events.set(id, "canceled");
    return new Response(JSON.stringify({ id }), { status: 200 });
  }
  if (init?.method === "POST") {
    if (failNext > 0) {
      failNext--;
      return new Response(JSON.stringify({ message: "down" }), { status: 500 });
    }
    // A "[Preview]" carries no idempotency key: each one is its own email
    const key = String((init.headers as Record<string, string>)["Idempotency-Key"] ?? `preview-${sent.length + 1}`);
    // The real service answers a repeated key with the first email's id
    const before = sent.find((s) => s.key === key);
    if (before) return new Response(JSON.stringify({ id: before.id }), { status: 200 });
    const body = JSON.parse(String(init.body));
    const id = `em_${sent.length + 1}`;
    sent.push({ id, key, ...body });
    events.set(id, body.scheduled_at ? "scheduled" : "sent");
    return new Response(JSON.stringify({ id }), { status: 200 });
  }
  const id = decodeURIComponent(url.split("/").pop()!);
  reads.push({ id, at: Date.now() });
  if (limited.delete(id)) return new Response(JSON.stringify({ message: "rate limited" }), { status: 429 });
  if (forgotten.has(id)) return new Response(JSON.stringify({ message: "not found" }), { status: 404 });
  return new Response(JSON.stringify({ last_event: events.get(id) ?? "" }), { status: 200 });
}) as typeof fetch;

const store = giftStore();
let n = 0;
const ok = async (name: string, fn: () => Promise<void>) => { await fn(); n++; console.log("ok ", name); };
const days = (d: number) => new Date(Date.now() + d * 86400000);
const design = { id: 273, name: "Happy Holidays", occasions: ["Holiday"], image: "/gift-cards/art/x.jpg", thumbnail: "/gift-cards/art/x-t.jpg", printImage: "/gift-cards/art/x-p.jpg" };

async function purchase(order: string, over: Record<string, unknown> = {}, saleId = 9001, buyerEmail = "sam@example.com") {
  const gift = {
    productId: 100030, amount: 250, designId: 273, recipient: "Anna", recipientEmail: "anna@example.com", sender: "Sam", title: "A moment just for you",
    message: "Enjoy", deliveryDate: new Date().toISOString().slice(0, 10), payment: "new", id: "q", sessionId: "s", slug: "denver-larimer", siteId: "5739770", clientId: "100", expires: 0,
    product: { id: 100030, name: "Gift Card", value: 0, price: 0, custom: true, available: true, terms: "", designs: [design], version: "v" }, value: 250, cardLastFour: "4242",
    ...over,
  };
  await store.put(`purchase:${order}`, {
    email: buyerEmail, clientId: "100", quoteId: "q", startedAt: Date.now(), token: order.padEnd(64, "a").slice(0, 64).replace(/[^a-f0-9]/g, "b"),
    result: { state: "purchased", reference: `GIFT-${order.slice(0, 8).toUpperCase()}`, saleId, value: 250, amount: 250 },
    receipt: { saleId, barcode: `1757${order.replace(/\D/g, "").padEnd(8, "0").slice(0, 8)}`, value: 250, amount: 250 }, gift,
  }, 3600);
}
/** Lets the next status read through (statuses are read at most every 30 s) */
async function due(...keys: string[]) {
  for (const k of keys) {
    const d = await store.get<Record<string, unknown>>(k);
    if (d) await store.put(k, { ...d, checkedAt: 0 }, 3600);
  }
}
const mail = (order: string, kind: string) => sent.find((s) => s.key === `sway-${kind}:${order}`);

await ok("a gift for a later date with the bonus: four emails, the gift and the bonus held for the date, nothing sent twice", async () => {
  const when = days(3);
  when.setUTCHours(16, 0, 0, 0);
  const at = when.toISOString();
  const date = at.slice(0, 10);
  await purchase("order0001", { deliveryDate: date, scheduledAt: at, giftBonus: { who: "recipient", name: "Anna", email: "anna@example.com", date, scheduledAt: at } });
  const result = await fulfillGift(store, "order0001");
  assert.equal(sent.length, 4);
  const [gift, receipt, bonus, desk] = ["delivery", "receipt", "bonusmail", "spa-notice"].map((k) => mail("order0001", k)!);
  assert.deepEqual(gift.to, ["anna@example.com"]);
  assert.equal(gift.scheduled_at, at, "the gift waits for its date");
  assert.ok(gift.html.includes("Holiday bonus included") && gift.html.includes("Your bonus code arrives in a separate email."));
  assert.deepEqual(receipt.to, ["sam@example.com"]);
  assert.equal(receipt.scheduled_at, undefined, "the receipt goes right away");
  assert.ok(receipt.html.includes("Holiday bonus included") && receipt.text.includes("the bonus code to Anna (anna@example.com) on"));
  assert.deepEqual(bonus.to, ["anna@example.com"]);
  assert.equal(bonus.scheduled_at, at, "the bonus arrives with the gift, not before it");
  const code = /[ACDEFGHJKMNPQRTUVWXY34679]{4}-[ACDEFGHJKMNPQRTUVWXY34679]{4}/.exec(bonus.text)?.[0];
  assert.ok(code, "the bonus email carries the code");
  assert.ok(bonus.html.includes(code!) && bonus.html.includes("January 1 to April 30, 2027") && bonus.html.includes("Sway Larimer"));
  assert.ok(sent.indexOf(bonus) > sent.indexOf(gift), "the bonus is handed over after the gift");
  assert.deepEqual(desk.to, ["contact@swaywellnessspa.com"]);
  assert.equal(desk.reply_to, "sam@example.com");
  assert.ok(desk.text.includes(code!) && desk.text.includes("Holiday bonus"));
  // The desk's note carries the gift itself, to pass on when the recipient's address was wrong (the Spavia site, 11/30)
  assert.ok(desk.text.includes("#gift=") && desk.html.includes("Open the gift card"));
  assert.ok(!gift.html.includes(code!) && !receipt.html.includes(code!), "the code is only in the bonus email and the desk's note");
  assert.equal(result.deliveryCheckNeeded, false);
  assert.ok(result.delivery?.includes("scheduled for") && result.bonus?.includes("scheduled for"));

  // The purchase request runs delivery twice (once more after 3 s), the guest can ask again, the job can too
  await fulfillGift(store, "order0001");
  await fulfillGift(store, "order0001");
  assert.equal(sent.length, 4, "no email is sent twice");
  assert.equal(new Set(sent.map((s) => s.key)).size, 4);

  const list = (await giftsToConfirm(store)).filter((x) => x.item.order === "order0001");
  assert.equal(list.length, 1);
  assert.equal(list[0].item.at, Date.parse(at), "checked after its send time");
});

await ok("once that gift reaches the recipient, the buyer gets one note saying so", async () => {
  assert.equal(await confirmGiftDelivered(store, "order0001"), "waiting"); // still scheduled
  events.set(mail("order0001", "delivery")!.id, "delivered");
  await due("delivery:order0001", "bonusmail:order0001");
  assert.equal(await confirmGiftDelivered(store, "order0001"), "waiting"); // the bonus isn't in yet
  events.set(mail("order0001", "bonusmail")!.id, "delivered");
  await due("delivery:order0001", "bonusmail:order0001");
  assert.equal(await confirmGiftDelivered(store, "order0001"), "notified");
  const note = mail("order0001", "delivered")!;
  assert.deepEqual(note.to, ["sam@example.com"]);
  assert.equal(note.subject, "Your gift to Anna was delivered");
  assert.ok(note.text.includes("#gift="));
  const count = sent.length;
  assert.equal(await confirmGiftDelivered(store, "order0001"), "notified");
  assert.equal(sent.length, count, "one note, however often it is checked");
});

await ok("a gift sent right away that bounces: the buyer is told, with the gift link, once", async () => {
  await purchase("order0002", { recipientEmail: "ana@exampel.com" });
  const before = sent.length;
  const result = await fulfillGift(store, "order0002");
  assert.equal(sent.length - before, 3); // gift, receipt, the desk's note; no bonus on this one
  assert.equal(mail("order0002", "delivery")!.scheduled_at, undefined);
  assert.ok(!mail("order0002", "delivery")!.html.includes("Holiday bonus"));
  assert.ok(result.delivery?.includes("on its way"));
  const item = (await giftsToConfirm(store)).find((x) => x.item.order === "order0002")!.item;
  assert.ok(item.at > Date.now() && item.at <= Date.now() + 2 * 60000, "checked two minutes after sending");
  events.set(mail("order0002", "delivery")!.id, "bounced");
  await due("delivery:order0002");
  assert.equal(await confirmGiftDelivered(store, "order0002"), "failed");
  const note = mail("order0002", "bounced")!;
  assert.deepEqual(note.to, ["sam@example.com"]);
  assert.equal(note.subject, "Your gift to Anna didn't reach their inbox");
  assert.ok(note.text.includes("ana@exampel.com") && note.text.includes("#gift="));
  // The branded note (the Spavia site's, 11/30): safe, the bounced address in its own box, forward it; no apology, no resend promise
  assert.ok(note.html.includes("Your gift is safe") && note.html.includes("Email that bounced") && note.html.includes("sway-logo-white.png"));
  assert.ok(note.html.includes("Forward this email to Anna"));
  assert.ok(!/sorry|apolog/i.test(note.html + note.text));
  assert.ok(!note.text.includes("following up"), "told right away: no follow-up line");
  assert.ok(!/bonus/i.test(note.text + note.html), "no bonus on this order: the note says nothing about one");
  const count = sent.length;
  await due("delivery:order0002");
  assert.equal(await confirmGiftDelivered(store, "order0002"), "failed");
  assert.equal(sent.length, count);
});

await ok("a gift sent right away that arrives needs nothing more", async () => {
  await purchase("order0003");
  await fulfillGift(store, "order0003");
  events.set(mail("order0003", "delivery")!.id, "delivered");
  await due("delivery:order0003");
  const count = sent.length;
  assert.equal(await confirmGiftDelivered(store, "order0003"), "delivered");
  assert.equal(sent.length, count, "no extra email for a gift the buyer watched go out");
});

await ok("the buyer keeps the bonus and sends the gift to their own inbox: the gift email mentions it, the code comes right away", async () => {
  const today = new Date().toISOString().slice(0, 10);
  await purchase("order0004", { recipientEmail: "sam@example.com", giftBonus: { who: "self", name: "Sam", email: "sam@example.com", date: today } });
  await fulfillGift(store, "order0004");
  assert.ok(mail("order0004", "delivery")!.html.includes("Holiday bonus included"));
  const bonus = mail("order0004", "bonusmail")!;
  assert.deepEqual(bonus.to, ["sam@example.com"]);
  assert.equal(bonus.scheduled_at, undefined);
  assert.equal(bonus.subject, "Your free 30-minute express facial or massage at Sway Larimer");
  assert.ok(mail("order0004", "receipt")!.text.includes("You kept the bonus"));
});

await ok("the mail service is down: nothing is lost, the order goes on the retry list, and the retry sends each email once", async () => {
  await purchase("order0005", { giftBonus: { who: "recipient", name: "Anna", email: "anna@example.com", date: new Date().toISOString().slice(0, 10) } });
  const before = sent.length;
  failNext = 99;
  const down = await fulfillGift(store, "order0005");
  assert.equal(sent.length, before);
  assert.equal(down.deliveryCheckNeeded, true);
  assert.ok((await store.smembers("deliveries")).includes("order0005"), "the reconcile job will retry it");
  assert.ok(!(await giftsToConfirm(store)).some((x) => x.item.order === "order0005"), "nothing to check until it has actually been sent");
  failNext = 0;
  // The send lock from the failed try clears by itself; here it has already been released
  const up = await fulfillGift(store, "order0005");
  assert.equal(sent.length - before, 4);
  assert.equal(up.deliveryCheckNeeded, false);
  assert.ok(!(await store.smembers("deliveries")).includes("order0005"));
  assert.ok((await giftsToConfirm(store)).some((x) => x.item.order === "order0005"));
  // The same card kept the same code across the failed and the successful run
  const code = /[ACDEFGHJKMNPQRTUVWXY34679]{4}-[ACDEFGHJKMNPQRTUVWXY34679]{4}/.exec(mail("order0005", "bonusmail")!.text)![0];
  await fulfillGift(store, "order0005");
  assert.equal(sent.length - before, 4);
  assert.ok(mail("order0005", "spa-notice")!.text.includes(code));
});

// ================================================================ staff tools (12/15/2026)
// A Larimer buyer's gift and bonus were both "delivered" and the recipient never saw them: the only
// resend needed a bounce. lib/giftCards/corrections.ts, lib/giftCards/lookup.ts, /api/ops/gifts/.
const CODE = /[ACDEFGHJKMNPQRTUVWXY34679]{4}-[ACDEFGHJKMNPQRTUVWXY34679]{4}/;
const today = () => giftDate("America/Denver");
const dayIn = (d: number) => new Date(Date.parse(today()) + d * 86400000).toISOString().slice(0, 10);
const at9 = (d: number) => giftScheduledAt(dayIn(d), "America/Denver")!;
const larimer = giftSite("denver-larimer")!;
const byKey = (start: string) => sent.filter((s) => s.key.startsWith(`sway-${start}`));
const record = <T = any>(key: string) => store.get<T>(key);
/** The shared bonus-code database Atlas reads, as a stand-in: what was asked of it, and its records */
function atlas() {
  const hashes = new Map<string, Record<string, string>>();
  const commands: string[] = [];
  const db = (async (command: (string | number)[]) => {
    const [op, key, ...rest] = command.map(String);
    commands.push(op);
    if (op === "HGET") return hashes.get(key)?.[rest[0]] ?? null;
    if (op === "HSET") {
      const h = hashes.get(key) ?? {};
      for (let i = 0; i + 1 < rest.length; i += 2) h[rest[i]] = rest[i + 1];
      hashes.set(key, h);
      return rest.length / 2;
    }
    throw new Error(`the staff tools must never run ${op} on the bonus database`);
  }) as import("../lib/giftCards/bonus").SharedBonusDb;
  return { db, hashes, commands };
}
const bonusCodeOf = (order: string) => CODE.exec(mail(order, "bonusmail")!.text)![0];

await ok("a copy of a delivered gift: the same email again, once per press, the original untouched", async () => {
  await purchase("order0010");
  await fulfillGift(store, "order0010");
  const first = mail("order0010", "delivery")!;
  events.set(first.id, "delivered");
  await due("delivery:order0010");
  assert.equal(await confirmGiftDelivered(store, "order0010"), "delivered");
  const before = { delivery: await record("delivery:order0010"), purchase: await record("purchase:order0010"), codes: await store.smembers("bonus:codes") };
  const count = sent.length;

  // Two presses at once: one email
  const [a, b] = await Promise.all([sendGiftCopy(store, "order0010", undefined), sendGiftCopy(store, "order0010", undefined)]);
  assert.equal([a, b].filter((x) => x.ok).length, 1, "one of two presses sends");
  assert.equal([a, b].find((x) => !x.ok)!.status, 429);
  assert.equal(sent.length, count + 1);
  const copy = sent[sent.length - 1];
  assert.equal(copy.key, `sway-delivery:order0010:copy:1:${sha256("anna@example.com").slice(0, 16)}`);
  assert.deepEqual(copy.to, ["anna@example.com"]);
  assert.equal(copy.html, first.html, "the stored email, unchanged: same card number, design and message");
  assert.equal(copy.subject, first.subject);
  assert.equal(copy.scheduled_at, undefined);
  assert.ok([a, b].find((x) => x.ok)!.note.includes("same address as before"), "staff are told a second try at the same address may be filtered too");
  // A third press a moment later: still nothing more to that address
  assert.equal((await sendGiftCopy(store, "order0010", "anna@example.com")).status, 429);
  assert.equal(sent.length, count + 1);

  // A new address needs the buyer's confirmation; a likely typo is stopped, never changed
  const unconfirmed = await sendGiftCopy(store, "order0010", "anna@work.example.org");
  assert.equal(unconfirmed.ok, false);
  assert.ok(unconfirmed.note.includes("buyer has confirmed"));
  const typo = await sendGiftCopy(store, "order0010", "anna@gmial.com", { confirmed: "buyer" });
  assert.equal(typo.ok, false);
  assert.equal(typo.hint, "anna@gmail.com");
  assert.equal(sent.length, count + 1, "nothing went to an unconfirmed or doubtful address");
  const other = await sendGiftCopy(store, "order0010", " Anna@Work.Example.org ", { confirmed: "buyer" });
  assert.equal(other.ok, true);
  assert.deepEqual(sent[sent.length - 1].to, ["anna@work.example.org"]);
  assert.equal(sent[sent.length - 1].html, first.html);
  const asTyped = await sendGiftCopy(store, "order0010", "anna@gmial.com", { confirmed: "buyer", typoOk: true });
  assert.equal(asTyped.ok, true);
  assert.deepEqual(sent[sent.length - 1].to, ["anna@gmial.com"], "kept exactly as typed when staff say so");
  // The buyer's own address is on the order: no tick needed
  assert.equal((await sendGiftCopy(store, "order0010", "sam@example.com")).ok, true);
  assert.equal(sent.length, count + 4);

  // The original record, the order and the gift page's address are exactly as they were
  assert.deepEqual(await record("delivery:order0010"), before.delivery);
  assert.deepEqual(await record("purchase:order0010"), before.purchase);
  assert.deepEqual(await store.smembers("bonus:codes"), before.codes);
  assert.equal(await confirmGiftDelivered(store, "order0010"), "delivered", "the delivery check still follows the original email");

  // A preview goes to a staff inbox only, and counts for nothing
  assert.equal((await sendGiftCopy(store, "order0010", undefined, { previewTo: "someone@gmail.com" })).status, 400);
  const preview = await sendGiftCopy(store, "order0010", "new@person.example.org", { confirmed: "buyer", previewTo: "Desk@SwayWellnessSpa.com" });
  assert.equal(preview.ok && preview.preview, true);
  assert.deepEqual(sent[sent.length - 1].to, ["desk@swaywellnessspa.com"]);
  assert.ok(sent[sent.length - 1].subject.startsWith("[Preview] "));
  assert.equal(await record("copy-count:order0010:gift"), 4);

  // Five copies per order, then a clear no
  assert.equal((await sendGiftCopy(store, "order0010", "fifth@person.example.org", { confirmed: "buyer" })).ok, true);
  const sixth = await sendGiftCopy(store, "order0010", "sixth@person.example.org", { confirmed: "buyer" });
  assert.equal(sixth.ok, false);
  assert.equal(sixth.status, 429);
  assert.ok(sixth.note.includes(`${COPY_LIMIT} times`) && sixth.note.includes("gift link"));
  assert.equal(byKey("delivery:order0010:copy:").length, COPY_LIMIT);

  // Every send is on the order: what, when, the address's hash (never the address)
  const log = await opsLogFor(store, "order0010");
  assert.equal(log.filter((e) => e.kind === "gift-copy").length, COPY_LIMIT);
  assert.equal(log.filter((e) => e.kind === "gift-copy-preview").length, 1);
  assert.ok(log.every((e) => /^[a-f0-9]{16}$/.test(e.toHash) && e.at > 0) && !JSON.stringify(log).includes("@"));
});

await ok("a copy the mail service didn't take: nothing changes, and the same press later sends it once", async () => {
  await purchase("order0011");
  await fulfillGift(store, "order0011");
  events.set(mail("order0011", "delivery")!.id, "delivered");
  const count = sent.length;
  failNext = 1;
  const down = await sendGiftCopy(store, "order0011", undefined);
  assert.equal(down.ok, false);
  assert.equal(down.status, 502);
  assert.equal(sent.length, count);
  assert.equal(await record("copy-count:order0011:gift"), null, "a copy that didn't go doesn't use up the limit");
  const up = await sendGiftCopy(store, "order0011", undefined);
  assert.equal(up.ok, true);
  assert.equal(byKey("delivery:order0011:copy:1:").length, 1, "the retry used the same send key: it can't go twice");
  assert.equal(up.copies, 1);
});

await ok("a gift still scheduled, or one that bounced, is corrected, never copied", async () => {
  await purchase("order0012", { deliveryDate: dayIn(3), scheduledAt: at9(3) });
  await fulfillGift(store, "order0012");
  const count = sent.length;
  const scheduled = await sendGiftCopy(store, "order0012", undefined);
  assert.equal(scheduled.ok, false);
  assert.ok(scheduled.note.includes("scheduled"));
  const bounced = await sendGiftCopy(store, "order0002", "sam@example.com");
  assert.equal(bounced.ok, false);
  assert.ok(bounced.note.includes("bounced"));
  assert.equal(sent.length, count);
  assert.equal((await sendBonusCopy(store, "order0012", undefined, {}, null)).note, "This order has no holiday bonus.");
});

await ok("a copy of the holiday bonus email: the same code, never a new one, and a new address goes on the bonus record in both databases", async () => {
  await purchase("order0013", { giftBonus: { who: "recipient", name: "Anna", email: "anna@example.com", date: today() } });
  await fulfillGift(store, "order0013");
  const first = mail("order0013", "bonusmail")!;
  const code = bonusCodeOf("order0013");
  events.set(mail("order0013", "delivery")!.id, "delivered");
  events.set(first.id, "delivered");
  const barcode = (await record("purchase:order0013")).receipt.barcode;
  const shared = atlas();
  shared.hashes.set(`bonus:code:${code}`, { site_id: larimer.siteId, recipient_email: "anna@example.com", status: "active" });
  const before = { mail: await record("bonusmail:order0013"), purchase: await record("purchase:order0013"), codes: (await store.smembers("bonus:codes")).length };

  // To the buyer: the code is theirs to forward, the record stays
  const toBuyer = await sendBonusCopy(store, "order0013", "sam@example.com", {}, shared.db);
  assert.equal(toBuyer.ok, true);
  assert.equal(toBuyer.bonusRecord, undefined);
  assert.equal((await record(`bonus:code:${code}`)).recipient_email, "anna@example.com");
  // To a new address the buyer confirmed
  assert.equal((await sendBonusCopy(store, "order0013", "anna.home@example.org", {}, shared.db)).ok, false);
  const out = await sendBonusCopy(store, "order0013", "anna.home@example.org", { confirmed: "buyer" }, shared.db);
  assert.equal(out.ok, true);
  assert.deepEqual(out.bonusRecord, { local: true, shared: true });
  const copy = sent[sent.length - 1];
  assert.deepEqual(copy.to, ["anna.home@example.org"]);
  assert.equal(copy.html, first.html);
  assert.ok(copy.text.includes(code), "the same bonus code");
  assert.equal(copy.key, `sway-bonusmail:order0013:copy:2:${sha256("anna.home@example.org").slice(0, 16)}`);
  // The desk's records follow the address; the code, its status and everything else stay
  assert.equal((await record(`bonus:code:${code}`)).recipient_email, "anna.home@example.org");
  assert.equal((await record(`bonus:code:${code}`)).code, code);
  assert.deepEqual(shared.hashes.get(`bonus:code:${code}`), { site_id: larimer.siteId, recipient_email: "anna.home@example.org", status: "active" });
  // Never issued again: no issue script ran, no second code exists, and asking for the card's code returns the one it has
  assert.ok(!shared.commands.includes("EVAL") && shared.commands.every((c) => c === "HGET" || c === "HSET"));
  assert.equal((await store.smembers("bonus:codes")).length, before.codes);
  assert.equal(await record(`bonus:card:${larimer.siteId}:${barcode}`), code);
  const again = await issueBonusCode(store, { site: larimer, saleId: 9001, barcode, value: 250, buyerName: "Sam", buyerEmail: "sam@example.com", bonus: before.purchase.gift.giftBonus, purchasedAt: new Date() }, null);
  assert.deepEqual(again, { code, created: false }, "one code per card, however often it is asked for");
  // The original bonus email's record and the order are as they were
  assert.deepEqual(await record("bonusmail:order0013"), before.mail);
  assert.deepEqual(await record("purchase:order0013"), before.purchase);
  // Another site's code is never written to
  shared.hashes.get(`bonus:code:${code}`)!.site_id = "999";
  const foreign = await sendBonusCopy(store, "order0013", "third@example.org", { confirmed: "buyer" }, shared.db);
  assert.deepEqual(foreign.bonusRecord, { local: true, shared: false });
  assert.equal(shared.hashes.get(`bonus:code:${code}`)!.recipient_email, "anna.home@example.org");
});

await ok("a scheduled gift, corrected: name, address and date, with the bonus that goes with it moved the same way", async () => {
  const when = at9(3);
  await purchase("order0014", { deliveryDate: dayIn(3), scheduledAt: when, recipient: "Oliva", giftBonus: { who: "recipient", name: "Oliva", email: "anna@example.com", date: dayIn(3), scheduledAt: when } });
  await fulfillGift(store, "order0014");
  const gift1 = mail("order0014", "delivery")!;
  const bonus1 = mail("order0014", "bonusmail")!;
  const code = bonusCodeOf("order0014");
  const shared = atlas();
  shared.hashes.set(`bonus:code:${code}`, { site_id: larimer.siteId, recipient_name: "Oliva", recipient_email: "anna@example.com", delivery_date: dayIn(3) });
  const token = (await record("purchase:order0014")).token;

  // A preview first: to a staff inbox, nothing cancelled, nothing changed
  const preview = await correctScheduledGift(store, "order0014", { recipient: "Olivia" }, { previewTo: "desk@swaywellnessspa.com" }, shared.db);
  assert.equal(preview.ok && preview.preview, true);
  assert.equal(events.get(gift1.id), "scheduled");
  assert.equal((await record("purchase:order0014")).gift.recipient, "Oliva");
  const previews = sent.slice(-2);
  assert.ok(previews.every((p) => p.subject.startsWith("[Preview] ") && p.to[0] === "desk@swaywellnessspa.com" && p.scheduled_at === undefined));
  assert.ok(previews[0].html.includes("Olivia, Sam sent you") && previews[1].html.includes("Olivia, Sam sent you a free"));

  // 1) the name
  const named = await correctScheduledGift(store, "order0014", { recipient: "Olivia" }, {}, shared.db);
  assert.equal(named.ok, true, named.note);
  assert.equal(events.get(gift1.id), "canceled");
  assert.equal(events.get(bonus1.id), "canceled");
  const gift2 = byKey("delivery:order0014:fix:1:")[0];
  const bonus2 = byKey("bonusmail:order0014:fix:1:")[0];
  assert.ok(gift2.html.includes("Olivia, Sam sent you a $250 gift card") && !gift2.html.includes("Oliva,"));
  assert.ok(gift2.html.includes("Your bonus code arrives in a separate email."), "the gift email still mentions the bonus that goes to the same inbox");
  assert.equal(gift2.scheduled_at, when);
  assert.deepEqual(gift2.to, ["anna@example.com"]);
  assert.ok(bonus2.html.includes("Olivia, Sam sent you a free") && bonus2.text.includes(code), "the bonus email takes the name and keeps its code");
  assert.equal(bonus2.scheduled_at, when);
  assert.ok(sent.indexOf(bonus2) > sent.indexOf(gift2));
  let p = await record("purchase:order0014");
  assert.equal(p.gift.recipient, "Olivia");
  assert.equal(p.gift.giftBonus.name, "Olivia");
  assert.equal((await record(`issued:${sha256(token)}`)).recipient, "Olivia", "the gift page shows the corrected name");
  assert.equal((await record("delivery:order0014")).id, gift2.id, "later checks follow the new email");
  assert.equal((await record("bonusmail:order0014")).id, bonus2.id);
  assert.equal(shared.hashes.get(`bonus:code:${code}`)!.recipient_name, "Olivia");
  // The same correction again has nothing to do, and sends nothing
  const count = sent.length;
  assert.equal((await correctScheduledGift(store, "order0014", { recipient: "Olivia" }, {}, shared.db)).status, 400);
  assert.equal(sent.length, count);

  // 2) the address: only with the buyer's confirmation; the bonus was going to the same inbox, so it follows
  assert.equal((await correctScheduledGift(store, "order0014", { recipientEmail: "olivia@example.org" }, {}, shared.db)).ok, false);
  assert.equal(events.get(gift2.id), "scheduled", "a refused correction cancels nothing");
  const moved = await correctScheduledGift(store, "order0014", { recipientEmail: "olivia@example.org" }, { confirmed: "buyer" }, shared.db);
  assert.equal(moved.ok, true, moved.note);
  const gift3 = byKey("delivery:order0014:fix:2:")[0];
  const bonus3 = byKey("bonusmail:order0014:fix:2:")[0];
  assert.deepEqual([gift3.to, bonus3.to], [["olivia@example.org"], ["olivia@example.org"]]);
  assert.equal(events.get(gift2.id), "canceled");
  assert.equal(events.get(bonus2.id), "canceled");
  p = await record("purchase:order0014");
  assert.equal(p.gift.recipientEmail, "olivia@example.org");
  assert.equal(p.gift.giftBonus.email, "olivia@example.org");
  assert.equal((await record(`bonus:code:${code}`)).recipient_email, "olivia@example.org");
  assert.equal(shared.hashes.get(`bonus:code:${code}`)!.recipient_email, "olivia@example.org");

  // 3) the date: the gift AND its bonus move to 9 a.m. Mountain on the new day (the Spavia site moves only the gift)
  assert.equal((await correctScheduledGift(store, "order0014", { deliveryDate: today() }, {}, shared.db)).status, 400);
  assert.equal((await correctScheduledGift(store, "order0014", { deliveryDate: dayIn(40) }, {}, shared.db)).status, 400);
  const later = await correctScheduledGift(store, "order0014", { deliveryDate: dayIn(6) }, {}, shared.db);
  assert.equal(later.ok, true, later.note);
  const gift4 = byKey("delivery:order0014:fix:3:")[0];
  const bonus4 = byKey("bonusmail:order0014:fix:3:")[0];
  assert.equal(gift4.scheduled_at, at9(6));
  assert.equal(bonus4.scheduled_at, at9(6), "the bonus never stays behind on the old day");
  assert.equal(events.get(gift3.id), "canceled");
  assert.equal(events.get(bonus3.id), "canceled");
  p = await record("purchase:order0014");
  assert.deepEqual([p.gift.deliveryDate, p.gift.scheduledAt, p.gift.giftBonus.date, p.gift.giftBonus.scheduledAt], [dayIn(6), at9(6), dayIn(6), at9(6)]);
  assert.equal(shared.hashes.get(`bonus:code:${code}`)!.delivery_date, dayIn(6));
  const checks = (await giftsToConfirm(store)).filter((x) => x.item.order === "order0014");
  assert.deepEqual(checks.map((x) => x.item.at), [Date.parse(at9(6))], "checked after its new send time, and only then");
  // One card, one code, through all of it
  assert.ok([bonus2, bonus3, bonus4].every((b) => b.text.includes(code)) && !shared.commands.includes("EVAL"));
  assert.equal(await confirmGiftDelivered(store, "order0014"), "waiting");
  // A rerun of fulfillGift (the buyer's status check) sends nothing and keeps the corrections
  const total = sent.length;
  const status = await fulfillGift(store, "order0014");
  assert.equal(sent.length, total);
  assert.ok(status.delivery?.includes("olivia@example.org"));
});

await ok("a date can't be moved when the bonus that goes with the gift can't move with it, or the mail service won't cancel: nothing changes", async () => {
  const when = at9(4);
  await purchase("order0015", { deliveryDate: dayIn(4), scheduledAt: when, giftBonus: { who: "recipient", name: "Anna", email: "anna@example.com", date: dayIn(4), scheduledAt: when } });
  await fulfillGift(store, "order0015");
  const gift = mail("order0015", "delivery")!;
  const bonus = mail("order0015", "bonusmail")!;
  const before = await record("purchase:order0015");
  const count = sent.length;
  // The mail service refuses to cancel
  cancelFails = true;
  const stuck = await correctScheduledGift(store, "order0015", { deliveryDate: dayIn(7) }, {}, null);
  cancelFails = false;
  assert.equal(stuck.ok, false);
  assert.equal(stuck.status, 502);
  assert.deepEqual([events.get(gift.id), events.get(bonus.id)], ["scheduled", "scheduled"]);
  // The bonus email already went out on its own (it is no longer waiting)
  const b = await record("bonusmail:order0015");
  const { scheduled_at: _gone, ...payload } = b.payload;
  await store.put("bonusmail:order0015", { ...b, payload }, 3600);
  const refused = await correctScheduledGift(store, "order0015", { deliveryDate: dayIn(7) }, {}, null);
  assert.equal(refused.ok, false);
  assert.ok(refused.note.includes("holiday bonus") && refused.note.includes("Nothing was changed"));
  assert.equal(events.get(gift.id), "scheduled");
  assert.equal(sent.length, count);
  assert.deepEqual(await record("purchase:order0015"), before);
  // A gift that already went out and didn't bounce has nothing to correct
  assert.ok((await correctScheduledGift(store, "order0010", { recipient: "Ann" }, {}, null)).note.includes("send a copy"));
});

await ok("a bounced gift, corrected by staff: sent now to the new address, and a second bounce tells the buyer again", async () => {
  // order0002 bounced above (ana@exampel.com) and the buyer has their note
  const again = await correctScheduledGift(store, "order0002", { recipientEmail: "ana@exampel.com" }, { confirmed: "buyer", typoOk: true }, null);
  assert.equal(again.status, 400, "never back to the address that bounced");
  assert.equal((await correctScheduledGift(store, "order0002", { deliveryDate: dayIn(3) }, {}, null)).status, 400);
  const fixed = await correctScheduledGift(store, "order0002", { recipientEmail: "anna@example.com" }, { confirmed: "buyer" }, null);
  assert.equal(fixed.ok, true, fixed.note);
  const resent = byKey("delivery:order0002:fix:1:")[0];
  assert.deepEqual(resent.to, ["anna@example.com"]);
  assert.equal(resent.scheduled_at, undefined);
  assert.equal((await record("purchase:order0002")).gift.recipientEmail, "anna@example.com");
  assert.ok((await giftsToConfirm(store)).some((x) => x.item.order === "order0002"), "checked again in a couple of minutes");
  events.set(resent.id, "bounced");
  await due("delivery:order0002");
  assert.equal(await confirmGiftDelivered(store, "order0002"), "failed");
  const second = sent.find((s) => s.key === `sway-bounced:order0002:${sha256("anna@example.com").slice(0, 16)}`)!;
  assert.ok(second.text.includes("anna@example.com"), "one notice per bounced address");
});

await ok("the address of a bonus email, corrected on its own: scheduled (same time, same code) or bounced (sent now)", async () => {
  const when = at9(5);
  await purchase("order0016", { deliveryDate: dayIn(5), scheduledAt: when, giftBonus: { who: "recipient", name: "Anna", email: "anna@example.com", date: dayIn(5), scheduledAt: when } });
  await fulfillGift(store, "order0016");
  const gift = mail("order0016", "delivery")!;
  const bonus = mail("order0016", "bonusmail")!;
  const code = bonusCodeOf("order0016");
  const shared = atlas();
  shared.hashes.set(`bonus:code:${code}`, { site_id: larimer.siteId, recipient_email: "anna@example.com" });
  assert.equal((await correctScheduledBonus(store, "order0016", "anna@home.example.org", {}, shared.db)).ok, false, "a new address needs the buyer's confirmation");
  assert.equal((await correctScheduledBonus(store, "order0016", "anna@example.com", { confirmed: "buyer" }, shared.db)).status, 400);
  const out = await correctScheduledBonus(store, "order0016", "anna@home.example.org", { confirmed: "buyer" }, shared.db);
  assert.equal(out.ok, true, out.note);
  const moved = byKey("bonusmail:order0016:fix:1:")[0];
  assert.deepEqual(moved.to, ["anna@home.example.org"]);
  assert.equal(moved.scheduled_at, when);
  assert.ok(moved.text.includes(code));
  assert.equal(events.get(bonus.id), "canceled");
  assert.equal(events.get(gift.id), "scheduled", "the gift's own email is not touched");
  assert.equal((await record("purchase:order0016")).gift.giftBonus.email, "anna@home.example.org");
  assert.equal((await record("purchase:order0016")).gift.recipientEmail, "anna@example.com");
  assert.equal((await record(`bonus:code:${code}`)).recipient_email, "anna@home.example.org");
  assert.equal(shared.hashes.get(`bonus:code:${code}`)!.recipient_email, "anna@home.example.org");
  assert.equal((await record("bonusmail:order0016")).id, moved.id);
  // The gift's date can still be moved afterwards, and the bonus goes along to its own address
  const later = await correctScheduledGift(store, "order0016", { deliveryDate: dayIn(8) }, {}, shared.db);
  assert.equal(later.ok, true, later.note);
  assert.deepEqual(byKey("bonusmail:order0016:fix:2:")[0].to, ["anna@home.example.org"]);
  assert.equal(byKey("bonusmail:order0016:fix:2:")[0].scheduled_at, at9(8));
});

await ok("a bonus email that bounces: the buyer gets the code to forward, once, and staff can send it to the right address", async () => {
  // The buyer typed a different (wrong) address for... the bonus only: the gift arrives, the bonus bounces
  await purchase("order0017", { giftBonus: { who: "recipient", name: "Anna", email: "anna@exampel.com", date: today() } });
  await fulfillGift(store, "order0017");
  const code = bonusCodeOf("order0017");
  events.set(mail("order0017", "delivery")!.id, "delivered");
  events.set(mail("order0017", "bonusmail")!.id, "bounced");
  await due("delivery:order0017", "bonusmail:order0017");
  assert.equal(await confirmGiftDelivered(store, "order0017"), "failed");
  const note = mail("order0017", "bonus-bounced")!;
  assert.deepEqual(note.to, ["sam@example.com"]);
  assert.equal(note.subject, "Your holiday bonus for Anna didn't reach their inbox");
  for (const body of [note.html, note.text]) assert.ok(body.includes(code) && body.includes("anna@exampel.com") && body.includes("Forward this email to Anna"));
  assert.ok(note.html.includes("only at Sway Larimer") || note.html.includes("Only at Sway Larimer"));
  assert.ok(!/sorry|apolog/i.test(note.html + note.text) && !/[—]/.test(note.text));
  assert.equal(mail("order0017", "bounced"), undefined, "the gift arrived: no gift bounce note");
  const count = sent.length;
  await due("delivery:order0017", "bonusmail:order0017");
  assert.equal(await confirmGiftDelivered(store, "order0017"), "failed");
  assert.equal(sent.length, count, "one note, however often it is checked");
  // Staff send it to the right address: now, with the same code; a bounce there gets its own note
  const fixed = await correctScheduledBonus(store, "order0017", "anna@example.com", { confirmed: "buyer" }, null);
  assert.equal(fixed.ok, true, fixed.note);
  const resent = byKey("bonusmail:order0017:fix:1:")[0];
  assert.ok(resent.text.includes(code) && resent.scheduled_at === undefined);
  events.set(resent.id, "bounced");
  await due("delivery:order0017", "bonusmail:order0017");
  assert.equal(await confirmGiftDelivered(store, "order0017"), "failed");
  assert.ok(sent.some((s) => s.key === `sway-bonus-bounced:order0017:${sha256("anna@example.com").slice(0, 16)}`), "one notice per bounced address");

  // A bonus the buyer kept that bounces at the buyer's own address: no note there (it would bounce too); the team's alert asks a person
  await purchase("order0018", { giftBonus: { who: "self", name: "Sam", email: "sam@example.com", date: today() } });
  await fulfillGift(store, "order0018");
  events.set(mail("order0018", "delivery")!.id, "delivered");
  events.set(mail("order0018", "bonusmail")!.id, "bounced");
  await due("delivery:order0018", "bonusmail:order0018");
  const before = sent.length;
  assert.equal(await confirmGiftDelivered(store, "order0018"), "failed");
  assert.equal(sent.length, before);
});

await ok("the gift and its bonus bounce at the same address: one note to the buyer, carrying the gift link AND the bonus code", async () => {
  await purchase("order0019", { recipientEmail: "anna@exampel.com", giftBonus: { who: "recipient", name: "Anna", email: "anna@exampel.com", date: today() } });
  await fulfillGift(store, "order0019");
  const code = bonusCodeOf("order0019");
  events.set(mail("order0019", "delivery")!.id, "bounced");
  events.set(mail("order0019", "bonusmail")!.id, "bounced");
  await due("delivery:order0019", "bonusmail:order0019");
  assert.equal(await confirmGiftDelivered(store, "order0019"), "failed");
  const note = mail("order0019", "bounced")!;
  assert.ok(note.text.includes(`Holiday bonus code: ${code}`) && note.html.includes(code) && note.text.includes("#gift="));
  assert.ok(note.html.includes("The bonus code above isn&#39;t resent: share it with them yourself."));
  assert.ok(note.text.includes("only at Sway Larimer") && note.text.includes("January 1 to April 30, 2027"));
  assert.equal(mail("order0019", "bonus-bounced"), undefined, "the code is already in the gift's note: no second email");
  assert.ok(!/sorry|apolog/i.test(note.html + note.text));
});

await ok("the bounce note itself (the Spavia site's gift-bounced-bonus test): the code only when there is one to show", async () => {
  const base = { spa: { name: "Sway RiNo" }, senderName: "Pat", recipientName: "Sam", bouncedEmail: "sam@gmial.com", value: 200, giftUrl: "https://swaywellnessspa.com/locations/denver-rino/gift-cards/checkout/#gift=abc", logoUrl: "https://swaywellnessspa.com/gift-cards/sway-logo-white.png" };
  const withCode = giftBouncedEmail({ ...base, bonus: { code: "HX7K-QD4M" } });
  for (const body of [withCode.html, withCode.text]) {
    assert.match(body, /HX7K-QD4M/);
    assert.match(body, /only at Sway RiNo/);
  }
  assert.match(withCode.text, /Holiday bonus code: HX7K-QD4M/);
  const plain = giftBouncedEmail(base);
  assert.doesNotMatch(plain.html, /Holiday bonus code/);
  assert.doesNotMatch(plain.text, /bonus/i);
  // Until 12/15/2026 this flag made the note tell the buyer to share a code it never showed
  const flagOnly = giftBouncedEmail({ ...base, bonusSameAddress: true, resendUrl: `${base.giftUrl}&resend=1` });
  assert.doesNotMatch(flagOnly.html + flagOnly.text, /bonus/i);
});

// ---------------------------------------------------------------- the lookup and its route
const ORDER = "ab12cd34-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
await ok("find an order by name, email, reference or Mindbody sale number, and see what was sent and where it stands", async () => {
  await purchase(ORDER, { recipient: "Zelda Quartz", recipientEmail: "zelda@quartz-co.example", sender: "Pat Marlowe", giftBonus: { who: "recipient", name: "Zelda Quartz", email: "zelda@quartz-co.example", date: today() } }, 13563, "pat@marlowe.example");
  await store.put(`sale-claim:${larimer.siteId}:13563`, ORDER, 3600);
  await fulfillGift(store, ORDER);
  const [gift, receipt, bonus] = ["delivery", "receipt", "bonusmail"].map((k) => mail(ORDER, k)!);
  for (const m of [gift, receipt, bonus]) events.set(m.id, "delivered");
  const copied = await sendGiftCopy(store, ORDER, "zelda.home@example.org", { confirmed: "buyer" });
  assert.equal(copied.ok, true, copied.note);
  const snapshot = JSON.stringify([await record(`purchase:${ORDER}`), await record(`delivery:${ORDER}`), await record(`bonusmail:${ORDER}`)]);

  for (const query of [{ q: "zelda" }, { q: "QUARTZ zelda" }, { q: "pat@marlowe.example" }, { q: "marlowe" }, { q: "zelda@quartz-co.example" }, { q: "GIFT-AB12CD34" }, { q: "13563" }, { order: "GIFT-AB12CD34" }, { order: "ab12cd34" }, { sale: "13563" }, { sale: "#13563" }, { q: "zelda", loc: "denver-larimer", day: today() }]) {
    const found = await findGiftOrders(store, query);
    assert.deepEqual(found.orders.map((o) => o.order), [ORDER], JSON.stringify(query));
  }
  for (const query of [{ q: "zelda", loc: "denver-rino" }, { q: "zelda", day: "2026-01-01" }, { q: "zelda nobody" }, { sale: "999999" }, { order: "ffffffff" }, { order: "not an order" }])
    assert.equal((await findGiftOrders(store, query)).orders.length, 0, JSON.stringify(query));
  assert.ok((await findGiftOrders(store, {})).orders.length > 10, "nothing to search for: the newest orders");
  assert.ok((await findGiftOrders(store, { q: "anna", limit: 3 })).matched > 3);

  const o = (await findGiftOrders(store, { q: "zelda" })).orders[0];
  assert.equal(o.ref, "GIFT-AB12CD34");
  assert.deepEqual([o.location.name, o.amount, o.value, o.saleId, o.day, o.state], ["Sway Larimer", 250, 250, 13563, today(), "purchased"]);
  assert.deepEqual(o.buyer, { name: "Pat Marlowe", email: "pat@marlowe.example" });
  assert.deepEqual(o.recipient, { name: "Zelda Quartz", email: "zelda@quartz-co.example" });
  assert.deepEqual(o.delivery, { mode: "now", date: (await record(`purchase:${ORDER}`)).gift.deliveryDate });
  assert.deepEqual([o.giftEmail.status, o.giftEmail.live, o.giftEmail.to, o.giftEmail.sendAt], ["delivered", true, "zelda@quartz-co.example", "at purchase"]);
  assert.deepEqual([o.receiptEmail.status, o.receiptEmail.to], ["delivered", "pat@marlowe.example"]);
  assert.deepEqual([o.bonus!.who, o.bonus!.email, o.bonus!.mail.status, o.bonus!.code], ["recipient", "zelda@quartz-co.example", "delivered", bonusCodeOf(ORDER)]);
  assert.deepEqual(o.counts, { buyerResends: 0, giftCopies: 1, bonusCopies: 0, copyLimit: COPY_LIMIT });
  assert.deepEqual(o.sends.map((s) => [s.kind, s.to, s.mail?.status]), [["gift-copy", "zelda.home@example.org", "sent"]]);
  assert.ok(o.giftUrl!.endsWith(`#gift=${(await record(`purchase:${ORDER}`)).token}`), "staff can hand the buyer the gift link to forward");
  assert.deepEqual(o.can, { copyGift: true, copyBonus: true, fixGift: false, fixBonus: false, fixBuyer: false });

  // A scheduled gift offers the correction, not the copy; a bounced one too
  const scheduled = (await findGiftOrders(store, { q: "GIFT-ORDER001" })).orders.find((x) => x.order === "order0015")!;
  assert.deepEqual([scheduled.delivery.mode, scheduled.giftEmail.status, scheduled.can.copyGift, scheduled.can.fixGift], ["scheduled", "scheduled", false, true]);

  // The mail service keeps about 30 days: an older email reads "no longer available", never an error
  forgotten.add(gift.id);
  failNext = 0;
  const old = (await findGiftOrders(store, { sale: "13563" })).orders[0];
  assert.equal(old.giftEmail.live, false);
  assert.ok(old.giftEmail.note!.includes("status no longer available"));
  assert.equal(old.receiptEmail.status, "delivered");
  forgotten.delete(gift.id);
  // Without the live read it answers from what the site last saw
  assert.equal((await findGiftOrders(store, { sale: "13563", live: false })).orders[0].giftEmail.live, false);
  // Looking changes nothing
  assert.equal(JSON.stringify([await record(`purchase:${ORDER}`), await record(`delivery:${ORDER}`), await record(`bonusmail:${ORDER}`)]), snapshot);
});

await ok("the staff route: a 404 without the ops key, a 400 for anything it doesn't know, and the same tools behind it", async () => {
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/ops/gifts/route");
  const url = (query = "") => `https://swaywellnessspa.com/api/ops/gifts/${query}`;
  const keyed = `?key=${process.env.OPS_KEY}`;
  const post = async (query: string, body: unknown, cookie?: string) => {
    const res = await route.POST(new NextRequest(url(query), { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: cookie ? { cookie } : {} }));
    return { status: res.status, body: (await res.json()) as any, cache: res.headers.get("cache-control") };
  };
  const get = async (query: string) => {
    const res = await route.GET(new NextRequest(url(query)));
    return { status: res.status, body: (await res.json()) as any };
  };
  const count = sent.length;

  // No key, a wrong key: not found, and nothing is said about what is here
  for (const q of ["", "?key=wrong", `?key=${"x".repeat(process.env.OPS_KEY!.length)}`]) {
    assert.deepEqual(await get(`${q}${q ? "&" : "?"}order=GIFT-AB12CD34`), { status: 404, body: { error: "not found" } });
    const refused = await post(q, { action: "copy-gift", order: "GIFT-AB12CD34" });
    assert.deepEqual([refused.status, refused.body], [404, { error: "not found" }]);
    assert.equal((await post(q, { action: "find", q: "zelda" })).status, 404);
  }
  assert.equal(sent.length, count);

  // With the key (or the dashboard's cookie)
  const found = await post(keyed, { action: "find", q: "zelda quartz" });
  assert.deepEqual([found.status, found.body.orders.length, found.body.orders[0].ref, found.cache], [200, 1, "GIFT-AB12CD34", "private, no-store"]);
  assert.equal((await post("", { action: "find", sale: "13563" }, `sway_ops=${process.env.OPS_KEY}`)).body.orders.length, 1);
  assert.equal((await get(`${keyed}&sale=13563`)).body.orders[0].order, ORDER);
  assert.equal((await get(`${keyed}&order=GIFT-AB12CD34&live=0`)).body.orders.length, 1);

  // Fails closed: anything unknown or malformed is a 400 and sends nothing
  const refusals: [string, unknown][] = [
    [keyed, { action: "resend", order: "GIFT-AB12CD34" }],
    [keyed, { order: "GIFT-AB12CD34" }],
    [keyed, { action: "copy-gift", order: "GIFT-AB12CD34", emial: "zelda@quartz-co.example" }],
    [keyed, { action: "copy-gift", order: "GIFT-AB12CD34", name: "Zelda" }],
    [keyed, { action: "copy-gift", order: "GIFT-AB12CD34", confirmed: "yes" }],
    [keyed, { action: "copy-gift", order: "GIFT-AB12CD34", confirmed: true }],
    [keyed, { action: "copy-gift", order: "GIFT-AB12CD34", typo: "fine" }],
    [keyed, { action: "copy-gift", order: "GIFT-AB12CD34", preview: "someone@gmail.com" }],
    [keyed, { action: "copy-gift", order: "GIFT-AB12CD34", preview: "" }],
    [keyed, { action: "copy-gift", order: "AB12" }],
    [keyed, { action: "copy-gift" }],
    [keyed, { action: "fix-gift", order: "GIFT-AB12CD34" }],
    [keyed, { action: "fix-gift", order: "GIFT-AB12CD34", date: "next friday" }],
    [keyed, { action: "fix-bonus", order: "GIFT-AB12CD34" }],
    [keyed, { action: "find", q: "zelda", token: "x" }],
    [keyed, { action: "find", loc: "georgetown" }],
    [`${keyed}&order=GIFT-AB12CD34&action=copy-gift`, { action: "find" }],
    [`${keyed}&email=zelda@quartz-co.example`, { action: "copy-gift", order: "GIFT-AB12CD34" }],
    [keyed, "action=copy-gift&order=GIFT-AB12CD34"],
    [keyed, [{ action: "copy-gift", order: "GIFT-AB12CD34" }]],
  ];
  for (const [q, body] of refusals) {
    const r = await post(q, body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.ok, false);
  }
  assert.equal((await get(`${keyed}&q=zelda`)).status, 400, "a name or address never goes in a GET");
  assert.equal((await get(`${keyed}&orderr=GIFT-AB12CD34`)).status, 400);
  assert.equal((await post(keyed, { action: "copy-gift", order: "GIFT-FFFFFFFF" })).status, 404);
  assert.equal(sent.length, count, "none of that sent an email");

  // The tools, through the route
  const preview = await post(keyed, { action: "copy-bonus", order: "GIFT-AB12CD34", preview: "desk@swaywellnessspa.com" });
  assert.deepEqual([preview.status, preview.body.preview], [200, true]);
  assert.ok(sent[sent.length - 1].subject.startsWith("[Preview] ") && sent[sent.length - 1].text.includes(bonusCodeOf(ORDER)));
  const needsTick = await post(keyed, { action: "copy-bonus", order: "GIFT-AB12CD34", email: "zelda.home@example.org" });
  assert.equal(needsTick.status, 409);
  const copy = await post(keyed, { action: "copy-bonus", order: "ab12cd34", email: "zelda.home@example.org", confirmed: "buyer" });
  assert.deepEqual([copy.status, copy.body.ok, copy.body.to, copy.body.ref], [200, true, "zelda.home@example.org", "GIFT-AB12CD34"]);
  assert.ok(sent[sent.length - 1].text.includes(bonusCodeOf(ORDER)));
  const notePreview = await post(keyed, { action: "bounce-note", order: "GIFT-AB12CD34", preview: "desk@spaviadayspa.com" });
  assert.equal(notePreview.status, 200);
  assert.ok(sent[sent.length - 1].subject === "[Preview] Your gift to Zelda Quartz didn't reach their inbox" && sent[sent.length - 1].text.includes(bonusCodeOf(ORDER)));
  assert.deepEqual(sent[sent.length - 1].to, ["desk@spaviadayspa.com"]);
  assert.equal(await record(`bounced:${ORDER}`), null, "a preview is never the buyer's note");
  const bonusNote = await post(keyed, { action: "bonus-bounce-note", order: "GIFT-AB12CD34", preview: "desk@swaywellnessspa.com" });
  assert.equal(bonusNote.status, 200);
  assert.ok(sent[sent.length - 1].subject.startsWith("[Preview] Your holiday bonus for Zelda Quartz"));
  // Without preview it is the site's own check: this order's emails arrived, so nothing goes to the buyer
  const before = sent.length;
  const check = await post(keyed, { action: "bonus-bounce-note", order: "GIFT-AB12CD34" });
  assert.deepEqual([check.status, check.body.outcome], [200, "ok"]);
  await due(`delivery:${ORDER}`, `bonusmail:${ORDER}`);
  assert.equal((await post(keyed, { action: "bounce-note", order: "GIFT-AB12CD34" })).body.outcome, "delivered");
  assert.equal(sent.length, before);
  // A correction refused by its own rules says why
  const fix = await post(keyed, { action: "fix-gift", order: "GIFT-AB12CD34", name: "Zelda Q" });
  assert.equal(fix.status, 409);
  assert.ok(fix.body.message.includes("send a copy"));
});

// ---------------------------------------------------------------- 12/15/2026: alerts, the buyer's own address, resends
/** Alert emails as the mail service got them (they carry no idempotency key), while `fn` runs as if on Vercel */
async function alertsDuring(fn: () => Promise<void>) {
  const from = sent.length;
  process.env.VERCEL = "1";
  try {
    await fn();
  } finally {
    delete process.env.VERCEL;
  }
  return sent.slice(from).filter((s) => String(s.subject).startsWith("[Sway site]")) as (Sent & { from: string })[];
}
const tokenOf = async (order: string) => (await store.get<{ token: string }>(`purchase:${order}`))!.token;

await ok("alert emails go to website support, never a spa's inbox, and say Sway in the subject, the sender and the body", async () => {
  delete process.env.OPS_ALERT_EMAIL;
  assert.equal(OPS_ALERT_FALLBACK, "websitesupport@spaviadayspa.com");
  const [one] = await alertsDuring(() => alert(store, "test-alert-1", "Gift card email not delivered (Sway RiNo)", ["Order GIFT-TEST0001: something to act on."]));
  assert.deepEqual(one.to, ["websitesupport@spaviadayspa.com"]);
  assert.equal(one.subject, "[Sway site] Gift card email not delivered (Sway RiNo)");
  assert.equal(one.from, "Sway Website <contact@swaywellnessspa.com>");
  const last = one.text.split("\n\n").pop()!;
  assert.ok(last.includes("Sway Wellness Spa") && last.includes("https://swaywellnessspa.com/ops/"), "the last line names Sway and links to Sway's /ops/");
  assert.ok(!/key=|\?k=/.test(one.text), "no key in the link");
  // OPS_ALERT_EMAIL still decides, one address or several (as on the Spavia site)
  process.env.OPS_ALERT_EMAIL = "one@example.com, two@example.com ,";
  assert.deepEqual(opsAlertRecipients(), ["one@example.com", "two@example.com"]);
  const [two] = await alertsDuring(() => alert(store, "test-alert-2", "Gift card: x (Sway Larimer)", ["y"]));
  assert.deepEqual(two.to, ["one@example.com", "two@example.com"]);
  assert.ok(two.subject.startsWith("[Sway site] "));
  delete process.env.OPS_ALERT_EMAIL;
  // The same alert again within 30 minutes sends nothing
  assert.equal((await alertsDuring(() => alert(store, "test-alert-2", "Gift card: x (Sway Larimer)", ["y"]))).length, 0);
  // The per-sale note for the desk is not an alert: it still goes to the location's own inbox
  assert.deepEqual(mail("order0001", "spa-notice")!.to, ["contact@swaywellnessspa.com"]);
});

await ok("the buyer's own receipt bounces: the team is alerted once that a person must reach them, and no alert says the buyer was told", async () => {
  // The buyer mistyped their own address, kept the bonus for themselves, and the gift's address is wrong too
  await purchase("ab300000", { recipientEmail: "ana@exampel.com", giftBonus: { who: "self", name: "Sam", email: "sam@exampel.com", date: today() } }, 9030, "sam@exampel.com");
  await fulfillGift(store, "ab300000");
  const checks = (await receiptsToCheck(store)).filter((x) => x.item.order === "ab300000");
  assert.equal(checks.length, 1, "the receipt is checked after it goes out, on its own list");
  assert.ok(checks[0].item.at > Date.now() && checks[0].item.at <= Date.now() + 2 * 60000);
  assert.equal(await checkReceiptBounced(store, "ab300000"), "waiting");
  const code = bonusCodeOf("ab300000");
  events.set(mail("ab300000", "receipt")!.id, "bounced");
  events.set(mail("ab300000", "bonusmail")!.id, "bounced");
  events.set(mail("ab300000", "delivery")!.id, "bounced");
  await due("receipt:ab300000", "delivery:ab300000", "bonusmail:ab300000");
  const before = sent.length;
  let outcome = "";
  const mails = await alertsDuring(async () => {
    outcome = await confirmGiftDelivered(store, "ab300000");
    assert.equal(await checkReceiptBounced(store, "ab300000"), "unreachable");
    await due("receipt:ab300000", "delivery:ab300000", "bonusmail:ab300000");
    await confirmGiftDelivered(store, "ab300000");
  });
  assert.equal(outcome, "failed");
  const spaNote = sent.slice(before).filter((x) => x.key.startsWith("sway-spa-reach-buyer:ab300000:"));
  assert.equal(sent.length - before, mails.length + spaNote.length, "nothing is sent to the buyer: every note would bounce too");
  // The spa is asked once (however often it is checked) to call the buyer, with name and phone; replies go to website support
  assert.equal(spaNote.length, 1);
  assert.deepEqual(spaNote[0].to, ["contact@swaywellnessspa.com"]);
  assert.deepEqual((spaNote[0] as unknown as { reply_to: string[] }).reply_to, ["websitesupport@spaviadayspa.com"]);
  assert.equal(spaNote[0].subject, "Please call a gift card buyer: their email bounced (Sway Larimer)");
  assert.ok(spaNote[0].text.includes("Phone: 720-555-0142") && spaNote[0].text.includes("sam@exampel.com") && spaNote[0].text.includes("sale #9030") && spaNote[0].text.includes("GIFT-AB300000"));
  assert.ok(spaNote[0].text.includes("their receipt or their holiday bonus code") && spaNote[0].text.includes("reply to this email"));
  assert.ok(!spaNote[0].text.includes(code), "the bonus code is not in the spa's note");
  assert.equal(mail("ab300000", "bounced"), undefined);
  assert.equal(mail("ab300000", "bonus-bounced"), undefined);
  assert.equal(mails.length, 2, "one alert about the buyer, one about the gift, however often it is checked");
  const [buyer, gift] = mails;
  assert.equal(buyer.subject, "[Sway site] Gift card: the buyer's own email address is bad, a person must reach them (Sway Larimer)");
  assert.ok(buyer.text.includes("GIFT-AB300000") && buyer.text.includes("sale #9030") && buyer.text.includes("sam@exampel.com"));
  assert.ok(buyer.text.includes("Nothing the website sends the buyer reached them") && buyer.text.includes("has been emailed the buyer's name and phone") && buyer.text.includes("Correct the buyer's email"));
  assert.ok(buyer.text.includes("holiday bonus code, which was going to this same address"));
  assert.equal(gift.subject, "[Sway site] Gift card email not delivered, and the buyer could not be reached (Sway Larimer)");
  assert.ok(gift.text.includes("The buyer could NOT be told") && gift.text.includes("has not been emailed the gift link or the bonus code"));
  assert.ok(!gift.text.includes("nothing to do") && !/has been emailed/.test(gift.text.replace("has not been emailed", "")));
  for (const m of mails) {
    assert.deepEqual(m.to, ["websitesupport@spaviadayspa.com"]);
    assert.ok(!/@|\bSam\b|\bAnna\b|\d{3}[-.]\d{4}/.test(m.subject), "no name, address or phone in a subject");
    assert.ok(!m.text.includes(code), "the bonus code is not put in an alert");
  }
  assert.equal(await giftResendFor(store, await tokenOf("ab300000")), null, "no resend offer was made to a buyer who can't be reached");
  const view = (await findGiftOrders(store, { order: "ab300000", live: false })).orders[0];
  assert.deepEqual([view.buyerUnreachable, view.can.fixBuyer, view.receiptEmail.status], [true, true, "bounced"]);
  // A receipt that arrives: nothing
  const quiet = await alertsDuring(async () => {
    events.set(mail("order0002", "receipt")!.id, "delivered");
    await due("receipt:order0002");
    assert.equal(await checkReceiptBounced(store, "order0002"), "ok");
  });
  assert.equal(quiet.length, 0);
});

await ok("the buyer's address, corrected by staff: the same receipt and the same bonus code go to the right address, and later notes follow it", async () => {
  const original = mail("ab300000", "receipt")!;
  const code = bonusCodeOf("ab300000");
  // Only with the buyer's own word, never on a likely typo, and a preview changes nothing
  assert.equal((await correctBuyerEmail(store, "ab300000", "sam@example.com", {}, null)).status, 409);
  assert.equal((await correctBuyerEmail(store, "ab300000", "sam@gmial.com", { confirmed: "buyer" }, null)).status, 409);
  assert.equal((await correctBuyerEmail(store, "ab300000", "sam@exampel.com", { confirmed: "buyer", typoOk: true }, null)).ok, false, "the address that bounced");
  let before = sent.length;
  const preview = await correctBuyerEmail(store, "ab300000", "sam@example.com", { confirmed: "buyer", previewTo: "desk@swaywellnessspa.com" }, null);
  assert.deepEqual([preview.ok, preview.preview], [true, true]);
  assert.equal(sent.length - before, 2, "the receipt and the bonus email, to the staff address only");
  assert.ok(sent.slice(before).every((s) => s.to[0] === "desk@swaywellnessspa.com" && s.subject.startsWith("[Preview] ")));
  assert.equal((await store.get<{ buyerEmail?: string }>("purchase:ab300000"))!.buyerEmail, undefined);
  // For real
  before = sent.length;
  const fixed = await correctBuyerEmail(store, "ab300000", " Sam@Example.com ", { confirmed: "buyer" }, null);
  assert.equal(fixed.ok, true, fixed.note);
  assert.deepEqual([fixed.to, fixed.was], ["sam@example.com", "sam@exampel.com"]);
  const [receipt, bonus] = sent.slice(before);
  assert.equal(sent.length - before, 2);
  assert.deepEqual(receipt.to, ["sam@example.com"]);
  // The copy holds nothing the first receipt did not: it IS the first receipt
  assert.deepEqual([receipt.subject, receipt.html, receipt.text, receipt.reply_to], [original.subject, original.html, original.text, original.reply_to]);
  // This buyer kept the bonus, so their own code is on the receipt (since 12/15/2026, the Spavia site's 34845d0)
  assert.ok(receipt.text.includes(`Your bonus code is ${code}`), "the buyer's own code, as on the first receipt");
  const firstBonus = mail("ab300000", "bonusmail")!;
  assert.deepEqual([bonus.to, bonus.subject, bonus.html, bonus.text], [["sam@example.com"], firstBonus.subject, firstBonus.html, firstBonus.text]);
  assert.ok(bonus.text.includes(code), "the same code");
  const r = (await store.get<{ email: string; buyerEmail?: string; gift: { giftBonus: { email: string }; recipientEmail: string } }>("purchase:ab300000"))!;
  assert.deepEqual([r.email, r.buyerEmail, r.gift.giftBonus.email, r.gift.recipientEmail], ["sam@exampel.com", "sam@example.com", "sam@example.com", "ana@exampel.com"]);
  const log = await opsLogFor(store, "ab300000");
  assert.deepEqual(log.map((l) => l.kind), ["buyer-fix-preview", "buyer-fix", "bonus-fix"]);
  assert.ok(!JSON.stringify(log).includes("@"), "the log holds no addresses");
  let view = (await findGiftOrders(store, { order: "ab300000", live: false })).orders[0];
  assert.deepEqual([view.buyer.email, view.buyer.emailAtPurchase, view.buyerUnreachable, view.can.fixBuyer], ["sam@example.com", "sam@exampel.com", false, false]);
  // Found by either address
  for (const q of ["sam@exampel.com", "sam@example.com"]) assert.ok((await findGiftOrders(store, { q, live: false })).orders.some((o) => o.order === "ab300000"));
  // The gift that bounced while the buyer couldn't be told: the buyer hears now, at the right address, once
  assert.ok((await giftsToConfirm(store)).some((x) => x.item.order === "ab300000"), "the gift is looked at again");
  assert.ok((await receiptsToCheck(store)).some((x) => x.item.order === "ab300000"), "and so is the new receipt");
  events.set(receipt.id, "delivered");
  events.set(bonus.id, "delivered");
  await due("receipt:ab300000", "delivery:ab300000", "bonusmail:ab300000");
  assert.equal(await confirmGiftDelivered(store, "ab300000"), "failed");
  const note = mail("ab300000", "bounced")!;
  assert.deepEqual(note.to, ["sam@example.com"]);
  assert.ok(note.text.includes("ana@exampel.com") && note.text.includes("#gift="));
  assert.equal(await checkReceiptBounced(store, "ab300000"), "ok");
  // Not twice, and not when the receipt did not bounce
  const again = await correctBuyerEmail(store, "ab300000", "other@example.com", { confirmed: "buyer" }, null);
  assert.deepEqual([again.ok, again.status], [false, 409]);
  assert.ok(again.note.includes("did not bounce"));
  const none = await correctBuyerEmail(store, "order0002", "other@example.com", { confirmed: "buyer" }, null);
  assert.equal(none.status, 409);
  // A corrected address that bounces too is alerted again (once per address)
  events.set(receipt.id, "bounced");
  await due("receipt:ab300000");
  const mails = await alertsDuring(async () => {
    // (the first alert's 30-minute hold is per kind; a new address is a new thing to act on)
    await store.remove("alerted:gift-buyer-unreachable:ab300000");
    assert.equal(await checkReceiptBounced(store, "ab300000"), "unreachable");
    assert.equal(await checkReceiptBounced(store, "ab300000"), "unreachable");
  });
  assert.equal(mails.length, 1);
  assert.ok(mails[0].text.includes("sam@example.com"));
  view = (await findGiftOrders(store, { order: "ab300000", live: false })).orders[0];
  assert.equal(view.can.fixBuyer, true);
});

await ok("the staff route corrects the buyer's address too, with the same rules", async () => {
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/ops/gifts/route");
  const post = async (body: unknown) => {
    const res = await route.POST(new NextRequest(`https://swaywellnessspa.com/api/ops/gifts/?key=${process.env.OPS_KEY}`, { method: "POST", body: JSON.stringify(body) }));
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  assert.equal((await post({ action: "fix-buyer", order: "GIFT-AB300000" })).status, 400);
  assert.equal((await post({ action: "fix-buyer", order: "GIFT-AB300000", email: "sam2@example.com" })).status, 409, "needs the buyer's word");
  assert.equal((await post({ action: "fix-buyer", order: "GIFT-AB300000", email: "sam2@example.com", confirmed: "buyer", extra: 1 })).status, 400, "unknown fields are refused");
  const before = sent.length;
  const done = await post({ action: "fix-buyer", order: "GIFT-AB300000", email: "sam2@example.com", confirmed: "buyer" });
  assert.deepEqual([done.status, done.body.ok, done.body.to], [200, true, "sam2@example.com"]);
  assert.equal(sent.length - before, 1, "the receipt only: the bonus email at the last address did not bounce");
  assert.deepEqual(sent[sent.length - 1].to, ["sam2@example.com"]);
});

await ok("the buyer's own resend of a bounced gift: three tries, and a failed send still uses one (the Spavia site does the same)", async () => {
  await purchase("ab310000", { recipientEmail: "ana@exampel.com" }, 9031);
  await fulfillGift(store, "ab310000");
  events.set(mail("ab310000", "delivery")!.id, "bounced");
  await due("delivery:ab310000");
  assert.equal(await confirmGiftDelivered(store, "ab310000"), "failed");
  const token = await tokenOf("ab310000");
  assert.ok(await giftResendFor(store, token));
  await assert.rejects(resendBouncedGift(store, token, "ana@exampel.com", "buyer"), /address that bounced/);
  assert.equal(await store.get("resend-count:ab310000"), null, "a refused address uses no try");
  // The mail service is down for one resend
  failNext = 4;
  await assert.rejects(resendBouncedGift(store, token, "b@example.com", "buyer"), /couldn't send it just now/);
  failNext = 0;
  assert.equal(await store.get("resend-count:ab310000"), 1, "KNOWN, unchanged: the failed send used a try, as on the Spavia site");
  assert.equal((await store.get<{ gift: { recipientEmail: string } }>("purchase:ab310000"))!.gift.recipientEmail, "ana@exampel.com");
});

await ok("a resend back to an address that was already tried (A, B, A, B) no longer says \"sent\" when nothing went out", async () => {
  await purchase("ab320000", { recipientEmail: "a@example.com" }, 9032);
  await fulfillGift(store, "ab320000");
  const token = await tokenOf("ab320000");
  const bounce = async () => {
    const d = (await store.get<{ id: string }>("delivery:ab320000"))!;
    events.set(d.id, "bounced");
    await due("delivery:ab320000");
    assert.equal(await confirmGiftDelivered(store, "ab320000"), "failed");
  };
  /** As if the earlier resend was a while ago (the guard lets a double tap within a minute through) */
  const age = async (address: string) => {
    const k = `delivery:ab320000:fix:${sha256(address).slice(0, 16)}`;
    const d = await store.get<Record<string, unknown>>(k);
    if (d) await store.put(k, { ...d, firstAttempt: Date.now() - 10 * 60000 }, 3600);
  };
  await bounce();
  let before = sent.length;
  assert.equal((await resendBouncedGift(store, token, "b@example.com", "buyer")).to, "b@example.com");
  assert.equal(sent.length - before, 1);
  // The same tap arriving twice is still one email and still "sent"
  await bounce();
  await age("b@example.com");
  before = sent.length;
  assert.equal((await resendBouncedGift(store, token, "a@example.com", "buyer")).to, "a@example.com");
  assert.equal(sent.length - before, 1, "back to A: a new email does go out");
  await bounce();
  await age("a@example.com");
  before = sent.length;
  const used = await store.get("resend-count:ab320000");
  assert.equal(used, 2);
  // B again. Before 12/15/2026 this found B's old send record, sent nothing, said "sent", moved the
  // order to B's dead email and used the last try.
  await assert.rejects(resendBouncedGift(store, token, "b@example.com", "buyer"), /already sent this gift to that address/);
  assert.equal(sent.length - before, 0);
  assert.equal(await store.get("resend-count:ab320000"), used, "and it uses no try");
  assert.equal((await store.get<{ gift: { recipientEmail: string } }>("purchase:ab320000"))!.gift.recipientEmail, "a@example.com");
  // A third, new address still works
  assert.equal((await resendBouncedGift(store, token, "c@example.com", "buyer")).to, "c@example.com");
  assert.equal(sent.length - before, 1);
  assert.deepEqual(sent[sent.length - 1].to, ["c@example.com"]);
});

await ok("KNOWN, unchanged (same on the Spavia site): the buyer's own resend moves the gift's address only, not the bonus email's", async () => {
  await purchase("ab330000", { recipientEmail: "ana@exampel.com", giftBonus: { who: "recipient", name: "Anna", email: "ana@exampel.com", date: today() } }, 9033);
  await fulfillGift(store, "ab330000");
  const code = bonusCodeOf("ab330000");
  events.set(mail("ab330000", "delivery")!.id, "bounced");
  events.set(mail("ab330000", "bonusmail")!.id, "bounced");
  await due("delivery:ab330000", "bonusmail:ab330000");
  assert.equal(await confirmGiftDelivered(store, "ab330000"), "failed");
  // What covers it: the buyer's bounce note carries the bonus code to forward (the Spavia site's f56fbfa)
  assert.ok(mail("ab330000", "bounced")!.text.includes(code));
  const before = sent.length;
  await resendBouncedGift(store, await tokenOf("ab330000"), "anna@example.com", "buyer");
  assert.equal(sent.length - before, 1, "the gift email only");
  const r = (await store.get<{ gift: { recipientEmail: string; giftBonus: { email: string } } }>("purchase:ab330000"))!;
  assert.deepEqual([r.gift.recipientEmail, r.gift.giftBonus.email], ["anna@example.com", "ana@exampel.com"]);
  // Staff move the bonus with "Send the bonus to a corrected address" (same code)
  assert.equal((await findGiftOrders(store, { order: "ab330000", live: false })).orders[0].can.fixBonus, true);
});


// ================================================================ 12/15/2026: the holiday rush (the Spavia site's 34845d0, 75872ce, 168e442)
const { giftPageBonus } = await import("../lib/giftCards/delivery");
const { giftEmailsDue } = await import("../lib/giftCards/lookup");
const issuedOf = async (order: string) => (await store.get<any>(`issued:${sha256(await tokenOf(order))}`))!;

await ok("the receipt carries the bonus code only when the buyer kept the bonus for themselves", async () => {
  await purchase("ac100000", { giftBonus: { who: "self", name: "Sam", email: "sam@example.com", date: today() } }, 9100);
  await fulfillGift(store, "ac100000");
  const code = bonusCodeOf("ac100000");
  const receipt = mail("ac100000", "receipt")!;
  assert.ok(receipt.text.includes(`Your bonus code is ${code}`) && receipt.html.includes(code), "the buyer's own code, in the receipt");
  assert.ok(receipt.text.includes("It also comes in its own email."));
  assert.ok(!mail("ac100000", "delivery")!.html.includes(code) && !mail("ac100000", "delivery")!.text.includes(code), "never in the gift the buyer sends on");
  // The bonus is the recipient's: the receipt names where it goes, never the code
  await purchase("ac110000", { giftBonus: { who: "recipient", name: "Anna", email: "anna@example.com", date: today() } }, 9110);
  await fulfillGift(store, "ac110000");
  const theirs = bonusCodeOf("ac110000");
  const r2 = mail("ac110000", "receipt")!;
  assert.ok(!r2.text.includes(theirs) && !r2.html.includes(theirs));
  assert.ok(r2.text.includes("the bonus code to Anna (anna@example.com)"));
  // The recipient's bonus sent to the buyer's own inbox ("send it to me"): still the recipient's, no code in the receipt
  await purchase("ac120000", { recipientEmail: "sam@example.com", giftBonus: { who: "recipient", name: "Anna", email: "sam@example.com", date: today() } }, 9120);
  await fulfillGift(store, "ac120000");
  assert.ok(!mail("ac120000", "receipt")!.text.includes(bonusCodeOf("ac120000")));
});

await ok("the gift page shows the bonus code only when the bonus is the recipient's", async () => {
  // The recipient's bonus, the order found through its sale: shown, with the code and its terms
  await store.put(`sale-claim:${larimer.siteId}:9110`, "ac110000", 3600);
  let why = "";
  const shown = await giftPageBonus(store, await issuedOf("ac110000"), (r) => (why = r), null);
  assert.deepEqual(shown, { code: bonusCodeOf("ac110000"), used: false, treatment: "30-minute express facial or massage", window: "January 1 to April 30, 2027", spa: "Sway Larimer" });
  assert.equal(why, "shown (the bonus goes with the gift)");
  // The buyer kept it: hidden (they forward this page), with or without the order's claim
  await store.put(`sale-claim:${larimer.siteId}:9100`, "ac100000", 3600);
  assert.equal(await giftPageBonus(store, await issuedOf("ac100000"), (r) => (why = r), null), null);
  assert.equal(why, "the buyer kept the bonus for themselves");
  await store.remove(`sale-claim:${larimer.siteId}:9100`);
  assert.equal(await giftPageBonus(store, await issuedOf("ac100000"), (r) => (why = r), null), null);
  assert.equal(why, 'bonus is for "Sam", gift is for "Anna"');
  // Without the claim, the Spavia site's test: the bonus record names the gift's recipient
  await store.remove(`sale-claim:${larimer.siteId}:9110`);
  assert.equal((await giftPageBonus(store, await issuedOf("ac110000"), (r) => (why = r), null))?.code, bonusCodeOf("ac110000"));
  assert.equal(why, "shown (the bonus record names the gift's recipient)");
  // "Send it to me" with the bonus going with the gift: the recipient's, so shown
  assert.ok(await giftPageBonus(store, await issuedOf("ac120000"), undefined, null));
  // No bonus on the order
  await purchase("ac130000", {}, 9130);
  await fulfillGift(store, "ac130000");
  assert.equal(await giftPageBonus(store, await issuedOf("ac130000"), (r) => (why = r), null), null);
  assert.equal(why, "no bonus code for this card");
  // Atlas marked it used: shown as used. Void: hidden. Another site's code of the same number: ignored
  const a = atlas();
  const code = bonusCodeOf("ac110000");
  a.hashes.set(`bonus:code:${code}`, { site_id: String(larimer.siteId), status: "used" });
  assert.equal((await giftPageBonus(store, await issuedOf("ac110000"), undefined, a.db))?.used, true);
  a.hashes.set(`bonus:code:${code}`, { site_id: String(larimer.siteId), status: "void" });
  assert.equal(await giftPageBonus(store, await issuedOf("ac110000"), (r) => (why = r), a.db), null);
  assert.equal(why, "code is void");
  a.hashes.set(`bonus:code:${code}`, { site_id: "1", status: "void" });
  assert.equal((await giftPageBonus(store, await issuedOf("ac110000"), undefined, a.db))?.used, false);
  assert.ok(a.commands.every((c) => c === "HGET"), "the bonus database is only read");
});

await ok("the staff why report says whether the gift page shows the bonus, and why", async () => {
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/ops/gifts/route");
  const post = async (body: unknown) => {
    const res = await route.POST(new NextRequest(`https://swaywellnessspa.com/api/ops/gifts/?key=${process.env.OPS_KEY}`, { method: "POST", body: JSON.stringify(body) }));
    return { status: res.status, body: (await res.json()) as any };
  };
  const before = sent.length;
  await store.put(`sale-claim:${larimer.siteId}:9110`, "ac110000", 3600);
  assert.deepEqual((await post({ action: "bonus-why", order: "GIFT-AC110000" })).body, { ok: true, ref: "GIFT-AC110000", shown: true, reason: "shown (the bonus goes with the gift)", bonusFor: "recipient" });
  const kept = (await post({ action: "bonus-why", order: "GIFT-AC100000" })).body;
  assert.deepEqual([kept.shown, kept.bonusFor], [false, "self"]);
  assert.ok(kept.reason.startsWith('bonus is for "Sam"'));
  const none = (await post({ action: "bonus-why", order: "GIFT-AC130000" })).body;
  assert.deepEqual([none.shown, none.reason, none.bonusFor], [false, "no bonus code for this card", undefined]);
  // Not delivered yet: no gift page
  await purchase("ac140000", {}, 9140);
  assert.equal((await post({ action: "bonus-why", order: "GIFT-AC140000" })).body.reason, "no gift page for this order yet (not purchased, or not delivered yet)");
  assert.equal((await post({ action: "bonus-why", order: "GIFT-AC130000", preview: "x@swaywellnessspa.com" })).status, 400, "it takes the order only");
  assert.equal(sent.length, before, "the report sends nothing");
});

await ok("\"Send it to someone else\" (12/16/2026): the code is recorded for them, its email goes to them from the buyer, the receipt says where, the gift page keeps it off", async () => {
  const before = sent.length;
  const other = { who: "other", name: "Pat", email: "pat@example.com", date: today() };
  await purchase("ae710000", { giftBonus: other }, 9300);
  await store.put(`sale-claim:${larimer.siteId}:9300`, "ae710000", 3600);
  const result = await fulfillGift(store, "ae710000");
  assert.equal(sent.length - before, 4, "gift, receipt, bonus, desk note");
  const code = bonusCodeOf("ae710000");
  const bonus = mail("ae710000", "bonusmail")!;
  assert.deepEqual(bonus.to, ["pat@example.com"]);
  assert.equal(bonus.subject, "Sam sent you a free 30-minute express facial or massage");
  assert.ok(bonus.text.startsWith("Pat, Sam sent you a free"));
  assert.equal(bonus.scheduled_at, undefined, "a gift sent now: the bonus goes now too");
  // The desk's record names the person it went to
  const rec = await store.get<any>(`bonus:code:${code}`);
  assert.deepEqual([rec.recipient_name, rec.recipient_email, rec.buyer_name, rec.buyer_email, rec.delivery_date], ["Pat", "pat@example.com", "Sam", "sam@example.com", today()]);
  // The receipt says where it went, never the code; the gift email doesn't mention a bonus that isn't Anna's
  const receipt = mail("ae710000", "receipt")!;
  assert.ok(receipt.text.includes("We'll email the bonus code to Pat (pat@example.com) right away."), receipt.text);
  assert.ok(!receipt.text.includes(code) && !receipt.html.includes(code));
  const gift = mail("ae710000", "delivery")!;
  assert.ok(!gift.html.includes("Holiday bonus included") && !gift.text.includes(code) && !gift.html.includes(code));
  assert.ok(mail("ae710000", "spa-notice")!.text.includes(`to Pat (pat@example.com), right away. Code ${code}`));
  assert.ok(result.bonus!.includes("on its way to Pat (pat@example.com)"), result.bonus);
  // The gift page (the recipient's, and the buyer's to forward) doesn't show Pat's code
  let why = "";
  assert.equal(await giftPageBonus(store, await issuedOf("ae710000"), (r) => (why = r), null), null);
  assert.equal(why, 'the buyer sent the bonus to someone else ("Pat")');
  // Staff see who it's for
  const o = (await findGiftOrders(store, { order: "GIFT-AE710000" })).orders[0];
  assert.deepEqual([o.bonus!.who, o.bonus!.name, o.bonus!.email, o.bonus!.code], ["other", "Pat", "pat@example.com", code]);

  // A gift for a later day: the bonus is held for the same day
  const when = days(4);
  when.setUTCHours(16, 0, 0, 0);
  const at = when.toISOString();
  await purchase("ae720000", { deliveryDate: at.slice(0, 10), scheduledAt: at, giftBonus: { ...other, date: at.slice(0, 10), scheduledAt: at } }, 9310);
  await fulfillGift(store, "ae720000");
  assert.deepEqual([mail("ae720000", "delivery")!.scheduled_at, mail("ae720000", "bonusmail")!.scheduled_at], [at, at]);
  assert.ok(mail("ae720000", "receipt")!.text.includes("We'll email the bonus code to Pat (pat@example.com) on "));

  // Someone else at the gift's own inbox: it is the recipient's after all, so the gift mentions it and the page shows it
  await purchase("ae730000", { giftBonus: { ...other, name: "Anna B", email: "anna@example.com" } }, 9320);
  await store.put(`sale-claim:${larimer.siteId}:9320`, "ae730000", 3600);
  await fulfillGift(store, "ae730000");
  assert.ok(mail("ae730000", "delivery")!.html.includes("Holiday bonus included"));
  assert.equal((await giftPageBonus(store, await issuedOf("ae730000"), (r) => (why = r), null))?.code, bonusCodeOf("ae730000"));
  assert.equal(why, "shown (the bonus was sent to the gift's own email)");

  // The staff why report names the choice
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/ops/gifts/route");
  const res = await route.POST(new NextRequest(`https://swaywellnessspa.com/api/ops/gifts/?key=${process.env.OPS_KEY}`, { method: "POST", body: JSON.stringify({ action: "bonus-why", order: "GIFT-AE710000" }) }));
  const body = (await res.json()) as any;
  assert.deepEqual([body.shown, body.bonusFor], [false, "other"]);
});

await ok("orders stored before \"other\" existed (\"recipient\" / \"self\", and none) read and send as they did", async () => {
  // Purchase records written by the old checkout: the choice in the details, the bonus on the order
  for (const [order, saleId, who] of [["ae810000", 9400, "recipient"], ["ae820000", 9410, "self"]] as const) {
    const giftBonus = who === "self" ? { who, name: "Sam", email: "sam@example.com", date: today() } : { who, name: "Anna", email: "anna@example.com", date: today() };
    await purchase(order, { bonus: who, giftBonus }, saleId);
    await store.put(`sale-claim:${larimer.siteId}:${saleId}`, order, 3600);
    await fulfillGift(store, order);
    const o = (await findGiftOrders(store, { order: `GIFT-${order.slice(0, 8).toUpperCase()}` })).orders[0];
    assert.equal(o.bonus!.who, who);
    assert.deepEqual(mail(order, "bonusmail")!.to, [giftBonus.email]);
  }
  assert.ok(mail("ae810000", "receipt")!.text.includes("the bonus code to Anna (anna@example.com)"));
  assert.ok(mail("ae820000", "receipt")!.text.includes("You kept the bonus"));
  assert.ok(await giftPageBonus(store, await issuedOf("ae810000"), undefined, null));
  assert.equal(await giftPageBonus(store, await issuedOf("ae820000"), undefined, null), null);
});

await ok("the day-before check: every gift and bonus email due that day, a stale queued read as scheduled, the mail service read one at a time", async () => {
  const day = "2027-02-14";
  const at = `${day}T16:00:00.000Z`;
  const bonusOn = { who: "recipient", name: "Anna", email: "anna@example.com", date: day, scheduledAt: at };
  for (const [i, order] of ["ad100000", "ad110000", "ad120000", "ad130000", "ad140000"].entries()) {
    await purchase(order, { deliveryDate: day, scheduledAt: at, giftBonus: bonusOn }, 9200 + i);
    await fulfillGift(store, order);
  }
  // A gift the buyer sends right away with a bonus they keep: neither is due that day
  await purchase("ad150000", { giftBonus: { who: "self", name: "Sam", email: "sam@example.com", date: today() } }, 9250);
  await fulfillGift(store, "ad150000");
  // Due, but never handed to the mail service
  await purchase("ad160000", { deliveryDate: day, scheduledAt: at }, 9260);
  // The site saw a stale "queued" on one; another really bounced (a typo'd address)
  const g1 = await record("delivery:ad110000");
  await store.put("delivery:ad110000", { ...g1, lastEvent: "queued" }, 3600);
  events.set(mail("ad120000", "bonusmail")!.id, "bounced");
  const b2 = await record("bonusmail:ad120000");
  await store.put("bonusmail:ad120000", { ...b2, lastEvent: "bounced" }, 3600);
  const snapshot = JSON.stringify(await Promise.all(["delivery:ad110000", "bonusmail:ad120000", "purchase:ad160000"].map((k) => record(k))));
  const before = sent.length;
  reads.length = 0;

  // What the site last saw: no mail-service reads
  const seen = await giftEmailsDue(store, day);
  assert.equal(reads.length, 0);
  assert.equal(seen.orders, 6);
  assert.equal(seen.emails.length, 11);
  assert.deepEqual(seen.counts, { "gift: scheduled": 5, "bonus: scheduled": 4, "bonus: bounced": 1, "gift: no email on record": 1 });
  assert.deepEqual(seen.problems.map((p) => [p.ref, p.kind, p.state, p.to ?? ""]).sort(), [["GIFT-AD120000", "bonus", "bounced", "anna@example.com"], ["GIFT-AD160000", "gift", "no email on record", ""]]);
  assert.ok(seen.emails.every((e) => !("to" in e)), "addresses only on the problems");
  assert.equal(seen.next, null);

  // Live, a page at a time: one read at a time, with the pause between them; a rate-limited read waits and tries again
  events.set(mail("ad130000", "delivery")!.id, "queued"); // the mail service itself still says queued: its send time is ahead
  limited.add(mail("ad100000", "delivery")!.id);
  const pages = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const page = await giftEmailsDue(store, day, { live: true, offset, limit: 4, pauseMs: 15 });
    pages.push(page);
    offset = page.next;
  }
  assert.deepEqual(pages.map((p) => p.checkedLive), ["0-4 of 10", "4-8 of 10", "8-10 of 10"]);
  assert.equal(reads.length, 11, "10 emails with an id, and one read again after the 429");
  for (let i = 1; i < reads.length; i++) assert.ok(reads[i].at - reads[i - 1].at >= 14, "never two reads at once");
  const liveStates = new Map(pages.flatMap((p) => p.emails.filter((e) => e.live).map((e) => [`${e.ref}:${e.kind}`, e.state] as const)));
  assert.equal(liveStates.size, 10);
  assert.equal(liveStates.get("GIFT-AD100000:gift"), "scheduled", "the 429 was retried");
  assert.equal(liveStates.get("GIFT-AD130000:gift"), "scheduled", "queued with its send time ahead is scheduled");
  assert.equal(liveStates.get("GIFT-AD120000:bonus"), "bounced");
  // Nothing was sent or written
  assert.equal(sent.length, before);
  assert.equal(JSON.stringify(await Promise.all(["delivery:ad110000", "bonusmail:ad120000", "purchase:ad160000"].map((k) => record(k)))), snapshot);

  // Through the staff route
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/ops/gifts/route");
  const post = async (body: unknown) => {
    const res = await route.POST(new NextRequest(`https://swaywellnessspa.com/api/ops/gifts/?key=${process.env.OPS_KEY}`, { method: "POST", body: JSON.stringify(body) }));
    return { status: res.status, body: (await res.json()) as any };
  };
  const r = await post({ action: "due", day });
  assert.deepEqual([r.status, r.body.ok, r.body.orders, r.body.problems.length], [200, true, 6, 2]);
  for (const bad of [{ action: "due" }, { action: "due", day: "12/25" }, { action: "due", day, live: "yes" }, { action: "due", day, offset: -1 }, { action: "due", day, limit: "ten" }, { action: "due", day, order: "GIFT-AD100000" }])
    assert.equal((await post(bad)).status, 400, JSON.stringify(bad));
  assert.equal(sent.length, before);
});

await ok("guest wording: a website problem points to website support, not the front desk's phone", async () => {
  const { WEBSITE_SUPPORT } = await import("../lib/giftCards/sites");
  assert.equal(WEBSITE_SUPPORT, "websitesupport@swaywellnessspa.com");
  const { giftAccess } = await import("../lib/giftCards/delivery");
  await assert.rejects(giftAccess(store, "f".repeat(64)), (e: Error) => e.message.includes(`email ${WEBSITE_SUPPORT}`) && !/call/i.test(e.message));
});

await ok("the buyer's own receipt bounces on an obvious typo: the same receipt goes once to the corrected address and the order keeps it (Spavia 2181155)", async () => {
  await purchase("ab400000", { recipientEmail: "tina@example.com", giftBonus: { who: "self", name: "Jay", email: "jay@gmail.con", date: today() } }, 9040, "jay@gmail.con");
  await fulfillGift(store, "ab400000");
  const original = mail("ab400000", "receipt")!;
  events.set(original.id, "bounced");
  events.set(mail("ab400000", "bonusmail")!.id, "bounced");
  await due("receipt:ab400000", "bonusmail:ab400000");
  const before = sent.length;
  let outcome = "";
  const mails = await alertsDuring(async () => {
    outcome = await checkReceiptBounced(store, "ab400000");
  });
  assert.equal(outcome, "waiting", "the corrected receipt is checked again, like the first");
  const out = sent.slice(before).filter((s) => !s.subject.startsWith("[Sway site]"));
  assert.deepEqual(out.map((s) => s.to[0]), ["jay@gmail.com", "jay@gmail.com"], "the receipt and the bonus email kept for the buyer, nothing else");
  assert.deepEqual([out[0].subject, out[0].text], [original.subject, original.text], "the same receipt");
  assert.equal((await store.get<{ buyerEmail?: string }>("purchase:ab400000"))!.buyerEmail, "jay@gmail.com");
  assert.equal(mails.length, 1);
  assert.equal(mails[0].subject, "[Sway site] Gift card: a buyer's email typo was fixed automatically (Sway Larimer)");
  assert.ok(mails[0].text.includes("jay@gmail.con") && mails[0].text.includes("jay@gmail.com") && mails[0].text.includes("Nothing to do"));
  // Once only: if the corrected address bounces too, a person is asked to reach the buyer
  events.set(out[0].id, "bounced");
  await due("receipt:ab400000");
  const second = await alertsDuring(async () => {
    outcome = await checkReceiptBounced(store, "ab400000");
  });
  assert.equal(outcome, "unreachable");
  assert.equal(sent.filter((s) => s.to[0] === "jay@gmail.com" && !s.subject.startsWith("[Sway site]")).length, 2, "never resent automatically twice");
  assert.ok(second[0].subject.includes("a person must reach them"));
});

globalThis.fetch = realFetch;
console.log(`\n${n} checks passed`);
