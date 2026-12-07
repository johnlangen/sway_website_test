// Gift cards at a spa that isn't open yet (Union Market, 12/7/2026): no phone line, Eastern time,
// the "coming soon" line everywhere the card is sold or delivered, and no holiday bonus.
// Run: npx tsx scripts/test-gift-launch-site.mts            (no network)
//      npx tsx --env-file=.env.local scripts/test-gift-launch-site.mts --live
//        also reads Union Market's Mindbody (read only) and checks the checkout would have a card to sell
import assert from "node:assert/strict";

const { giftSite, giftSites, giftHelp, giftReach } = await import("../lib/giftCards/sites");
const { giftDeliveryLabel, giftScheduledAt } = await import("../lib/giftCards/schedule");
const { giftEmail, receiptEmail } = await import("../lib/giftCards/emails");
const { giftFaqs } = await import("../lib/giftCards/faq");
const { holidayBonusOpen } = await import("../lib/holidayBonus");

let n = 0;
const ok = (name: string) => {
  n++;
  console.log(`ok  ${name}`);
};

const um = giftSite("union-market")!;
const larimer = giftSite("denver-larimer")!;

assert.equal(giftSites().length, 4);
assert.equal(um.siteId, "5757939");
assert.equal(um.locationId, 1);
assert.equal(um.timezone, "America/New_York");
assert.equal(um.phone, "");
assert.equal(um.contactEmail, "rebecca@swayunionmarket.com");
assert.ok(um.opening && /coming soon/.test(um.opening) && !/—/.test(um.opening));
assert.ok(um.mindbodyUrl.includes("studioid=5757939"));
ok("Union Market is a gift site on its own Mindbody, with no phone and an opening line");

assert.equal(giftHelp(um), `email Sway Union Market at ${um.contactEmail}`);
assert.equal(giftReach(um), um.contactEmail);
assert.equal(giftHelp(larimer), "call Sway Larimer at (303) 476-6150");
assert.equal(giftReach(larimer), "(303) 476-6150");
assert.equal(larimer.opening, undefined);
ok("help lines: email where there is no phone, the phone everywhere else");

// 9 a.m. Eastern on Dec 24 is 14:00 UTC; 9 a.m. Mountain is 16:00 UTC
const now = new Date("2026-12-10T15:00:00Z");
assert.equal(giftScheduledAt("2026-12-24", um.timezone, now), "2026-12-24T14:00:00.000Z");
assert.equal(giftScheduledAt("2026-12-24", larimer.timezone, now), "2026-12-24T16:00:00.000Z");
assert.equal(giftDeliveryLabel("2026-12-24", true, um.zone), "December 24, 2026 at 9:00 a.m. Eastern time");
assert.equal(giftDeliveryLabel("2026-12-24", true), "December 24, 2026 at 9:00 a.m. Mountain time");
ok("a scheduled gift goes at 9 a.m. Eastern there, and says so");

assert.equal(holidayBonusOpen("union-market", um.timezone, new Date("2026-12-10T15:00:00Z")), false);
assert.equal(holidayBonusOpen("denver-larimer", larimer.timezone, new Date("2026-12-10T15:00:00Z")), true);
ok("no holiday bonus at Union Market");

const origin = "https://swaywellnessspa.com";
const spa = (s: typeof um) => ({
  name: s.name,
  address: s.address,
  phone: s.phone,
  pageUrl: `${origin}/locations/${s.slug}/`,
  bookUrl: s.opening ? `${origin}/locations/${s.slug}/` : `${origin}/locations/${s.slug}/book/`,
  contactEmail: s.contactEmail,
  opening: s.opening,
});
const base = (s: typeof um) => ({
  spa: spa(s),
  title: "Happy Holidays",
  recipientName: "Sam",
  senderName: "Alex",
  message: "",
  value: 150,
  code: "1234567890123456",
  artworkUrl: `${origin}/gift-cards/art/x.jpg`,
  giftUrl: `${origin}/locations/${s.slug}/gift-cards/checkout/#gift=t`,
  logoUrl: `${origin}/gift-cards/sway-logo-white.png`,
});
const g = giftEmail(base(um));
assert.ok(g.html.includes("coming soon to Washington, DC") && g.text.includes("coming soon to Washington, DC"));
assert.ok(g.html.includes("See Sway Union Market") && !g.html.includes("Book your visit") && !g.text.includes("\nBook: "));
assert.ok(!g.html.includes('href="tel:') && g.html.includes(`mailto:${um.contactEmail}`));
assert.ok(!/\n\n\n/.test(g.text) && !g.text.includes("undefined") && !g.html.includes("undefined"));
const gl = giftEmail(base(larimer));
assert.ok(gl.html.includes("Book your visit") && gl.html.includes('href="tel:3034766150"') && gl.html.includes("Hours and details") && !gl.html.includes("coming soon"));
assert.ok(gl.text.includes("\nBook: https://swaywellnessspa.com/locations/denver-larimer/book/") && gl.text.includes("(303) 476-6150"));
ok("the gift email: the opening line and no phone or Book button there; Larimer's is as it was");

const receipt = (s: typeof um) =>
  receiptEmail({ ...base(s), recipientEmail: "sam@example.com", buyerName: "Alex", amountPaid: 150, cardLabel: "Visa ending 4242", saleId: 1, purchasedOn: "December 10, 2026", deliveryLabel: "Right after purchase", scheduled: false });
const r = receipt(um);
assert.ok(r.text.includes(`Contact Sway Union Market at ${um.contactEmail}.`) && !r.html.includes(" or .") && !r.text.includes(" or ."));
assert.ok(receipt(larimer).text.includes(`Contact Sway Larimer at ${larimer.contactEmail} or (303) 476-6150.`));
ok("the receipt names only the email there");

const faqs = giftFaqs({ slug: um.slug, spaName: um.name, zone: um.zone, opening: um.opening });
assert.equal(faqs[0].q, "Can I buy a Sway Union Market gift card before it opens?");
assert.ok(faqs.some((f) => f.a.includes("9 a.m. Eastern time")) && !faqs.some((f) => f.a.includes("Mountain")));
assert.ok(!faqs.some((f) => /holiday gift card offer/.test(f.q)));
const hub = giftFaqs();
assert.ok(hub.some((f) => f.a.includes("9 a.m. Mountain time")) && !hub.some((f) => /before it opens/.test(f.q)));
ok("the questions: the before-it-opens one first, Eastern time, no holiday offer; the hub's are as they were");

if (process.argv.includes("--live")) {
  const { giftCardRows } = await import("../lib/giftCards/mindbody");
  const { normalizeGifts, sellableGifts } = await import("../lib/giftCards/catalog");
  const rows = await giftCardRows(um);
  const sellable = sellableGifts(normalizeGifts(rows, um));
  assert.ok(rows.length > 0, "Union Market's Mindbody has gift cards sold online");
  assert.ok(Array.isArray(sellable) ? sellable.length > 0 : Boolean(sellable), "the checkout has a card to sell");
  ok(`live: Union Market's Mindbody answers with ${rows.length} gift cards and the checkout can sell one`);
}

console.log(`\n${n} checks passed`);
