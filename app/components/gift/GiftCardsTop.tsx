"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import HolidayBonusNotice from "@/app/components/gift/HolidayBonusNotice";
import HolidayGiftStrip from "@/app/components/gift/HolidayGiftStrip";
import { MAX_GIFT } from "@/lib/giftCards/terms";
import { trackGiftCardIntent } from "@/app/lib/track";

/**
 * The top of a location's gift cards page: Larimer, RiNo and Central Park (John 12/3/2026: "this
 * page is not formatted well", "same with other locations too"). The old pages were one narrow
 * centered column: a giant title, the offer, a button, one stock image, then four icon cards.
 *
 * Now: the offer and the buy button on the left with real card designs from the checkout on the
 * right, the four things people ask before buying, then photos of what the card buys at THAT
 * location, with a second buy button under them.
 *
 * No sway-page-hero class on purpose: its stylesheet rules resize any h1 and p inside.
 * Tracked: buy buttons carry data-track `<where>-gc-buy-hero` / `-mid` (and the gift_card_intent
 * dataLayer event the old buttons sent), tiles `<where>-gc-tile-<name>`.
 */

export type GiftTile = { title: string; line: string; img: string; alt: string; href: string; w: number; h: number };

const ART = "/gift-cards/art/";
// Real designs from the checkout
const HOLIDAY_CARDS = [
  { src: `${ART}emily-happy-holidays-pine-thumbnail-bab83d077f576442.jpg`, alt: "Sway gift card design with snowy pine branches" },
  { src: `${ART}emily-merry-christmas-storefront-thumbnail-642f66ec9b872be1.jpg`, alt: "Sway gift card design showing the Larimer storefront dressed for Christmas" },
  { src: `${ART}holiday-ornaments-thumbnail-4da2ee1fbc1c1483.jpg`, alt: "Sway gift card design with glitter ornaments" },
];
const EVERYDAY_CARDS = [
  { src: `${ART}happy-birthday-thumbnail-2254374212ccc961.jpg`, alt: "Sway gift card design for a birthday" },
  { src: `${ART}gift-of-wellness-thumbnail-ccea409c0bef4bc0.jpg`, alt: "Sway gift card design reading the gift of wellness" },
  { src: `${ART}thank-you-thumbnail-69b8b049ca1c6808.jpg`, alt: "Sway gift card design saying thank you" },
];
// The tilt sits on a plain wrapper: an animated element's own transform would wipe it
const TILTS = ["-rotate-[8deg] translate-x-6 translate-y-5", "z-10", "rotate-[8deg] -translate-x-6 translate-y-5"];

const FACTS = [
  { k: "Any amount", v: `$1 to $${MAX_GIFT.toLocaleString("en-US")}` },
  { k: "Arrives by email", v: "In minutes, or on the date you pick" },
  { k: "Never expires", v: "No fees, no rush" },
  { k: "Good at any Sway", v: "And any Spavia spa in the U.S." },
];

