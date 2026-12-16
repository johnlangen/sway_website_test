# Holiday gift card emails: what will come in, and the fix for each (12/15/2026)

The Sway version of the Spavia site's `notes/holiday-gift-support-playbook.md`. John, 12/15: "look at our
current problems and position ourselves best for the holiday rush". Expect the most on Dec 24 to 26, then
"where's my gift / where's my bonus" through about Jan 10.

## Where guest emails arrive

- Every gift email, receipt and bonus email is sent from contact@swaywellnessspa.com. A reply goes to the
  selling location's own inbox (`contactEmail` in `lib/giftCards/sites.ts`; Union Market: its owner's).
- Guest-facing website help in gift messages points to `WEBSITE_SUPPORT` in `lib/giftCards/support.ts`:
  **contact@swaywellnessspa.com**, read at the Larimer front desk. That is the one support address; do not
  give guests another. If John moves it, change it there only.
- Website alerts (bounces, stuck emails, a missing card) go to `OPS_ALERT_EMAIL`, default
  websitesupport@spaviadayspa.com, subject "[Sway site] …" (`lib/ops/alertEmail.ts`). Those are for us, not
  guests.
- Line for a front desk when a guest asks about a website gift: "Forward it to contact@swaywellnessspa.com
  with the buyer's name and we'll take care of it." The desk can also open the gift from the location's
  "Online gift card" note or the buyer's Mindbody profile note (both carry the gift link).

## Step 1 for every email: find the order

```
node scripts/ops.mjs --gift "buyer or recipient name, or an email"        # add --loc denver-larimer if the name is common
node scripts/ops.mjs --gift GIFT-1A2B3C4D                                # or a Mindbody sale number
```

Or /ops/ → Gift cards. Each order shows the buyer, the recipient, the delivery date, the gift email, the
receipt and the bonus email as the mail service reports them now, the bonus code, who the bonus is for,
every copy or correction made, and the gift link. Rules for every send below: `lib/giftCards/README.md`
"Staff tools". Preview any send first with `--preview you@swaywellnessspa.com`.

## The kinds, most likely first

**1. "Where's my bonus?" / "it didn't come with the free treatment"** (at Spavia the most common: the bonus
is a SECOND email, easy to miss).
- Look at the bonus line in the lookup: delivered, bounced, scheduled for a later day, and for whom.
- Bounced: the buyer was already sent the code to forward (`--bonus-fix GIFT-… --email right@address
  --confirmed-buyer` moves it, same code).
- Delivered and the bonus is the recipient's: since 12/15 the code is also on the gift page, under the card
  (`node scripts/ops.mjs --gift-why GIFT-…` says whether that order's page shows it, and why). Answer:
  "The bonus came in its own email on <date>, and the code is also on your gift page, under the card."
- Delivered and the buyer kept it: since 12/15 the code is also in the buyer's receipt (orders bought
  from then on; earlier receipts don't have it). The gift page does NOT show a kept bonus (the buyer
  forwards that page). Send it again: `--bonus-copy GIFT-…` (to the same address) or with
  `--email … --confirmed-buyer`.
- Scheduled for later: it goes with the gift, at 9 a.m. on the gift's day.
- Always the same code: nothing here issues a new one. The desk redeems in Atlas → Holiday Bonus from
  Jan 1, 2027. Bonus facts: `lib/holidayBonus.ts` (free 30-minute express facial or massage, usable
  Jan 1 to Apr 30, 2027, only at the location that sold the card).

**2. Christmas morning: "they didn't get it."** Gifts scheduled for a date go at 9 a.m. at the location
(Mountain; Union Market Eastern).
- BEFORE, on Dec 23 (and again early on the 24th):
  ```
  node scripts/ops.mjs --gift-due 2026-12-24 --live
  node scripts/ops.mjs --gift-due 2026-12-25 --live
  ```
  Read-only. Lists every gift and bonus email due that day with what the mail service says, and the
  problems with their order reference. Fix anything that is not "scheduled" before the morning: "no email
  on record" or "not accepted" (the 5-minute job retries; look the order up), "bounced" (correct it),
  "canceled" (look it up). Without `--live` it shows the last status the site saw, with no mail-service
  reads. `--live` reads one email at a time with a pause, page after page (the Spavia site was rate limited
  reading them all at once), so a few hundred emails take a few minutes.
- AFTER: a bounce already told the buyer by itself (gift link + "Send it to a different email" on the gift
  page). Delivered but not seen (spam, a company filter): `--gift-copy GIFT-…` to the same address, or
  better a different address the buyer confirms (`--email … --confirmed-buyer`), or give the buyer the gift
  link from the lookup to forward.

**3. A valid address, but the wrong person** (a typo that is someone else's real inbox). Get the right
address from the buyer (their Mindbody profile on the sale may have a phone), then
`--gift-copy GIFT-… --email right@address --confirmed-buyer`, and `--bonus-copy` the same way if the bonus
went there too. Same card. Reissuing a card is a desk decision at the spa, only if the buyer asks.

**4. Change before it goes out** (name, address or date): `--gift-fix GIFT-… --name "…" | --email … |
--date YYYY-MM-DD`; a bonus going with the gift moves with it. Bonus address only: `--bonus-fix`. Both
refuse once the email is out (more than 15 minutes ahead is required): then send a copy.

**5. The buyer's own email is wrong** (their receipt bounced; an alert says a person must reach them).
Reach them another way, then `--buyer-fix GIFT-… --email … --confirmed-buyer`: the same receipt goes to
the right address, and a bonus they kept follows it.

**6. "My card number doesn't work" / "not activated".** The card is looked up in Mindbody 10 minutes after
the sale, and a missing one already alerted ("Mindbody has no card for a website gift"). The lookup shows
"card look-up". A new card has a 24-hour activation hold (`GIFT_ACTIVATION_NOTICE`). A missing card is
fixed at the desk in Mindbody, not by the website.

**7. Refunds, balance, using the card.** Not a website problem: the location (gift card purchases are
non-refundable per the terms on the card; a balance or a booking is the desk's).

## What not to do

- Never send a gift or a bonus to an address someone other than the buyer gave us.
- Never issue, void or change a bonus code from the website; never read a code to anyone but the buyer
  or the person it is for.
- Don't point a guest with a website problem at the front desk phone: the website's own tools fix it.
- No names, addresses or codes in alert subjects, logs or analytics.

## What changed 12/15 to cut these emails (ported from the Spavia site)

- 34845d0: a buyer who kept the bonus has the code in the receipt too.
- 75872ce: the gift page shows the bonus code under the card when the bonus is the recipient's
  (counted as flow `gift`, step `bonus-page-shown`, variant = location). Also the day check (`--gift-due`).
- 168e442: `--gift-why` (whose bonus, and why the page shows it or not); the day check reads a scheduled
  email's stale "queued" as scheduled.
