"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { VALENTINE_FAQS } from "./faqs";

/**
 * Valentine's Day 2027 (rewritten 12/7/2026; the 2025 post was five paragraphs of prose).
 * The content is three plans, so the page is three plans: pick who you are spending it with and
 * the afternoon is drawn as a timeline. Under it, February 2027 as a real calendar with the dates
 * that matter, then the gift card route. Brand palette only; the gift card art carries the color.
 *
 * Every price, hour and date here is a real one (Larimer drop-in prices and hours, Dec 2026; gift
 * card rules from lib/giftCards). Check them again before each February.
 *
 * Tracked (first-party clicks): plan tabs `blog-vday-tab-<plan>`, plan buttons `blog-vday-plan-<plan>`,
 * the short version `blog-vday-short-book` / `-gift`, gift section `blog-vday-gift`, questions `blog-vday-faq-<n>`, locations
 * `blog-vday-loc-<slug>`, bottom `blog-vday-bottom-book` / `-gift`.
 */

const ART = "/gift-cards/art/";
// Real designs from the gift card checkout, each 480px wide and shown smaller
const CARDS = [
  { src: `${ART}xoxo-thumbnail-a34ad464e571118a.jpg`, alt: "Sway gift card design in deep red with a lipstick kiss that reads XOXO", tilt: "-rotate-6 translate-x-6 translate-y-3" },
  { src: `${ART}with-love-thumbnail-520443b136e627f3.jpg`, alt: "Sway gift card design in forest green that reads For You, With Love", tilt: "z-10" },
  { src: `${ART}just-for-you-thumbnail-01c8e02a0793f0b3.jpg`, alt: "Sway gift card design with two friends in spa robes that reads Just for you", tilt: "rotate-6 -translate-x-6 translate-y-3" },
];

type Step = { time: string; title: string; text: React.ReactNode };
type Plan = {
  key: "partner" | "friends" | "solo";
  tab: string;
  day: string;
  headline: string;
  img: string;
  alt: string;
  w: number;
  h: number;
  steps: Step[];
  cost: string;
  costDetail: string;
  cta: string;
  href: string;
};

const link = "font-semibold underline underline-offset-4 hover:no-underline";

