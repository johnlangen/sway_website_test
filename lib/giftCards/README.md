# Native gift card checkout

Guests buy Mindbody gift cards on the site at `/locations/<slug>/gift-cards/checkout/` for Sway Larimer,
RiNo and Central Park. Ported 10/28/2026 from the Spavia site's gift checkout (`~/spavia-website`,
`src/lib/booking/gift-*.ts`), which has run live at 60+ spas since 10/15, including its fixes for
everything Mindbody did wrong in production.

## The flow

1. **Gift**: amount ($100 / $150 / $200 / $250 / $300 / custom $1 to $2,000; every button sells Mindbody card
   100030 "Gift Card (Custom Amount)") and a design (Sway's own artwork, below).
2. **Personalize**: recipient, email (or "send it to me"), from, title, message, send now or 9 a.m.
   Mountain on a date up to 29 days out.
3. **Email code**: every buyer proves their email (6 digits, hashed, single use, 10 min).
4. **Account**: their Mindbody client at that location (choose if several), or a new one (name, mobile).
5. **Payment**: saved card (last four) or a new card. A new card goes straight to Mindbody's sale
   (`saveInfo: false`): never stored, logged or kept in page state.
6. **Review → purchase**: the quote first runs Mindbody's no-charge `Test: true` sale, which must come to the
   exact amount; then the real `/sale/purchasegiftcard` (LocationId 1, never the Online Store 98).
7. **Done**: the gift (view, download PDF, print) at its private link `#gift=<token>`, the recipient's
   email (now, or scheduled through Resend) and the buyer's receipt.

## Union Market: on sale before opening (12/7/2026)

Emily, 12/7: "Should for sure make gift card available for Union Market!"; John: "ok go ahead". Sway
Union Market (its own Mindbody, site 5757939, the same five gift cards sold online) is the fourth gift
site: page `/locations/union-market/gift-cards/` (`LaunchGiftCardsPage`), checkout under it, and the
gift cards hub's Union Market card now says Purchase Gift Card. What is different, all from
`lib/giftCards/sites.ts`:

- `opening`: the "coming soon, usable at any open Sway or Spavia spa until then" line. Shown on the
  page, on the checkout's first screen, review and confirmation, in the gift email (whose button goes
  to the location page, not a booking page), and as the first question on the page.
- `phone` is empty (no line before opening): `giftHelp` / `giftReach` give the email instead.
- `zone` "Eastern": a scheduled gift goes at 9 a.m. Eastern and every label says so.
- No holiday bonus (not in `HOLIDAY_BONUS_LOCATIONS`): the free treatment is used at the selling
  location from Jan 1, and it isn't open.
- Sale notes, reply-to and the printed contact address go to the owner's inbox, rebecca@swayunionmarket.com
  (Emily 12/7/2026); set in `lib/giftCards/sites.ts`. The founding checkout's help lines still use the
  launch site's `helpEmail`.