export default function GiftCardsTop({
  where,
  slug,
  spaName,
  cityState,
  title,
  blurb,
  note,
  badges,
  srOnly,
  buyHref,
  external,
  holidayOn,
  tiles,
}: {
  /** Tracking prefix: larimer | rino | central-park | union-market */
  where: string;
  slug: string;
  spaName: string;
  cityState: string;
  title: string;
  blurb: string;
  /** A spa that isn't open yet: the line under the blurb (GiftSite.opening) */
  note?: string;
  /** Review badges (Larimer only: the clubs have their own Google listings) */
  badges?: ReactNode;
  /** The plain-words paragraph for screen readers and search */
  srOnly: ReactNode;
  buyHref: string;
  /** Buttons go to Mindbody's store (GIFT_CHECKOUT_BUTTONS=mindbody), in a new tab */
  external: boolean;
  holidayOn: boolean;
  /** What the card buys here, in photos: 2 to 5 tiles */
  tiles: GiftTile[];
}) {
  const cards = holidayOn ? HOLIDAY_CARDS : EVERYDAY_CARDS;
  const five = tiles.length >= 5;
  const intent = where.replace(/-/g, "_");
  const linkProps = external ? { target: "_blank", rel: "noopener noreferrer" } : {};

  return (
    <>
      <section className="mx-auto max-w-6xl px-5 pb-10 pt-28 sm:px-6 md:pb-14 md:pt-36">
        <div className="grid items-center gap-10 md:grid-cols-[1.05fr_0.95fr] md:gap-14">
          <div className="text-center md:text-left">
            <p className="text-xs uppercase tracking-[0.2em] text-[#4A776D] md:text-sm">
              {spaName} &middot; {cityState} &middot;{" "}
              <Link href="/gift-cards?choose=1" className="normal-case tracking-normal underline underline-offset-4 transition hover:text-[#113D33]">
                Change location
              </Link>
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-[1.08] tracking-tight md:text-[3.25rem]">{title}</h1>
            <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-[#113D33]/75 md:mx-0 md:text-lg">{blurb}</p>
            {note && (
              <p role="note" className="mx-auto mt-5 max-w-md rounded-2xl bg-[#D7E5DD] px-5 py-4 text-left text-sm leading-relaxed md:mx-0">
                {note}
              </p>
            )}
            {badges && <div className="mt-4 flex flex-col items-center gap-2 sm:flex-row sm:justify-center sm:gap-4 md:justify-start">{badges}</div>}

            {!external && <HolidayBonusNotice where={`${where}-gift-cards`} slug={slug} spaName={spaName} className="mt-6" />}
            {!external && (
              <div className="mt-6 overflow-hidden rounded-2xl empty:hidden">
                <HolidayGiftStrip where={`${where}-gift-cards`} only="late" />
              </div>
            )}

            <div className="mt-7">
              <a
                href={buyHref}
                {...linkProps}
                data-track={`${where}-gc-buy-hero`}
                onClick={() => trackGiftCardIntent(`${intent}_gc_hero`)}
                className="inline-flex min-h-14 w-full items-center justify-center rounded-full bg-[#113D33] px-8 text-lg font-bold text-white shadow-lg transition hover:bg-[#0c2a23] md:w-auto md:min-w-[320px]"
              >
                Purchase a Gift Card<span aria-hidden="true">&nbsp;&rarr;</span> {external && <span className="sr-only">(opens in new tab)</span>}
              </a>
              <p className="mt-3 text-sm text-[#113D33]/75">{external ? "Delivered instantly via email" : "Takes about 2 minutes · emailed now or on a date you pick"}</p>
            </div>

            <p className="sr-only">{srOnly}</p>
          </div>

          {/* three real designs, fanned */}
          <div className="mx-auto w-full max-w-md">
            <div className="rounded-[2rem] bg-[#EBE4D1] px-4 pb-6 pt-8 md:px-6 md:pb-8 md:pt-10">
              <div className="flex items-center justify-center">
                {cards.map((c, i) => (
                  <div key={c.src} className={`relative w-[36%] ${TILTS[i]}`}>
                    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.1, duration: 0.5 }}>
                      <Image src={c.src} alt={c.alt} width={480} height={480} sizes="(min-width: 768px) 170px, 34vw" priority className="h-auto w-full rounded-xl shadow-[0_22px_45px_-18px_rgba(17,61,51,0.55)] ring-[3px] ring-white" />
                    </motion.div>
                  </div>
                ))}
              </div>
              <p className="mt-10 text-center text-sm font-semibold">22 designs to choose from</p>
              <p className="mt-1 text-center text-sm text-[#113D33]/75">Add their name and a note. Print it at home if you like.</p>
            </div>
          </div>
        </div>

        {/* the four things people ask before buying */}
        <dl className="mt-10 grid grid-cols-2 gap-3 md:mt-14 md:grid-cols-4 md:gap-4">
          {FACTS.map((f) => (
            <div key={f.k} className="rounded-2xl bg-white px-4 py-4 text-center shadow-[0_10px_30px_-18px_rgba(17,61,51,0.25)] md:py-5">
              <dt className="text-sm font-semibold md:text-base">{f.k}</dt>
              <dd className="mt-1 text-xs text-[#113D33]/75 md:text-sm">{f.v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* what the card buys here, in photos */}
      <section className="mx-auto max-w-6xl px-5 pb-16 sm:px-6">
        <p className="text-center text-xs uppercase tracking-[0.3em] text-[#4A776D]">One card, every experience</p>
        <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-4xl">What they get to book</h2>
        <div className={`mt-6 grid grid-cols-2 gap-3 md:gap-4 ${five ? "md:grid-cols-3 md:grid-rows-2" : tiles.length === 2 ? "" : tiles.length === 3 ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
          {tiles.map((t, i) => {
            const lead = i === 0 && (five || tiles.length === 3);
            return (
              <Link
                key={t.title}
                href={t.href}
                data-track={`${where}-gc-tile-${t.title.toLowerCase().replace(/[^a-z]+/g, "-")}`}
                className={`group relative block overflow-hidden rounded-2xl ${five ? "md:aspect-auto md:min-h-[230px]" : tiles.length === 2 ? "md:aspect-[16/10]" : "md:aspect-[4/5]"} ${five && i === 0 ? "md:row-span-2" : ""} ${lead ? "col-span-2 aspect-[16/10] md:col-span-1" : "aspect-[4/5]"}`}
              >
                <Image src={t.img} alt={t.alt} width={t.w} height={t.h} sizes="(min-width: 768px) 380px, 50vw" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <p className="text-base font-semibold leading-tight md:text-xl">{t.title}</p>
                  <p className="mt-0.5 text-xs text-white/85 md:text-sm">{t.line}</p>
                </div>
              </Link>
            );
          })}
        </div>
        <div className="mt-8 text-center">
          <a
            href={buyHref}
            {...linkProps}
            data-track={`${where}-gc-buy-mid`}
            onClick={() => trackGiftCardIntent(`${intent}_gc_mid`)}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#113D33] px-8 text-base font-bold text-white transition hover:bg-[#0c2a23]"
          >
            Purchase a Gift Card<span aria-hidden="true">&nbsp;&rarr;</span>
          </a>
        </div>
      </section>
    </>
  );
}
