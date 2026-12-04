"use client";

/**
 * The location page of a Sway that is not open yet: Union Market (DC) and Knox/Henderson (Dallas).
 * John 12/3/2026: "we have made so many pages cool, do you think its about time we do for this one
 * and you have fun? ... or do you think the location page should be plain and boring". Before
 * this, both pages were a text hero and three stacks of same-shaped text cards.
 *
 * Each section is drawn as what it is:
 * - Where the spa stands today: a three-stop rail (waitlist, founding memberships, doors open).
 * - The membership tiers: bars on one 90-minute ruler, since a tier IS time on the table (50, up
 *   to 70, up to 90 minutes). With prices and the single-visit price when founding is on sale.
 * - What's coming: photos, not paragraphs. Taken at Sway Larimer and labeled so: neither spa has
 *   rooms to photograph yet.
 * - The Remedy Room: its 40 minutes as one bar to scale (15 + 20 + 5), in the colors of what
 *   happens (red light, heat, cold). The only off-palette colors on the page, on purpose.
 * - Founding spots: one dot per spot.
 * - The neighborhood: a compass map, neighbors placed by direction. No distances are drawn or
 *   claimed (Union Market has no public address yet).
 * - The giveaway: a ticket with a tear line.
 *
 * Everything that differs between the two spas is in the config each page passes in. Metadata and
 * JSON-LD stay in each location's layout.tsx; the FAQ text here must keep matching it.
 *
 * Tracking: every link carries data-track `<track>-…` (um / kh). The hero tier rows, hero buttons,
 * membership and final buttons keep the names the old Union Market page used, so their history
 * continues. Sections below the fold report once when they scroll into view: flow `lead`, step
 * `launch-seen`, variant `<track>-<section>` (circuit, founding, map, ticket).
 */

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "framer-motion";
import GoogleReviews, { ReviewBadge } from "@/app/components/GoogleReviews";
import WaitlistForm from "@/app/components/WaitlistForm";
import GiveawayBanner from "@/app/components/GiveawayBanner";
import InstagramCallout from "@/app/components/InstagramCallout";
import { SwayCurve } from "@/app/components/SwayCurve";
import { trackStep } from "@/lib/ops/client";

export type LaunchTierRow = {
  key: string;
  name: string;
  /** Longest treatment in the tier, in minutes */
  minutes: number;
  upTo: boolean;
  /** "A 50-minute massage or facial" */
  short: string;
  /** Founding price a month, when on sale */
  price?: number;
  /** Single-visit price it is shown against */
  visit?: number;
  href?: string;
  track?: string;
};

export type LaunchNeighbor = {
  name: string;
  /** Compass bearing from the spa: 0 = north, 90 = east */
  bearing: number;
  /** 1 = next door, 2 = a short trip */
  ring: 1 | 2;
  /** Outer ring only: put the name above the dot when the default (below, in the lower half) would run into a neighbor's name */
  labelUp?: boolean;
};

export type LaunchPageConfig = {
  slug: "union-market" | "knox-henderson";
  /** Tracking prefix: um | kh */
  track: string;
  shortName: string;
  /** "Washington, DC" */
  eyebrowPlace: string;
  /** The line under the name: the address when there is one */
  whereLine: string;
  intro: ReactNode;
  onSale: boolean;
  /** Founding spots, when on sale */
  cap?: number;
  /** Dollars under a single visit, when known */
  saving: number | null;
  tiers: LaunchTierRow[];
  /** Under the hero's founding card (Union Market: the Remedy Room membership box) */
  heroExtra?: ReactNode;
  /** The Remedy Room membership sold before opening */
  remedy?: { price: number; visits: number; href: string };
  foundingHref: string;
  timeline: { when: string; what: string }[];
  neighbors: LaunchNeighbor[];
  neighborhoodTitle: string;
  neighborhood: string[];
  prizeValue: string;
  faqs: { q: string; a: string }[];
  crossLinks: { href: string; label: string }[];
  finalTitle: string;
  finalBody: string;
  instagram?: { title: string; subtitle: string };
};

// What happens in the Remedy Room, as color: red light, heat, cold
const GLOW = "#D8603A";
const HEAT = "#E3A655";
const COLD = "#8CC7D6";

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.6 },
};

/** Reports once when its section scrolls into view. */
function useSeen(name: string) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        trackStep("lead", "launch-seen", name);
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [name]);
  return ref;
}

