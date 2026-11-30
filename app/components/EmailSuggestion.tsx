"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
 * Counted (first-party, no address ever recorded): step typo-shown when the hint appears,
 * typo-held when it stopped a submit, typo-used when the guest takes the suggestion.
 * Variant = `where` (which field), on the flow passed in.
 */
export function useEmailSuggestion(email: string, flow: OpsFlow, where: string) {
  const suggestion = useMemo(() => suggestEmail(email), [email]);
  const [settled, setSettled] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const counted = useRef<string | null>(null);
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
      setHeld(email);
      trackStep(flow, "typo-held", where);
      return true;
    },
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
  check: { suggestion: string | null; used: () => void };
  onUse: (email: string) => void;
  className?: string;
  /** On a dark panel: light text */
  dark?: boolean;
}) {
  const s = check.suggestion;
  return (
    <div aria-live="polite">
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
