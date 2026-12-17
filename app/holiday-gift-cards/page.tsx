"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { trackGiftCardIntent } from "../lib/track";
import { trackStep } from "@/lib/ops/client";
import { HOLIDAY_BONUS } from "@/lib/holidayBonus";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import AwardLine from "@/app/components/AwardLine";

/* The holiday gift cards page (rebuilt 11/30/2026, John: "no visuals showing what we sell or our
   story. make it very techy, cool, have fun ... keep short and to the point to maximize clicks").
   The page is built around the offer's own shapes:
     the hero        a gift card PLUS a bonus ticket (real designs from the checkout), a live countdown
                     to Dec 25, and the three locations as the buttons (one tap to a checkout)
     the $200 line   a meter: pick an amount, see what it covers and whether the bonus unlocks
     what they book  real photos of the treatments
     the timeline    buy -> emailed -> ready -> bonus window -> never expires
   The holiday bonus is tied to the location that sells the card, so every button goes to that
   location's own checkout. FAQ and terms text are unchanged (layout.tsx carries the same FAQ data).
   Counted: every button has data-track + trackGiftCardIntent; amount taps = flow gift, step
   holiday-amount (variant = dollars). */

const LOCATIONS = [
  { slug: "denver-larimer", name: "Sway Larimer", short: "Larimer", where: "1428 Larimer St., Denver", img: "/assets/larimer-outside.jpg", alt: "The Sway Larimer storefront on Larimer Square", has: "Massage, facials, Aescape, Remedy Room" },
  { slug: "denver-rino", name: "Sway RiNo", short: "RiNo", where: "3636 Blake St., Denver", img: "/assets/rino-card.jpg", alt: "The cold plunge pool at Sway RiNo", has: "Massage, facials, Remedy Lounge" },
  { slug: "denver-central-park", name: "Sway Central Park", short: "Central Park", where: "2271 Clinton St., Aurora", img: "/assets/centralpark-card.jpg", alt: "The cold plunges at Sway Central Park", has: "Remedy Lounge: saunas, cold plunge, warm soak" },
];

const ART = "/gift-cards/art/";
// Real designs from the checkout (480px wide, shown smaller)
const CARDS = [
  { src: `${ART}emily-happy-holidays-pine-thumbnail-bab83d077f576442.jpg`, alt: "Sway gift card design with snowy pine branches", tilt: "-rotate-[9deg] translate-x-5 translate-y-4" },
  { src: `${ART}emily-merry-christmas-storefront-thumbnail-642f66ec9b872be1.jpg`, alt: "Sway gift card design showing the Larimer storefront dressed for Christmas", tilt: "z-10 -translate-y-1" },
  { src: `${ART}holiday-ornaments-thumbnail-4da2ee1fbc1c1483.jpg`, alt: "Sway gift card design with glitter ornaments", tilt: "rotate-[9deg] -translate-x-5 translate-y-4" },
];

// What each amount covers, at drop-in prices (Larimer and RiNo, November 2026): Remedy visit $49,
// 50-minute massage or facial $139 to $199.
const AMOUNTS = [
  { value: 100, covers: "Two sauna and cold plunge visits", detail: "A Remedy Room or Remedy Lounge visit is $49." },
  { value: 150, covers: "A 50-minute massage or facial", detail: "Treatments start at $139." },
  { value: 200, covers: "Any 50-minute massage or facial on the menu", detail: "Up to the $199 Ultimate tier." },
  { value: 250, covers: "Any 50-minute treatment, plus sauna and cold plunge", detail: "The full Sway day." },
  { value: 300, covers: "Two 50-minute treatments", detail: "One for them, one to share." },
];

