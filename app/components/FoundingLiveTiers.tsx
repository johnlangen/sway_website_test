"use client";

/**
 * The founding page's offer once a launch site is selling (lib/launchSites.ts salesOpen, and
 * /api/membership/founding/ has not said the checkout is closed).
 *
 * Built to sell, not just list (John 11/23/2026: "the value proposition is not here, doesnt even
 * say the discount, no urgency or scarcity. no beautiful images to sell, it should lean on time").
 * Each tier leads with a photo (Emily's picks, 11/23/2026) and its time on the table (50, up to 70, up to 90 minutes, every
 * month), then the price ladder that makes the founding rate obvious (single visit, regular
 * membership, founding rate), then what a member chooses from each month, then the Join button
 * into the website checkout (/locations/<slug>/founding-membership/join/?tier=…). The header
 * carries the saving and the cap.
 *
 * The founding price, start date and billing line come from the live Mindbody contracts when they
 * have loaded (the page passes config prices until then), so the page can't show a founding price
 * the checkout won't charge. A tier Mindbody no longer matches shows a Reserve button instead.
 * Regular and single-visit prices are the spa's own Mindbody prices (lib/launchSites.ts).
 *
 * Phones get the three rates as a short list above the cards (founding-quick-<tier>, straight to
 * the checkout), so the price and a way to join are on the first screen after choosing "Massage &
 * Facial" (John 12/15/2026: "make sure these are all optimized for mobile").
 *
 * Tracking: founding-tier-<tier> on each Join link (shown = the founding page view, clicked = the
 * link; the checkout itself reports "from-founding"), founding-tier-reserve on the interest link,
 * founding-quick-<tier> on the phone list's rows.
 */

import Image from "next/image";
import Link from "next/link";
import ArrowMark from "./ArrowMark";
import { MEMBERSHIP_PANEL_SECTION, MembershipPanelHead } from "./LaunchMembershipPicker";
import { FOUNDING_TIER_CONTENT } from "@/lib/foundingTiers";

export type LiveFoundingPlan = {
  tier: "essential" | "premier" | "ultimate";
  price: number;
  available: boolean;
  startLabel: string | null;
  fixedStart: boolean;
  nextChargeLabel: string | null;
};

export type FoundingAnchorPrices = Record<LiveFoundingPlan["tier"], { regular?: number; visit?: number }>;

// All three cards are the same height with the same photo size (Emily 11/23/2026: "make these all
// the same height and same image sizes"). They used to step up with the time.
const PHOTO = "md:h-56";

