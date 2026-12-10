"use client";
/**
 * Which gift checkout a guest gets (12/10/2026). Everyone gets the one-page checkout
 * (GiftOnePageCheckout); no 50/50 test on Sway, too little traffic to read one. The step-by-step
 * checkout with the email code (GiftCheckoutFlow) instead when:
 *  - the URL has ?v=1 (John's forced look; ?v=2 forces the one page),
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
    // A gift link always opens in the old flow (it shows the issued gift); otherwise ?v=1 forces it
    setLook(giftLink || v === "1" ? "steps" : "one");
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