const PLANS: Plan[] = [
  {
    key: "partner",
    tab: "With a partner",
    day: "Sunday, February 14 · Sway Larimer",
    headline: "Two massages, then the Remedy Room together",
    img: "/assets/homepage-massage.jpg",
    alt: "The treatment hallway at Sway Larimer, with curtained private rooms under paper lanterns",
    w: 2400,
    h: 1600,
    steps: [
      { time: "12:45", title: "Arrive 15 minutes early", text: "Check in together and put the phones away." },
      {
        time: "1:00",
        title: "Two massages at the same time",
        text: (
          <>
            Each of you has your own massage therapist, in private rooms right next to each other. You do not have to pick the same{" "}
            <Link href="/massages/" className={link}>
              massage
            </Link>
            : one of you can have Salt Stone while the other has Deep Tissue.
          </>
        ),
      },
      {
        time: "2:15",
        title: "The Remedy Room, together",
        text: (
          <>
            This part you share. Forty minutes of traditional sauna, cold plunge, compression therapy and LED light in the{" "}
            <Link href="/remedy-tech/" className={link}>
              Remedy Room
            </Link>
            . Someone always has to go in the cold plunge first.
          </>
        ),
      },
      { time: "3:15", title: "Dinner on Larimer Square", text: "You are already there. Walk out the door and pick a table." },
    ],
    cost: "From $376 for two",
    costDetail: "Two 50-minute Essential massages ($139 each) and two Remedy Room visits ($49 each), at drop-in prices. Premier massages like Salt Stone and Deep Tissue are $169.",
    cta: "Book for two at Sway Larimer",
    href: "/locations/denver-larimer/book/",
  },
  {
    key: "friends",
    tab: "With friends",
    day: "Saturday, February 13 · Galentine's Day",
    headline: "Sauna and cold plunge first, treatments after",
    img: "/assets/remedy-room3.jpg",
    alt: "The Remedy Room at Sway Larimer, with one guest in the cold plunge and another resting nearby",
    w: 1920,
    h: 1280,
    steps: [
      { time: "9:45", title: "Meet at the door", text: "Sway Larimer opens at 9 on Saturdays. Coffee first if you need it." },
      {
        time: "10:00",
        title: "The Remedy Room, together",
        text: (
          <>
            Forty minutes of sauna, cold plunge, compression therapy and LED light, in the same room at the same time. Up to three of you can book together online. For
            four or more, start with{" "}
            <Link href="/group-events/" className={link}>
              group events
            </Link>
            .
          </>
        ),
      },
      {
        time: "11:00",
        title: "Split up, same start time",
        text: (
          <>
            A{" "}
            <Link href="/facials/" className={link}>
              facial
            </Link>{" "}
            for one, a massage for another, and{" "}
            <Link href="/aescape/" className={link}>
              Aescape robot massage
            </Link>{" "}
            for whoever is curious. Everyone finishes around the same time.
          </>
        ),
      },
      { time: "12:15", title: "Brunch", text: "Compare notes. Larimer Square is right outside." },
    ],
    cost: "From $188 each",
    costDetail: "A Remedy Room visit ($49) and a 50-minute Essential massage or facial ($139), at drop-in prices.",
    cta: "Book at Sway Larimer",
    href: "/locations/denver-larimer/book/",
  },
  {
    key: "solo",
    tab: "On your own",
    day: "Any day you like · Monday, February 15 is Presidents' Day",
    headline: "One treatment you would not book for anyone else",
    img: "/assets/facialExperiences.jpg",
    alt: "Close-up of a guest's skin with a dab of hydrating treatment, seen through green leaves",
    w: 2400,
    h: 1593,
    steps: [
      { time: "0:00", title: "Arrive 15 minutes early", text: "Nobody to coordinate with. Settle in." },
      {
        time: "0:15",
        title: "Pick one treatment",
        text: (
          <>
            For dry winter skin, the Glow Getter Hydration Facial. For your shoulders, a Signature Massage, which is light to medium pressure. If you want deep
            pressure, book Deep Tissue. If you would rather not talk to anyone at all, Aescape robot massage runs 15, 30, 45 or 60 minutes.
          </>
        ),
      },
      { time: "1:15", title: "Add the Remedy Room", text: "Forty minutes of sauna, cold plunge, compression therapy and LED light." },
      {
        time: "2:00",
        title: "Make it a habit",
        text: (
          <>
            If this is the best hour of your month, a{" "}
            <Link href="/membership/" className={link}>
              membership
            </Link>{" "}
            puts one on the calendar every month.
          </>
        ),
      },
    ],
    cost: "From $188",
    costDetail: "A 50-minute Essential massage or facial ($139) and a Remedy Room visit ($49), at drop-in prices. Glow Getter is a Premier facial at $169.",
    cta: "Book at Sway Larimer",
    href: "/locations/denver-larimer/book/",
  },
];

// February 2027 starts on a Monday. Sunday-first grid: one blank, then 1 to 28.
const CAL_NOTES: Record<number, { label: string; tone: string }> = {
  12: { label: "Open until 8", tone: "bg-[#C9DDD2] text-[#113D33]" },
  13: { label: "Galentine's", tone: "bg-[#4A776D] text-white" },
  14: { label: "Valentine's", tone: "bg-[#113D33] text-white" },
  15: { label: "Presidents' Day", tone: "bg-[#C9DDD2] text-[#113D33]" },
};