const BOOKABLE = [
  { title: "Massage", line: "50, 70 or 90 minutes", img: "/assets/founding-massage-stone.jpg", alt: "A massage therapist working on a guest's back by lamplight", href: "/massages", span: "md:row-span-2", w: 1066, h: 1600 },
  { title: "Facials", line: "With a licensed esthetician", img: "/assets/facial.jpg", alt: "An esthetician brushing a mask onto a guest's face", href: "/facials", span: "", w: 1920, h: 1477 },
  { title: "Aescape robot massage", line: "15 to 60 minutes, at Larimer", img: "/assets/aescape-treatment.jpg", alt: "The Aescape robot massage table at Sway Larimer", href: "/aescape", span: "", w: 638, h: 704 },
  { title: "Sauna", line: "Remedy Room and Remedy Lounge", img: "/assets/sauna.jpg", alt: "The inside of a wood-lined sauna", href: "/sauna", span: "", w: 1080, h: 1080 },
  { title: "Cold plunge", line: "The reset after the heat", img: "/assets/cold_plunge.jpg", alt: "Cold plunge water with ice", href: "/cold-plunge", span: "", w: 1920, h: 1920 },
];

const TIMELINE = [
  { when: "Today", what: "You buy", note: "About 2 minutes" },
  { when: "Minutes later", what: "It's emailed", note: "Or on the date you pick" },
  { when: "24 hours", what: "Ready to book", note: "At any Sway" },
  { when: "Jan 1 to Apr 30", what: "Bonus treatment", note: "At the location you bought from", bonus: true },
  { when: "Never", what: "Expires", note: "The gift card has no end date" },
];

// The offer closes at the end of December 25, Mountain time
const ENDS = Date.parse(`${HOLIDAY_BONUS.end}T23:59:59-07:00`);
const STARTS = Date.parse(`${HOLIDAY_BONUS.start}T00:00:00-07:00`);

function useCountdown() {
  const [left, setLeft] = useState<{ d: number; h: number; m: number } | null>(null);
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      if (now < STARTS || now > ENDS) return setLeft(null);
      const mins = Math.floor((ENDS - now) / 60000);
      setLeft({ d: Math.floor(mins / 1440), h: Math.floor((mins % 1440) / 60), m: mins % 60 });
    };
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, []);
  return left;
}

const checkout = (slug: string) => `/locations/${slug}/gift-cards/checkout/`;

