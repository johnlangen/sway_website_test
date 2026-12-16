import Link from "next/link";
import { LOCATION_NAMES } from "@/lib/locationNames";

type GiveawayBannerProps = {
  location: "knox-henderson" | "union-market";
  /** Set on pages that already clear the fixed nav themselves. */
  offsetNav?: boolean;
  /**
   * One slim line (44px) instead of the three-row band. For a page whose first screen has to sell
   * something else: John 12/15/2026, of Union Market's location page on his phone, "the enter to
   * win takes up half ... there is literally no CTA or anything in the first view ... enter to win
   * on top way smaller". The whole strip is the link. Clicked = data-track `giveaway-strip`.
   * Knox/Henderson's two pages use it too (John 12/15/2026); clicks are stored per page, so the
   * one name still tells the spas and pages apart.
   */
  compact?: boolean;
};

/**
 * Pre-opening giveaway banner for coming-soon location pages.
 *
 * Shared so Dallas and DC can't drift apart (the markup was previously
 * duplicated across two Dallas pages).
 *
 * DESIGN NOTE: this used to be a #113D33 band, the same colour as the fixed
 * NavBar, and its background filled the nav-clearance padding too. The result
 * read as one continuous dark header, so the giveaway registered as site
 * chrome and got banner-blindness. The nav clearance is now a separate dark
 * spacer and the banner itself is sage, so it lands as its own band between
 * the nav and the hero.
 */
export default function GiveawayBanner({
  location,
  offsetNav = true,
  compact = false,
}: GiveawayBannerProps) {
  const brand = LOCATION_NAMES[location];

  if (compact)
    return (
      // The fixed header is 72px at every width, so the strip starts exactly under it.
      <div className={offsetNav ? "bg-[#113D33] pt-[72px]" : undefined}>
        <Link
          href={`/locations/${location}/enter-to-win`}
          data-track="giveaway-strip"
          aria-label={`Giveaway: win a year of wellness at ${brand}. Enter free`}
          className="group flex min-h-11 w-full items-center justify-center gap-x-2.5 bg-[#A9D2C5] px-4 text-[13px] leading-tight text-[#113D33] transition-colors hover:bg-[#9ABFB3] sm:gap-x-3 sm:text-sm"
        >
          <span>
            <span className="font-semibold">Giveaway:</span> win a year of wellness
          </span>
          <span className="whitespace-nowrap font-bold underline underline-offset-4">
            Enter free <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-0.5">&rarr;</span>
          </span>
        </Link>
      </div>
    );

  return (
    <div className={offsetNav ? "bg-[#113D33] pt-20 md:pt-24" : undefined}>
      <Link
        href={`/locations/${location}/enter-to-win`}
        className="group block w-full bg-[#A9D2C5] text-[#113D33] hover:bg-[#9ABFB3] transition-colors"
      >
        <div className="max-w-6xl mx-auto px-6 py-3.5 md:py-4 flex items-center justify-center gap-x-3 gap-y-1.5 text-center flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[10px] md:text-xs uppercase tracking-[0.2em] font-semibold bg-[#113D33] text-white rounded-full px-3 py-1">
            <span aria-hidden="true">✦</span> Giveaway
          </span>

          <span className="text-sm md:text-lg font-semibold">
            Win a year of wellness at {brand}
          </span>

          <span className="inline-flex items-center gap-1 text-xs md:text-sm font-bold bg-[#113D33] text-white rounded-full px-4 py-1.5 group-hover:gap-2 transition-all">
            Enter free
            <span aria-hidden="true">&rarr;</span>
          </span>
        </div>
      </Link>
    </div>
  );
}
