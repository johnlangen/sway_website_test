/**
 * "Choose your membership" for a launch site: three photo cards, the way Larimer's membership page
 * has them (John 12/15/2026, with a screenshot of Larimer's: "i kind of like how larimer has this
 * like this...vs in those two places the remedy and aescape get buried. also make sure these are
 * all optimized for mobile").
 *
 * Two uses:
 *   - Founding page: buttons. The chosen card's membership is shown straight below (`active`,
 *     `onSelect`), so the Remedy Room and Aescape memberships sit one tap from the top of the page
 *     instead of several screens down.
 *   - Location page: links to the founding page with that card already chosen (`href` per item).
 *
 * Phones: three across, short cards, the one-line description hidden (Larimer's sizes, which fit a
 * 320px screen). Each card is at least 44px tall. The chosen card is marked with aria-pressed, a
 * check and a ring, never by color alone.
 *
 * Also here, for the founding page's zone under the cards:
 *   - LaunchMembershipSwitcher: the same three choices as small pills that stay under the site
 *     header while the chosen membership is on screen, so changing membership never needs a scroll
 *     back up to the cards (John 12/15/2026: after a tap "the view is horrible. it is like cut in
 *     half", the cards sliced under the header).
 *   - MembershipPanelHead: the heading every membership panel opens with, so the three share one
 *     look (John 12/15: "massage has green background while others are creme").
 *
 * Tracking: clicked = `<track>-<key>` (um-pick-spa / um-pick-aescape / um-pick-remedy on the
 * founding page, um-loc-pick-… on the location page). The pills: um-switch-spa / um-switch-aescape /
 * um-switch-remedy, and um-pick-back for "All memberships" (wide screens). Shown = the page view.
 * Read: node scripts/ops.mjs --clicks /locations/union-market/
 */

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, ArrowUp, Check } from "lucide-react";
import { SwayCurve } from "./SwayCurve";
import type { LaunchSite } from "@/lib/launchSites";

export type MembershipPick = {
  key: string;
  label: string;
  /** One line under the name (hidden on phones) */
  sub: string;
  /** "From $89/mo" */
  price: string;
  img: string;
  /** Where the photo is anchored when cropped */
  pos?: string;
  /** Link mode: where the card goes */
  href?: string;
};

/**
 * The memberships a launch site sells, in Larimer's order: massage and facial (the founding tiers),
 * Aescape, the Remedy Room. With `base` ("/locations/union-market") each card links to the founding
 * page with that membership chosen.
 */
export function launchMembershipPicks(site: LaunchSite, base?: string): MembershipPick[] {
  const to = (hash: string) => (base ? `${base}/founding-membership/#${hash}` : undefined);
  const picks: MembershipPick[] = [
    {
      key: "spa",
      label: "Massage & Facial",
      sub: "One treatment monthly, three tiers",
      price: `From $${site.founding.tiers.essential.price}/mo`,
      img: "/assets/founding-massage-lamp.jpg",
      pos: "60% 50%",
      href: to("founding-rates"),
    },
  ];
  if (site.aescape)
    picks.push({
      key: "aescape",
      label: "Aescape",
      sub: `${site.aescape.sessions === 2 ? "Two" : site.aescape.sessions} ${site.aescape.sessionMinutes}-minute robot massages monthly`,
      price: `$${site.aescape.price}/mo`,
      img: "/assets/aescape-treatment.jpg",
      pos: "50% 60%",
      href: to("aescape"),
    });
  if (site.remedyRoom)
    picks.push({
      key: "remedy",
      label: "Remedy Room",
      sub: "Sauna, plunge, compression & LED",
      price: `$${site.remedyRoom.price}/mo`,
      img: "/assets/remedy-room3.jpg",
      href: to("remedy-room"),
    });
  return picks;
}