export default function HolidayGiftCardsPage() {
  const left = useCountdown();
  const [amount, setAmount] = useState(200);
  const picked = AMOUNTS.find((a) => a.value === amount) ?? AMOUNTS[2];
  const unlocked = amount >= HOLIDAY_BONUS.minValue;
  // Where the amount sits on the meter ($100 to $300)
  const pct = ((amount - 100) / 200) * 100;

  return (
    <div className="min-h-screen bg-[#F7F4E9] pt-24 md:pt-28 pb-28 md:pb-20 font-vance text-[#113D33]">
      {/* The "$40 OFF" first-visit chip and the chat bubble sit on top of the buy bar and compete with
          the gift offer, so they are hidden on this page only */}
      <HideFloatingWidgets />
      <div className="max-w-6xl mx-auto px-4">
        {/* ── HERO: the offer as an equation, and the locations as the buttons ── */}
        <section className="relative overflow-hidden rounded-3xl bg-[#113D33] text-white">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_10%,rgba(226,197,143,0.28),transparent_45%),radial-gradient(circle_at_0%_100%,rgba(169,210,197,0.18),transparent_50%)]" />
          {/* a faint grid, like a gift card's guilloche */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:44px_44px]" />

          <div className="relative grid items-center gap-7 px-5 py-6 md:grid-cols-[1fr_1fr] md:gap-10 md:px-12 md:py-12">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#E2C58F] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#113D33] md:text-xs">
                  Holiday bonus · {HOLIDAY_BONUS.saleWindowLabel}
                </span>
                {left && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-3 py-1 font-mono text-[11px] tabular-nums text-white/90 md:text-xs" aria-label={`${left.d} days ${left.h} hours left`}>
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E2C58F]" />
                    {left.d}d {String(left.h).padStart(2, "0")}h {String(left.m).padStart(2, "0")}m left
                  </span>
                )}
              </div>

              <h1 className="mt-5 text-xs uppercase tracking-[0.3em] text-[#A9D2C5]">Holiday Spa Gift Cards</h1>
              <p className="mt-2 text-sm font-medium text-white/90 md:text-base">Sway is a Denver wellness spa: massage, facials, robot massage, sauna and cold plunge.</p>
              {/* TZR 2027 #1 (John 12/17): gift buyers are buying prestige */}
              <AwardLine where="holiday-gc" className="mt-2 text-white/90" />
              <motion.p
                className="mt-4 text-[1.7rem] font-semibold leading-[1.1] tracking-tight md:text-[2.6rem]"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
              >
                Purchase a <span className="text-[#E2C58F]">$200+ Gift Card</span>.
                <br />
                Receive a <span className="text-[#E2C58F]">FREE 30-Minute Express Facial or Massage</span>.
              </motion.p>
              <p className="mt-4 text-sm text-white/80 md:text-base">
                Emailed in minutes or on the date you pick. Never expires. November 26 through December 25, 2026.
              </p>

              <p className="mt-6 text-xs uppercase tracking-[0.25em] text-[#A9D2C5]">Buy now at</p>
              <div className="mt-2.5 flex flex-wrap gap-2.5">
                {LOCATIONS.map((loc) => (
                  <Link
                    key={loc.slug}
                    href={checkout(loc.slug)}
                    data-track={`holiday-gc-hero-${loc.slug}`}
                    onClick={() => trackGiftCardIntent(`holiday_gc_hero_${loc.slug}`)}
                    className="rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#113D33] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6)] transition-transform hover:-translate-y-0.5 md:px-6 md:text-base"
                  >
                    {loc.short} <span aria-hidden="true">&rarr;</span>
                  </Link>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-white/70 md:text-xs">
                The bonus is used at the location you buy from.{" "}
                <a href="#bonus-terms" className="underline underline-offset-2">
                  Bonus terms
                </a>
              </p>
            </div>

            {/* The place itself, with the gift card and the bonus laid over it. On a phone this comes
                first, so a stranger sees what Sway is before the offer. */}
            <div className="relative order-first mx-auto w-full max-w-lg pb-14 md:order-none md:pb-16" aria-label="Inside Sway, with a gift card and the free bonus treatment">
              <div className="grid h-[250px] grid-cols-3 grid-rows-2 gap-2 md:h-[430px] md:gap-2.5">
                <motion.div className="relative col-span-2 row-span-2 overflow-hidden rounded-2xl" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }}>
                  <Image src="/assets/homepage-massage.jpg" alt="The treatment hallway at Sway Larimer, with a massage table ready behind a curtain" fill priority sizes="(min-width: 768px) 340px, 62vw" className="object-cover" />
                </motion.div>
                <motion.div className="relative overflow-hidden rounded-2xl" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1, duration: 0.6 }}>
                  <Image src="/assets/remedy-room.jpg" alt="Red light therapy glowing in the Remedy Room at Sway Larimer" fill priority sizes="(min-width: 768px) 170px, 31vw" className="object-cover" />
                </motion.div>
                <motion.div className="relative overflow-hidden rounded-2xl" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.2, duration: 0.6 }}>
                  <Image src="/assets/rino-card.jpg" alt="The cold plunge pool at Sway RiNo" fill priority sizes="(min-width: 768px) 170px, 31vw" className="object-cover" />
                </motion.div>
              </div>

              {/* one real gift card design, tilted on the corner */}
              <div className="absolute bottom-3 left-[-2%] z-20 w-[27%] -rotate-[8deg] md:bottom-4 md:w-[28%]">
                <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.5 }}>
                  <Image src={CARDS[1].src} alt={CARDS[1].alt} width={480} height={480} sizes="(min-width: 768px) 150px, 27vw" priority className="h-auto w-full rounded-xl shadow-[0_22px_45px_-18px_rgba(0,0,0,0.8)] ring-[3px] ring-white" />
                </motion.div>
              </div>

              {/* the bonus, as a ticket with a tear line */}
              <div className="absolute bottom-0 right-[-2%] z-20 w-[70%] rotate-[2deg] md:w-[68%]">
                <motion.div className="relative" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55, duration: 0.5 }}>
                  <span aria-hidden="true" className="absolute -left-4 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-[#E2C58F] text-lg font-semibold text-[#113D33] shadow-lg">
                    +
                  </span>
                  <div className="relative flex overflow-hidden rounded-2xl bg-[#F7F4E9] text-[#113D33] shadow-[0_22px_45px_-18px_rgba(0,0,0,0.8)]">
                    <div className="flex-1 py-3 pl-6 pr-3 md:py-3.5 md:pl-7">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.25em] text-[#4A776D] md:text-[10px]">Holiday bonus</p>
                      <p className="mt-0.5 text-sm font-semibold leading-tight md:text-base">FREE 30-minute express facial or massage</p>
                      <p className="mt-1 text-[10px] text-[#113D33]/70 md:text-[11px]">Good {HOLIDAY_BONUS.windowLabel}</p>
                    </div>
                    <div className="flex w-[24%] flex-col items-center justify-center border-l-2 border-dashed border-[#113D33]/25 px-1 text-center">
                      <span className="font-mono text-[9px] tracking-widest text-[#113D33]/55">CODE</span>
                      <span className="font-mono text-xs font-semibold tracking-widest">&bull;&bull;&bull;&bull;</span>
                      <span className="font-mono text-xs font-semibold tracking-widest">&bull;&bull;&bull;&bull;</span>
                    </div>
                  </div>
                </motion.div>
              </div>
            </div>
          </div>
        </section>

        {/* ── WHAT THEY CAN BOOK: the real thing, in photos ── */}
        <section className="mt-10 md:mt-14">
          <p className="text-center text-xs uppercase tracking-[0.3em] text-[#4A776D]">One card, every experience</p>
          <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-4xl">What they get to book</h2>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 md:grid-rows-2 md:gap-4">
            {BOOKABLE.map((b) => (
              <Link
                key={b.title}
                href={b.href}
                data-track={`holiday-gc-tile-${b.title.toLowerCase().replace(/[^a-z]+/g, "-")}`}
                className={`group relative block overflow-hidden rounded-2xl md:aspect-auto md:min-h-[230px] ${b.span} ${b.title === "Massage" ? "col-span-2 aspect-[16/10] md:col-span-1" : "aspect-[4/5]"}`}
              >
                <Image src={b.img} alt={b.alt} width={b.w} height={b.h} sizes="(min-width: 768px) 380px, 50vw" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <p className="text-base font-semibold leading-tight md:text-xl">{b.title}</p>
                  <p className="mt-0.5 text-xs text-white/85 md:text-sm">{b.line}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* ── THE $200 LINE: pick an amount, see what it covers and whether the bonus unlocks ── */}
        <section className="mt-14 md:mt-20">
          <p className="text-center text-xs uppercase tracking-[0.3em] text-[#4A776D]">How much to give</p>
          <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-4xl">Tap an amount</h2>

          <div className="mx-auto mt-6 max-w-3xl rounded-3xl bg-white p-5 shadow-[0_18px_45px_-22px_rgba(17,61,51,0.28)] md:p-8">
            <div className="grid grid-cols-5 gap-2" role="group" aria-label="Gift card amount">
              {AMOUNTS.map((a) => {
                const on = a.value === amount;
                return (
                  <button
                    key={a.value}
                    type="button"
                    aria-pressed={on}
                    data-track={`holiday-gc-amount-${a.value}`}
                    onClick={() => {
                      setAmount(a.value);
                      trackStep("gift", "holiday-amount", a.value);
                    }}
                    className={`rounded-xl border py-3 text-sm font-semibold tabular-nums transition-all md:text-lg ${
                      on ? "border-[#113D33] bg-[#113D33] text-white shadow-lg" : "border-[#113D33]/15 bg-white text-[#113D33] hover:border-[#113D33]/50"
                    }`}
                  >
                    ${a.value}
                  </button>
                );
              })}
            </div>

            {/* the meter, with the bonus line at $200 */}
            <div className="relative mt-8 h-3 rounded-full bg-[#EBE4D1]" aria-hidden="true">
              <motion.div className={`absolute inset-y-0 left-0 rounded-full ${unlocked ? "bg-[#113D33]" : "bg-[#9ABFB3]"}`} animate={{ width: `${Math.max(pct, 4)}%` }} transition={{ type: "spring", stiffness: 140, damping: 20 }} />
              <div className="absolute -top-2 bottom-[-8px] left-1/2 w-0.5 bg-[#B08D57]" />
              <span className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#E2C58F] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#113D33]">
                $200: bonus unlocks
              </span>
            </div>

            <div className="mt-7 grid gap-3 md:grid-cols-2" aria-live="polite">
              <div className="rounded-2xl bg-[#F7F4E9] px-5 py-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#4A776D]">${picked.value} covers</p>
                <p className="mt-1 text-lg font-semibold leading-snug">{picked.covers}</p>
                <p className="mt-1 text-sm text-[#113D33]/75">{picked.detail}</p>
              </div>
              <div className={`rounded-2xl px-5 py-4 transition-colors ${unlocked ? "bg-[#113D33] text-white" : "bg-[#EBE4D1] text-[#113D33]"}`}>
                <p className={`text-[10px] font-semibold uppercase tracking-[0.25em] ${unlocked ? "text-[#E2C58F]" : "text-[#4A776D]"}`}>{unlocked ? "Bonus unlocked" : "Holiday bonus"}</p>
                <p className="mt-1 text-lg font-semibold leading-snug">{unlocked ? "+ a FREE 30-minute express facial or massage" : `$${HOLIDAY_BONUS.minValue - picked.value} more adds a free 30-minute treatment`}</p>
                <p className={`mt-1 text-sm ${unlocked ? "text-white/80" : "text-[#113D33]/75"}`}>{unlocked ? "Keep it, or send it with the gift." : "For gift cards of $200 or more."}</p>
              </div>
            </div>

            <div className="mt-5 text-center">
              <a
                href="#choose-location"
                data-track="holiday-gc-amount-continue"
                onClick={() => trackGiftCardIntent(`holiday_gc_amount_${amount}`)}
                className="inline-block rounded-full bg-[#113D33] px-8 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0c2a23] md:text-base"
              >
                Give ${picked.value}
              </a>
              <p className="mt-2 text-[11px] text-[#113D33]/65">Any amount from $1 to $2,000. Drop-in prices at Larimer and RiNo.</p>
            </div>
          </div>
        </section>

        {/* ── THE TIMELINE: what happens after you buy ── */}
        <section className="mt-14 md:mt-20">
          <p className="text-center text-xs uppercase tracking-[0.3em] text-[#4A776D]">How it plays out</p>
          <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-4xl">Two minutes now, a spa day later</h2>
          <ol className="relative mx-auto mt-8 grid max-w-5xl gap-0 md:grid-cols-5">
            {/* the rail */}
            <span aria-hidden="true" className="absolute left-[15px] top-2 bottom-2 w-0.5 bg-[#113D33]/15 md:left-[10%] md:right-[10%] md:top-[15px] md:bottom-auto md:h-0.5 md:w-auto" />
            {TIMELINE.map((t, i) => (
              <li key={t.when} className="relative flex gap-4 pb-6 last:pb-0 md:flex-col md:items-center md:gap-3 md:pb-0 md:text-center">
                <span className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold ${t.bonus ? "bg-[#E2C58F] text-[#113D33] ring-4 ring-[#E2C58F]/30" : "bg-[#113D33] text-white"}`}>{i + 1}</span>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#4A776D]">{t.when}</p>
                  <p className="text-lg font-semibold leading-tight">{t.what}</p>
                  <p className="text-sm text-[#113D33]/70">{t.note}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* ── CHOOSE A LOCATION: the bonus is redeemed where the card is bought ── */}
        <section id="choose-location" className="mt-14 md:mt-20 scroll-mt-28">
          <p className="text-center text-xs uppercase tracking-[0.3em] text-[#4A776D]">Last step</p>
          <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-4xl">Choose where to buy</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-sm text-[#4A776D] md:text-base">
            Your gift card works at any Sway. The free bonus treatment is used at the location you buy from, January 1 to April 30, 2027.
          </p>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {LOCATIONS.map((loc) => (
              <Link
                key={loc.slug}
                href={checkout(loc.slug)}
                data-track={`holiday-gc-${loc.slug}`}
                onClick={() => trackGiftCardIntent(`holiday_gc_${loc.slug}`)}
                className="group flex overflow-hidden rounded-2xl bg-white shadow-[0_10px_30px_-18px_rgba(17,61,51,0.18)] transition-shadow duration-300 hover:shadow-[0_22px_45px_-18px_rgba(17,61,51,0.3)] md:block"
              >
                <div className="relative w-28 shrink-0 md:h-44 md:w-full">
                  <Image src={loc.img} alt={loc.alt} fill sizes="(min-width: 768px) 360px, 112px" className="object-cover transition-transform duration-700 group-hover:scale-105" />
                </div>
                <div className="flex-1 px-4 py-4 md:px-5 md:py-5 md:text-center">
                  <span className="block text-lg font-semibold">{loc.name}</span>
                  <span className="block text-sm text-[#4A776D]">{loc.where}</span>
                  <span className="mt-1 block text-xs text-[#113D33]/65">{loc.has}</span>
                  <span className="mt-3 inline-block rounded-full bg-[#113D33] px-6 py-2.5 text-sm font-semibold text-white transition-colors group-hover:bg-[#0c2a23]">
                    Buy a gift card <span aria-hidden="true">&rarr;</span>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* ── REVIEWS: one card, three voices ── */}
        <section className="mt-14 md:mt-20">
          <div className="rounded-3xl bg-[#EBE4D1] px-6 py-8 md:px-10 md:py-10">
            <p className="text-center text-xs uppercase tracking-[0.3em] text-[#4A776D]">What guests are saying</p>
            <div className="mt-6 grid gap-6 md:grid-cols-3 md:gap-8">
              {[
                ["I tried the Remedy Room and the Glow Getter facial. My skin felt incredibly smooth and firm. Ended up getting a membership!", "Whitney Gustafson"],
                ["Took my son's girlfriend to Sway for her first facial. She LOVED it. Highly recommend the Remedy Room too!", "Laura Rolfe"],
                ["Best massage I’ve ever had. The Remedy Room made the experience next-level. Left feeling mentally and physically rejuvenated.", "Erin Schmidt"],
              ].map(([quote, who]) => (
                <figure key={who}>
                  <p aria-hidden="true" className="text-[#B08D57]">★★★★★</p>
                  <blockquote className="mt-2 text-sm leading-relaxed md:text-base">“{quote}”</blockquote>
                  <figcaption className="mt-2 text-xs text-[#4A776D]">{who}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* ── FAQ ── */}
        <section className="mt-14 md:mt-20 max-w-3xl mx-auto">
          <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-center mb-6">FAQ</h2>

          <div className="space-y-3 text-sm md:text-base text-[#4A776D]">
            {[
              [
                "How do I get the holiday bonus?",
                "Buy a single gift card of $200 or more on this site from November 26 through December 25, 2026. The free 30-minute express facial or massage comes by email with its own bonus code. At checkout you choose whether it goes with the gift or to you.",
              ],
              [
                "Where and when can the bonus be used?",
                "Only at the Sway location that sold the gift card, from January 1 through April 30, 2027. You choose facial or massage when you book. Gift cards themselves never expire and work at any Sway or Spavia spa.",
              ],
              ["Can the gift card be emailed?", "Yes. Gift cards are emailed right after purchase, or on a date you pick. A gift card is ready to use 24 hours after purchase."],
              ["Can it be used for the Aescape Robot Massage?", "Yes. Gift cards are valid for all Sway services including the Aescape robot massage."],
              ["Are gift cards refundable?", "Gift card purchases are non-refundable. The holiday bonus has no cash value."],
              [
                "What if the gift card or bonus email didn't arrive?",
                "Check spam or promotions first. Your receipt email has a private link to view, download or print the gift card. If anything still looks wrong, email websitesupport@swaywellnessspa.com with the name and email used for the purchase, and the website team will look it up and resend it.",
              ],
            ].map(([q, a], i) => (
              <details key={q} className="group rounded-xl bg-white px-4 py-3 shadow-[0_10px_30px_-18px_rgba(17,61,51,0.18)]">
                <summary data-track={`holiday-gc-faq-${i + 1}`} className="cursor-pointer list-none flex justify-between items-center gap-3">
                  <span className="font-semibold text-[#113D33]">{q}</span>
                  <span className="text-xs text-[#4A776D] group-open:rotate-180 transition-transform">▾</span>
                </summary>
                <p className="mt-2">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ── TERMS ── */}
        <section id="bonus-terms" className="mt-14 max-w-3xl mx-auto text-center text-[11px] md:text-xs text-[#4A776D] leading-relaxed scroll-mt-40">
          <p className="font-medium text-[#113D33] mb-2">Bonus Terms & Conditions</p>
          <p>
            One complimentary 30-minute express facial or massage comes with each single gift card of $200 or more purchased on swaywellnessspa.com from November 26 through
            December 25, 2026, at Sway Larimer, Sway RiNo and Sway Central Park. The bonus is redeemable only at the location that sold the gift card. The gift card itself can
            be used at any Sway or Spavia spa in the United States. The bonus can be used from January 1, 2027 and must be used by April 30, 2027. The guest chooses facial or
            massage when booking; an appointment is required and is subject to availability. The bonus has no cash value, cannot be added to a gift card balance, and is void
            if the gift card purchase is cancelled. Two cards under $200 do not combine to qualify. The bonus treatment can&apos;t be combined with other offers, including
            first-visit offers. Gift card purchases are non-refundable.
          </p>
        </section>

        {/* ── BOTTOM CTA ── */}
        <section className="mt-14 md:mt-20">
          <div className="rounded-3xl bg-[#113D33] px-6 py-10 text-center text-white">
            <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">Done with holiday shopping in two minutes</h2>
            <p className="mt-2 text-sm text-white/85 md:text-base">Stress-free for you. Stress-free for them.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              {LOCATIONS.map((loc) => (
                <Link
                  key={loc.slug}
                  href={checkout(loc.slug)}
                  data-track={`holiday-gc-bottom-${loc.slug}`}
                  onClick={() => trackGiftCardIntent(`holiday_gc_bottom_${loc.slug}`)}
                  className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#113D33] transition-transform hover:-translate-y-0.5 md:text-base"
                >
                  {loc.short} <span aria-hidden="true">&rarr;</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* ── MOBILE: the buy button stays in reach ── */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#113D33]/95 px-4 py-3 backdrop-blur md:hidden" style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
        <a
          href="#choose-location"
          data-track="holiday-gc-sticky"
          onClick={() => trackGiftCardIntent("holiday_gc_sticky")}
          className="flex items-center justify-between gap-3 rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#113D33]"
        >
          <span>Buy a gift card</span>
          <span className="text-xs font-medium text-[#4A776D]">{left ? `Bonus ends in ${left.d}d ${left.h}h` : "$200+ gets a free treatment"}</span>
        </a>
      </div>
    </div>
  );
}
