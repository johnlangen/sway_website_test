"use client";

import { useEffect } from "react";
import { trackStep } from "@/lib/ops/client";

/**
 * Hides third-party floating widgets while a booking flow is mounted:
 * - Attentive's offer chip / signup overlay ("Get $40 Off") — #attentive_overlay
 * - Bowtie's chat bubble — #bowtie-widget-container
 * Both render bottom-fixed at very high z-index and cover the flow's sticky
 * CTA bar on mobile. Scoped: the style tag is removed on unmount, so the
 * widgets come back everywhere else on the site.
 *
 * attentiveOnly: hides just the Attentive chip, leaving Bowtie chat visible.
 * For the club location layouts once RiNo/CP get their own Bowtie widgets —
 * the Attentive offer is Larimer-specific but the chat belongs on club pages.
 * (See docs/bowtie-club-chat-activation.md.)
 */
export function HideFloatingWidgets({ attentiveOnly = false }: { attentiveOnly?: boolean }) {
  useEffect(() => {
    const style = document.createElement("style");
    style.setAttribute("data-hide-floating-widgets", "true");
    style.textContent = `
      #attentive_overlay, #attentive_creative, iframe[id^="attentive"] { display: none !important; }
      ${attentiveOnly ? "" : "#bowtie-widget-container { display: none !important; }"}
    `;
    document.head.appendChild(style);
    // app/layout.tsx stops Attentive opening while this style is on the page (an open would lock
    // scroll behind a hidden pop-up). Count each held open, once per page view.
    let counted = false;
    const onHeld = () => {
      if (counted) return;
      counted = true;
      trackStep("lead", "attentive-held", window.location.pathname.split("/").filter(Boolean).slice(0, 3).join("-") || "home");
    };
    window.addEventListener("sway:attentive-held", onHeld);
    return () => {
      window.removeEventListener("sway:attentive-held", onHeld);
      style.remove();
    };
  }, [attentiveOnly]);
  return null;
}
