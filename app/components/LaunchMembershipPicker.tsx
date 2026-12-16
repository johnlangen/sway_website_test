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
 * Tracking: clicked = `<track>-<key>` (um-pick-spa / um-pick-aescape / um-pick-remedy on the
 * founding page, um-loc-pick-… on the location page). Shown = the page view.
 * Read: node scripts/ops.mjs --clicks /locations/union-market/
 */

import Image from "next/image";
import Link from "next/link";
import { Check } from "lucide-react";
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
