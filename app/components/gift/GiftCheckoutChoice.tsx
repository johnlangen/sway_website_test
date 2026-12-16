"use client";
/**
 * Which gift checkout a guest gets. Since 12/16/2026 everyone gets the step-by-step checkout with
 * the email code (GiftCheckoutFlow), as on the Spavia site: its 50/50 test (12/10-12/16, ~700 sales
 * a side) found no difference in sales, and the code proves the buyer's own email works, so a
 * gmail.con can't get through (GIFT-5EDFAE6D, Central Park 12/16). John 12/16: "lets copy spavia".
 * From 12/10 to 12/16 everyone here got the one-page checkout (GiftOnePageCheckout), which is kept:
 *  - ?v=2 still shows it (no code), for a look or to switch back; ?v=1 the step-by-step one.
 * The one page, when shown, still steps aside to the step-by-step checkout when:
 *  - the URL has #gift=<token> (a purchased gift opened from its email: the old flow shows it),
 *  - the checkout is paused (GIFT_CHECKOUT=off: the old flow's Mindbody fallback screen),
 *  - the no-code checkout is closed this hour (catalog express:false, or guest answers
 *    express_off: the declined-card guard), via onFallback.
 */
import { useEffect, useState } from "react";
import GiftCheckoutFlow, { type PublicGiftSite } from "./GiftCheckoutFlow";
import GiftOnePageCheckout from "./GiftOnePageCheckout";

export default function GiftCheckoutChoice({ site, paused = false }: { site: PublicGiftSite; paused?: boolean }) {
  const [look, setLook] = useState<"pending" | "one" | "steps">(paused ? "steps" : "pending");
  useEffect(() => {
    if (paused) return;
    const v = new URLSearchParams(window.location.search).get("v");
    const giftLink = new URLSearchParams(window.location.hash.slice(1)).has("gift");
    // Step-by-step with the email code for everyone (12/16); a gift link always opens there (it shows
    // the issued gift); ?v=2 shows the one page
    setLook(!giftLink && v === "2" ? "one" : "steps");
  }, [paused]);
  if (look === "pending")
    return (
      <div className="min-h-screen bg-[#F7F4E9] px-5 pt-[calc(56px+env(safe-area-inset-top)+1.75rem)] text-[#113D33]">
        <p role="status" className="py-24 text-center text-[#113D33]/75">
          One moment…
        </p>
      </div>
    );
  if (look === "steps") return <GiftCheckoutFlow site={site} paused={paused} />;
  return <GiftOnePageCheckout site={site} onFallback={() => setLook("steps")} />;
}
