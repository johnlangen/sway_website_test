/** Display names for the ids the first-party analytics stores (lib/ops). Display only. */
export const FLOW_NAMES: Record<string, string> = {
  service: "Massage & facial",
  aescape: "Aescape",
  remedy_room: "Remedy Room",
  remedy_lounge: "Remedy Lounge (clubs)",
  membership: "Membership join",
  maven: "Maven Hotel guest page",
  lead: "Leads (enter-to-win, waitlist, founding)",
  gift: "Gift card checkout",
  checkout: "Membership checkout, detail",
  bonus: "Holiday bonus booking",
};

/** Step order per flow, as the guest sees them. Unknown steps are listed after these. */
export const FLOW_STEPS: Record<string, string[]> = {
  // Holiday bonus booked online with its code (/holiday-bonus/book/, 12/17/2026). Variant = the spa
  // slug once the code is known. code-refused carries the reason (not_found, used, on_hold...) as
  // the error. Server-confirmed bookings: completion flow "bonus", item massage / facial.
  bonus: ["code", "code-ok", "code-refused", "kind", "time", "details", "confirm", "booking", "done", "book-failed", "demo-done"],
  service: ["welcome", "category", "treatment", "boosts", "time", "account", "name", "confirm", "booking", "done",
    // Larimer appointment waitlist (full day): offered → start → its own account/confirm steps → joined
    "waitlist-offered", "waitlist-start", "wl-account", "wl-name", "wl-confirm", "wl-booking", "waitlisted",
    // "Become a member" taps inside booking, then the detail events (lib/ops/client.ts useBookingDetail)
    "join-welcome", "join-click", "guest-new", "card-needed", "member-found", "member-missing", "accounts", "card-on-file", "card-new", "book-failed", "back",
    // Aescape times card on a full or thin day (12/21/2026): shown (once per day looked at) and tapped, variant = category
    "aescape-fallback-shown", "aescape-fallback-tap"],
  aescape: ["select", "time", "email", "name", "card", "confirm", "booking", "done", "guest-new", "card-needed", "member-found", "member-missing", "accounts", "card-on-file", "card-new", "book-failed", "back",
    // The /aescape page (app/components/AescapeContent.tsx, rebuilt 12/11/2026), never part of the
    // booking funnel above: page-<chapter> = that chapter scrolled into view (how, visit, sessions,
    // membership, questions), page-scene (variant map / move / feel) / page-pressure / page-replay =
    // the interactive drawing, page-moment (variant arrive / choose / unwind / return) = Your visit.
    "page-how", "page-visit", "page-sessions", "page-membership", "page-questions", "page-scene", "page-pressure", "page-replay", "page-moment",
    // Arrived from the Aescape times card on a full massage/facial day (/book), then reached the
    // done screen (12/21/2026). Pairs with service "aescape-fallback-shown" / "aescape-fallback-tap".
    "from-fallback", "fallback-booked"],
  remedy_room: ["select", "email", "name", "card", "confirm", "booking", "done", "guest-new", "card-needed", "member-found", "member-missing", "accounts", "card-on-file", "card-new", "book-failed", "back",
    // Shared vs Private chooser on the time step (12/16/2026): private-shown = the chooser was on
    // screen (once a page view), pick-private / pick-shared = tapped that option. Private bookings'
    // funnel steps carry variant 97, and the confirmed booking is completion item 97.
    "private-shown", "pick-private", "pick-shared",
    // Private friend invites (lib/remedyPrivate, 12/16/2026). Host side: invite-shown = the "Invite
    // your friend" card on screen, invite-sent = an email invite went out (variant done = the booking's
    // done screen, hostpage = the invite page from the host's email), invite-link-shared = the accept
    // link was shared (variant share = share sheet, copy = copied). Friend side: invite-opened = the
    // accept page loaded (variant = what it showed: open / accepted / used / expired / invalid),
    // invite-accepted (variant ok, or again = the same person a second time). invite-failed = a
    // message shown (variant setup / send / link / accept). The server-confirmed outcome is the lead
    // ledger item rr-private-guest (node scripts/ops.mjs --private-invites).
    "invite-shown", "invite-sent", "invite-link-shared", "invite-opened", "invite-accepted", "invite-failed",
    // invite-accept-bar = the friend tapped the bottom "Accept invite" bar (shown on phones until the
    // form's own button is on screen; 12/16/2026). invite-link-shared also has variant copy-button.
    "invite-accept-bar",
    // 12/21/2026: the bar shows on computers too; invite-bar-shown = the form's button was off screen
    // so the bar appeared (once a visit), variant phone/computer (invite-accept-bar carries it too).
    "invite-bar-shown",
    // 12/30/2026 accept page polish: on the friend's "You're in" screen, invite-calendar = Add to
    // calendar tapped, invite-directions = Directions tapped
    "invite-calendar", "invite-directions"],
  // sauna-failed = the Lounge booked but a sauna add-on did not, and the guest was told so
  // already-booked = stopped at Book: they already hold a Lounge visit that overlaps this one
  // late-call-shown / late-call-tap = the "closer to closing? call us" line under the times (variant = club)
  remedy_lounge: ["select", "sauna", "email", "name", "card", "confirm", "booking", "done", "sauna-failed", "already-booked", "late-call-shown", "late-call-tap", "guest-new", "card-needed", "member-found", "member-missing", "accounts", "card-on-file", "card-new", "book-failed", "back"],
  // Membership checkout PAGE (app/components/MembershipCheckout.tsx; every membership since
  // 11/23/2026): opened → plan → email → code → (member) → details → payment → review → done, and
  // "joined" on a real sale. "already" and "confirm" are the old pop-up's names for member and
  // review (kept for history; the pop-up's "details" was name + card on one screen).
  // from-founding / founding-joined = launch sites (the Launch Board reads them), from-booking /
  // joined-from-booking = came from the booking flow's "Become a member".
  membership: ["opened", "plan", "email", "code", "already", "member", "details", "payment", "confirm", "review", "done", "joined",
    "from-founding", "founding-joined", "from-booking", "joined-from-booking",
    // family-pick = tapped a membership card at the top of Larimer's membership page (variant spa |
    // aescape | remedy); the page then scrolls to that section (12/16/2026)
    "family-pick",
    // code-limit = a "wait before another code" message was shown (12/28/2026). Variant: cooldown
    // (30 s), rate_limited (4 per email / 15 min), paused (site-wide hourly cap)
    "code-limit"],
  // Detail events from the checkout page, in the order they can happen. Variant = the plan unless
  // noted. from-* = the button that opened it. time-<screen> / left-<screen>: variant = time bucket.
  checkout: [
    "from-hero", "from-tier", "from-card", "from-compare", "from-sticky", "from-bar", "from-final", "from-founding", "from-membership",
    "from-offer", "from-location", "from-booking", "from-other", "from-direct",
    "plan-switch", "plan-change-open",
    "guest-new", "guest-returning", "code-sent", "code-resent", "code-wrong", "code-ok", "email-change",
    "already-member", "already-book", "already-continue",
    "card-on-file", "card-invalid", "card-rejected", "account-created", "card-saved", "card-change",
    "terms-open", "agree-checked", "submit", "join-failed", "declined", "off-sale", "uncertain", "session-expired",
    "time-plan", "time-email", "time-code", "time-member", "time-details", "time-payment", "time-review",
    "left-plan", "left-email", "left-code", "left-member", "left-details", "left-payment", "left-review",
  ],
  // The Maven Hotel guest page (/themavenhotel/). Since 12/15/2026 it is a pointer page: page =
  // opened, shown-<offer> = that offer scrolled into view, click-<option> = its Book button (the
  // booking then continues in the aescape / service / remedy_room funnels, and the confirmed
  // booking is a ledger row with extra.partner = "maven": node scripts/ops.mjs --partner maven).
  // code-open / code-ok / code-wrong = the optional guest code field.
  // session … done = the page's own embedded Aescape booking flow, removed 12/15/2026 (history).
  maven: ["page", "shown-brady", "click-brady", "shown-saltstone", "click-saltstone-premier", "click-saltstone-ultimate", "shown-remedy", "click-remedy",
    "code-open", "code-ok", "code-wrong",
    "session", "time", "email", "card", "confirm", "booking", "done"],
  // popup-hidden = homepage view where Larimer's sign-up popup was hidden because the guest has
  // another location selected (variant = that location; lib/locationPopups.ts)
  // launch-seen = a section of a coming-soon location page scrolled into view, once per page view
  // (variant = um|kh + -circuit | -founding | -map | -ticket; app/components/LaunchLocationPage.tsx)
  // attentive-held = Attentive tried to open its sign-up pop-up on a page that hides it, and was
  // stopped before it could lock scrolling (12/16/2026; variant = page path). Before the fix each of
  // these was a guest with a frozen page.
  lead: ["popup-hidden", "launch-seen", "attentive-held",
    // TZR 2027 award line (app/components/AwardLine.tsx): seen + tapped, variant = page
    "award-shown", "award-click"],
  // account-name = the account chosen on the email has no name on it, and the screen asking for it
  // showed (12/16/2026, the Spavia site's 59623b8). Not every checkout passes it.
  gift: ["loading", "gift", "delivery", "email", "code", "profiles", "profile", "account-name", "payment", "review", "done",
    "result-purchased", "result-pending", "result-unconfirmed", "result-released",
    // code-limit = a "wait before another code" message was shown (12/28/2026). Variant: code_wait
    // (30 s), code_limit (4 per email / 15 min), code_limit_ip, code_paused (site-wide hourly cap)
    "code-limit",
    // Detail, not funnel stages (11/24/2026): amount / design = what they went on with from the first
    // screen (variant = dollars, or typed-<nearest 25>; the design id), once a checkout.
    // occasion = filtered the designs (variant = which), occasions-more / designs-all = opened those.
    "amount", "design", "occasion", "occasions-more", "designs-all",
    // holiday-amount = tapped an amount on the holiday page's "$200 line" meter (variant = dollars)
    "holiday-amount",
    // Holiday bonus (lib/holidayBonus.ts, Nov 26 to Dec 25): bonus-shown = saw the offer (variant
    // offer / unlocked), bonus-nudge = tapped "Make it $200" (variant = the amount they were on),
    // bonus-continue = left the first screen with / without it, bonus-who = recipient / self / other
    // (other = "Send it to someone else", 12/16/2026: a name and email typed for the bonus).
    // bonus-notice = saw the offer on a gift card page before the checkout (variant = which page)
    // strip-shown = saw the dated holiday band (variant = <page>-<bonus|late>)
    "bonus-shown", "bonus-nudge", "bonus-continue", "bonus-who", "bonus-notice", "strip-shown",
    // The holiday gift pop-up on location pages (app/components/gift/HolidayGiftPopup.tsx, 12/3/2026):
    // popup-shown (variant <location>-auto = opened by itself, <location>-again = opened by itself
    // again 3 days after a close (1 day from Dec 20), <location>-tab = the edge tab),
    // popup-click = went to the checkout from it, popup-reclick = that click on a re-shown one,
    // popup-closed. Variant = location.
    // popup-checkout = a gift checkout opened from the pop-up's button, popup-purchased = that
    // checkout ended in a purchase (12/4/2026). Variant = location.
    // popup-released = a guest who had closed it got Larimer's sign-up pop-up back (once per visit).
    "popup-shown", "popup-click", "popup-reclick", "popup-closed", "popup-released", "popup-checkout", "popup-purchased",
    // The one-page checkout (app/components/gift/GiftOnePageCheckout.tsx; everyone 12/10-12/16/2026, only ?v=2 since; then everyone but
    // ?v=1, gift links, a pause or the declined-card guard). Its own step names so the step-by-step
    // funnel above isn't inflated. Funnel, once a checkout: one-open (page shown) → one-gift-done
    // (Continue from Your gift) → one-recipient-done (Continue from Who is it for?) →
    // one-payment-open → one-purchase-tap. Then one-guest-ok (variant existing / new profile) or
    // one-guest-fail (variant = error code), and one-result-<state> (variant = location; value on
    // purchased). Detail: one-stopped = a Continue or Purchase tap stopped by a box (variant = that
    // box's name, never what was typed), one-edit = Edit on a finished part (variant gift /
    // recipient), one-error = a message shown (variant = part or box), one-fallback = sent to the
    // step-by-step checkout because the no-code one is closed this hour (variant catalog / guest).
    // amount, design, bonus-*, occasion, typo-* (variant one-buyer / one-recipient) are shared detail steps.
    "one-open", "one-gift-done", "one-recipient-done", "one-payment-open", "one-purchase-tap",
    "one-guest-ok", "one-guest-fail", "one-result-purchased", "one-result-pending", "one-result-unconfirmed", "one-result-released",
    "one-stopped", "one-edit", "one-error", "one-fallback",
    // Deliver later (12/14/2026, the Spavia site's calendar): one-date, variant on = the switch
    // turned on, dec-24 / dec-25 = a one-tap day, other = "Another day" opened the calendar,
    // picked = a day tapped on the calendar. A date box can no longer stop Continue (one-stopped
    // variant deliverydate should go to zero).
    "one-date",
    // No recipient email (12/14/2026, the Spavia site's way out): one-to-self = the one-page checkout's
    // "Email it to them" turned off, variant switch (the switch) / link ("Don't have their email? Send
    // it to yourself instead."). to-self-link = that same link in the step-by-step checkout.
    "one-to-self", "to-self-link",
    // A bounced gift sent again by the buyer from the gift page (app/components/gift/IssuedGift.tsx,
    // 12/10/2026): resend-shown = the "Send it to a different email" form showed (variant = location),
    // resend-tap = Send tapped, resend-sent = the server sent it, resend-failed = it refused or failed.
    "resend-shown", "resend-tap", "resend-sent", "resend-failed",
    // The holiday bonus code shown on the gift page under the card, only when the bonus is the
    // recipient's (12/15/2026, the Spavia site's 75872ce). Variant = location; never the code.
    "bonus-page-shown",
    // Step-by-step checkout detail (12/16/2026, matching the Spavia site's checkout): stopped = a
    // Continue/Purchase tap stopped by a box (variant = <step>-<box name>-<empty|format|invalid>,
    // never what was typed), server-field = the server refused a Personalize box at review and sent
    // the guest back to it (variant = box), code-resend = "Send a new code", code-new-email = "Use a
    // different email" on the code screen, check-submitted = "Already tapped purchase? Check for it"
    // on the review, design-show-selected = "Show my design" when the pick was filtered out.
    "stopped", "server-field", "code-resend", "code-new-email", "check-submitted", "design-show-selected",
    // A blank name added to the buyer's existing Mindbody account (12/16/2026): account-name-saved,
    // variant steps (the account-name screen, after the email code) / one (the one-page checkout, which
    // always asks the name: the existing profile it found had none, and the typed one was written).
    // A failed write is a server error "account-name" on /ops/ (the one-page purchase goes on anyway).
    "account-name-saved",
    // The email booking saved on this device filled in the step-by-step checkout's email box
    // (12/16/2026): email-prefill-shown (variant = location), then email-prefill-used kept | changed
    // when they sent the code. The code is still asked for: nothing is remembered past the email.
    "email-prefill-shown", "email-prefill-used"],
};
// The email typo hint, "Did you mean ...@gmail.com?" (app/components/EmailSuggestion.tsx, 11/30/2026),
// on every flow with a typed email. typo-shown = the hint appeared, typo-held = it stopped the first
// Continue once, typo-used = the guest took the suggestion. Variant = which field (booking,
// signin, recipient, checkout, popup; on the gift checkout also bonus / one-bonus, the holiday bonus's
// "Send it to someone else" email). No address is ever recorded.
for (const flow of ["service", "aescape", "remedy_room", "remedy_lounge", "membership", "gift"]) {
  FLOW_STEPS[flow].push("typo-shown", "typo-held", "typo-used");
}

