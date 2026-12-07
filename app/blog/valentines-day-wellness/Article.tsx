"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { VALENTINE_FAQS } from "./faqs";

/**
 * Valentine's Day 2027. Second design, 12/7/2026 (John on the first: "this looks horrible... you just
 * copied the fan of three images. have a very elongated image and section there. make sure its
 * optimized for mobile").
 *
 * Built phone first, one column:
 *  Feb 14, 2027 is also Super Bowl Sunday (LXI, SoFi Stadium): the Sunday plan starts at noon and ends before the game.
 *  1. A full photo opening (the lantern hallway at Larimer) with the date and a live day count.
 *  2. "Plan yours": three taps (who, what, Remedy Room or not) write the afternoon as a timeline with
 *     the real clock times, how long it takes and what it costs at Larimer drop-in prices.
 *  3. The four days of the weekend as large dates with that day's hours.
 *  4. The gift card route as a preview you can change (design, amount).
 * Brand palette only. No photo is shown wider than its file, and none in a tall column.
 *
 * Every price, hour and date is real (Larimer, December 2026; gift rules from lib/giftCards). Check
 * them before each February.
 *
 * Tracked (first-party clicks): builder taps `blog-vday-who-<who>`, `blog-vday-treat-<treat>`,
 * `blog-vday-remedy-<yes|no>`; the plan's buttons `blog-vday-book-<who>-<treat>` and
 * `blog-vday-book-remedy`; top `blog-vday-hero-plan` / `-gift`; gift preview `blog-vday-design-<name>`,
 * `blog-vday-amount-<n>`, `blog-vday-gift`; `blog-vday-loc-<slug>`; `blog-vday-faq-<n>`;
 * bottom `blog-vday-bottom-book` / `-gift`.
 */

const FOREST = "#113D33";
const card = "rounded-[4px] bg-white shadow-[0_10px_30px_-18px_rgba(17,61,51,0.25)]";
const link = "font-semibold underline underline-offset-4 hover:no-underline";

type Who = "partner" | "friends" | "solo";
type Treat = "massage" | "facial" | "aescape";

const WHO: Record<Who, { label: string; n: number; forN: string; day: string; start: number; img: string; alt: string; pos: string }> = {
  partner: {
    label: "A partner",
    n: 2,
    forN: "for two",
    day: "Sunday, February 14",
    start: 12 * 60,
    img: "/assets/founding-massage-lamp.jpg",
    alt: "A massage therapist working on a guest's back by lamplight",
    pos: "object-center",
  },
  friends: {
    label: "Friends",
    n: 3,
    forN: "for three",
    day: "Saturday, February 13 · Galentine's Day",
    start: 10 * 60,
    img: "/assets/blog6.jpg",
    alt: "Two friends in white spa robes, smiling",
    pos: "object-top",
  },
  solo: {
    label: "Just me",
    n: 1,
    forN: "for one",
    day: "Monday, February 15 · Presidents' Day",
    start: 11 * 60,
    img: "/assets/facialExperiences.jpg",
    alt: "Close-up of a guest's skin with a dab of hydrating treatment",
    pos: "object-center",
  },
};

const TREAT: Record<Treat, { label: string; price: number; mins: number; item: string; href: string }> = {
  massage: { label: "Massage", price: 139, mins: 50, item: "50-minute Essential massage", href: "/locations/denver-larimer/book/" },
  facial: { label: "Facial", price: 139, mins: 50, item: "50-minute Essential facial", href: "/locations/denver-larimer/book/" },
  aescape: { label: "Aescape robot massage", price: 69, mins: 30, item: "30-minute Aescape session", href: "/locations/denver-larimer/book-aescape/" },
};
const REMEDY = { price: 49, mins: 40 };

