"use client";

/**
 * "Voted #1 U.S. Day Spa · The Zoe Report Readers' Choice 2027", as a small text line that links the
 * article. Text only, never TZR's logo (see lib/awards.ts). Sits next to ReviewBadge.
 *
 * Tracking (first-party, flow "lead"): award-shown (once per page view, when it scrolls into view)
 * and award-click, both with the page as the variant (`where`). The link also has
 * data-track="award-tzr-<where>" for the clicks report.
 */

import { useEffect, useRef } from "react";
import { trackStep } from "@/lib/ops/client";
import { TZR_2027 } from "@/lib/awards";

export default function AwardLine({ where, short = false, className = "" }: { where: string; short?: boolean; className?: string }) {
  const ref = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) {
      trackStep("lead", "award-shown", where);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          trackStep("lead", "award-shown", where);
          observer.disconnect();
        }
      },
      { threshold: 0.5 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [where]);

  return (
    <a
      ref={ref}
      href={TZR_2027.url}
      target="_blank"
      rel="noopener noreferrer"
      data-track={`award-tzr-${where}`}
      onClick={() => trackStep("lead", "award-click", where)}
      className={`inline-flex items-center gap-1.5 text-sm transition hover:opacity-80 ${className}`}
    >
      <span className="font-semibold">{TZR_2027.claim}</span>
      <span className="opacity-80">· {short ? TZR_2027.sourceShort : TZR_2027.source}</span>
      <span className="sr-only">(opens in new tab)</span>
    </a>
  );
}