const DATES = [
  { date: "Jan 16", title: "Gift card scheduling opens", text: "Delivery dates open 29 days ahead. From January 16 you can set a gift card to arrive at 9 a.m. on Valentine's morning." },
  { date: "Fri, Feb 12", title: "The easy night", text: "Sway Larimer is open 10 a.m. to 8 p.m. An after-work visit, then dinner." },
  { date: "Sat, Feb 13", title: "Galentine's Day", text: "Open 9 a.m. to 6 p.m. Also the last day to buy a gift card they can book with on the 14th." },
  { date: "Sun, Feb 14", title: "Valentine's Day", text: "Open 11 a.m. to 6 p.m. A shorter day, so the afternoon times go first." },
  { date: "Mon, Feb 15", title: "Presidents' Day", text: "Open 10 a.m. to 8 p.m. If the weekend is full, celebrate a day late." },
];

const LOCATIONS = [
  { slug: "denver-larimer", name: "Sway Larimer", place: "Larimer Square, Denver", what: "Massage, facials, Aescape robot massage, and the Remedy Room with a traditional sauna and cold plunge.", href: "/locations/denver-larimer/book/" },
  { slug: "denver-rino", name: "Sway RiNo", place: "RiNo Art District, Denver", what: "The Remedy Lounge with infrared saunas and a large cold plunge, plus massage and facials.", href: "/locations/denver-rino/book/" },
  { slug: "denver-central-park", name: "Sway Central Park", place: "Aurora", what: "The Remedy Lounge with infrared sauna, cold plunge and hot soak.", href: "/locations/denver-central-park/book/" },
];

const RELATED = [
  { href: "/blog/best-date-night-ideas-denver/", title: "Best Date Night Ideas in Denver", note: "Dinner is covered. Here is the rest of the night." },
  { href: "/blog/how-sway-gift-cards-work/", title: "How Sway Gift Cards Work", note: "Amounts, designs, delivery dates and where they work." },
  { href: "/couples-spa/", title: "Couples Spa Day at Sway Larimer", note: "The full menu for two, with prices." },
  { href: "/blog/bachelorette-spa-day/", title: "Bachelorette Spa Packages in Denver", note: "For when the group is bigger than three." },
];