function Eyebrow({ children, dark, className = "" }: { children: ReactNode; dark?: boolean; className?: string }) {
  return (
    <p className={`text-xs uppercase tracking-[0.3em] ${dark ? "text-[#A9D2C5]" : "text-[#4A776D]"} ${className}`} style={{ lineHeight: 1.6 }}>
      {children}
    </p>
  );
}

/* ── where the spa stands today ─────────────────────────────────────────── */

function StatusRail({ onSale }: { onSale: boolean }) {
  const stops = [
    { name: "Waitlist", note: onSale ? "Still open" : "Open now" },
    { name: "Founding memberships", note: onSale ? "Open now" : "Next" },
    { name: "Doors open", note: "Date announced here" },
  ];
  const now = onSale ? 1 : 0;
  return (
    <ol className="mt-7 grid max-w-lg grid-cols-3" aria-label="Where this location stands today">
      {stops.map((s, i) => {
        const reached = i <= now;
        return (
          <li key={s.name} className="relative pr-3">
            {/* the line to the next stop */}
            {i < stops.length - 1 && (
              <span
                aria-hidden="true"
                className={`absolute left-[14px] right-0 top-[6px] h-[2px] ${i < now ? "bg-[#113D33]" : "border-t-2 border-dashed border-[#113D33]/30"}`}
              />
            )}
            <span className="relative block h-[14px] w-[14px]">
              {i === now && <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-[#4A776D]/60" />}
              <span className={`absolute inset-0 rounded-full border-2 border-[#113D33] ${reached ? "bg-[#113D33]" : "bg-[#E9EDDF]"}`} />
            </span>
            <span className={`mt-3 block text-[13px] leading-tight md:text-sm ${i === now ? "font-semibold" : ""}`}>{s.name}</span>
            <span className={`mt-0.5 block text-[11px] leading-tight md:text-xs ${i === now ? "font-semibold text-[#4A776D]" : "text-[#113D33]/70"}`}>
              {s.note}
              {i === now && <span className="sr-only"> (current)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* ── the tiers on one 90-minute ruler ───────────────────────────────────── */

function TimeRuler({ tiers, dark }: { tiers: LaunchTierRow[]; dark?: boolean }) {
  const track = dark ? "bg-white/10" : "bg-[#113D33]/10";
  const fill = dark ? "bg-[#A9D2C5] text-[#113D33]" : "bg-[#113D33] text-white";
  const soft = dark ? "text-white/75" : "text-[#113D33]/75";
  return (
    <div>
      <ul className="space-y-5">
        {tiers.map((t, i) => {
          const row = (
            <>
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-lg font-semibold leading-tight">
                  {t.name}
                  {t.href && <span aria-hidden="true" className="ml-1.5 inline-block transition-transform group-hover:translate-x-1">&rarr;</span>}
                </span>
                {t.price !== undefined && (
                  <span className="whitespace-nowrap text-right text-sm">
                    {t.visit !== undefined && (
                      <>
                        <s className={soft}>${t.visit}</s>{" "}
                      </>
                    )}
                    <span className="text-xl font-semibold">${t.price}</span>
                    <span className={soft}> a month</span>
                  </span>
                )}
              </span>
              <span className={`mt-2 block h-9 overflow-hidden rounded-full ${track}`}>
                <motion.span
                  initial={{ width: "18%" }}
                  whileInView={{ width: `${(t.minutes / 90) * 100}%` }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.9, delay: 0.15 + i * 0.12, ease: "easeOut" }}
                  className={`flex h-full items-center justify-end whitespace-nowrap rounded-full pr-3.5 text-sm font-semibold ${fill}`}
                >
                  {t.upTo ? "Up to " : ""}
                  {t.minutes} min
                </motion.span>
              </span>
              <span className={`mt-1.5 block text-xs ${soft}`}>{t.short}, every month</span>
            </>
          );
          return (
            <li key={t.key}>
              {t.href ? (
                <Link href={t.href} data-track={t.track} className="group block">
                  {row}
                </Link>
              ) : (
                <div>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
      {/* the ruler the bars are measured on */}
      <div aria-hidden="true" className={`relative mt-4 h-6 border-t ${dark ? "border-white/20" : "border-[#113D33]/20"}`}>
        {[0, 30, 60, 90].map((m) => (
          <span
            key={m}
            className={`absolute top-0 text-[11px] ${soft}`}
            style={{ left: `${(m / 90) * 100}%`, transform: m === 0 ? "none" : m === 90 ? "translateX(-100%)" : "translateX(-50%)" }}
          >
            <span className={`mx-auto block h-1.5 w-px ${dark ? "bg-white/40" : "bg-[#113D33]/40"} ${m === 0 ? "ml-0" : m === 90 ? "mr-0" : ""}`} />
            {m === 90 ? "90 minutes" : m}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ── the neighborhood as a compass ──────────────────────────────────────── */

const MAP_W = 480;
const MAP_H = 420;
const CX = MAP_W / 2;
const CY = MAP_H / 2 + 4;
const RING = { 1: 88, 2: 158 } as const;

export function NeighborhoodMap({ center, neighbors }: { center: string; neighbors: LaunchNeighbor[] }) {
  return (
    <svg
      viewBox={`0 0 ${MAP_W} ${MAP_H}`}
      role="img"
      aria-label={`${center} in the middle, with ${neighbors.map((n) => n.name).join(", ")} around it`}
      className="h-auto w-full"
      style={{ fontFamily: "inherit" }}
    >
      {/* rings: next door, a short trip */}
      <circle cx={CX} cy={CY} r={RING[2]} fill="#113D33" fillOpacity="0.04" stroke="#113D33" strokeOpacity="0.25" strokeDasharray="2 7" strokeLinecap="round" strokeWidth="1.5" />
      <circle cx={CX} cy={CY} r={RING[1]} fill="#113D33" fillOpacity="0.05" stroke="#113D33" strokeOpacity="0.3" strokeDasharray="2 7" strokeLinecap="round" strokeWidth="1.5" />
      {/* north */}
      <path d={`M ${CX} 14 l 5 10 h -10 z`} fill="#4A776D" />
      <text x={CX + 10} y="24" fontSize="12" fill="#4A776D" letterSpacing="2">N</text>

      {neighbors.map((n) => {
        const rad = (n.bearing * Math.PI) / 180;
        const r = RING[n.ring];
        const x = CX + r * Math.sin(rad);
        const y = CY - r * Math.cos(rad);
        const side = Math.sin(rad);
        const up = n.labelUp ?? Math.cos(rad) > 0;
        // Beside the dot on the inner ring; above or below it on the outer ring, where there is no room beside
        const beside = n.ring === 1 && Math.abs(side) > 0.35;
        const tx = beside ? x + (side > 0 ? 11 : -11) : x;
        const ty = beside ? y + 5 : up ? y - 12 : y + 23;
        const anchor = beside ? (side > 0 ? "start" : "end") : "middle";
        return (
          <g key={n.name}>
            <line x1={CX} y1={CY} x2={x} y2={y} stroke="#113D33" strokeOpacity="0.12" strokeWidth="1" />
            <circle cx={x} cy={y} r="5" fill="#F7F4E9" stroke="#113D33" strokeWidth="2" />
            <text x={tx} y={ty} textAnchor={anchor} fontSize="15" fill="#113D33" stroke="#EFEBDC" strokeWidth="5" paintOrder="stroke" strokeLinejoin="round">
              {n.name}
            </text>
          </g>
        );
      })}

      {/* the spa */}
      <circle cx={CX} cy={CY} r="20" fill="#4A776D" fillOpacity="0.35">
        <animate attributeName="r" values="20;40;20" dur="2.8s" repeatCount="indefinite" />
        <animate attributeName="fill-opacity" values="0.35;0;0.35" dur="2.8s" repeatCount="indefinite" />
      </circle>
      <circle cx={CX} cy={CY} r="20" fill="#113D33" />
      <path d={`M ${CX - 11} ${CY + 1} q 5.5 -8 11 0 t 11 0`} fill="none" stroke="#A9D2C5" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/* ── the page ───────────────────────────────────────────────────────────── */

export default function LaunchLocationPage({ cfg }: { cfg: LaunchPageConfig }) {
  const { track, shortName, onSale } = cfg;
  const base = `/locations/${cfg.slug}`;
  const circuitRef = useSeen(`${track}-circuit`);
  const foundingRef = useSeen(`${track}-founding`);
  const mapRef = useSeen(`${track}-map`);
  const ticketRef = useSeen(`${track}-ticket`);
  const lead = cfg.tiers[0];

  const coming = [
    {
      key: "massage",
      title: "Massage",
      chip: "50 · 70 · 90 min",
      desc: "Signature (light to medium pressure), Deep Tissue, Sports, Salt Stone and Lymphatic Drainage, with boosts like CBD, cupping and PEMF.",
      href: "/massages",
      img: "/assets/founding-massage-lamp.jpg",
      alt: "A massage therapist working on a guest's back by lamplight",
      w: 2200,
      h: 1466,
      pos: "60% 50%",
    },
    {
      key: "facials",
      title: "Facials",
      chip: "With licensed estheticians",
      desc: "Pore Perfection, Forever Young, Glow Getter and Vitamin C brightening facials, chosen for what your skin needs.",
      href: "/facials",
      img: "/assets/facialExperiences.jpg",
      alt: "Close-up of a guest's skin with a dab of hydrating treatment",
      w: 2400,
      h: 1593,
      pos: "45% 40%",
    },
    {
      key: "remedy",
      title: "The Remedy Room",
      chip: "40-minute circuit",
      desc: "Sauna, cold plunge, LED light therapy and lymphatic drainage compression boots in one recovery circuit.",
      href: "/remedy-tech",
      img: "/assets/remedy-room2.jpg",
      alt: "A wood sauna cabin with a glass door, lit from inside",
      w: 1920,
      h: 1280,
      pos: "50% 50%",
    },
  ];

  const circuit = [
    { min: 15, name: "Compression + LED light", line: "Compression boots on, red light overhead. Both at once.", color: GLOW, img: "/assets/homepage-remedy.jpg", alt: "A lounge chair under red LED light in the Remedy Room at Sway Larimer", w: 2400, h: 1600 },
    { min: 20, name: "Sauna", line: "Dry heat, long enough to matter.", color: HEAT, img: "/assets/sauna.jpg", alt: "The inside of a wood-lined sauna", w: 1080, h: 1080 },
    { min: 5, name: "Cold plunge", line: "Five minutes. You walk out awake.", color: COLD, img: "/assets/cold_plunge.jpg", alt: "Cold plunge water with ice", w: 1920, h: 1920 },
  ];

  return (
    <div className="min-h-screen bg-[#F7F4E9] font-vance text-[#113D33]">
      <GiveawayBanner location={cfg.slug} />

      {/* ====== HERO: the name, where it stands today, and the offer ====== */}
      <section className="bg-[#E9EDDF] px-5 pb-14 pt-10 md:px-8 md:pb-20 md:pt-16">
        <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,470px)] md:items-center md:gap-14">
          <motion.div {...fadeUp}>
            <Eyebrow>Coming soon &middot; {cfg.eyebrowPlace}</Eyebrow>
            <SwayCurve width={120} strokeWidth={2} animate className="my-4 block text-[#4A776D]/85" />
            <h1 className="tracking-tight" style={{ fontSize: "clamp(44px, 6.4vw, 88px)", lineHeight: 1 }}>
              {shortName}
            </h1>
            <p className="mt-3 text-base md:text-lg">{cfg.whereLine}</p>

            <StatusRail onSale={onSale} />

            <p className="mt-7 max-w-xl text-base md:text-lg" style={{ lineHeight: 1.65 }}>
              {cfg.intro}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href={cfg.foundingHref}
                data-track={onSale ? `${track}-hero-founding` : `${track}-hero-memberships`}
                className="inline-flex min-h-12 items-center rounded-full bg-[#113D33] px-6 font-semibold text-white transition hover:bg-[#0c2a23]"
              >
                {onSale ? "Become a Founding Member" : "Explore Memberships"}
              </Link>
              <Link
                href="/treatments"
                data-track={`${track}-hero-treatments`}
                className="inline-flex min-h-12 items-center rounded-full border border-[#113D33] px-6 transition hover:bg-[#113D33]/5"
              >
                Explore Treatments
              </Link>
            </div>
            <div className="mt-5">
              <ReviewBadge attribution="Sway Larimer in Denver" />
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.6, delay: 0.1 }}>
            {onSale ? (
              <>
                <div className="rounded-[1.75rem] bg-[#113D33] p-6 text-white shadow-[0_30px_60px_-30px_rgba(17,61,51,0.6)] md:p-8">
                  <Eyebrow dark>Founding membership{cfg.cap ? ` · first ${cfg.cap} members` : ""}</Eyebrow>
                  <h2 className="mt-3 text-white" style={{ fontSize: "clamp(26px, 2.6vw, 34px)", lineHeight: 1.1 }}>
                    Time that&apos;s yours, every month.
                  </h2>
                  <p className="mt-2 text-sm text-white/85" style={{ lineHeight: 1.55 }}>
                    {cfg.saving !== null && lead?.visit !== undefined && lead.price !== undefined
                      ? `One massage or facial a month. A $${lead.visit} visit is $${lead.price} at the founding rate, and every tier is $${cfg.saving} less than a single visit.`
                      : "One massage or facial every month at the founding rate."}
                  </p>
                  <div className="mt-6">
                    <TimeRuler tiers={cfg.tiers} dark />
                  </div>
                  <p className="mt-5 text-xs text-white/75" style={{ lineHeight: 1.55 }}>
                    Your first month is charged when you join.{" "}
                    <a href="#waitlist" data-track={`${track}-hero-waitlist`} className="underline underline-offset-2">
                      Not ready? Join the waitlist.
                    </a>
                  </p>
                </div>
                {cfg.heroExtra}
              </>
            ) : (
              <WaitlistForm location={cfg.slug} source="location-page" variant="compact" />
            )}
          </motion.div>
        </div>
      </section>

      {/* ====== WHAT'S COMING: photos of the real thing ====== */}
      <section className="bg-white px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="md:flex md:items-end md:justify-between md:gap-10">
            <div>
              <Eyebrow>Three ways to feel better</Eyebrow>
              <h2 className="mt-3" style={{ fontSize: "clamp(30px, 4vw, 54px)", lineHeight: 1.05 }}>
                What&apos;s coming to {shortName}
              </h2>
            </div>
            <p className="mt-3 max-w-xs text-sm text-[#113D33]/75 md:mt-0 md:text-right" style={{ lineHeight: 1.5 }}>
              Photographed at Sway Larimer, our Denver flagship. Same treatments, new address.
            </p>
          </div>

          <div className="mt-8 grid gap-4 md:mt-12 md:grid-cols-3 md:gap-5">
            {coming.map((c, i) => (
              <motion.div key={c.key} {...fadeUp} transition={{ duration: 0.6, delay: i * 0.08 }} className={i === 1 ? "md:mt-10" : ""}>
                <Link href={c.href} data-track={`${track}-coming-${c.key}`} className="group block">
                  <span className="relative block aspect-[16/11] overflow-hidden rounded-2xl md:aspect-[4/5]">
                    <Image
                      src={c.img}
                      alt={c.alt}
                      width={c.w}
                      height={c.h}
                      sizes="(min-width: 768px) 380px, 100vw"
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                      style={{ objectPosition: c.pos }}
                    />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                    <span className="absolute left-4 top-4 rounded-full bg-[#F7F4E9] px-3 py-1 text-xs font-semibold text-[#113D33]">{c.chip}</span>
                    <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5 text-white">
                      <span className="text-2xl font-semibold leading-tight md:text-3xl">{c.title}</span>
                      <span aria-hidden="true" className="mb-1 text-xl transition-transform group-hover:translate-x-1">&rarr;</span>
                    </span>
                  </span>
                  <span className="mt-3 block text-sm text-[#113D33]/80" style={{ lineHeight: 1.55 }}>
                    {c.desc}
                  </span>
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ====== THE REMEDY ROOM, MINUTE BY MINUTE ====== */}
      <section ref={circuitRef} className="bg-[#113D33] px-5 py-16 text-white md:px-8 md:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="md:flex md:items-end md:justify-between md:gap-10">
            <div>
              <Eyebrow dark>The Remedy Room</Eyebrow>
              <h2 className="mt-3 text-white" style={{ fontSize: "clamp(30px, 4vw, 54px)", lineHeight: 1.05 }}>
                Forty minutes, drawn to scale.
              </h2>
            </div>
            <p className="mt-3 max-w-sm text-sm text-white/80 md:mt-0 md:text-right" style={{ lineHeight: 1.55 }}>
              A guided recovery circuit: warm up, heat through, finish cold. This is how it runs at our Denver flagship today.
            </p>
          </div>

          {/* the 40 minutes */}
          <div className="mt-9 md:mt-12" role="img" aria-label="15 minutes of compression and LED light, then 20 minutes of sauna, then 5 minutes of cold plunge: 40 minutes in all">
            <div className="flex h-14 gap-1 overflow-hidden rounded-full md:h-16">
              {circuit.map((s, i) => (
                <motion.div
                  key={s.name}
                  initial={{ opacity: 0, scaleX: 0.4 }}
                  whileInView={{ opacity: 1, scaleX: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.6, delay: i * 0.18 }}
                  className="flex origin-left items-center justify-center text-base font-semibold text-[#113D33] md:text-xl"
                  style={{ width: `${(s.min / 40) * 100}%`, backgroundColor: s.color }}
                >
                  {s.min}
                  <span className="hidden sm:inline">&nbsp;min</span>
                </motion.div>
              ))}
            </div>
            <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-white/60">
              <span>Start</span>
              <span>40 minutes</span>
            </div>
          </div>

          <ol className="mt-8 grid gap-4 md:mt-10 md:grid-cols-3 md:gap-5">
            {circuit.map((s, i) => (
              <motion.li key={s.name} {...fadeUp} transition={{ duration: 0.6, delay: i * 0.1 }} className="relative flex items-center gap-4 md:block">
                <span className="relative block h-24 w-24 shrink-0 overflow-hidden rounded-2xl md:h-auto md:w-full md:aspect-[16/10]">
                  <Image src={s.img} alt={s.alt} width={s.w} height={s.h} sizes="(min-width: 768px) 380px, 96px" className="absolute inset-0 h-full w-full object-cover" />
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1.5" style={{ backgroundColor: s.color }} />
                </span>
                <span className="block md:mt-4">
                  <span className="flex items-baseline gap-2">
                    <span className="text-3xl font-semibold leading-none md:text-4xl" style={{ color: s.color }}>
                      {s.min}
                    </span>
                    <span className="text-xs uppercase tracking-[0.2em] text-white/70">min</span>
                  </span>
                  <span className="mt-1.5 block text-lg font-semibold leading-tight">{s.name}</span>
                  <span className="mt-1 block text-sm text-white/80" style={{ lineHeight: 1.5 }}>
                    {s.line}
                  </span>
                </span>
                {i < circuit.length - 1 && (
                  <span aria-hidden="true" className="absolute -right-4 top-[38%] hidden text-xl text-white/50 md:block">
                    &rarr;
                  </span>
                )}
              </motion.li>
            ))}
          </ol>

          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/15 pt-6">
            {cfg.remedy ? (
              <>
                <p className="text-sm text-white/85 md:text-base">
                  Remedy Room membership: {cfg.remedy.visits} visits a month for ${cfg.remedy.price}. Open now, at the regular rate.
                </p>
                <Link href={cfg.remedy.href} data-track={`${track}-circuit-remedy`} className="inline-flex min-h-11 items-center rounded-full bg-[#F7F4E9] px-5 text-sm font-semibold text-[#113D33] transition hover:bg-white">
                  Join the Remedy Room&nbsp;&rarr;
                </Link>
              </>
            ) : (
              <Link href="/remedy-tech" data-track={`${track}-circuit-more`} className="inline-flex min-h-11 items-center rounded-full border border-white/40 px-5 text-sm font-semibold transition hover:bg-white/10">
                See the Remedy Room&nbsp;&rarr;
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* ====== FOUNDING: the spots, and how it goes ====== */}
      <section ref={foundingRef} className="px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto grid max-w-6xl gap-12 md:grid-cols-2 md:gap-16">
          <motion.div {...fadeUp}>
            <Eyebrow>{onSale ? "Founding memberships are open" : "Membership tiers coming soon"}</Eyebrow>
            {onSale && cfg.cap ? (
              <>
                <h2 className="mt-3" style={{ fontSize: "clamp(30px, 4vw, 54px)", lineHeight: 1.05 }}>
                  {cfg.cap} spots. Each dot is one.
                </h2>
                <div aria-hidden="true" className="mt-7 grid max-w-md gap-[7px]" style={{ gridTemplateColumns: "repeat(15, minmax(0, 1fr))" }}>
                  {Array.from({ length: cfg.cap }).map((_, i) => (
                    <motion.span
                      key={i}
                      initial={{ opacity: 0, scale: 0.3 }}
                      whileInView={{ opacity: 1, scale: 1 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.3, delay: (i % 15) * 0.02 + Math.floor(i / 15) * 0.05 }}
                      className="aspect-square rounded-full border-[1.5px] border-[#113D33] bg-[#A9D2C5]"
                    />
                  ))}
                </div>
                <p className="mt-6 max-w-md text-base" style={{ lineHeight: 1.6 }}>
                  Founding memberships are for the first {cfg.cap} members only
                  {cfg.saving !== null ? `: one massage or facial every month for $${cfg.saving} less than a single visit` : ""}. When they&apos;re gone, the founding rate is gone.
                </p>
                {cfg.remedy && (
                  <p className="mt-3 max-w-md text-sm text-[#113D33]/80" style={{ lineHeight: 1.6 }}>
                    The Remedy Room membership is open too: {cfg.remedy.visits} recovery visits a month for ${cfg.remedy.price}, at the regular rate.{" "}
                    <Link href={cfg.remedy.href} data-track={`${track}-membership-remedy`} className="font-semibold underline underline-offset-4">
                      See it
                    </Link>
                  </p>
                )}
              </>
            ) : (
              <>
                <h2 className="mt-3" style={{ fontSize: "clamp(30px, 4vw, 54px)", lineHeight: 1.05 }}>
                  Three tiers, measured in time.
                </h2>
                <p className="mt-4 max-w-md text-base" style={{ lineHeight: 1.6 }}>
                  Essential, Premier and Ultimate: one massage or facial every month, plus a Remedy Room membership for the recovery circuit. Founding members will
                  receive exclusive pricing and priority booking before {shortName} opens.
                </p>
                <div className="mt-8 max-w-md">
                  <TimeRuler tiers={cfg.tiers} />
                </div>
              </>
            )}
          </motion.div>

          <motion.div {...fadeUp}>
            <Eyebrow>How it goes</Eyebrow>
            <ol className="mt-5">
              {cfg.timeline.map((s, i) => (
                <li key={s.when} className="relative flex gap-5 pb-8 last:pb-0">
                  {i < cfg.timeline.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[17px] top-9 border-l-2 border-dotted border-[#113D33]/35" />}
                  <span
                    aria-hidden="true"
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#113D33] text-sm font-semibold ${i === 0 ? "bg-[#113D33] text-white" : "bg-[#F7F4E9]"}`}
                  >
                    {i + 1}
                  </span>
                  <span className="block pt-0.5">
                    <span className="block text-xs uppercase tracking-[0.2em] text-[#4A776D]">{s.when}</span>
                    <span className="mt-1 block text-base md:text-lg" style={{ lineHeight: 1.45 }}>
                      {s.what}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <Link
              href={cfg.foundingHref}
              data-track={onSale ? `${track}-membership-founding` : `${track}-membership-waitlist`}
              className="mt-8 inline-flex min-h-12 items-center rounded-full bg-[#113D33] px-7 font-semibold text-white transition hover:bg-[#0c2a23]"
            >
              {onSale ? "Become a Founding Member" : "Join the Waitlist"}
            </Link>
          </motion.div>
        </div>
      </section>

      {/* ====== THE NEIGHBORHOOD, AS A COMPASS ====== */}
      <section ref={mapRef} className="bg-[#EFEBDC] px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-10 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:gap-16">
          <motion.div {...fadeUp} className="mx-auto w-full max-w-xl">
            <NeighborhoodMap center={shortName} neighbors={cfg.neighbors} />
            <p className="mt-2 text-center text-xs text-[#113D33]/70">Neighbors by direction. Not to scale.</p>
          </motion.div>
          <motion.div {...fadeUp}>
            <Eyebrow>The neighborhood</Eyebrow>
            <h2 className="mt-3" style={{ fontSize: "clamp(28px, 3.4vw, 46px)", lineHeight: 1.08 }}>
              {cfg.neighborhoodTitle}
            </h2>
            {cfg.neighborhood.map((p) => (
              <p key={p.slice(0, 24)} className="mt-4 text-base text-[#113D33]/85" style={{ lineHeight: 1.7 }}>
                {p}
              </p>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ====== THE GIVEAWAY, AS A TICKET ====== */}
      <section ref={ticketRef} className="px-5 py-16 md:px-8 md:py-20">
        <motion.div {...fadeUp} className="mx-auto max-w-4xl">
          <Link
            href={`${base}/enter-to-win`}
            data-track={`${track}-ticket`}
            className="group relative flex flex-col overflow-hidden rounded-3xl bg-[#A9D2C5] text-[#113D33] shadow-[0_24px_50px_-28px_rgba(17,61,51,0.5)] transition-transform hover:-rotate-1 md:flex-row"
          >
            <span className="block flex-1 p-7 md:p-10">
              <span className="block text-xs uppercase tracking-[0.3em]">Giveaway &middot; free to enter</span>
              <span className="mt-3 block font-semibold tracking-tight" style={{ fontSize: "clamp(30px, 4.4vw, 56px)", lineHeight: 1.02 }}>
                Win a year of wellness.
              </span>
              <span className="mt-3 block max-w-md text-base" style={{ lineHeight: 1.55 }}>
                A monthly massage or facial for 12 months at {shortName}. {cfg.prizeValue} value.
              </span>
            </span>
            {/* the tear line, with a notch punched out at each end */}
            <span aria-hidden="true" className="relative mx-7 border-t-2 border-dashed border-[#113D33]/45 md:mx-0 md:my-7 md:border-l-2 md:border-t-0">
              <span className="absolute -left-10 -top-3 h-6 w-6 rounded-full bg-[#F7F4E9] md:-left-3 md:-top-10" />
              <span className="absolute -right-10 -top-3 h-6 w-6 rounded-full bg-[#F7F4E9] md:-bottom-10 md:-left-3 md:right-auto md:top-auto" />
            </span>
            <span className="flex items-center justify-between gap-4 p-7 md:w-60 md:flex-col md:justify-center md:p-8 md:text-center">
              <span className="block">
                <span className="block text-xs uppercase tracking-[0.3em]">Admit one</span>
                <span className="mt-1 block text-4xl font-semibold leading-none md:text-5xl">12</span>
                <span className="mt-1 block text-xs">months</span>
              </span>
              <span className="inline-flex min-h-11 items-center rounded-full bg-[#113D33] px-5 text-sm font-semibold text-white">
                Enter free&nbsp;<span aria-hidden="true" className="transition-transform group-hover:translate-x-1">&rarr;</span>
              </span>
            </span>
          </Link>
        </motion.div>
      </section>

      {/* ====== DENVER SOCIAL PROOF ====== */}
      <section className="bg-white px-6 py-16">
        <div className="mx-auto max-w-6xl">
          <motion.p {...fadeUp} className="mb-2 text-center text-sm opacity-80">
            From our Denver flagship
          </motion.p>
          <GoogleReviews attribution="Sway Larimer in Denver" />
        </div>
      </section>

      {/* ====== QUESTIONS ====== */}
      <section className="px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto grid max-w-6xl gap-8 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-16">
          <div>
            <Eyebrow>Before you ask</Eyebrow>
            <h2 className="mt-3" style={{ fontSize: "clamp(30px, 4vw, 54px)", lineHeight: 1.05 }}>
              Frequently asked questions
            </h2>
          </div>
          <div className="border-t border-[#113D33]/20">
            {cfg.faqs.map((faq) => (
              <details key={faq.q} className="group border-b border-[#113D33]/20">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-base font-semibold md:py-5 md:text-lg [&::-webkit-details-marker]:hidden">
                  {faq.q}
                  <span aria-hidden="true" className="text-2xl leading-none transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="max-w-2xl pb-5 text-[15px] text-[#113D33]/85 md:text-base" style={{ lineHeight: 1.65 }}>
                  {faq.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {cfg.instagram && <InstagramCallout title={cfg.instagram.title} subtitle={cfg.instagram.subtitle} />}

      {/* ====== OTHER LOCATIONS ====== */}
      <section className="px-6 py-12">
        <div className="mx-auto max-w-4xl text-center">
          <p className="mb-3 text-sm opacity-80">Explore other Sway locations</p>
          <div className="flex flex-wrap justify-center gap-4">
            {cfg.crossLinks.map((l) => (
              <Link key={l.href} href={l.href} className="text-sm font-semibold text-[#4A776D] hover:underline">
                {l.label} &rarr;
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ====== WAITLIST (on sale: the second option, for guests not ready to join) ====== */}
      {onSale && (
        <section id="waitlist" className="scroll-mt-28 px-6 pb-16">
          <div className="mx-auto max-w-md">
            <WaitlistForm location={cfg.slug} source="location-page" variant="compact" blurb="Not ready to join yet? Leave your name and we'll keep you posted on opening news." />
          </div>
        </section>
      )}

      {/* ====== FINAL CTA ====== */}
      <section className="bg-[#113D33] px-6 py-20 text-center text-white md:py-28">
        <div className="mx-auto max-w-3xl">
          <SwayCurve width={150} strokeWidth={2.2} animate className="mx-auto mb-6 block text-[#A9D2C5]" />
          <motion.h2 {...fadeUp} className="text-white" style={{ fontSize: "clamp(40px, 7vw, 96px)", lineHeight: 1 }}>
            {cfg.finalTitle}
          </motion.h2>
          <motion.p {...fadeUp} className="mx-auto mt-5 max-w-xl text-base text-white/85 md:text-lg" style={{ lineHeight: 1.6 }}>
            {cfg.finalBody}
          </motion.p>
          <motion.div {...fadeUp} className="mt-8">
            <Link
              href={cfg.foundingHref}
              data-track={onSale ? `${track}-final-founding` : `${track}-final-waitlist`}
              className="inline-flex min-h-12 items-center rounded-full bg-white px-7 font-semibold text-[#113D33] transition hover:opacity-90"
            >
              {onSale ? "Become a Founding Member" : "Join the Waitlist"}
            </Link>
          </motion.div>
        </div>
      </section>
    </div>
  );
}