- AT OPENING: add the phone and street address, drop `opening`, and the booking link comes back by itself.
- Staff login: the same one the founding checkout uses there (`lib/launchSites.ts`).
- Test: `npx tsx scripts/test-gift-launch-site.mts` (add `--env-file=.env.local` and `--live` to
  read Union Market's Mindbody too). A real-card purchase there is still owed (John).
- Tracking: nothing new to wire. Flow `gift` with location `union-market`
  (`node scripts/ops.mjs --loc union-market --funnel gift`), buy buttons `union-market-gc-buy-*`,
  the hub card `gift-hub-union-market`, sales on the ledger like the other three.

## One-page checkout + bounced-gift fixes (12/10/2026, ported from the Spavia site)

- **One page, no email code.** Everyone gets `GiftOnePageCheckout` (three parts that open in turn: Your gift, Who is it for, Payment). Purchase calls the `guest` action (finds or creates the buyer's Mindbody profile by email + name + mobile, opens an hour-long session marked `identity: "guest"`), then `quote`, then `commit`. A guest session can only pay with a new card (`quoteGift` refuses a saved card), and `account` / `choose` / `profile` refuse it.
- **Fallbacks to the step-by-step checkout (`GiftCheckoutFlow`):** `?v=1`, a `#gift=` link, the checkout paused, or the declined-card breaker: 15 declined charges in an hour (`express:declines`) closes the no-code checkout for the rest of that hour (`catalog` returns `express: false`, `guest` answers `express_off`) and sends the alert "gift-express-off".
- **Ledger:** purchases from a guest session carry `look: "one"` on the purchase record; the sale's `extra.look` reads `one` or `steps`.
- **Barcode:** Code 128 of the card number on the gift email (signed PNG at `/api/gift-barcode/<code>/?s=…`, `barcode.ts`) and an SVG on the gift page / print.
- **Bounced gift, buyer fixes it:** the bounce email links to the gift page with `&resend=1`; while the gift's latest email has bounced, the page shows "Send it to a different email" (`giftResendFor` / `resendBouncedGift` in delivery.ts). 3 resends per gift, never to the address that bounced, rate limited 6/h per IP. The purchase record takes the new address and the 2-minute delivery check follows the new email; another bounce notifies the buyer again (one notice per address).
- **Bounced gift, we fix it:** `POST /api/ops/gift-resend/?key=<OPS key>&token=<the #gift= value from the alert's gift link>&email=<correct address>`. Same rules. Since 12/15/2026 the Gift cards panel on /ops/ does this by order reference, with a preview (Staff tools, below).
- **Phone polish:** iPhone safe areas (`viewportFit: cover`), the bottom bar only lifts for the keyboard while a text box has focus (`lib/useKeyboardInset.ts`), button spinners, a clearable custom amount box, 4 designs before "See all".

## Staff tools: find an order, send it again, correct it (12/15/2026)

John, 12/15: "normally like with spavia we have a resend option!!!" and "spavia website is a lot smarter at
this point". What happened: a Larimer buyer sent a $200 gift with the holiday bonus to a colleague. The mail
service shows the gift email and the bonus email as delivered; the recipient never saw either (spam, or a
company quarantine). The only resend Sway had needed the gift's private token and refused unless the gift
email had BOUNCED, nothing could resend a bonus email, and an order could not be found by name.

Where: **/ops/ → Gift cards** (the panel), `node scripts/ops.mjs --gift …` (the terminal), or
`/api/ops/gifts/` (the route both use). Ops key only; never offered to guests. Code:
`lib/giftCards/lookup.ts` (the search, read-only) and `lib/giftCards/corrections.ts` (sends and corrections).

**1. Find an order** by buyer or recipient name or email, GIFT- reference, Mindbody sale number, location or
day. For each: who bought it, who it is for, when; the gift email, the buyer's receipt and the bonus email as
the mail service reports them right now (delivered, bounced, scheduled…); the bonus code; every copy or
correction made from here; and the gift link, to give the buyer to forward.

```
node scripts/ops.mjs --gift "pat marlowe"                 # or an email, GIFT-1A2B3C4D, a sale number
node scripts/ops.mjs --gift --loc denver-larimer --day 2026-12-08
curl -s -X POST 'https://swaywellnessspa.com/api/ops/gifts/?key=<OPS key>' -H 'Content-Type: application/json' \
  -d '{"action":"find","q":"pat marlowe"}'
curl -s 'https://swaywellnessspa.com/api/ops/gifts/?key=<OPS key>&sale=<sale number>'    # no names or addresses in a GET
```

**2. Send the gift again / 3. Send the bonus again** (a copy of an email that went out and did not bounce).
The stored email goes out again as it is: same card number, design and message; same bonus code.

```
node scripts/ops.mjs --gift-copy GIFT-1A2B3C4D                                   # to the address it first went to
node scripts/ops.mjs --gift-copy GIFT-1A2B3C4D --email right@address.com --confirmed-buyer
node scripts/ops.mjs --bonus-copy GIFT-1A2B3C4D --email right@address.com --confirmed-buyer
node scripts/ops.mjs --gift-copy GIFT-1A2B3C4D --email right@address.com --confirmed-buyer --preview you@swaywellnessspa.com
curl -s -X POST 'https://swaywellnessspa.com/api/ops/gifts/?key=<OPS key>' -H 'Content-Type: application/json' \
  -d '{"action":"copy-gift","order":"GIFT-1A2B3C4D","email":"right@address.com","confirmed":"buyer"}'
```

**4. Correct a scheduled or bounced email** (from the Spavia site: 8d04080, a13c938, b4089ce, ce80d52).
A gift still scheduled: recipient name, address or delivery date. A gift that bounced: a new address, sent
right away. A bonus email still scheduled or bounced: its address.

```
node scripts/ops.mjs --gift-fix GIFT-1A2B3C4D --name "Olivia"
node scripts/ops.mjs --gift-fix GIFT-1A2B3C4D --date 2026-12-23
node scripts/ops.mjs --gift-fix GIFT-1A2B3C4D --email right@address.com --confirmed-buyer
node scripts/ops.mjs --bonus-fix GIFT-1A2B3C4D --email right@address.com --confirmed-buyer
```

**Preview**: add `--preview you@swaywellnessspa.com` (or `"preview"` in the body; swaywellnessspa.com or
spaviadayspa.com only) to any of these. It sends "[Preview]" to that address and changes nothing. The buyer's
bounce notes can be previewed too: `{"action":"bounce-note","order":"GIFT-…","preview":"you@…"}` and
`"bonus-bounce-note"`. Without `preview` those two run the site's own check (the buyer is told only if the
email really bounced, once per address).

**The rules (don't remove; reasons in corrections.ts)**

- Nothing here creates a card, charges, issues or voids a bonus code, or talks to Mindbody. `issueBonusCode`
  gives one code per card however often it runs, and the staff tools never call it: they read the code.
- **Sending again to the same address that already filtered it probably will not help.** Prefer a different
  address the buyer confirms, or give the buyer the gift link (shown in the lookup) to forward themselves.
- The email opens a live gift card. Without a tick it goes only to an address already on the order: the
  buyer's, or the one it first went to. **Any other address needs `confirmed: "buyer"`** (`--confirmed-buyer`,
  the box in the panel): the buyer told us this is the right address. Never an address someone else gave.
- A likely typo stops the action and shows the suggestion. The address is never changed for anyone: send the
  address you mean, or `typo: "ok"` (`--typo-ok`) to keep it as typed.
- **A copy changes nothing about the order.** `delivery:<order>` and `bonusmail:<order>` keep following the
  original email (so does the delivery check), and the purchase record and gift page keep the address the
  buyer gave. Each copy has its own record, `delivery:<order>:copy:<n>:<hash of the address>` (or
  `bonusmail:…`), sent through `sendOnce` with the mail service's idempotency key: two presses send once. A
  copy's own delivery isn't checked by the 5-minute job; the lookup shows its status.
- One exception: a bonus copy sent to a NEW address writes that address to the card's bonus record, in the
  gift store and in the shared database, so the desk's Atlas screen shows where the code went.
- Limits: 5 copies per order for the gift and 5 for the bonus, 20 copies an hour over all orders, and not
  twice to one address inside 2 minutes. A copy the mail service didn't take doesn't count.
- **A correction does move the order**: purchase record, gift page, delivery record and (for the bonus) both
  bonus records take the new name, address or date, and later checks follow the new email.
- **A bonus that goes with the gift moves with it** (the recipient gets it, same send time): the same new
  date, the corrected name, and the new address when it was going to the old one. If the bonus email can't be
  moved, nothing is changed at all. (On the Spavia site a date move leaves the bonus on the old day.)
- Only a gift or bonus email still scheduled (more than 15 minutes out) or bounced can be corrected. One that
  went out and didn't bounce gets a copy instead.
- Every send is written to `ops-log:<order>` (what, the address's hash, when) and shown in the lookup. No
  names or addresses in logs or alert subjects. A send that fails alerts (`gift-copy:`, `gift-fix:`,
  `gift-bonus-fix:`).
- The route fails closed: an unknown action, an unknown or misspelled field, a wrong type, or any query
  parameter but `?key=` on a POST is a 400 and nothing is sent.
- The mail service keeps about 30 days of history. An older email reads "status no longer available" with
  the last status the site saw.

**Also changed 12/15 (from the Spavia site)**

- A bonus email that bounces: the buyer gets one note with the code to forward (`bonus-bounced:<order>`;
  f56fbfa). Not when the bonus went to the buyer's own address (it would bounce too): the alert asks a person.
- The gift and its bonus bounced at the same address: the gift's bounce note carries the bonus code. Before,
  it told the buyer to share a code it never showed.
- The location's "Online gift card" note carries the gift link (7e6c416), so the desk can open, print or
  pass on a gift.
- After the buyer's own resend the gift page says to have the recipient check spam or promotions.
- `/api/ops/gift-resend/` (the token route, below) still works as before.
- Tests: `npx tsx scripts/test-gift-delivery.mts` (stand-in mail service and bonus database).

Not built, John's call: the bonus code on every buyer's receipt or confirmation screen (John decided 12/15
it is not; only a buyer who KEPT the bonus gets their own code in the receipt, below). A bonus for a third
person is built since 12/16 (below).

## The holiday bonus to someone else, and a nameless account's name (12/16/2026)

Both ported from the Spavia site, approved by John 12/16.

- **"Send it to someone else"**: a third choice under "Who gets the holiday bonus?" in both checkouts, with
  their name and email (typo hint, variant `bonus` / `one-bonus`). Details: `bonus: "other"`, `bonusName`,
  `bonusEmail` (checked in `giftSelection`: "the bonus recipient name / email"). `giftBonusFor` gives
  `{ who: "other", name, email, date: the gift's delivery date }`: Sway has no separate bonus date (Spavia
  does), so it goes out the same day as the gift, never ahead of it. Downstream it is a bonus like the
  recipient's: the code record's `recipient_name` / `recipient_email` are theirs, the bonus email reads
  "<sender> sent you a free …", the receipt says "We'll email the bonus code to <name> (<email>) …" with no
  code, the gift email and gift page don't mention it unless the address is the gift's own inbox, and a
  correction to the gift doesn't move it (only `who === "recipient"` moves). Orders stored before keep
  "recipient" / "self" and read as before. Tracking: `bonus-who` variant `other`; radios carry
  `data-track="gift-bonus-<who>"` / `"gift-one-bonus-<who>"`.
- **A Mindbody account with no name** (the Spavia site's 59623b8): after the email code, choosing an account
  with a blank first or last name opens "Add your name" (screen `account-name`); the `profile` action on a
  chosen account writes the name with `fillBuyerName` (mindbody.ts), only where it is blank, then reads the
  profile back once (updateclient can 500 after writing; never written twice). The one-page checkout's
  `guest` action does the same with the name typed there, without ever holding up the purchase (a failed
  write is server error `account-name` on /ops/). Tracking: `account-name` (screen shown) and
  `account-name-saved` (variant `steps` / `one`).

## The holiday rush: bonus code where it gets missed, the day check, the why report (12/15/2026)

John, 12/15: "look at our current problems and position ourselves best for the holiday rush". Ported from
the Spavia site's 34845d0, 75872ce and 168e442. What to do with each kind of guest email:
**`HOLIDAY_SUPPORT.md`** (this folder).

- **Receipt** (`fulfillGift`): a buyer who kept the bonus (`giftBonus.who === "self"`, the bonus email goes
  to the buyer's own address) has their code in the receipt too: "You kept the bonus. Your bonus code is
  …". Never when the bonus is the recipient's, including a "send it to me" gift whose bonus goes with it.
  Orders from the deploy on; the code is read after it is issued, never changed.
- **Gift page** (`giftPageBonus` in delivery.ts, the `gift` action of `/api/gift-cards/[action]`,
  `IssuedGift.tsx`): the bonus code under the card when the bonus is the recipient's, "used" once Atlas
  marks it used, hidden when void. Hidden when the buyer kept it (they forward the page). Whose it is comes
  from the order (`sale-claim:<siteId>:<sale>` → `giftBonus.who`); without that, the Spavia site's test
  (the bonus record's name = the gift's recipient). Read-only on both databases (`HGET` only on the shared
  one). Counted when shown: flow `gift`, step `bonus-page-shown`, variant = location. Nothing clickable.
- **Day check** (`giftEmailsDue` in lookup.ts; route action `due`; `node scripts/ops.mjs --gift-due
  2026-12-25 [--live]`): every gift and bonus email due that day and whether it waits at the mail service,
  with the problems (address shown only there). `--live` reads the mail service one email at a time with
  a 550 ms pause, 30 per call, the script asking for the pages one after another; a 429 waits and tries once
  more. A scheduled email's stale "queued" reads as scheduled. Read-only. Run it Dec 23.
- **Why report** (route action `bonus-why`; `node scripts/ops.mjs --gift-why GIFT-…`): shown or not, and
  why ("the buyer kept the bonus for themselves", `bonus is for "…", gift is for "…"`, "no bonus code for
  this card", "code is void", no gift page yet).
- Differences from Spavia: Sway decides whose bonus it is from the order's own `who` first (Spavia compares
  names only); the day check is a POST action whose pages the script walks by itself (Spavia: `&offset=` by
  hand), 30 a page instead of 40; a 429 is retried once; the bonus email key is `bonusmail:`.
- Tests: `npx tsx scripts/test-gift-delivery.mts` (31 checks).

## In Mindbody: the website numbers the card, checks it is there, and notes the buyer's profile (12/15/2026)

John, 12/15: "add those as well" (three things the Spavia site does and Sway's port of 10/28 left out).
Tests for all three: `npx tsx scripts/test-gift-mindbody.mts` (18 checks, a stand-in Mindbody).

**1. The website numbers each new card** (`newBarcode` in `mindbody.ts`; the Spavia site's 940969e, 12/2).
Mindbody hands out card numbers in order per site, so a number can be guessed from the one before it, and at
Spavia a sale answered with the number of a card that did not exist. Now, just before the real sale, the
site picks a random 12-digit number (first digit 1 to 9), looks it up at that Mindbody site and uses it only
if Mindbody answers "no such card" (up to 3 picks). It is sent as `BarcodeId` on `/sale/purchasegiftcard`;
nothing else in the sale changed. If the look-up can't tell, or all three picks exist, no number is sent and
Mindbody numbers the card as before: the sale never waits on this. The no-charge test sale never carries a
number. The number sent is kept on the order (`sentBarcode`); the card delivered is still the one Mindbody's
answer (or its sales list, on a late answer) names, checked as before (`checkSale`, `giftSaleSince`).
Switch: **`GIFT_CARD_NUMBERING=mindbody`** = today's behavior before this change (no look-up, no number sent).
Not verifiable without a real sale: that Sway's Mindbody sites accept `BarcodeId` (Spavia's do, same API).
Watch the first real purchase: /ops/ → Gift cards shows "Card numbered by the website" and the card check.

**2. The card is looked up 10 minutes after the sale** (`checkGiftCard` in `delivery.ts`, run by the
reconcile cron from the `card-checks` list; the Spavia site's 7b9bb8d + 940969e). Read-only
(`/sale/giftcardbalance`). Mindbody writes `0.0` for a number it doesn't have and `0.00` for a real card
that is spent, so a card used at the desk within minutes is not called missing. Not there: one alert per
order ("Mindbody has no card for a website gift"), and the staff lookup shows it. It never changes how a
payment is settled.

**3. A note on the buyer's Mindbody profile** (`buyerNote.ts`; the Spavia site's 9339e8b, 51a5375, 5a5ac81,
f9613c2, 4bd1350): who the gift went to, when, the sale number and the gift link as a real link, under
Contact Logs, so the desk can open or print a gift from the profile. Queued when the gift is delivered and
written by the cron (about 20 a run), so a slow Mindbody never holds up a purchase or an email. Once per
order (`buyer-note:<order>`). A failure is retried 10 minutes apart, 6 times, then one alert. The type it is
filed under is looked up per site by name: "Recommendations" (any spelling Mindbody has), "Guest Requests",
then "Notes". All four Sway sites (Larimer, RiNo, Central Park, Union Market) have the same six types
(Orientation, Billing, Upsell, Notes, SalesFollowupTask, LeadNote; read 12/15/2026), so Sway's notes go
under **Notes**. A site with none of the three gets no note (never filed under Billing or a sales type), one
alert a week, and "NOT written" in the staff lookup. Switch: **`GIFT_BUYER_NOTE=off`**.
Not verifiable without a real write: that the website's Mindbody login may add contact logs at each site. A
refusal shows as "not written yet, trying again (Mindbody refused the note (403))" in the lookup.
If Mindbody saves a note but its answer is lost, the retry can write it twice (same at Spavia; harmless).

Backfill (orders bought before 12/15, or whose note stopped). Dry run by default: it only counts, and lists
order references.

    node scripts/ops.mjs --gift-notes          # dry run: how many, which references. Writes nothing.
    node scripts/ops.mjs --gift-notes --run    # queues them; the 5-minute job writes about 20 a run

## The buyer's own address is bad (12/15/2026)

John, 12/15: "what does spavia do when the receipt one bounces itself???" Neither site did anything, and the
bounce alert said the buyer had been emailed. Now:

- The buyer's receipt is checked 2 minutes after it goes out (`checkReceiptBounced`, list `receipt-checks`,
  same cron). Bounced, failed or suppressed: one alert per order, "the buyer's own email address is bad, a
  person must reach them" (the Mindbody client profile on the sale may have a phone number).
- While the buyer's address is bad no note is sent to it, and the gift/bonus bounce alert says the buyer
  could NOT be told.
- /ops/ → Gift cards shows "Receipt bounced: buyer unreachable" and **Correct the buyer's email**
  (`correctBuyerEmail`; route action `fix-buyer`; `node scripts/ops.mjs --buyer-fix GIFT-… --email … --confirmed-buyer`).
  Always needs "the buyer confirmed this address", has the typo check and a preview. It sends the SAME
  receipt (the stored email, only its address changed, so nothing the first receipt did not hold), and a
  bonus email that bounced at the buyer's old address (same code). The order keeps the address it was bought
  under (`email`) and takes the right one as `buyerEmail`; every later note to the buyer goes there. A gift
  that bounced while the buyer couldn't be told gets its note at the new address a few minutes later.

## Alerts go to website support, not a spa (12/15/2026)

John, 12/15: "why are we sending that to contact??? ... WE SHOULD be the ones getting the email like with
spavia", then "they can go to websitesupport@spaviadayspa.com same as spavias. but make sure to just have
sway in the subject and email so i know its sway obviously."

One place decides: `lib/ops/alertEmail.ts`. To `OPS_ALERT_EMAIL` (one address or several, comma-separated),
else `websitesupport@spaviadayspa.com`. Every alert's subject starts "[Sway site]", the sender is "Sway
Website", and the last line names the Sway website and links to Sway's /ops/ (no key). The per-sale "Online
gift card" note is not an alert and still goes to the location's inbox. The mail account (Resend) is shared
with Spavia: filter by sender swaywellnessspa.com when counting.

## Guest wording: website problems go to website support (12/15/2026)

The Spavia site's rule: a guest with a WEBSITE problem (a code that won't arrive, a purchase still being
checked, an expired gift link) is pointed to website support, not told to call the front desk, which can't
see the logs. `WEBSITE_SUPPORT` in `lib/giftCards/support.ts` is the one address (contact@swaywellnessspa.com
today; change it there). Left with the spa on purpose: the paused-checkout line, "Questions?" footers, the
receipt email (the Spavia site's does the same) and anything about using the card at the spa.

Also 12/15: a buyer's resend back to an address already tried (A, B, A, then B again) used to send nothing,
say "sent" and use the last try. It now says that address was already tried, and uses no try.
Left as they are because the Spavia site does the same: a resend that fails to send still uses one of the
three tries; the buyer's own resend moves the gift's address but not the bonus email's (the bounce note
gives the buyer the code, and staff can move it); `/api/ops/gift-resend/` takes its token and address in the
query string (the newer `/api/ops/gifts/` takes a JSON body); no typo hint on the gift page's resend box.

## Safety rules (don't remove)

- One purchase per order (`purchase:<order>` set NX), across tabs and repeated taps.
- A clear Mindbody refusal (4xx) = nothing charged: the order is freed and the guest told why.
  Anything else (timeout, 5xx, incomplete answer) = maybe charged: the order stays locked as
  "unconfirmed" and is settled by **looking it up**, never by charging again.
- Every charge goes on the settle list (`uncertain`) before it's sent. `/api/gift-cards/reconcile/`
  (Vercel cron, every 5 min) and the guest's own status checks find the sale (exactly one gift card
  sale for that guest and amount within 3 minutes, holding the card's value), or release the order when
  the guest has no sale at all after 3 minutes, or alert after 2 hours.
- Emails: send lock + Resend idempotency key; a gift email that isn't out is retried by the cron;
  bounced / stuck ones alert.
- Every gift email is checked after it goes out (11/24/2026; `confirmGiftDelivered`, run by the cron
  from the `confirm` list): a gift sent right away 2 minutes later, a gift sent on a later date after
  its send time. Bounced: the buyer gets the gift link to forward or print, and the team an alert.
  A later-date gift that arrives: the buyer gets one "your gift was delivered" note. Not confirmed
  after 2 days: alert. The same check covers the holiday bonus email.
- The location's inbox gets a note of each gift card sold on the site (reply goes to the buyer).
- A review lasts 30 minutes; one that ran out refreshes itself and asks for one more tap (was 10
  minutes and a refusal on every tap; the Spavia site's 11/9 fix).
- Fails closed: no Redis on Vercel = no purchases.

## Switches (Vercel env)

- `GIFT_CHECKOUT=off`: checkout pages send guests to the location's Mindbody gift card store; no new
  purchases (open gifts and status checks still work).
- `GIFT_CHECKOUT_BUTTONS=mindbody` (+ redeploy): the gift card pages' Buy buttons go back to Mindbody's
  store (they open this checkout by default since 10/28).
- `GIFT_CARD_NUMBERING=mindbody`: Mindbody numbers new cards again (the website does by default since 12/15).
- `GIFT_BUYER_NOTE=off`: no note on the buyer's Mindbody profile.
- `OPS_ALERT_EMAIL`: where alerts go, one address or several separated by commas (default
  websitesupport@spaviadayspa.com; `lib/ops/alertEmail.ts`). Never a spa's inbox.
- `CRON_SECRET`: optional; without it the cron is recognized by Vercel's user agent.
- Uses the existing `RESEND_API_KEY` (sender contact@swaywellnessspa.com, reply-to the location's address).

## Holiday bonus (Nov 26 to Dec 25, 2026)

The same offer the Spavia spas run, at Larimer, RiNo and Central Park (John 11/24/2026): a single gift
card of $200 or more comes with one free 30-minute express facial or massage, usable Jan 1 to Apr 30,
2027, only at the location that sold the card. Offer, dates, locations and terms: `lib/holidayBonus.ts`.
It turns on and off BY DATE (Mountain time); no deploy on Nov 26 or Dec 26.

- Checkout: the offer (and "Make it $200") on the first screen, "Who gets the holiday bonus?" on the
  second (with the gift, keep it, or someone else since 12/16), the bonus and its terms on the review screen before payment.
- `quoteGift` decides it (`giftBonusFor`, `lib/giftCards/bonus.ts`) and the quote carries it. The
  charge path is unchanged.
- After Mindbody confirms the sale, `fulfillGift` issues one code per gift card (`issueBonusCode`:
  repeat runs return the same code), adds a bonus block to the gift email and receipt, and sends the
  bonus email (`bonusmail:<order>`, same send-once + retry + alert rules as the other two).
- Codes are issued in the shared bonus-code database Atlas reads (below); a copy is kept in the gift
  Redis (`bonus:code:<CODE>`, `bonus:card:<siteId>:<barcode>`, `bonus:spa:<siteId>:<locationId>`,
  `bonus:codes`).
- Pages: `/holiday-gift-cards/` (offer, FAQ, terms, location picker) and a dated notice on the gift
  card pages (`HolidayBonusNotice`). `?bonuspreview=1` shows the offer before Nov 26 (look only).
- Tracking, flow `gift`: `bonus-notice` (saw it on a gift card page), `bonus-shown` (saw it in the
  checkout: offer / unlocked), `bonus-nudge` (tapped Make it $200), `bonus-continue` (with / without),
  `bonus-who` (recipient / self). The ledger row's `extra.bonus` marks a sale that carried one.
- Tests: `npx tsx scripts/test-holiday-bonus.mts`, `npx tsx scripts/test-gift-delivery.mts` (the emails
  end to end with a stand-in mail service: scheduled, bonus, bounce, mail down, never twice).
- A bonus email sent again or to a corrected address always carries the SAME code (Staff tools, below).

**Where the desk redeems: Atlas → Holiday Bonus** (the screen the Spavia spas use; John 11/24/2026:
"build the desk redeem tool (make sure its set up in atlas)"). Nothing was built in Atlas: its redeem
screen works for any location it knows, and it already knew Larimer (5739770), RiNo (5754020) and
Central Park (5754021), each with front-desk logins. What was missing was the codes, so the site now
issues every code in the shared bonus-code database (a separate Upstash Redis, contract in the Spavia
site's `docs/holiday-bonus-codes.md`; Atlas side `api/routers/holiday_bonus.py`), with the contract's
own issue script, under the location's Mindbody site id and location 1.
- Vercel (production): `BONUS_KV_REST_API_URL`, `BONUS_KV_REST_API_TOKEN` (the same database Atlas
  and the Spavia site use). Without them the live site issues no code: the gift still goes out, the
  bonus is retried every 5 minutes by the reconcile job and alerts.
- At the desk: type the code (dash optional). Before Jan 1 it reads "on hold"; then one click marks
  it used with the staff name. Another location's code reads "not found at this spa".
- Checked 11/24: a self-expiring demo code issued by this code for each location was read back the
  way Atlas reads it, then removed.

**Still the desk's side, by Jan 1, 2027:** in each Mindbody, a $0 code for the 30-minute express
facial and massage, and those two treatments bookable. Desk-sold cards get the team's printed bonus
card, not a code.

## Artwork

`python3 scripts/gift-artwork/build.py` draws every design from Sway photos and Vance type into
`public/gift-cards/art/` (image 1200, thumbnail 480, print 1800) and `artwork-library.json`. File names
carry a content hash: never delete a file a design has used (issued gifts point at it); the script moves
replaced files to `archivedFiles`.

## Tracking

12/15/2026: the "still checking after 10 minutes" line's support link is `data-track="gift-support-email"`
(clicks on /ops/). The card check, buyer note, receipt bounce and buyer correction are staff-side: they show
in /ops/ → Gift cards per order and as alerts, with no names or addresses in subjects or logs.

Flow `gift` in the first-party analytics (`lib/ops`): steps from the page, the sale written once
(`count.ts`) after Mindbody confirms. `/ops/` shows the Gift card checkout funnel and gift sales per spa.
GA4 gets `gift_card_purchase_complete` (no GTM tag yet).

Google Ads (11/24/2026): a confirmed sale fires the "Gift Card Purchase" conversion with its amount
(`lib/giftCards/ads.ts`; a secondary action, so only the gift campaign reports on it). The ad click id
saved at landing (`lib/gclid.ts`) is sent with the purchase, kept as `gclid:<order>` and
`gclid:sale:<siteId>:<saleId>`, and flags the ledger row (`extra.gclid`): that flag is the count of
ad-driven gift sales to trust, since ad blockers stop Google's own tag. Campaign build and audit
scripts: `~/spavia-agents/sway/gift_ads/`. Test: `npx tsx scripts/test-gift-ads.mts`.

Layout (11/24/2026, after the Spavia site's): each step's main button sits in a bottom bar
(`GiftStickyActions`, rendered inside the step's form), amounts are rectangles, the design grid shows
the first eight with "View all". Detail steps on flow `gift`: `amount` and `design` (what the guest
went on with from the first screen, once a checkout), `occasion`, `occasions-more`, `designs-all`.
Before the change (10/28 to 11/24): 56 saw the first screen, 39 went on (70%), 26 bought.
