"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { suggestEmail } from "@/lib/emailTypo";
import { trackStep, type OpsFlow } from "@/lib/ops/client";

/**
 * "Did you mean pat@gmail.com?" under an email field a guest types by hand (lib/emailTypo.ts; ported
 * from the Spavia site 11/30/2026, where about 4 in 10 bounced sign-in codes were plain domain typos
 * like gmail.con). A typo in a booking flow makes an account that never gets its confirmation.
 *
 * The hint appears a moment after the guest stops typing. On the form's first submit with a likely
 * typo, holdSubmit() stops the form once and shows the hint right away; submitting again with the
 * same address goes through (they meant it). It only suggests and never changes an address itself.
 *
 * A hold brings the hint on screen (12/16/2026, order GIFT-5EDFAE6D: gmail.con went through). On
 * the one-page gift checkout the email box sits at the top of Payment and the Purchase button at
 * the bottom, so the hint was a screen or more above the button: the first tap was held with
 * nothing changing where the buyer was looking, and the second tap bought the gift. Now a hold
 * scrolls the hint into view and moves focus to "Yes, use this" (screen readers land there too),
 * and a hint that can't be seen (its field hidden) never holds, so the one stop is never spent
 * where the guest can't see it.
 *
 * Counted (first-party, no address ever recorded): step typo-shown when the hint appears,
 * typo-held when it stopped a submit, typo-used when the guest takes the suggestion.
 * Variant = `where` (which field), on the flow passed in.
 */
export function useEmailSuggestion(email: string, flow: OpsFlow, where: string) {
  const suggestion = useMemo(() => suggestEmail(email), [email]);
  const [settled, setSettled] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const counted = useRef<string | null>(null);
  /** Where the hint sits on the page (each <EmailSuggestion> showing this check): a hold takes the
   *  guest to the one on screen. A flow can render the same check on two screens. */
  const spots = useRef(new Set<HTMLDivElement>());
  const anchor = useCallback((el: HTMLDivElement | null) => {
    if (el) spots.current.add(el);
    for (const s of spots.current) if (!s.isConnected) spots.current.delete(s);
  }, []);
  useEffect(() => {
    setSettled(false);
    if (!suggestion) return;
    const timer = setTimeout(() => setSettled(true), 800);
    return () => clearTimeout(timer);
  }, [suggestion]);
  const visible = suggestion && (settled || held === email) ? suggestion : null;
  useEffect(() => {
    if (!visible || counted.current === visible) return;
    counted.current = visible;
    trackStep(flow, "typo-shown", where);
  }, [visible, flow, where]);
  return {
    suggestion: visible,
    /** True when the form should stop once so the guest can see the suggestion. */
    holdSubmit(): boolean {
      if (!suggestion || held === email) return false;
      const placed = [...spots.current].filter((s) => s.isConnected);
      const spot = placed.find((s) => s.getClientRects().length > 0);
      // A hint the guest can't see (its field is hidden) must not spend the one stop
      if (placed.length && !spot) return false;
      setHeld(email);
      trackStep(flow, "typo-held", where);
      // Once the hint has rendered: bring it on screen and put focus on "Yes, use this"
      if (spot)
        setTimeout(() => {
          const hint = spot.querySelector("p");
          if (!hint) return;
          // Clear of the site header above and a sticky button bar below; already in view: no jump
          const r = hint.getBoundingClientRect();
          if (r.top < 80 || r.bottom > window.innerHeight - 160) {
            const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            hint.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
          }
          hint.querySelector("button")?.focus({ preventScroll: true });
        }, 60);
      return true;
    },
    anchor,
    /** Call when the guest takes the suggestion (the component does this for you). */
    used() {
      trackStep(flow, "typo-used", where);
    },
  };
}

export default function EmailSuggestion({
  check,
  onUse,
  className = "",
  dark = false,
}: {
  check: { suggestion: string | null; used: () => void; anchor?: (el: HTMLDivElement | null) => void };
  onUse: (email: string) => void;
  className?: string;
  /** On a dark panel: light text */
  dark?: boolean;
}) {
  const s = check.suggestion;
  return (
    <div ref={check.anchor} aria-live="polite">
      {s && (
        <p className={`mt-2 text-left text-sm leading-relaxed ${dark ? "text-white/85" : "text-[#113D33]/80"} ${className}`}>
          Did you mean <strong className="font-semibold break-all">{s}</strong>?{" "}
          <button
            type="button"
            data-track="email-typo-use"
            onClick={() => {
              check.used();
              onUse(s);
            }}
            className={`font-semibold underline underline-offset-4 ${dark ? "text-white" : "text-[#113D33]"}`}
          >
            Yes, use this
          </button>
        </p>
      )}
    </div>
  );
}