export default function FoundingLiveTiers({
  base,
  shortName,
  cap,
  plans,
  anchors,
  onReserve,
  compactTop = false,
}: {
  base: string;
  shortName: string;
  cap: number;
  plans: LiveFoundingPlan[];
  anchors: FoundingAnchorPrices;
  onReserve: () => void;
  /** Under the founding page's "Choose your membership" cards: less space above the heading. */
  compactTop?: boolean;
}) {
  const first = plans.find((p) => p.available && p.startLabel);
  const lead = plans.find((p) => p.tier === "essential") ?? plans[0];
  const leadVisit = lead ? anchors[lead.tier]?.visit : undefined;
  const saving = lead && leadVisit ? leadVisit - lead.price : null;
  // The phone's quick list: the tiers the checkout can sell right now
  const quick = plans.filter((p) => p.available);

  return (
    <section
      id="founding-rates"
      className={compactTop ? MEMBERSHIP_PANEL_SECTION : "club-founding bg-[#113D33] px-5 pb-16 pt-16 text-[#F7F4E9] md:px-6 md:pb-24 md:pt-24"}
      aria-labelledby="founding-rates-title"
    >
      <div className="mx-auto max-w-6xl">
        <MembershipPanelHead
          id="founding-rates-title"
          eyebrow={`Founding membership · ${shortName}`}
          title="Time that's yours, every month."
          aside={
            /* Scarcity, stated once and plainly (wide screens: beside the heading; phones: under the quick list) */
            <p className="hidden shrink-0 border-l-2 border-[#B6CFBF] pl-5 md:block md:max-w-[250px]">
              <span className="cf-num block text-6xl text-[#B6CFBF]">{cap}</span>
              <span className="mt-1 block text-sm text-[#F7F4E9]/90">founding memberships. When they&apos;re gone, the founding rate is gone.</span>
            </p>
          }
        >
          {saving !== null
            ? `Make wellness a monthly ritual with $${saving} off a massage or facial of your choice.`
            : "Make wellness a monthly ritual with a massage or facial of your choice, at the founding rate."}{" "}
          <span className="hidden md:inline">Explore three tiers of membership and find the right fit for your routine.</span>
        </MembershipPanelHead>

        {/* Phones: the three rates at a glance, each one tap from the checkout. The full cards are
            three screens of scrolling there, and the first Join button used to sit two screens down. */}
        {quick.length > 0 && (
          <div className="mt-6 md:hidden">
            <ul className="divide-y divide-[#113D33]/15 overflow-hidden rounded-[4px] bg-[#F7F4E9] text-[#113D33]">
              {quick.map((p) => {
                const t = FOUNDING_TIER_CONTENT[p.tier];
                const a = anchors[p.tier] ?? {};
                return (
                  <li key={p.tier}>
                    <Link
                      href={`${base}/founding-membership/join/?tier=${p.tier}`}
                      data-track={`founding-quick-${p.tier}`}
                      className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-2.5 active:bg-[#113D33]/5"
                    >
                      <span className="min-w-0">
                        <span className="block text-[17px] leading-tight">
                          {t.name}
                          <span className="sr-only">, founding membership</span>
                        </span>
                        <span className="mt-0.5 block text-xs text-[#113D33]/80">
                          {t.upTo ? "Up to " : ""}
                          {t.minutes} min, every month
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
                        <span className="flex items-baseline gap-1.5">
                          {a.visit !== undefined && <s className="text-xs text-[#113D33]/80 decoration-[#113D33]/50">${a.visit}</s>}
                          <span className="cf-num text-[32px]">${p.price}</span>
                          <span className="text-xs text-[#113D33]/80">
                            /mo<span className="sr-only">nth</span>
                          </span>
                        </span>
                        <span aria-hidden="true">
                          <ArrowMark />
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[13px] text-[#F7F4E9]/90">
              Tap a tier to join. {cap} founding memberships: when they&apos;re gone, the founding rate is gone.
            </p>
            <p className="sway-eyebrow mt-8 text-[#B6CFBF]">Compare the three tiers</p>
          </div>
        )}

        <ul className="mt-3 grid gap-5 md:mt-10 md:grid-cols-3 md:items-stretch">
          {plans.map((p) => {
            const t = FOUNDING_TIER_CONTENT[p.tier];
            const a = anchors[p.tier] ?? {};
            return (
              <li key={p.tier} className="flex">
                <article className="flex w-full flex-col overflow-hidden rounded-[4px] bg-[#F7F4E9] text-[#113D33]">
                  <div className={`relative aspect-[16/9] bg-[#0B2A23] md:aspect-auto ${PHOTO}`}>
                    <Image src={t.image} alt={t.alt} fill sizes="(min-width: 768px) 380px, 100vw" className="object-cover" style={t.imagePosition ? { objectPosition: t.imagePosition } : undefined} />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B2A23]/90 via-[#0B2A23]/25 to-transparent" aria-hidden="true" />
                    <p className="absolute inset-x-5 bottom-4 text-[#F7F4E9]">
                      {t.upTo && <span className="block text-[11px] uppercase tracking-[0.18em] text-[#F7F4E9]/90">Up to</span>}
                      <span className="flex items-baseline gap-2">
                        <span className="cf-num text-6xl md:text-7xl">{t.minutes}</span>
                        <span className="text-sm">minutes, every month</span>
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-1 flex-col p-6 md:p-7">
                    <h3 className="sr-only">Founding {t.name}</h3>
                    <p className="sway-eyebrow text-[#4A776D]" aria-hidden="true">Founding {t.name}</p>
                    <p className="mt-2 text-[15px] leading-snug text-[#113D33]/90">{t.line}</p>

                    {/* The price ladder: what the same treatment costs three ways */}
                    <dl className="mt-5 space-y-1.5 border-y border-[#113D33]/15 py-4 text-sm">
                      {a.visit !== undefined && (
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-[#113D33]/80">Single visit</dt>
                          <dd className="text-[#113D33]/80 line-through decoration-[#113D33]/50">${a.visit}</dd>
                        </div>
                      )}
                      {a.regular !== undefined && (
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-[#113D33]/80">Regular membership</dt>
                          <dd className="text-[#113D33]/80 line-through decoration-[#113D33]/50">${a.regular} a month</dd>
                        </div>
                      )}
                      <div className="flex items-baseline justify-between gap-3 pt-1">
                        <dt className="font-semibold">Founding rate</dt>
                        <dd>
                          <span className="cf-num text-5xl">${p.price}</span>
                          <span className="text-xs text-[#113D33]/80"> a month</span>
                        </dd>
                      </div>
                    </dl>

                    <p className="mt-5 text-[11px] uppercase tracking-[0.16em] text-[#4A776D]">Choose each month</p>
                    <ul className="mt-2 flex-1 space-y-1.5 text-sm leading-snug">
                      {t.choose.map((c) => (
                        <li key={c} className="flex gap-2.5">
                          <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[#4A776D]" aria-hidden="true" />
                          {c}
                        </li>
                      ))}
                    </ul>

                    {p.available ? (
                      <Link href={`${base}/founding-membership/join/?tier=${p.tier}`} data-track={`founding-tier-${p.tier}`} className="sway-button mt-6 w-full">
                        Become a founder<span className="sr-only">, {t.name}</span> <span aria-hidden="true"><ArrowMark /></span>
                      </Link>
                    ) : (
                      <button type="button" onClick={onReserve} data-track={`founding-tier-${p.tier}-unavailable`} className="sway-button mt-6 w-full !bg-transparent !text-[#113D33]">
                        Reserve this tier <span aria-hidden="true"><ArrowMark direction="down" /></span>
                      </button>
                    )}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>

        <p className="mt-8 max-w-2xl text-sm text-[#F7F4E9]/90 md:text-[15px]">
          {first
            ? first.fixedStart
              ? `Your first month is charged when you join. Your membership starts ${first.startLabel}, and your next charge is ${first.nextChargeLabel}.`
              : "Your first month is charged when you join, then monthly on the same day."
            : "Your first month is charged when you join."}{" "}
          Unused treatments roll over for 12 months while you stay active, and you can share your treatment with one family member or partner.
        </p>
        <button type="button" onClick={onReserve} data-track="founding-tier-reserve" className="mt-2 inline-flex min-h-11 items-center text-left text-sm underline underline-offset-4 hover:no-underline">
          Not ready today? Leave your name and we&apos;ll keep you posted.
        </button>
      </div>
    </section>
  );
}