export default function ValentinesDayWellnessBlogLayout() {
  const [open, setOpen] = useState<Plan["key"]>("partner");

  return (
    <div className="bg-[#F7F4E9] font-vance text-[#113D33]">
      {/* Banner */}
      <div className="sway-article-banner flex w-full flex-col items-center justify-center gap-4 bg-[#113D33] px-4 pb-20 pt-32 text-white">
        <h1 className="max-w-4xl text-center text-3xl font-bold md:text-5xl">Valentine&apos;s Day at Sway</h1>
        <p className="max-w-2xl text-center text-white/70">Sunday, February 14, 2027 · three ways to spend it in Denver</p>
      </div>

      <div className="sway-article-body mx-auto max-w-4xl space-y-12 px-6 py-16 text-[17px] leading-relaxed">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Link href="/blog" className="font-semibold text-[#113D33] hover:underline">
            &larr; Back to Blog
          </Link>
          <span className="rounded-full bg-[#113D33] px-3 py-1 text-xs font-semibold tracking-wide text-white">Holiday</span>
          <span className="text-[#113D33]/70">Updated December 2026 · By Sway Wellness Team</span>
        </div>

        {/* Three real gift card designs, fanned like cards in a hand */}
        <div className="flex justify-center pt-2" aria-label="Three Sway gift card designs for Valentine's Day">
          {CARDS.map((c) => (
            <Image
              key={c.src}
              src={c.src}
              alt={c.alt}
              width={480}
              height={480}
              sizes="(min-width: 768px) 220px, 30vw"
              className={`relative w-[30vw] max-w-[220px] rounded-2xl shadow-[0_18px_40px_-18px_rgba(17,61,51,0.6)] ring-4 ring-white ${c.tilt}`}
              priority
            />
          ))}
        </div>

        <p>
          Valentine&apos;s Day lands on a Sunday in 2027, which makes it a whole weekend. Here is how to spend it at Sway with a partner, with friends, or on your own,
          with real times and real prices, plus what to do if you would rather hand over a gift card.
        </p>

        {/* The Short Version */}
        <div className="space-y-4 rounded-xl bg-[#113D33] p-8 text-white">
          <p className="text-xl font-bold">The Short Version</p>
          <ul className="space-y-3 text-[15px]">
            {[
              ["With a partner:", "two massages at the same time in private rooms right next to each other, then the Remedy Room together. From $376 for two."],
              ["With friends:", "Galentine's Day is Saturday, February 13. Sauna and cold plunge together, then a treatment each. From $188 each."],
              ["On your own:", "one facial or massage and 40 minutes in the Remedy Room. From $188."],
              ["Hours that weekend:", "Sway Larimer is open until 8 on Friday, 9 to 6 on Saturday, and 11 to 6 on Valentine's Day."],
              ["Left it late?", "A gift card is emailed in minutes, or at 9 a.m. on the 14th if you schedule it."],
            ].map(([lead, rest]) => (
              <li key={lead} className="flex gap-3">
                <span className="pt-0.5 text-[#9CB7A9]">&#9679;</span>
                <span>
                  <strong>{lead}</strong> {rest}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link href="/book/" data-track="blog-vday-short-book" className="inline-block rounded-full bg-[#F7F4E9] px-6 py-3 text-sm font-bold text-[#113D33] transition hover:bg-white">
              Book a visit &rarr;
            </Link>
            <Link href="/gift-cards/" data-track="blog-vday-short-gift" className="inline-block rounded-full border border-white/50 px-6 py-3 text-sm font-bold text-white transition hover:bg-white/10">
              Give a gift card
            </Link>
          </div>
        </div>

        {/* ============== The three plans: pick one, the afternoon is drawn as a timeline ============== */}
        <section className="space-y-6">
          <h2 id="plans" className="scroll-mt-24 text-2xl font-bold">
            Who Are You Spending It With?
          </h2>
          <div role="tablist" aria-label="Choose a Valentine's plan" className="grid grid-cols-3 gap-1 rounded-full bg-[#EBE4D1] p-1">
            {PLANS.map((p) => (
              <button
                key={p.key}
                type="button"
                role="tab"
                id={`vday-tab-${p.key}`}
                aria-selected={open === p.key}
                aria-controls={`vday-panel-${p.key}`}
                data-track={`blog-vday-tab-${p.key}`}
                onClick={() => setOpen(p.key)}
                className={`min-h-11 rounded-full px-2 text-sm font-bold transition-colors duration-300 sm:text-base ${
                  open === p.key ? "bg-[#113D33] text-white" : "text-[#113D33] hover:bg-white/60"
                }`}
              >
                {p.tab}
              </button>
            ))}
          </div>

          {PLANS.map((p) => (
            <div
              key={p.key}
              role="tabpanel"
              id={`vday-panel-${p.key}`}
              aria-labelledby={`vday-tab-${p.key}`}
              hidden={open !== p.key}
              className="overflow-hidden rounded-2xl bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)]"
            >
              <div className="grid md:grid-cols-5">
                <div className="relative h-52 md:col-span-2 md:h-auto">
                  <Image src={p.img} alt={p.alt} width={p.w} height={p.h} sizes="(min-width: 768px) 360px, 100vw" className="h-full w-full object-cover" />
                </div>
                <div className="space-y-6 p-6 md:col-span-3 md:p-8">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#4A776D]">{p.day}</p>
                    <h3 className="mt-2 text-xl font-bold leading-snug">{p.headline}</h3>
                  </div>
                  <ol className="relative">
                    {p.steps.map((s, i) => (
                      <li key={s.title} className="relative flex gap-4 pb-6 last:pb-0">
                        {/* the rail */}
                        {i < p.steps.length - 1 && <span aria-hidden="true" className="absolute left-[27px] top-9 h-[calc(100%-2.25rem)] border-l-2 border-dotted border-[#4A776D]/50" />}
                        <span className="flex h-8 w-14 shrink-0 items-center justify-center rounded-full bg-[#113D33] text-xs font-bold tabular-nums text-white">{s.time}</span>
                        <span>
                          <span className="block font-bold leading-snug">{s.title}</span>
                          <span className="mt-1 block text-[15px] text-[#113D33]/80">{s.text}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                  <div className="rounded-xl bg-[#F7F4E9] p-4">
                    <p className="text-lg font-bold">{p.cost}</p>
                    <p className="mt-1 text-sm text-[#113D33]/80">{p.costDetail}</p>
                  </div>
                  <Link href={p.href} data-track={`blog-vday-plan-${p.key}`} className="inline-block rounded-full bg-[#113D33] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#0c2a23]">
                    {p.cta} &rarr;
                  </Link>
                </div>
              </div>
            </div>
          ))}
          <p className="text-[15px] text-[#113D33]/80">
            The times are a sample afternoon. Treatments and the Remedy Room are booked separately, so pick the massage or facial time first and add the Remedy Room after
            it.
          </p>
        </section>

        {/* ============== February 2027, as the calendar it is ============== */}
        <section className="space-y-6">
          <h2 id="dates" className="scroll-mt-24 text-2xl font-bold">
            The Dates to Know
          </h2>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl bg-white p-5 shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)]" role="img" aria-label="Calendar of February 2027. Friday the 12th: open until 8. Saturday the 13th: Galentine's Day. Sunday the 14th: Valentine's Day. Monday the 15th: Presidents' Day.">
              <p className="text-center font-bold">February 2027</p>
              <div aria-hidden="true" className="mt-3 grid grid-cols-7 gap-1 text-center text-xs">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <span key={i} className="pb-1 font-semibold text-[#4A776D]">
                    {d}
                  </span>
                ))}
                <span />
                {Array.from({ length: 28 }, (_, i) => i + 1).map((n) => {
                  const note = CAL_NOTES[n];
                  return (
                    <span key={n} className={`flex aspect-square flex-col items-center justify-center rounded-lg text-sm tabular-nums ${note ? `${note.tone} font-bold` : "text-[#113D33]/60"}`}>
                      {n}
                    </span>
                  );
                })}
              </div>
              <div aria-hidden="true" className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-[#113D33]/80">
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-[#4A776D]" /> Galentine&apos;s
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-[#113D33]" /> Valentine&apos;s
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-[#C9DDD2]" /> Good alternatives
                </span>
              </div>
            </div>
            <ol className="divide-y divide-[#113D33]/10">
              {DATES.map((d) => (
                <li key={d.date} className="flex gap-4 py-3 first:pt-0 last:pb-0">
                  <span className="w-24 shrink-0 text-sm font-bold text-[#4A776D]">{d.date}</span>
                  <span>
                    <span className="block font-bold leading-snug">{d.title}</span>
                    <span className="block text-[15px] text-[#113D33]/80">{d.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ============== The gift card route ============== */}
        <section className="space-y-6">
          <h2 id="gift-cards" className="scroll-mt-24 text-2xl font-bold">
            Giving It Instead
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { amount: "$150", covers: "A 50-minute massage or facial", detail: "Essential treatments are $139.", tone: "bg-[#C9DDD2] text-[#113D33]" },
              { amount: "$200", covers: "A massage or facial plus the Remedy Room", detail: "$139 and $49, with change.", tone: "bg-[#4A776D] text-white" },
              { amount: "$400", covers: "The whole date for two", detail: "Two massages and two Remedy Room visits: $376.", tone: "bg-[#113D33] text-white" },
            ].map((a) => (
              <div key={a.amount} className={`flex flex-col rounded-2xl p-5 ${a.tone}`}>
                <span className="text-3xl font-bold tracking-tight">{a.amount}</span>
                <span className="mt-3 font-semibold leading-snug">{a.covers}</span>
                <span className="mt-1 text-sm opacity-80">{a.detail}</span>
              </div>
            ))}
          </div>
          <p>
            Pick any amount, choose a design (With Love and XOXO are both in the checkout), and add a message. It is emailed within minutes, or at 9 a.m. Mountain time on
            the day you choose. It never expires, and it works at every Sway and at Spavia Day Spa locations across the United States.
          </p>
          <p className="rounded-xl border border-[#113D33]/15 bg-white p-5 text-[15px]">
            <strong>One thing to plan around:</strong> a gift card can be used 24 hours after it is purchased, while the payment is verified. If they will want to book
            with it on Valentine&apos;s Day, buy it by Saturday the 13th.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href="/gift-cards/" data-track="blog-vday-gift" className="inline-block rounded-full bg-[#113D33] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#0c2a23]">
              Give a gift card &rarr;
            </Link>
            <Link href="/blog/how-sway-gift-cards-work/" className={`text-[15px] ${link}`}>
              How Sway gift cards work
            </Link>
          </div>
        </section>

        {/* ============== Where: one card, divided rows ============== */}
        <section className="space-y-6">
          <h2 id="where" className="scroll-mt-24 text-2xl font-bold">
            Where to Go
          </h2>
          <div className="divide-y divide-[#113D33]/10 overflow-hidden rounded-2xl bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)]">
            {LOCATIONS.map((l) => (
              <Link key={l.slug} href={l.href} data-track={`blog-vday-loc-${l.slug}`} className="group flex flex-col gap-1 px-5 py-4 transition hover:bg-[#F7F4E9] sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                <span className="shrink-0">
                  <span className="font-bold">{l.name}</span> <span className="text-sm text-[#113D33]/70">· {l.place}</span>
                </span>
                <span className="text-[15px] text-[#113D33]/80 sm:text-right">
                  {l.what} <span className="whitespace-nowrap font-semibold underline underline-offset-4 group-hover:no-underline">Book here</span>
                </span>
              </Link>
            ))}
          </div>
          <p className="text-[15px] text-[#113D33]/80">
            The plans above use Sway Larimer at 1428 Larimer St., where massage, facials, Aescape and the Remedy Room are all under one roof. Arrive 15 minutes early.
          </p>
        </section>

        {/* ============== Questions (the same list as the FAQ schema) ============== */}
        <section className="space-y-6">
          <h2 id="questions" className="scroll-mt-24 text-2xl font-bold">
            Questions
          </h2>
          <div className="divide-y divide-[#113D33]/10 overflow-hidden rounded-2xl bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)]">
            {VALENTINE_FAQS.map((f, i) => (
              <details key={f.q} className="group px-5 py-4">
                <summary data-track={`blog-vday-faq-${i + 1}`} className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden="true" className="text-xl text-[#4A776D] transition-transform duration-300 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-[15px] text-[#113D33]/80">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ============== Keep reading: one card, divided rows ============== */}
        <section className="space-y-6">
          <h2 className="text-2xl font-bold">Keep Reading</h2>
          <div className="divide-y divide-[#113D33]/10 overflow-hidden rounded-2xl bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)]">
            {RELATED.map((r) => (
              <Link key={r.href} href={r.href} className="group flex flex-col gap-1 px-5 py-4 transition hover:bg-[#F7F4E9] sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                <span className="font-bold group-hover:underline">{r.title}</span>
                <span className="text-[15px] text-[#113D33]/80 sm:text-right">{r.note}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Closing CTA */}
      <div className="mx-auto max-w-4xl px-6 pb-20">
        <div className="rounded-2xl bg-[#113D33] px-6 py-10 text-center text-white">
          <h2 className="text-2xl font-bold md:text-3xl">Valentine&apos;s Day is Sunday, February 14.</h2>
          <p className="mx-auto mt-3 max-w-xl text-white/80">Book the time you want before someone else does, or send a gift card and let them choose.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/book/" data-track="blog-vday-bottom-book" className="inline-block rounded-full bg-[#F7F4E9] px-8 py-3.5 font-bold text-[#113D33] transition hover:bg-white">
              Book a visit &rarr;
            </Link>
            <Link href="/gift-cards/" data-track="blog-vday-bottom-gift" className="inline-block rounded-full border border-white/50 px-8 py-3.5 font-bold text-white transition hover:bg-white/10">
              Give a gift card
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