const clock = (m: number) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")}`;
const up15 = (m: number) => Math.ceil(m / 15) * 15;
const span = (m: number) => {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${h ? `${h} hr` : ""}${h && r ? " " : ""}${r ? `${r} min` : ""}`;
};

/** What the three taps add up to: the steps with clock times, the time it takes, the price. */
function buildPlan(who: Who, treat: Treat, remedy: boolean) {
  const w = WHO[who];
  const t = TREAT[treat];
  const count = who === "partner" ? "Two" : who === "friends" ? "Three" : "One";

  const treatStep: Record<Treat, Record<Who, [string, string]>> = {
    massage: {
      partner: ["Two massages at the same time", "Each of you has your own massage therapist, in private rooms right next to each other. You do not have to pick the same massage."],
      friends: ["A massage each, same start time", "Each of you has your own massage therapist and your own private room. Three at once depends on what is open, so book early."],
      solo: ["A Signature Massage", "Light to medium pressure. If you want deep pressure, book Deep Tissue instead, a Premier massage at $169."],
    },
    facial: {
      partner: ["A facial each", "With a licensed esthetician. If two at the same time are not open, book them back to back. Glow Getter Hydration, a Premier facial at $169, is the one for dry winter skin."],
      friends: ["A facial each", "With a licensed esthetician. Three at once is rare, so book them back to back, or mix in a massage and finish together."],
      solo: ["A facial", "With a licensed esthetician. Glow Getter Hydration, a Premier facial at $169, is the one for dry winter skin."],
    },
    aescape: {
      partner: ["Aescape robot massage", "A 30-minute full body session each. Book your times next to each other. Sessions also come in 15, 45 and 60 minutes."],
      friends: ["Aescape robot massage", "A 30-minute full body session each. Book your times next to each other. Sessions also come in 15, 45 and 60 minutes."],
      solo: ["Aescape robot massage", "A 30-minute full body session, and you do not have to talk to anyone. Sessions also come in 15, 45 and 60 minutes."],
    },
  };
  const endStep: Record<Who, [string, string]> = {
    partner: ["Dinner, or the game", "It is also Super Bowl Sunday. You are done hours before the late afternoon kickoff. If neither of you cares, Larimer Square is right outside."],
    friends: ["Brunch", "Compare notes. Larimer Square is right outside."],
    solo: ["The rest of the day is yours", "Monday the 15th is a holiday for a lot of people. Use it."],
  };

  const steps: { at: number; title: string; text: string }[] = [
    { at: w.start - 15, title: "Arrive 15 minutes early", text: who === "solo" ? "Nobody to coordinate with. Settle in." : "Check in together and put the phones away." },
    { at: w.start, title: treatStep[treat][who][0], text: treatStep[treat][who][1] },
  ];
  let end = w.start + up15(t.mins + 15);
  if (remedy) {
    steps.push({
      at: end,
      title: who === "solo" ? "The Remedy Room" : "The Remedy Room, together",
      text:
        who === "solo"
          ? "Forty minutes of traditional sauna, cold plunge, compression therapy and LED light."
          : `This part you share: 40 minutes of traditional sauna, cold plunge, compression therapy and LED light.${who === "friends" ? " Up to three can book the same time online." : ""}`,
    });
    end += up15(REMEDY.mins + 20);
  }
  steps.push({ at: end, title: endStep[who][0], text: endStep[who][1] });

  const treatWord = treat === "aescape" ? "Aescape" : treat === "massage" ? (who === "solo" ? "A massage" : `${count} massages`) : who === "solo" ? "A facial" : `${count} facials`;
  const headline = `${treat === "aescape" && who !== "solo" ? "Aescape for each of you" : treatWord}${remedy ? `, then the Remedy Room${who === "solo" ? "" : " together"}` : ""}`;
  const total = w.n * (t.price + (remedy ? REMEDY.price : 0));
  const sum = `${w.n} × $${t.price} ${t.item}${remedy ? `, ${w.n} × $${REMEDY.price} Remedy Room` : ""}`;
  return { w, t, steps, headline, total, sum, length: span(end - (w.start - 15)) };
}

// The weekend, as the four days it is. Hours are Sway Larimer's regular hours.
const DAYS = [
  { n: "12", dow: "Friday", name: "The easy night", hours: "10 a.m. to 8 p.m.", tone: "bg-white text-[#113D33]" },
  { n: "13", dow: "Saturday", name: "Galentine's Day", hours: "9 a.m. to 6 p.m.", tone: "bg-[#C9DDD2] text-[#113D33]" },
  { n: "14", dow: "Sunday", name: "Valentine's Day", hours: "11 a.m. to 6 p.m.", tone: "bg-[#113D33] text-white" },
  { n: "15", dow: "Monday", name: "Presidents' Day", hours: "10 a.m. to 8 p.m.", tone: "bg-white text-[#113D33]" },
];

const ART = "/gift-cards/art/";
// Real designs from the gift card checkout (480px files, shown at 280px or less)
const DESIGNS = [
  { key: "with-love", name: "With Love", src: `${ART}with-love-thumbnail-520443b136e627f3.jpg`, alt: "Sway gift card design in forest green that reads For You, With Love" },
  { key: "xoxo", name: "XOXO", src: `${ART}xoxo-thumbnail-a34ad464e571118a.jpg`, alt: "Sway gift card design in deep red with a lipstick kiss that reads XOXO" },
  { key: "just-for-you", name: "Just for you", src: `${ART}just-for-you-thumbnail-01c8e02a0793f0b3.jpg`, alt: "Sway gift card design with two friends in spa robes that reads Just for you" },
];
const AMOUNTS = [
  { amount: 150, covers: "A 50-minute massage or facial ($139)." },
  { amount: 200, covers: "A massage or facial and a Remedy Room visit ($188)." },
  { amount: 400, covers: "The whole date for two: two massages and two Remedy Room visits ($376)." },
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

/** Days until February 14, 2027 on Denver's calendar. Null until the browser has counted, and after the day. */
function useDaysAway() {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(new Date());
    const n = Math.round((Date.UTC(2027, 1, 14) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
    setDays(n >= 0 ? n : null);
  }, []);
  return days;
}

function Choice({ on, onClick, track, children }: { on: boolean; onClick: () => void; track: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      data-track={track}
      onClick={onClick}
      className={`min-h-12 rounded-[4px] border px-4 text-[15px] font-semibold leading-tight transition-colors duration-300 ${
        on ? "border-[#113D33] bg-[#113D33] text-white" : "border-[#113D33]/25 bg-white text-[#113D33] hover:border-[#113D33]"
      }`}
    >
      {children}
    </button>
  );
}

export default function ValentinesDayWellnessBlogLayout() {
  const days = useDaysAway();
  const [who, setWho] = useState<Who>("partner");
  const [treat, setTreat] = useState<Treat>("massage");
  const [remedy, setRemedy] = useState(true);
  const [design, setDesign] = useState(0);
  const [amount, setAmount] = useState(1);
  const plan = buildPlan(who, treat, remedy);

  return (
    <div className="bg-[#F7F4E9] font-vance text-[#113D33]">
      {/* ============== Opening: one real photo, the date, the day count ============== */}
      <section className="relative isolate flex min-h-[86svh] items-end overflow-hidden bg-[#113D33] pt-[72px] text-white md:min-h-[680px]">
        <Image
          src="/assets/homepage-massage.jpg"
          alt="A warm hallway at Sway Larimer lit by woven lanterns, with curtained rooms along one side"
          fill
          priority
          sizes="100vw"
          className="-z-10 object-cover object-[40%_center]"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-black/35 via-black/20 to-black/80" />
        <div className="sway-hero-enter mx-auto w-full max-w-[800px] px-6 pb-10 md:pb-16">
          <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em]">
            <span className="rounded-[3px] bg-[#F7F4E9] px-3 py-1.5 text-[#113D33]">Sunday · February 14 · 2027</span>
            {days !== null && (
              <span className="rounded-[3px] border border-white/40 px-3 py-1.5 tabular-nums">{days === 0 ? "Today" : `${days} ${days === 1 ? "day" : "days"} away`}</span>
            )}
          </p>
          <h1 className="mt-5 text-white">Valentine&apos;s Day at Sway</h1>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-white/85">With a partner, with friends, or on your own. Plan it below in three taps, with real times and prices.</p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <a href="#plan" data-track="blog-vday-hero-plan" className="sway-button sway-button-light">
              Plan yours <span aria-hidden="true">&darr;</span>
            </a>
            <Link href="/gift-cards/" data-track="blog-vday-hero-gift" className="sway-text-link text-white">
              Or send a gift card
            </Link>
          </div>
        </div>
      </section>

      <div className="sway-article-body mx-auto space-y-16 px-6 pb-16 md:space-y-20">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Link href="/blog" className="font-semibold hover:underline">
              &larr; Back to Blog
            </Link>
            <span className="text-[#113D33]/70">Updated December 2026 · By Sway Wellness Team</span>
          </div>
          <p className="text-xl leading-relaxed md:text-2xl md:leading-relaxed">
            Valentine&apos;s Day lands on a Sunday in 2027, which makes it a whole weekend. Friday night, Galentine&apos;s on Saturday, the day itself, and a Monday holiday
            if you miss it. Sunday the 14th is also Super Bowl Sunday, so there is a plan for that too.
          </p>
        </div>

        {/* ============== Plan yours: three taps write the afternoon ============== */}
        <section id="plan" className="scroll-mt-24 space-y-7">
          <h2 className="font-bold">Plan Yours</h2>

          <div className="space-y-3">
            <p id="vday-who" className="sway-eyebrow text-[#4A776D]">
              1 · Who is it with?
            </p>
            <div role="radiogroup" aria-labelledby="vday-who" className="grid grid-cols-3 gap-2 md:gap-3">
              {(Object.keys(WHO) as Who[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={who === k}
                  data-track={`blog-vday-who-${k}`}
                  onClick={() => setWho(k)}
                  className={`group relative aspect-[4/5] overflow-hidden rounded-[4px] text-left outline-offset-2 transition-shadow duration-300 sm:aspect-[4/3] ${
                    who === k ? "ring-2 ring-[#113D33] ring-offset-2 ring-offset-[#F7F4E9]" : ""
                  }`}
                >
                  <Image src={WHO[k].img} alt={WHO[k].alt} fill sizes="(min-width: 768px) 260px, 33vw" className={`object-cover ${WHO[k].pos} transition-opacity duration-500 ${who === k ? "" : "opacity-70"}`} />
                  <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
                  <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 p-2.5 text-sm font-bold leading-tight text-white md:p-4 md:text-lg">
                    {WHO[k].label}
                    <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${who === k ? "bg-[#F7F4E9] text-[#113D33]" : "border border-white/70"}`}>
                      {who === k ? "✓" : ""}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <p id="vday-treat" className="sway-eyebrow text-[#4A776D]">
              2 · What sounds good?
            </p>
            <div role="radiogroup" aria-labelledby="vday-treat" className="grid grid-cols-3 gap-2 md:gap-3">
              {(Object.keys(TREAT) as Treat[]).map((k) => (
                <Choice key={k} on={treat === k} onClick={() => setTreat(k)} track={`blog-vday-treat-${k}`}>
                  {k === "aescape" ? "Aescape" : TREAT[k].label}
                </Choice>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <p id="vday-remedy" className="sway-eyebrow text-[#4A776D]">
              3 · Sauna and cold plunge after?
            </p>
            <div role="radiogroup" aria-labelledby="vday-remedy" className="grid grid-cols-2 gap-2 md:gap-3">
              <Choice on={remedy} onClick={() => setRemedy(true)} track="blog-vday-remedy-yes">
                Yes, the Remedy Room
              </Choice>
              <Choice on={!remedy} onClick={() => setRemedy(false)} track="blog-vday-remedy-no">
                Not this time
              </Choice>
            </div>
          </div>

          {/* The plan, written out */}
          <div aria-live="polite" className={`${card} overflow-hidden`}>
            <div className="bg-[#113D33] px-5 py-6 text-white md:px-8">
              <p className="sway-eyebrow text-[#A9D2C5]">{plan.w.day} · Sway Larimer</p>
              <p className="mt-2 text-2xl font-bold leading-snug md:text-3xl">{plan.headline}</p>
            </div>
            <ol className="px-5 py-6 md:px-8">
              {plan.steps.map((s, i) => (
                <li key={s.title} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < plan.steps.length - 1 && <span aria-hidden="true" className="absolute left-[27px] top-9 h-[calc(100%-2.25rem)] border-l-2 border-dotted border-[#4A776D]/50" />}
                  <span className="flex h-8 w-14 shrink-0 items-center justify-center rounded-full bg-[#EBE4D1] text-xs font-bold tabular-nums">{clock(s.at)}</span>
                  <span>
                    <span className="block font-bold leading-snug">{s.title}</span>
                    <span className="mt-1 block text-[15px] leading-relaxed text-[#113D33]/80">{s.text}</span>
                  </span>
                </li>
              ))}
            </ol>
            {/* tear line */}
            <div aria-hidden="true" className="relative border-t-2 border-dashed border-[#113D33]/20">
              <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-[#F7F4E9]" />
              <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-[#F7F4E9]" />
            </div>
            <div className="grid gap-5 px-5 py-6 md:grid-cols-[1fr_auto] md:items-end md:px-8">
              <div>
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-5xl font-bold tabular-nums tracking-tight">${plan.total}</span>
                  <span className="text-[15px] text-[#113D33]/80">
                    {plan.w.forN} · about {plan.length}
                  </span>
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#113D33]/70">{plan.sum}. Drop-in prices at Sway Larimer.</p>
              </div>
              <div className="flex flex-col gap-2">
                <Link href={plan.t.href} data-track={`blog-vday-book-${who}-${treat}`} className="sway-button">
                  Book the {treat === "aescape" ? "Aescape" : treat} <span aria-hidden="true">&rarr;</span>
                </Link>
                {remedy && (
                  <Link href="/locations/denver-larimer/book-remedy-room/" data-track="blog-vday-book-remedy" className="sway-text-link self-start">
                    Then add the Remedy Room
                  </Link>
                )}
              </div>
            </div>
          </div>
          <p className="text-[15px] leading-relaxed text-[#113D33]/80">
            The times are a sample. Treatments and the Remedy Room are booked separately, so pick the treatment time first.
            {who === "friends" && (
              <>
                {" "}
                Four or more of you? Start with{" "}
                <Link href="/group-events/" className={link}>
                  group events
                </Link>
                .
              </>
            )}
          </p>
        </section>

        {/* ============== The weekend, as four dates ============== */}
        <section className="space-y-7">
          <h2 id="dates" className="scroll-mt-24 font-bold">
            Pick Your Day
          </h2>
          <ol className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
            {DAYS.map((d) => (
              <li key={d.n} className={`flex flex-col rounded-[4px] p-4 shadow-[0_10px_30px_-18px_rgba(17,61,51,0.25)] md:p-5 ${d.tone}`}>
                <span className="sway-eyebrow opacity-80">{d.dow} · Feb</span>
                <span className="mt-1 text-6xl font-light tabular-nums tracking-tight md:text-7xl">{d.n}</span>
                <span className="mt-3 font-bold leading-snug">{d.name}</span>
                <span className="mt-1 text-sm opacity-80">{d.hours}</span>
              </li>
            ))}
          </ol>
          <p className="text-[15px] leading-relaxed text-[#113D33]/80">
            Hours are Sway Larimer&apos;s. Sunday the 14th is also Super Bowl Sunday, and the game kicks off late afternoon in Denver. Book late morning or early afternoon and you
            are home in time, or have the evening to yourselves if you are skipping it.
          </p>
        </section>

        {/* ============== Or send it: a gift card you can preview ============== */}
        <section className="space-y-7">
          <h2 id="gift-cards" className="scroll-mt-24 font-bold">
            Or Send a Gift Card
          </h2>
          <div className={`${card} grid gap-6 p-5 md:grid-cols-[280px_1fr] md:gap-8 md:p-8`}>
            <div className="mx-auto w-full max-w-[280px]">
              <Image src={DESIGNS[design].src} alt={DESIGNS[design].alt} width={480} height={480} sizes="280px" className="h-auto w-full shadow-[0_18px_40px_-18px_rgba(17,61,51,0.6)]" />
              <p className="mt-3 text-center text-sm text-[#113D33]/70">Arrives Sunday, February 14 at 9:00 a.m.</p>
            </div>
            <div className="space-y-5">
              <div className="space-y-2">
                <p id="vday-design" className="sway-eyebrow text-[#4A776D]">
                  Design
                </p>
                <div role="radiogroup" aria-labelledby="vday-design" className="flex gap-2">
                  {DESIGNS.map((d, i) => (
                    <button
                      key={d.key}
                      type="button"
                      role="radio"
                      aria-checked={design === i}
                      aria-label={d.name}
                      data-track={`blog-vday-design-${d.key}`}
                      onClick={() => setDesign(i)}
                      className={`h-16 w-16 overflow-hidden rounded-[4px] transition-shadow duration-300 ${design === i ? "ring-2 ring-[#113D33] ring-offset-2" : "opacity-80"}`}
                    >
                      <Image src={d.src} alt="" width={480} height={480} sizes="64px" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p id="vday-amount" className="sway-eyebrow text-[#4A776D]">
                  Amount
                </p>
                <div role="radiogroup" aria-labelledby="vday-amount" className="grid grid-cols-3 gap-2">
                  {AMOUNTS.map((a, i) => (
                    <Choice key={a.amount} on={amount === i} onClick={() => setAmount(i)} track={`blog-vday-amount-${a.amount}`}>
                      ${a.amount}
                    </Choice>
                  ))}
                </div>
                <p aria-live="polite" className="text-[15px] leading-relaxed text-[#113D33]/80">
                  {AMOUNTS[amount].covers} Any amount from $1 to $2,000 works.
                </p>
              </div>
              <Link href="/gift-cards/" data-track="blog-vday-gift" className="sway-button">
                Give a gift card <span aria-hidden="true">&rarr;</span>
              </Link>
            </div>
          </div>
          <ul className="grid gap-3 text-[15px] leading-relaxed md:grid-cols-3">
            {[
              ["From January 16", "you can schedule one to arrive at 9 a.m. Mountain time on Valentine's morning."],
              ["On the day", "it is emailed within minutes, and you can print it from your receipt."],
              ["Buy by the 13th", "if they will want to book with it on the 14th. A card is ready 24 hours after purchase."],
            ].map(([lead, rest]) => (
              <li key={lead} className="border-t-2 border-[#113D33] pt-3">
                <strong>{lead}</strong> {rest}
              </li>
            ))}
          </ul>
          <p className="text-[15px] leading-relaxed text-[#113D33]/80">
            It never expires, and it works at every Sway and at Spavia Day Spa locations across the United States.{" "}
            <Link href="/blog/how-sway-gift-cards-work/" className={link}>
              How Sway gift cards work
            </Link>
          </p>
        </section>

        {/* ============== Where ============== */}
        <section className="space-y-7">
          <h2 id="where" className="scroll-mt-24 font-bold">
            Where to Go
          </h2>
          <div className={`${card} divide-y divide-[#113D33]/10 overflow-hidden`}>
            {LOCATIONS.map((l) => (
              <Link key={l.slug} href={l.href} data-track={`blog-vday-loc-${l.slug}`} className="group flex flex-col gap-1 px-5 py-4 transition-colors hover:bg-[#F7F4E9] sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                <span className="shrink-0">
                  <span className="font-bold">{l.name}</span> <span className="text-sm text-[#113D33]/70">· {l.place}</span>
                </span>
                <span className="text-[15px] leading-relaxed text-[#113D33]/80 sm:text-right">
                  {l.what} <span className="whitespace-nowrap font-semibold underline underline-offset-4 group-hover:no-underline">Book here</span>
                </span>
              </Link>
            ))}
          </div>
          <p className="text-[15px] leading-relaxed text-[#113D33]/80">
            The plans above use Sway Larimer at 1428 Larimer St., where massage, facials, Aescape and the Remedy Room are under one roof.
          </p>
        </section>

        {/* ============== Questions (the same list as the FAQ schema) ============== */}
        <section className="space-y-7">
          <h2 id="questions" className="scroll-mt-24 font-bold">
            Questions
          </h2>
          <div className={`${card} divide-y divide-[#113D33]/10 overflow-hidden`}>
            {VALENTINE_FAQS.map((f, i) => (
              <details key={f.q} className="group px-5 py-4">
                <summary data-track={`blog-vday-faq-${i + 1}`} className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-bold leading-snug [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden="true" className="text-xl text-[#4A776D] transition-transform duration-300 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-2 text-[15px] leading-relaxed text-[#113D33]/80">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ============== Keep reading ============== */}
        <section className="space-y-7">
          <h2 className="font-bold">Keep Reading</h2>
          <div className={`${card} divide-y divide-[#113D33]/10 overflow-hidden`}>
            {RELATED.map((r) => (
              <Link key={r.href} href={r.href} className="group flex flex-col gap-1 px-5 py-4 transition-colors hover:bg-[#F7F4E9] sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                <span className="font-bold group-hover:underline">{r.title}</span>
                <span className="text-[15px] text-[#113D33]/80 sm:text-right">{r.note}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* Closing */}
        <section className="rounded-[4px] px-6 py-10 text-white md:px-10 md:py-14" style={{ background: FOREST }}>
          <p className="sway-eyebrow text-[#A9D2C5]">Sunday · February 14 · 2027</p>
          <p className="mt-3 max-w-lg text-3xl font-bold leading-tight md:text-4xl">Book the time you want before someone else does.</p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href="/book/" data-track="blog-vday-bottom-book" className="sway-button sway-button-light">
              Book a visit <span aria-hidden="true">&rarr;</span>
            </Link>
            <Link href="/gift-cards/" data-track="blog-vday-bottom-gift" className="sway-text-link text-white">
              Give a gift card
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