export default function LaunchMembershipPicker({
  items,
  track,
  active,
  onSelect,
  dark = false,
}: {
  items: MembershipPick[];
  /** data-track prefix */
  track: string;
  /** Button mode: the chosen key */
  active?: string;
  onSelect?: (key: string) => void;
  /** On a dark green band */
  dark?: boolean;
}) {
  const cols = items.length === 2 ? "grid-cols-2" : "grid-cols-3";
  return (
    <div>
      <p className={`mb-4 text-center text-xs uppercase tracking-[0.3em] md:mb-5 ${dark ? "text-[#B6CFBF]" : "text-[#4A776D]"}`}>Choose your membership</p>
      <div className={`mx-auto grid max-w-5xl gap-2.5 sm:gap-4 ${cols}`}>
        {items.map((it) => {
          const on = active === it.key;
          const dim = onSelect && active !== undefined && !on;
          // Only opacity and transform are animated (a box-shadow or outline transition flickers here).
          const cls = `group relative block w-full overflow-hidden rounded-2xl text-left transition-[opacity,transform] duration-500 ease-out will-change-transform active:scale-[0.98] focus:outline-none focus-visible:ring-4 sm:rounded-3xl ${
            dark ? "focus-visible:ring-[#F7F4E9]/60" : "focus-visible:ring-[#113D33]/40"
          } ${on ? "scale-[1.02]" : ""} ${dim ? "opacity-60 hover:opacity-100" : "opacity-100"}`;
          const body = (
            <span className="relative block h-32 w-full bg-[#0B2A23] sm:h-40 md:h-48">
              <Image
                src={it.img}
                alt=""
                fill
                sizes="(max-width: 1024px) 33vw, 340px"
                priority={Boolean(onSelect)}
                className="object-cover transition-transform duration-700 group-hover:scale-105"
                style={it.pos ? { objectPosition: it.pos } : undefined}
              />
              <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <span className="absolute inset-x-0 bottom-0 block p-2.5 text-white sm:p-4">
                <span className="block text-[13px] font-semibold leading-tight sm:text-base md:text-lg">{it.label}</span>
                <span className="mt-0.5 hidden text-[11px] text-white/80 sm:block md:text-xs">{it.sub}</span>
                <span className="mt-0.5 block text-[11px] font-semibold text-white/95 sm:mt-1 sm:text-xs">{it.price}</span>
              </span>
              {/* Link mode: an arrow where the chosen check sits in button mode, so the card reads as a way in */}
              {!onSelect && (
                <span aria-hidden="true" className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#F7F4E9] text-[#113D33] transition-transform duration-300 group-hover:translate-x-0.5 sm:right-3 sm:top-3 sm:h-7 sm:w-7">
                  <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </span>
              )}
              {/* The chosen mark: a frame and a check, always in the page and faded in */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 rounded-2xl border-[3px] transition-opacity duration-500 sm:rounded-3xl ${dark ? "border-[#B6CFBF]" : "border-[#113D33]"} ${on ? "opacity-100" : "opacity-0"}`}
              />
              <span
                aria-hidden="true"
                className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#F7F4E9] transition-opacity duration-500 sm:right-3 sm:top-3 sm:h-6 sm:w-6 ${on ? "opacity-100" : "opacity-0"}`}
              >
                <Check className="h-3 w-3 text-[#113D33] sm:h-3.5 sm:w-3.5" />
              </span>
            </span>
          );
          return onSelect ? (
            <button key={it.key} type="button" onClick={() => onSelect(it.key)} aria-pressed={on} data-track={`${track}-${it.key}`} className={cls}>
              {body}
            </button>
          ) : (
            <Link key={it.key} href={it.href ?? "#"} data-track={`${track}-${it.key}`} className={cls}>
              {body}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** The fixed site header's height (NavBar: 72px at every width). The pills stick right under it. */
export const SITE_HEADER_PX = 72;

/**
 * The three choices again, as pills that stick under the site header while the chosen membership is
 * on screen. Invisible (and out of the tab order) while the photo cards above are still in view, so
 * the page never shows the same choice twice. The chosen pill is filled, bold and checked, with
 * aria-pressed. Only opacity is animated.
 */
export function LaunchMembershipSwitcher({
  items,
  track,
  active,
  onSelect,
  visible,
  onBack,
  backTrack,
}: {
  items: MembershipPick[];
  /** data-track prefix for the pills */
  track: string;
  active: string;
  onSelect: (key: string) => void;
  /** True once the photo cards have scrolled away under the header */
  visible: boolean;
  /** "All memberships": back up to the photo cards (wide screens only; phones have no room) */
  onBack: () => void;
  backTrack: string;
}) {
  return (
    <div
      inert={!visible}
      style={{ top: SITE_HEADER_PX }}
      className={`sticky z-30 border-b border-[#F7F4E9]/15 bg-[#113D33] transition-opacity duration-300 ease-out ${visible ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <div className="relative mx-auto flex max-w-6xl items-center justify-center px-2.5 py-1.5 sm:px-6">
        <div role="group" aria-label="Choose your membership" className="grid w-full max-w-xl grid-cols-[1.25fr_0.8fr_1fr] gap-1.5 sm:grid-cols-3 sm:gap-2">
          {items.map((it) => {
            const on = active === it.key;
            return (
              <button
                key={it.key}
                type="button"
                onClick={() => onSelect(it.key)}
                aria-pressed={on}
                data-track={`${track}-${it.key}`}
                className={`flex min-h-11 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-1.5 text-[12px] leading-none transition-colors duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#F7F4E9]/60 min-[390px]:text-[13px] sm:gap-1.5 sm:px-4 sm:text-sm ${
                  on ? "border-[#F7F4E9] bg-[#F7F4E9] font-semibold text-[#113D33]" : "border-[#F7F4E9]/40 text-[#F7F4E9] hover:bg-[#F7F4E9]/10"
                }`}
              >
                {on && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                {it.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onBack}
          data-track={backTrack}
          className="absolute right-6 hidden min-h-11 items-center gap-1.5 text-sm text-[#F7F4E9]/90 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-[#F7F4E9]/60 xl:inline-flex"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" /> All memberships
        </button>
      </div>
    </div>
  );
}

/** Each membership panel's section: one band, one set of paddings. 57px = the pills above it. */
export const MEMBERSHIP_PANEL_SECTION = "club-founding scroll-mt-[57px] bg-[#113D33] px-5 pb-16 pt-6 text-[#F7F4E9] md:px-6 md:pb-24 md:pt-10";

/** How every membership panel opens on the dark green band: eyebrow, curve, title, one paragraph. */
export function MembershipPanelHead({ id, eyebrow, title, children, aside }: { id: string; eyebrow: string; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="md:flex md:items-end md:justify-between md:gap-12">
      <div>
        <p className="sway-eyebrow text-[#B6CFBF]">{eyebrow}</p>
        <SwayCurve width={110} strokeWidth={2} className="my-4 hidden text-[#B6CFBF] md:block" />
        <h2 id={id} className="cf-title mt-3 max-w-3xl text-[36px] leading-[1.03] text-[#F7F4E9] md:mt-0 md:text-5xl lg:text-6xl">
          {title}
        </h2>
        <p className="mt-3 max-w-xl text-[15px] leading-snug text-[#F7F4E9]/90 md:mt-4 md:text-lg">{children}</p>
      </div>
      {aside}
    </div>
  );
}
