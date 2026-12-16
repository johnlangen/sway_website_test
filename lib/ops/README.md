# First-party analytics + dashboard (/ops/)

Built 10/22/2026, ported from the Spavia site's ops monitor (John: "you should be able to answer
any question I ask about any funnel or click on the website").

Sway's own server counts everything in Redis (`sway:ops:v1:*`), so ad blockers, GA4's unregistered
params and missing GTM tags don't hide anything. GA4/GTM stay exactly as they were; this runs
alongside.

## Open it

- **Dashboard:** open the login link once per browser (`node scripts/ops.mjs --link` prints it;
  it contains the key, keep it private). It sets an httpOnly cookie and goes to **/ops/**.
  Without the cookie /ops/ is a 404. `?days=1|7|28|90`, `?loc=denver-rino`, `?page=/aescape/`
  (clicks on one page), `?to=YYYY-MM-DD`. The Today view refreshes every 2 minutes.
- **Terminal:** `node scripts/ops.mjs [--days 28] [--loc …] [--funnel aescape] [--clicks /path/] [--json]`.
- **JSON:** `GET /api/ops/report/?key=…&days=…&loc=…&page=…` (same data as the dashboard).

The key is `OPS_KEY` in Vercel if set, otherwise `sha256("sway-ops|" + MINDBODY_API_KEY)`, first
32 hex characters (no setup needed; scripts/ops.mjs derives it from `.env.local`).

## What's recorded

| What | Where it comes from | Key |
|---|---|---|
| Page views + unique visitors (per page, per location, per day) | `OpsTracker` in the root layout | `views:<day>`, `pv:<day>:<page>` (HLL), `uv:<day>:<loc>` (HLL) |
| Landing source / medium / campaign + landing page | first page of each tab: utm_*, ad click ids, referrer | `landings:<day>` |
| Every click on a link or button: page, type (book, call, directions, gift_card_purchase, membership, offers, social, outbound, nav, anchor, button, toggle), where it goes, label | document click listener | `clicks:<day>` |
| Every booking/membership flow step, with the option picked (treatment / session type / plan) | `useFlowTrack(flow, step, variant, error, value)` in each flow | `steps:<day>`, `sv:<day>:<flow>:<loc>:<step>:<variant>` (HLL) |
| Error messages shown to guests | same hook | `shown:<day>` |
| Booking value at the done step (client) | same hook | `donevalue:<day>` |
| **Completed** bookings / memberships / leads (authoritative) | the API routes, after Mindbody confirms: `/api/service/book`, `/api/mindbody/book-appointment`, `/api/club/book`, `/api/membership/purchase`, `/api/founding-member` | `completed:<day>`, `ledger:<day>` (rows with item, ref, value, first/last-touch attribution) |

Flows: `service` (massage/facial, Larimer `/book` + club `ClubServiceFlow`), `aescape`, `remedy_room`,
`remedy_lounge`, `membership`, `maven`, `lead`. Variants: service `massage-2821`, aescape session
type (`2951` = Brady), membership plan key. `maven` is the Maven Hotel guest page (offers seen and
Book taps; see "The Maven Hotel guest page" below).

Locations come from the URL exactly like GTM's `location` variable (`/locations/<slug>/`, else
Larimer). Days are America/Denver. Counts kept 400 days, unique-visitor sketches 120 days, the
ledger 3 years.

## Attribution cookies

On a tab's landing page the browser sets `sw_src_last` (every non-direct landing) and
`sw_src_first` (once), 90 days, first-party: `v1|source|medium|campaign|clickIds|day`. Search →
organic, social sites → social, ChatGPT/Perplexity/Claude/Gemini/Copilot → ai, sked.link →
instagram/social, gclid → google/cpc, fbclid → facebook/paid_social. The booking routes copy them
onto each ledger row, so "which source produced bookings" is answerable without GA4.

## Privacy rules (don't break these)

- No names, emails, phones, card details, Mindbody client ids, or what guests typed are stored.
- Visitor ids are random browser ids (localStorage `sw_vid`), stored only hashed inside HLLs.
- On booking-flow pages and inside dialogs, button labels are recorded only when they're plain
  times/dates or carry an explicit `data-track="…"` (buttons there can show a guest's name: the
  member bar, the which-account picker). Add `data-track` to any button you want labeled there;
  `data-ops-ignore` skips an element, `data-ops-private` hides labels in a container.
- Free text (labels, error messages) is scrubbed of long digit runs and emails.
- Only the production domain counts (previews/local never do); bots are dropped.

## Cost + safety

About 3 Redis commands per page view, 1 per click, 2 per step (EXPIRE is set once per key per warm
server instance): roughly 5-6k commands/day at Oct 2026 traffic. Everything is written after the
response (`after()`) and swallows its own errors, so it can't slow or fail a booking.

- **Kill switch:** `OPS_TRACKING=off` in Vercel stops every write.
- **Separate database (recommended):** set `OPS_KV_REST_API_URL` + `OPS_KV_REST_API_TOKEN` to a
  dedicated Upstash database so analytics volume can never compete with the site's own Redis use
  (membership purchase locks fail closed if Redis errors). Without them it uses the site's KV.

## Files

`lib/ops/record.ts` (writes), `lib/ops/report.ts` (reads, key), `lib/ops/client.ts` (browser:
beacons, attribution cookies, `useFlowTrack`), `lib/ops/labels.ts` (display names + step order),
`app/api/ops/v/` (beacon endpoint; deliberately not named "track"), `app/api/ops/login/`,
`app/api/ops/report/`, `app/ops/page.tsx` (dashboard), `app/components/OpsTracker.tsx`,
`scripts/ops.mjs`. Launch-site memberships health: `lib/ops/launchHealth.ts`,
`app/api/ops/launch-health/`, `app/ops/LaunchHealthPanel.tsx`. Gift card orders for staff:
`app/api/ops/gifts/`, `app/ops/GiftLookupPanel.tsx` (logic in `lib/giftCards/lookup.ts` and
`lib/giftCards/corrections.ts`).

## Membership checkout page (every membership, 11/23/2026)

One checkout page sells every membership (`app/components/MembershipCheckout.tsx`, what each
location sells: `lib/membershipOffers.ts`): Larimer's six plans, the clubs' Remedy Lounge and
founding memberships, and Union Market's founding membership. It replaced the pop-up
(`MembershipJoinFlow`, still in the repo: set a location to `"popup"` in `CHECKOUT_MODE` to go back).
Same server routes as before; `scripts/test-membership-offers.mts` pins each plan to its contract.

What it records (nothing for `?memtest=1`):

| Question | Where | Read it |
| --- | --- | --- |
| How far do people get, screen by screen? | flow `membership`: opened, plan, email, code, member, details, payment, review, done, joined (variant = plan) | `node scripts/ops.mjs --funnel membership [--loc denver-rino]` |
| Which button sends people in? New or returning? Saved card or new? Which card field trips them? Declines? How long on each screen? Which screen do they leave from? | flow `checkout`: `from-*`, `guest-new` / `guest-returning`, `code-sent` / `-resent` / `-wrong` / `-ok`, `card-on-file` / `card-invalid` (variant = field) / `card-rejected` / `card-saved` / `card-change`, `already-member`, `plan-switch`, `terms-open`, `agree-checked`, `submit`, `declined`, `off-sale`, `uncertain`, `session-expired`, `time-<screen>` and `left-<screen>` (variant = time bucket) | `node scripts/ops.mjs --funnel checkout` |
| What did guests see go wrong? | every message shown, with its screen | "messages guests saw" in the report |
| WHO stopped, and where? | `lib/foundingCheckouts.ts` (email, name, phone, furthest screen; the email screen tells the guest). Contact details, so NOT in the ops store | `node scripts/ops.mjs --stopped [--loc …]` |
| Did the sale really happen? | the purchase route's ledger row after Mindbody confirms | `completed` in the funnel, ledger on /ops/ |

The pop-up's step names `already` and `confirm` are the page's `member` and `review`; its `details`
was name and card on one screen, now `details` then `payment`. Compare funnels across 11/23/2026
with that in mind. GA4: the same `membership_*` dataLayer events as before (they have GTM tags),
now with `membership_checkout: "page"`; the `checkout` detail events are first-party only.

## Booking and gift card detail (11/23/2026, to match the Spavia monitor)

Every booking flow has one extra line, `useBookingDetail(flow, { step, cardContext, lookup })`
(`lib/ops/client.ts`). It watches state the flow already holds and records, in the SAME flow:
`guest-new`, `card-needed` (has an account, no card), `member-found`, `member-missing`, `accounts`
(more than one account on the email), `card-on-file`, `card-new`, `book-failed` (variant `error`, or
`sent-to-select` when the time filled up) and `back` (variant = the screen left). The gift checkout
records `result-purchased|pending|unconfirmed|released`, again if a pending purchase settles while
the guest is still on the page. On /ops/ these are the side rows of the Booking, per-treatment and
Gift card cards. A new booking flow needs `useFlowTrack` AND `useBookingDetail`.

Sway has no email code, policy checkbox or "checking time" screen in booking, so the Spavia
monitor's Code, Ticked the policy and Checking time rows have nothing to count here.

## Launch-site founding checkout (Union Market, 11/23/2026)

A Sway spa that isn't open yet but has its own Mindbody site sells founding memberships on the
website (`lib/launchSites.ts`). Page: `/locations/union-market/founding-membership/`, checkout:
`…/founding-membership/join/?tier=essential|premier|ultimate` (`app/components/FoundingJoinFlow.tsx`).

**Switches.** `founding.salesOpen` in `lib/launchSites.ts` puts the Join buttons on the founding
page. They also need the live check (`/api/membership/founding/?location=…`): the website's staff
login must work on that Mindbody site and every contract must still match the page. The join page
works with `?memtest=1` (Mindbody's no-charge test sale) while `salesOpen` is false: run one before
flipping it. Union Market: on sale since 11/23/2026 (test passed that morning).
`?memtest=1&preview=welcome` opens on the welcome screen (the celebration) without a test run.

**Staff login.** None of Sway Denver's logins work on a franchise-owned site. The owner adds a staff
user for the website; its username and password go in Vercel as `MINDBODY_STAFF_USER_<siteId>` /
`MINDBODY_STAFF_PASS_<siteId>` (Union Market: `…_5757939`). John's shared Manager login
(`MINDBODY_STAFF_USER2`) is tried next, so adding that login to the site also works.

**Money safety** (`lib/launchFounding.ts`, purchase route): before every sale the contract is
re-read and must still be the founding plan at the page's price, then Mindbody's no-charge test
sale must come to that same total. Anything else: no charge, the guest is asked to email, and an
`/ops/` alert (`founding-contract:<slug>` / `founding-total:<slug>`) is raised. Founding contracts
are "charged on a specific date": the first month is charged at signup, the membership starts on
that date, the next charge is a month later.

**Tracking.** Flow `membership`, location `union-market`, variant = tier. Steps: `from-founding`
(checkout opened), `plan`, `email`, `code`, `member` (already a member), `details`, `payment`,
`review`, `done`, and `founding-joined` on a real sale. Read it:
`node scripts/ops.mjs --loc union-market --funnel membership`. Completed sales are ledger rows with
`extra.founding = true`, the tier, the start date and a hash of the buyer's email.

**Who stopped where** (`lib/foundingCheckouts.ts`): one record per spa and email, with the furthest
screen reached and the name and phone once known. This is the one place contact details are kept,
so it is NOT in the ops store: it lives in the site's Redis (`sway:founding-checkouts:v1`) and is
readable only with the ops key. The email screen tells the guest the spa may reach out. Never
written for `?memtest=1` or off the production site.

**Feeds for Atlas's Launch Board** (ops key; same shapes as the Spavia site's):
`/api/ops/funnel/?from=&to=` (unique guests per step per day), `/api/ops/founding-checkouts/`
(the follow-up list) and `/api/ops/sales/?from=&to=` (founding sales). Launch sites only.

Checks: `npx tsx scripts/test-launch-founding.mts` and
`npx tsx --experimental-test-module-mocks scripts/test-membership-purchase-route.mts` (Node 22+).

## Aescape membership at a launch site (Union Market, 12/15/2026)

Sold before opening on the spa's REGULAR Aescape contract (120, "Aescape Premier Membership 2
sessions x 60 min $99"), set in the owner's Mindbody to sold online + start 2027-04-01 (the founding
contracts' start that day), with agreement terms adapted from contract 102's. The pages call $99 the
founding price (John 12/15); nothing says it is locked or will rise. It is not one of the capped
founding spots, so like the Remedy Room membership it is kept out of everything founding:

- Shown: the page view. It is on `/locations/union-market/` (a cream box under the Remedy Room one),
  the founding page (its own section, `#aescape`), the Union Market membership page (one line) and
  `/aescape/` (one line under the Larimer membership).
- Clicked: `aescape-box-join`, `aescape-section-join` (`aescape-section-reserve` if Mindbody says the
  contract is off sale), `aescape-section-learn` (the section's link to `/aescape/`),
  `um-membership-page-aescape`, `aescape-union-market` (on `/aescape/`), `um-coming-aescape` (the
  fourth "what's coming" card on the location page).
- Checkout: `/locations/union-market/founding-membership/join/?tier=aescape`. Flow `membership`,
  variant `aescape`; detail in flow `checkout` (`from-location`, `from-membership`, `from-founding`).
  Read with `node scripts/ops.mjs --funnel membership --loc union-market`.
- Sale: ledger row `item: "aescape"`, `extra.founding: false`, `extra.plan: "aescape"`, `extra.start`.
- Atlas's Launch Board does NOT see it yet (Atlas has no Aescape block and reads every plan except
  "remedy" as founding): its screens are left out of `/api/ops/funnel/`, its sales out of
  `/api/ops/sales/`, and its stopped checkouts out of the no-parameter
  `/api/ops/founding-checkouts/` feed (they come back with `?spa=union-market` or `?all=1`).
- AT OPENING the owner switches contract 120 back to "on the sale date" in Mindbody. If the start
  date moves, change it on the contract AND `aescape.opens` in `lib/launchSites.ts`.

## Union Market memberships health panel (12/15/2026)

John, the day the Aescape membership went on sale: "we need to monitor this as well for the future to
make sure there are no bugs. maybe add something to the ops page." One read-only panel on **/ops/**
(under the alerts; hidden when another spa is picked), covering everything Union Market sells before
opening: the three founding tiers, the Remedy Room membership and the Aescape membership. It is
always "now" plus the last 7 and 28 days, whatever day the dashboard is showing. It opens by itself
when something needs a look, and the green/red strip at the top of /ops/ carries one line for it
("Union Market memberships: all 5 on sale" / "1 of 5 OFF SALE"). A problem counts toward "Needs a look".

- Terminal: `node scripts/ops.mjs --launch [union-market] [--fresh] [--json]`.
- JSON: `GET /api/ops/launch-health/?key=…&location=union-market[&fresh=1]`.
- Code: `lib/ops/launchHealth.ts` (the read and the flags), `app/ops/LaunchHealthPanel.tsx` (the
  drawing). Check: `npx tsx scripts/test-launch-health.mts`.

How to read it:

| Part | What it says | Where the number comes from |
| --- | --- | --- |
| Flags | Plain sentences. **Problem** = guests cannot buy, or a sale was refused (a plan off sale while `salesOpen` is true, the staff login failing, a refusal alert in the last 7 days). **Check** = selling, but something does not add up. **Note** = worth knowing. | derived from the rows below |
| Can it be bought right now | Per plan: on sale or OFF SALE with the reason, price, start date, next charge | the same live Mindbody read the pages and the purchase route use (`liveFoundingContracts`), with the reason the public `/api/membership/founding/` hides. Kept 5 minutes |
| Checkout by plan | Opened, Card, Review, Welcome screen (unique guests); Tapped Join, Refused off sale, Sent in by (times) ; Confirmed by Mindbody | flow `membership` (variant = plan) and flow `checkout` (`submit`, `off-sale`, `from-*`); confirmed = ledger rows the purchase route writes after the sale |
| Why a join did not go through | All plans together | flow `checkout`, `join-failed` (its variant is the reason, so there is no per-plan split) |
| Sales the checkout refused | Count, and the alerts themselves | `/ops/` alerts `founding-contract:<slug>` / `founding-total:<slug>` (the newest 200 alerts are kept) |
| Buttons that lead into the checkout | Clicks per `data-track` label, 7 and 28 days. A dead button reads 0. Reserve buttons are drawn only while a plan is off sale, so those should stay near zero | `clicks:<day>` |
| Messages the checkout showed guests | By screen and plan, 28 days | `shown:<day>` |

Flags it raises from the config: `opens` in `lib/launchSites.ts` differing from the contract's start
in Mindbody (Check), founding tiers starting on different days (Check), a contract that starts the day
it is bought (Check), and the Remedy Room or Aescape start differing from the founding start (Note:
an open question since 12/15/2026, not an error). From the counts: Join tapped with no sale confirmed,
a welcome screen with no ledger row, 10 or more checkouts opened with none joined, clicks on a Reserve
button, and sales made with different start dates inside the window.

What it cannot see, and says so: a member's contract inside Mindbody after the sale (real start and
next-charge date), a purchase that crashed or timed out (the purchase route records refusal alerts,
never a server-error count: those are in Vercel's logs), who the guests are (`--stopped` is for that),
and desk sales. No names, emails or phones, and it writes nothing. Cost per uncached read: two
Mindbody reads (staff login, contract list) and about 150 Redis reads.

A new launch site appears by itself once it is in `LAUNCH_SITES`; add its buttons to `ENTRY_POINTS`
in `lib/ops/launchHealth.ts` (the labels there are Union Market's).

## Remedy Room membership at a launch site (Union Market, 11/23/2026)

Sold before opening on the spa's REGULAR Remedy Room contract (102, "Remedy Room Membership | 4
Sessions", $99), which the owner's Mindbody has set to start on the spa's start date until opening
(one contract, on purpose: desk, Mindbody link and website all start the same day). It is NOT
founding, so it is kept out of everything founding:

- Shown: the page view. It is on `/locations/union-market/` (the cream box under the founding
  card, plus the fourth card in the membership row) and on the founding page (its own section).
- Clicked: `remedy-box-join`, `um-membership-remedy`, `remedy-section-join`
  (`remedy-section-reserve` if Mindbody says the contract is off sale). Read with
  `node scripts/ops.mjs --clicks /locations/union-market/`.
- Checkout: flow `membership`, variant `remedy` (opened, email, code, details, payment, review,
  done, joined), detail in flow `checkout` (`from-location`, `from-membership`, `from-founding` =
  which page sent them). Read with `node scripts/ops.mjs --funnel membership --loc union-market`.
  It never sends `from-founding` / `founding-joined` in the membership flow.
- Sale: ledger row `item: "remedy"`, `extra.founding: false`, `extra.plan: "remedy"`, `extra.start`.
- Atlas's Launch Board (feeds, additive since 11/23 evening; founding rows are unchanged):
  - `/api/ops/funnel/`: the Remedy Room checkout is its own flow, `"flow":"remedy"`, never mixed
    into `"flow":"membership"` (founding). Screens in `steps.remedy` (opened, email, code, details,
    payment, review, joined), which page sent the guest in `sourceSteps.remedy` (from-location,
    from-membership, from-founding, from-direct, from-other).
  - `/api/ops/sales/`: Remedy Room sales come back with `"founding":false,"plan":"remedy"`; founding
    sales stay `"founding":true`. Founding counts filter on `founding === true`.
  - `/api/ops/founding-checkouts/`: every row has `plan` ("essential" / "premier" / "ultimate" /
    "remedy", or null on rows from before plans were recorded, all founding). A founder who later
    starts the Remedy Room checkout becomes a new row on "remedy" rather than "joined" on it.

At opening: the owner switches contract 102 back to "on the sale date" in Mindbody. Before
`remedyRoom.opens` (lib/launchSites.ts) the site sells it only while it carries a fixed start date,
so it can never bill from today for a spa that is not open; from that date on, either setting
sells. Contract 145 ("… Pre-Opening") was a same-day copy, retired unsold.

## Gift cards panel: find an order, send it again, correct it (12/15/2026)

John: "normally like with spavia we have a resend option!!!". A buyer's gift and bonus emails were
"delivered" and never seen; nothing on the site could send them again or find the order by name.
The **Gift cards** panel on /ops/ (collapsed, under the launch health panel) searches website gift
orders by buyer or recipient name or email, GIFT- reference or Mindbody sale number and shows, per
order, what was emailed to whom and how the mail service reports it now, the bonus code, the gift
link to hand the buyer, and every copy or correction made. Buttons: Send the gift again, Send the
bonus again (address prefilled, typo hint, a confirm step that says exactly what goes to whom, an
optional preview to your own staff address), and the corrections for a scheduled or bounced email.

- Route: `/api/ops/gifts/` (same gate as the other ops routes: `?key=` or the dashboard cookie,
  404 otherwise). Names and addresses travel in the POST body, never the address line. Unknown or
  misspelled fields are a 400 and nothing is sent.
- Terminal: `node scripts/ops.mjs --gift "<name, email, GIFT- reference or sale number>"`,
  `--gift-copy`, `--bonus-copy`, `--gift-fix`, `--bonus-fix` (see the header of `scripts/ops.mjs`).
- Rules, limits and examples: `lib/giftCards/README.md` → "Staff tools".
- **Different from every other panel here: it shows names and email addresses** (staff need them
  to help a buyer), read from the gift checkout's own records at the moment of the search. None of
  it is written to the analytics store, the ledger or any log; the privacy rules above still hold
  for everything that is recorded. Each send leaves a record on the order itself (`ops-log:<order>`
  in the gift store: what, the address's hash, when).
- Nothing guest-facing was added, so there are no new funnel steps. The one guest-visible change is
  wording on the gift page after a buyer's own resend (existing steps `resend-shown` / `resend-tap`
  / `resend-sent` / `resend-failed` on flow `gift` still count it).

## Website gift card sales in the sales feed (11/23/2026, asked by Atlas)

`/api/ops/sales/?from=&to=` also returns every gift card the site's own checkout sold (Larimer,
RiNo, Central Park), as `flow: "gift"` rows with `spa`, `siteId` and `saleId` (Mindbody's sale id
at that site; ids repeat across sites, so pair it with `siteId`), `amount` paid, `founding: false`
and attribution. Why: the checkout sells at the spa's own Mindbody location (1), not the Online
Store (98), so in Mindbody a website card looks like a desk sale; the sale id is how Atlas tells
them apart. Rows start 10/28/2026 (checkout launch). They come from the ledger rows
`lib/giftCards/count.ts` already writes; nothing in the gift checkout changed. No buyer hash on
gift rows, and no booking rows (the site takes no payment for bookings).

Same evening, same reason: memberships the site's checkout sold at those three open spas are in the
feed too, as `flow: "membership"` rows with `spa`, `siteId`, `clientContractId` (Mindbody's
ClientContractId at that site), `amount` (monthly), `plan` and `founding: false`. A launch site's
memberships stay the founding rows they were (one row per sale, never both).

## Union Market pages, first screen and membership switcher (12/15/2026)

John, on his phone: the giveaway took half the location page's first screen with no button in
view, and choosing a membership on the founding page left the cards cut in half under the header.
What changed, and what to read:

- Giveaway strip (one line under the header on the location and founding pages while memberships
  are on sale): clicked = `giveaway-strip`. The big band it replaced had no data-track, so its
  clicks are listed under its own words ("✦ Giveaway Win a year of wellness at Sway Union Market
  Enter free →"). Compare that row before 12/15 with `giveaway-strip` after, and the giveaway
  entries themselves (flow `lead`), to see what the smaller strip costs the giveaway.
- Location page: the spots card is now on a phone's first screen (`um-hero-founding`, same name as
  before, so its click rate before and after 12/15 is the measure), and the "Choose your
  membership" cards moved up under it (`um-loc-pick-spa` / `-aescape` / `-remedy`, same names).
- Membership page: the same three cards under the intro, `um-mem-pick-spa` / `-aescape` / `-remedy`.
- Founding page: the photo cards keep `um-pick-spa` / `-aescape` / `-remedy`. New: the pills that
  stay under the header once a membership is chosen, `um-switch-spa` / `-aescape` / `-remedy`
  (someone comparing memberships). `um-pick-back` ("All memberships") is now a link at the right
  of the pills on wide screens only, so its count will drop.
- Founding page on phones: the three founding rates as a short list above the tier cards, each
  row straight to the checkout: `founding-quick-essential` / `-premier` / `-ultimate`. The cards'
  own buttons keep `founding-tier-<tier>`. Both land in the same checkout, so the membership funnel
  counts them together; the click names say which one was used.
- Shown = the page view for all of these (they are always on the page while memberships are on sale).

Read: `node scripts/ops.mjs --clicks /locations/union-market/` (every page under it), and
`node scripts/ops.mjs --funnel membership --loc union-market` for what the clicks turned into.

## Knox/Henderson first screen (12/15/2026)

John, after the Union Market pass above: "yes knox henderson". Layout only, no new step names
(nothing added to `FLOW_STEPS`).

- Knox/Henderson location page and founding page: the giveaway is the same one-line strip,
  clicked = `giveaway-strip`. Clicks are stored per page, so the Knox/Henderson rows are apart
  from Union Market's. The band it replaced had no data-track: its clicks are under its own words
  ("✦ Giveaway Win a year of wellness at Sway Knox/Henderson Enter free →"). Compare that row
  before 12/15 with `giveaway-strip` after, and the giveaway entries (flow `lead`).
- Location page on phones: the waitlist form is now straight under the name (it was last, under
  the sentence, two buttons and the reviews line). Its button has no data-track and is listed
  under its words, "Join the Waitlist", as before; the measure is waitlist sign-ups for
  `knox-henderson` with source `location-page` before and after 12/15 against page views.
  `kh-hero-memberships` and `kh-hero-treatments` keep their names and now sit under the form on
  phones, so expect their counts to drop.
- Founding page: "Reserve Your Founding Spot" (no data-track, listed under its words) moved up
  into the first screen on phones.

Read: `node scripts/ops.mjs --clicks /locations/knox-henderson/`.

## Membership checkout on phones, to the Spavia pattern (12/15/2026)

John, with Spavia's founding checkout and ours side by side on his phone: "why in the world do we
have that green box ... the spavia founding member checkout is meticulously designed that way.
please update this for union market and our sway locations". The checkout page
(`app/components/MembershipCheckout.tsx`, every location) now follows it on phones: back link,
a four-part progress row (Plan, Account, Payment, Review), a headline and one sentence, the
field, and the step's main button pinned to the bottom of the screen. The green member card no
longer sits above the form; plan, price, first charge, start date, the price comparison and the
perks follow the form, and the review step repeats them above the pinned join button. An error
shows in the pinned bar on phones. Wider screens keep their two columns.

Presentation only. No step, step name, button name or request changed, so nothing was added to
`FLOW_STEPS` and every report reads as before:

- Buttons keep their names: `checkout-email-continue`, `checkout-code-continue`,
  `checkout-details-continue`, `checkout-card-continue`, `checkout-join-submit` (now pinned on
  phones), and every other `checkout-*` name.
- The progress row went from five labels to four. That is display only: the funnel still counts
  the real screens (plan, email, code, member, details, payment, review, done).
- Messages guests saw are still counted once each by `useFlowTrack`, wherever they are drawn.
- The measure of this change: of guests who reach `email`, how many go on to `code` or
  `details`, and on to `joined`; and `left-email` / `time-email` in the detail stream. Compare
  the days before 12/15 with the days after, per location.

Read: `node scripts/ops.mjs --funnel membership [--loc union-market]` and
`node scripts/ops.mjs --funnel checkout`.

## The Maven Hotel guest page + partner tag (12/15/2026)

Emily: The Maven Hotel is promoting three things to its guests and needs one link. John: "they go
to the booking flow on our website we just have to make sure to tag them to track. so this becomes
more of just a pointer page." `/themavenhotel/` is now three offers with a Book button each (what
it says and costs: `app/themavenhotel/content.ts`). Its own embedded Aescape booking flow is gone.

| Question | Where | Read it |
| --- | --- | --- |
| How many guests opened the page, saw each offer, tapped each Book button? | flow `maven`: `page`, `shown-brady` / `-saltstone` / `-remedy` (the offer scrolled into view), `click-brady` / `-saltstone-premier` / `-saltstone-ultimate` / `-remedy` | `node scripts/ops.mjs --partner maven [--days 28]` |
| Which button was tapped (taps, not guests)? | clicks on the page: `maven-book-brady`, `maven-book-saltstone-premier`, `maven-book-saltstone-ultimate`, `maven-book-remedy`; also `maven-jump-<offer>` (desktop menu), `maven-see-all`, `maven-directions`, `maven-call`, `maven-code-open` / `-apply` / `-remove` | same command, or `--clicks /themavenhotel/` |
| Did anyone use the guest code? | flow `maven`: `code-open`, `code-ok`, `code-wrong` | same command |
| How far did they get in booking? | the normal funnels (`aescape`, `service`, `remedy_room`): Maven guests are in them with everyone else | `--funnel aescape` etc. |
| How many Maven bookings, and worth what? | ledger rows with `extra.partner: "maven"` (and `extra.partner_code: true` when the code was entered), written by the book route after Mindbody confirms | same command; JSON: `/api/ops/report/?partner=maven` |

**The partner tag** (`lib/partner.ts`). Every Book link carries `?partner=maven`; the tag is kept
for the browser tab's session (sessionStorage, so it survives the flow's steps and a refresh), is
sent with the booking request next to the gclid, and the server accepts only allow-listed values
(`PARTNERS`, today just `maven`). On a confirmed booking it is added to the ledger row and to the
dataLayer completion event (`partner: "maven"` on `aescape_booking_complete`,
`service_booking_complete`, `remedy_room_booking_complete`; GA4 does not see that parameter until
it is added to those tags in GTM and registered as a custom dimension). The page also pushes
`partner_offer_click` (no GTM tag). Untagged bookings send and record exactly what they did before.

**The guest code** (`MavenHotelGuest`, any capitalisation; `PARTNER_CODES`). Optional field under the
headline, one switch to hide it: `SHOW_GUEST_CODE_FIELD` at the top of `app/themavenhotel/page.tsx`.
It never changes a price. A tagged booking gets one extra line at the end of the appointment's
notes in Mindbody, built on the server from constants, never from what the browser sent:
no code = `Booked from the Maven Hotel guest page`; with the code = `MAVEN HOTEL GUEST · code
entered: MavenHotelGuest · VERIFY guest's Maven Hotel confirmation at check-in (Brady Protocol).
If unverified, charge normally. Note only, not a price change.` (the service in brackets follows
what was booked). Check: `npx tsx scripts/test-partner-note.mts`.

**Deep links.** Brady Protocol: `/locations/denver-larimer/book-aescape/?session=brady` (existing).
Salt Stone: `/locations/denver-larimer/book/?treatment=2822` (Premier, 50 min) and `?treatment=2832`
(Ultimate, 70 min); `?treatment=<session type id>` is new on the massage and facial flow and works
for any treatment on its menu except Maternity. Remedy Room: `/locations/denver-larimer/book-remedy-room/`.

History: before 12/15/2026 flow `maven` was the page's embedded booking flow (`session`, `time`,
`email`, `card`, `confirm`, `booking`, `done`); those names are still in `FLOW_STEPS` so old days read.
The /ops/ dashboard still lists `maven` among the booking flows, so its page opens count there as
they did before (the old first step, `session`, was also recorded on page open).