export const LOCATION_NAMES: Record<string, string> = {
  "denver-larimer": "Larimer",
  "denver-rino": "RiNo",
  "denver-central-park": "Central Park",
  "union-market": "Union Market",
  "knox-henderson": "Knox-Henderson",
};

const SESSION_NAMES: Record<string, string> = {
  // Aescape
  "92": "Aescape 30-min",
  "93": "Aescape 60-min",
  "94": "Aescape 45-min",
  "95": "Aescape 15-min Express",
  "2951": "Brady Protocol",
  // Remedy Room
  "96": "Remedy Room",
  "97": "Remedy Room Private",
  // Massage (Larimer ids since the Aug 2026 standardization; clubs keep the older ids)
  "2816": "Essential Signature Massage",
  "88": "Essential Signature Massage",
  "2817": "Essential Maternity Massage",
  "116": "Essential Maternity Massage",
  "98": "Premier Signature Massage",
  "2824": "Premier Maternity Massage",
  "99": "Premier Maternity Massage",
  "2821": "Premier Deep Tissue Massage",
  "100": "Premier Deep Tissue Massage",
  "2822": "Premier Salt Stone Massage",
  "101": "Premier Salt Stone Massage",
  "2823": "Premier Sports Massage",
  "102": "Premier Sports Massage",
  "89": "Premier Lymphatic Drainage Massage",
  "2830": "Ultimate Signature Massage",
  "105": "Ultimate Signature Massage",
  "2831": "Ultimate Deep Tissue Massage",
  "106": "Ultimate Deep Tissue Massage",
  "2832": "Ultimate Salt Stone Massage",
  "107": "Ultimate Salt Stone Massage",
  "2833": "Ultimate Sports Massage",
  "108": "Ultimate Sports Massage",
  "90": "Ultimate Lymphatic Drainage Massage",
  // Facials
  "75": "Essential Signature Facial",
  "78": "Premier Forever Young Facial",
  "80": "Premier Pore Perfection Facial",
  "81": "Premier Sensitive Silk Facial",
  "79": "Premier Glow Getter Facial",
  "77": "Premier Dr. Dennis Gross Vitamin C Facial",
  "85": "Ultimate Illuminate LED Facial",
  "82": "Ultimate Oxygen Infusion Facial",
  "103": "Ultimate Sculpt & Lift Microcurrent Facial",
  "104": "Ultimate Hydraderm",
  "84": "Ultimate Dr. Dennis Gross Vitamin C w/ LED",
};

/** "massage-2821" → "Massage · Premier Deep Tissue Massage"; "2951" → "Brady Protocol" */
export function variantLabel(v: string): string {
  if (!v || v === "-") return "(none)";
  const m = /^(massage|facial)-(\d+)$/.exec(v);
  if (m) return SESSION_NAMES[m[2]] ?? `${m[1]} ${m[2]}`;
  if (v === "massage" || v === "facial") return `${v[0].toUpperCase()}${v.slice(1)} (no treatment yet)`;
  return SESSION_NAMES[v] ?? v;
}
export const itemLabel = (flow: string, item: string) => {
  // Larimer appointment waitlist joins are leads with item "waitlist-<session type id>"
  const wl = flow === "lead" ? /^waitlist-(\d+)$/.exec(item) : null;
  if (wl) return `Waitlist · ${SESSION_NAMES[wl[1]] ?? wl[1]}`;
  return flow === "membership" || flow === "lead" ? item : SESSION_NAMES[item] ?? item;
};
