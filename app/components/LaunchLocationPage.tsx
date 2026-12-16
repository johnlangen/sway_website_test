"use client";

/**
 * The location page of a Sway that is not open yet: Union Market (DC) and Knox/Henderson (Dallas).
 * John 12/3/2026: "we have made so many pages cool, do you think its about time we do for this one
 * and you have fun? ... or do you think the location page should be plain and boring". Before
 * this, both pages were a text hero and three stacks of same-shaped text cards.
 *
 * John 12/4/2026, on the first version: the Remedy Room's red, amber and blue bar was "cheesy" and
 * "not our colors" (Emily has said the same of another page: brand palette only); the first screen
 * was "extremely busy"; the founding dots should "go down with the spots taken and sync with
 * mindbody" and sit on the first screen; their animation played too fast.
 *
 * So, top to bottom:
 * - Hero: the name, one line, and (on sale) the founding spots card: the real number left, read from
 *   Mindbody (/api/founding/count/), one dot per spot, taken ones hollow. The giveaway is a
 *   one-line strip above it and the "Choose your membership" cards sit straight under it, so a
 *   phone's first screen is the name, the spots card and its button (John 12/15/2026). Not on sale
 *   yet (Knox/Henderson), the same first screen holds the waitlist form and its button instead
 *   (John 12/15/2026: "yes knox henderson").
 * - The tiers: bars on one 90-minute ruler, since a tier IS time on the table (50, up to 70, up to
 *   90 minutes), with prices when founding is on sale, beside how joining goes.
 * - What's coming: photos, not paragraphs. Taken at Sway Larimer and labeled so: neither spa has
 *   rooms to photograph yet.
 * - The Remedy Room: its three stops with their minutes, in brand colors.
 * - The neighborhood: a compass map, neighbors placed by direction. No distances are drawn or
 *   claimed (Union Market has no public address yet).
 * - The giveaway: a ticket with a tear line.
 *
 * Everything that differs between the two spas is in the config each page passes in. Metadata and
 * JSON-LD stay in each location's layout.tsx; the FAQ text here must keep matching it.
 *
 * Tracking: every link carries data-track `<track>-…` (um / kh). The tier rows (`um-hero-tier-…`,
 * now in the second section), the hero founding link (`um-hero-founding`, now the spots card),
 * membership and final buttons keep the names the old Union Market page used, so their history
 * continues. Sections below the fold report once when they scroll into view: flow `lead`, step
 * `launch-seen`, variant `<track>-<section>` (circuit, founding, map, ticket). The spots card
 * reports once when the live count has loaded: `<track>-spots-live`. The optional gift card strip
 * reports `<track>-gift` when seen, and its button is data-track `<track>-gift`.
 */

import LaunchMembershipPicker, { type MembershipPick } from "./LaunchMembershipPicker";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import GoogleReviews, { ReviewBadge } from "@/app/components/GoogleReviews";
import WaitlistForm from "@/app/components/WaitlistForm";
import GiveawayBanner from "@/app/components/GiveawayBanner";
import InstagramCallout from "@/app/components/InstagramCallout";
import { SwayCurve } from "@/app/components/SwayCurve";
import { trackStep } from "@/lib/ops/client";
import { useLaunchSpots } from "@/lib/useFoundingSpots";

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
  /** The one sentence in the hero */
  heroLine: string;
  /** The longer introduction, shown with "What's coming" */
  intro: ReactNode;
  onSale: boolean;
  /** Founding spots, when on sale */
  cap?: number;
  /** Dollars under a single visit, when known */
  saving: number | null;
  tiers: LaunchTierRow[];
  /** "Choose your membership" cards straight under the hero's spots card (more than one membership on sale). Clicked = <track>-loc-pick-<key>. */
  picker?: MembershipPick[];
  /** Under the founding tiers card */
  heroExtra?: ReactNode;
  /** The Remedy Room membership sold before opening */
  remedy?: { price: number; visits: number; href: string };
  /** A spa that is getting an Aescape robot: a fourth "what's coming" card (Union Market, 12/15/2026). Clicked = <track>-coming-aescape. */
  aescape?: { sessionMinutes: number };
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
  /** A slim gift card strip under the hero, for a spa that sells gift cards before it opens. */
  gift?: { href: string; title: string; body: string; cta: string };
};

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

/* ── founding spots: the real number left, one dot per spot ─────────────── */

function SpotsCard({ cap, claimed, fromPrice, saving, href, track }: { cap: number; claimed: number | null; fromPrice?: number; saving: number | null; href: string; track: string }) {
  const taken = Math.min(claimed ?? 0, cap);
  const left = cap - taken;
  // The taken dots empty one after another once the count is in, slowly enough to follow
  const [emptied, setEmptied] = useState(false);
  useEffect(() => {
    if (claimed === null) return;
    const t = setTimeout(() => setEmptied(true), 500);
    return () => clearTimeout(t);
  }, [claimed]);
  const step = taken > 0 ? Math.min(90, 2400 / taken) : 0;
  return (
    <Link
      href={href}
      data-track={`${track}-hero-founding`}
      className="group block rounded-[1.5rem] bg-[#113D33] p-5 text-white shadow-[0_30px_60px_-30px_rgba(17,61,51,0.6)] md:rounded-[1.75rem] md:p-8"
    >
      <Eyebrow dark>Founding membership</Eyebrow>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 md:mt-3">
        <span className="font-semibold tracking-tight" style={{ fontSize: "clamp(48px, 6vw, 84px)", lineHeight: 1 }}>
          {claimed === null ? cap : left}
        </span>
        <span className="text-base text-white/85 md:text-lg">
          {claimed === null ? "founding spots" : `of ${cap} founding spots left`}
        </span>
      </p>
      {/* 25 dots a row (it was 15): the whole card, button included, has to fit a phone's first
          screen, and a laptop's (at 15 a row the button fell below a 720px-tall window). */}
      <div aria-hidden="true" className="mt-4 grid grid-cols-[repeat(25,minmax(0,1fr))] gap-[4px] md:mt-6 md:gap-[5px]">
        {Array.from({ length: cap }).map((_, i) => {
          const gone = emptied && i < taken;
          return (
            <span
              key={i}
              className={`aspect-square rounded-full border-[1.5px] transition-colors duration-700 ease-out motion-reduce:transition-none ${gone ? "border-white/25 bg-transparent" : "border-[#A9D2C5] bg-[#A9D2C5]"}`}
              style={{ transitionDelay: gone ? `${Math.round(i * step)}ms` : "0ms" }}
            />
          );
        })}
      </div>
      <p className="mt-4 text-sm text-white/85 md:mt-6 md:text-base" style={{ lineHeight: 1.5 }}>
        One massage or facial every month{fromPrice !== undefined ? `, from $${fromPrice}` : ""}
        {saving !== null ? `. Every tier is $${saving} less than a single visit` : ""}. When the {cap} are gone, the founding rate is gone.
      </p>
      <span className="mt-4 flex min-h-12 w-full items-center justify-center rounded-full bg-[#F7F4E9] px-6 font-semibold text-[#113D33] transition-colors group-hover:bg-white md:mt-6 md:inline-flex md:w-auto">
        Become a Founding Member&nbsp;<span aria-hidden="true" className="transition-transform group-hover:translate-x-1">&rarr;</span>
      </span>
    </Link>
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
  const giftRef = useSeen(`${track}-gift`);
  const lead = cfg.tiers[0];
  const spots = useLaunchSpots(onSale && cfg.cap ? cfg.slug : null);
  const claimed = spots ? spots.claimed : null;
  // The name stays on one line on the narrowest phones: at 40px "Sway Knox/Henderson" needs about
  // 334px and a 360px phone has 320, so a long name scales down a little under 385px wide. Same
  // size as before from 385px up, and a shorter name (Union Market) is untouched at every width.
  const titleSize = shortName.length > 17 ? "clamp(34px, min(10.4vw, max(40px, 6.4vw)), 88px)" : "clamp(40px, 6.4vw, 88px)";
  // Once per visit, when the real count is on screen (so "shown with a live number" can be told from "shown")
  useEffect(() => {
    if (claimed !== null) trackStep("lead", "launch-seen", `${track}-spots-live`);
  }, [claimed, track]);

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

  if (cfg.aescape)
    coming.push({
      key: "aescape",
      title: "Aescape",
      chip: "Robot massage",
      desc: "The AI-powered massage: the table maps your body, then two robotic arms work at the pressure you choose.",
      href: "/aescape",
      img: "/assets/aescapeMobile.jpg",
      alt: "An Aescape robotic arm, lit against a dark background",
      w: 1667,
      h: 2500,
      pos: "50% 38%",
    });
  const four = coming.length === 4;

  const circuit = [
    { min: 15, name: "Compression + LED light", line: "Compression boots with LED light therapy overhead.", img: "/assets/homepage-remedy.jpg", alt: "A lounge chair under red LED light in the Remedy Room at Sway Larimer", w: 2400, h: 1600 },
    { min: 20, name: "Sauna", line: "Time in the sauna to warm all the way through.", img: "/assets/sauna.jpg", alt: "The inside of a wood-lined sauna", w: 1080, h: 1080 },
    { min: 5, name: "Cold plunge", line: "A short cold plunge to finish.", img: "/assets/cold_plunge.jpg", alt: "Cold plunge water with ice", w: 1920, h: 1920 },
  ];

  return (
    <div className="min-h-screen bg-[#F7F4E9] font-vance text-[#113D33]">
      {/* The first screen belongs to joining (or, before sales open, the waitlist form): the giveaway
          is one slim line at both launch spas (John 12/15/2026). Clicked = giveaway-strip, per page. */}
      <GiveawayBanner location={cfg.slug} compact />

      {/* ====== HERO: the name and, when founding is on sale, the spots left ======
          On sale, a phone's first screen is the name, one line and the whole spots card with its
          button (John 12/15/2026: "there is literally no CTA or anything in the first view. it
          should probably have that box with the animation"). The sentence, the two quiet links and
          the reviews line follow the card on phones; beside it on wider screens, as before.
          Before sales open the card is the waitlist form, in the same place and the same order
          (it used to come last on phones, under the sentence, two buttons and the reviews line). */}
      <section className="bg-[#E9EDDF] px-5 pb-12 pt-6 md:px-8 md:pb-20 md:pt-16">
        <div className="mx-auto grid max-w-6xl gap-y-5 md:grid-cols-[minmax(0,1fr)_minmax(0,460px)] md:gap-x-16 md:gap-y-0">
          <motion.div {...fadeUp} className="md:col-start-1 md:row-start-1 md:self-end">
            <Eyebrow>Coming soon &middot; {cfg.eyebrowPlace}</Eyebrow>
            <SwayCurve width={120} strokeWidth={2} animate className="my-4 hidden text-[#4A776D]/85 md:block" />
            <h1 className="mt-2 tracking-tight md:mt-0" style={{ fontSize: titleSize, lineHeight: 1 }}>
              {shortName}
            </h1>
            <p className="mt-2 text-base md:mt-3 md:text-lg">{cfg.whereLine}</p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="md:col-start-2 md:row-span-2 md:row-start-1 md:self-center"
          >
            {onSale && cfg.cap ? (
              <SpotsCard cap={cfg.cap} claimed={claimed} fromPrice={lead?.price} saving={cfg.saving} href={cfg.foundingHref} track={track} />
            ) : (
              <WaitlistForm location={cfg.slug} source="location-page" variant="compact" />
            )}
          </motion.div>

          {/* order-4 only where the membership cards (order-3) come between the card and this on phones */}
          <motion.div {...fadeUp} className={`md:col-start-1 md:row-start-2 md:self-start ${onSale ? "order-4 md:order-none" : ""}`}>
            <p className="mt-3 max-w-md text-lg md:mt-6 md:text-xl" style={{ lineHeight: 1.5 }}>
              {cfg.heroLine}
            </p>

            {onSale ? (
              <p className="mt-3 flex flex-wrap gap-x-6 text-sm md:mt-4 md:text-base">
                <Link href="/treatments" data-track={`${track}-hero-treatments`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                  Explore treatments
                </Link>
                <a href="#waitlist" data-track={`${track}-hero-waitlist`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                  Not ready? Join the waitlist
                </a>
              </p>
            ) : (
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href={cfg.foundingHref}
                  data-track={`${track}-hero-memberships`}
                  className="inline-flex min-h-12 items-center rounded-full bg-[#113D33] px-6 font-semibold text-white transition hover:bg-[#0c2a23]"
                >
                  Explore Memberships
                </Link>
                <Link
                  href="/treatments"
                  data-track={`${track}-hero-treatments`}
                  className="inline-flex min-h-12 items-center rounded-full border border-[#113D33] px-6 transition hover:bg-[#113D33]/5"
                >
                  Explore Treatments
                </Link>
              </div>
            )}
            <div className={onSale ? "mt-3 md:mt-4" : "mt-6"}>
              <ReviewBadge attribution="Sway Larimer in Denver" />
            </div>
          </motion.div>

          {/* The three memberships, straight under the spots card: the next step of joining, not a
              section further down the page. Each card opens the founding page on that membership. */}
          {cfg.picker && cfg.picker.length > 1 && (
            <motion.div {...fadeUp} className="order-3 pt-5 md:order-none md:col-span-2 md:row-start-3 md:pt-16">
              <LaunchMembershipPicker items={cfg.picker} track={`${track}-loc-pick`} />
            </motion.div>
          )}
        </div>
      </section>

      {/* ====== GIFT CARDS: a slim strip, so a gift buyer finds it without hunting ====== */}
      {cfg.gift && (
        <section ref={giftRef} className="px-5 pt-10 md:px-8 md:pt-14">
          <motion.div
            {...fadeUp}
            className="mx-auto flex max-w-6xl flex-col gap-5 rounded-[1.75rem] bg-white p-6 shadow-[0_10px_30px_rgba(17,61,51,0.08)] md:flex-row md:items-center md:justify-between md:gap-10 md:px-10 md:py-8"
          >
            <div className="max-w-2xl">
              <Eyebrow>Gift cards</Eyebrow>
              <h2 className="mt-2 text-2xl md:text-3xl" style={{ lineHeight: 1.15 }}>
                {cfg.gift.title}
              </h2>
              <p className="mt-2 text-base" style={{ lineHeight: 1.55 }}>
                {cfg.gift.body}
              </p>
            </div>
            <Link
              href={cfg.gift.href}
              data-track={`${track}-gift`}
              className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-full bg-[#113D33] px-7 font-semibold text-white transition hover:bg-[#0c2a23]"
            >
              {cfg.gift.cta}
            </Link>
          </motion.div>
        </section>
      )}

      {/* ====== FOUNDING: the tiers, and how it goes ====== */}
      <section ref={foundingRef} id="founding" className="scroll-mt-28 px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto grid max-w-6xl gap-12 md:grid-cols-2 md:gap-16">
          <motion.div {...fadeUp}>
            <Eyebrow>{onSale ? "Founding memberships are open" : "Membership tiers coming soon"}</Eyebrow>
            {onSale ? (
              <>
                <h2 className="mt-3" style={{ fontSize: "clamp(30px, 4vw, 54px)", lineHeight: 1.05 }}>
                  Three tiers. One treatment a month.
                </h2>
                <p className="mt-4 max-w-md text-base" style={{ lineHeight: 1.6 }}>
                  {cfg.saving !== null && lead?.visit !== undefined && lead.price !== undefined
                    ? `A $${lead.visit} visit is $${lead.price} a month at the founding rate, and every tier is $${cfg.saving} less than a single visit.`
                    : "One massage or facial every month at the founding rate."}
                </p>
                <div className="mt-7 rounded-[1.75rem] bg-[#113D33] p-6 text-white md:p-8">
                  <TimeRuler tiers={cfg.tiers} dark />
                  <p className="mt-5 text-xs text-white/75" style={{ lineHeight: 1.55 }}>
                    Your first month is charged when you join.
                  </p>
                </div>
                {cfg.heroExtra}
              </>
            ) : (
              <>
                <h2 className="mt-3" style={{ fontSize: "clamp(30px, 4vw, 54px)", lineHeight: 1.05 }}>
                  Three membership tiers.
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

      {/* ====== WHAT'S COMING: photos of the real thing ====== */}
      <section className="bg-white px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="md:flex md:items-end md:justify-between md:gap-10">
            <div>
              <Eyebrow>{four ? "Four" : "Three"} ways to feel better</Eyebrow>
              <h2 className="mt-3" style={{ fontSize: "clamp(30px, 4vw, 54px)", lineHeight: 1.05 }}>
                What&apos;s coming to {shortName}
              </h2>
              <p className="mt-4 max-w-2xl text-base md:text-lg" style={{ lineHeight: 1.65 }}>
                {cfg.intro}
              </p>
            </div>
            <p className="mt-3 max-w-xs text-sm text-[#113D33]/75 md:mt-0 md:text-right" style={{ lineHeight: 1.5 }}>
              Photographed at Sway Larimer, our Denver flagship. Same treatments, new address.
            </p>
          </div>

          <div className={`mt-8 grid gap-4 md:mt-12 md:gap-5 ${four ? "sm:grid-cols-2 lg:grid-cols-4" : "md:grid-cols-3"}`}>
            {coming.map((c, i) => (
              <motion.div key={c.key} {...fadeUp} transition={{ duration: 0.6, delay: i * 0.08 }} className={four ? (i % 2 === 1 ? "lg:mt-10" : "") : i === 1 ? "md:mt-10" : ""}>
                <Link href={c.href} data-track={`${track}-coming-${c.key}`} className="group block">
                  <span className={`relative block aspect-[16/11] overflow-hidden rounded-2xl ${four ? "lg:aspect-[4/5]" : "md:aspect-[4/5]"} ${c.key === "aescape" ? "bg-black" : ""}`}>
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
                      <span className={`text-2xl font-semibold leading-tight ${four ? "lg:text-[26px]" : "md:text-3xl"}`}>{c.title}</span>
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

      {/* ====== THE REMEDY ROOM: three stops, brand colors only ====== */}
      <section ref={circuitRef} className="bg-[#113D33] px-5 py-16 text-white md:px-8 md:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="md:flex md:items-end md:justify-between md:gap-10">
            <div>
              <Eyebrow dark>The Remedy Room</Eyebrow>
              <h2 className="mt-3 text-white" style={{ fontSize: "clamp(30px, 4vw, 54px)", lineHeight: 1.05 }}>
                A 40-minute recovery circuit.
              </h2>
            </div>
            <p className="mt-3 max-w-sm text-sm text-white/80 md:mt-0 md:text-right" style={{ lineHeight: 1.55 }}>
              Three stops, in this order. This is how it runs at Sway Larimer, our Denver flagship, today.
            </p>
          </div>

          <ol className="mt-8 grid gap-4 md:mt-10 md:grid-cols-3 md:gap-5">
            {circuit.map((s, i) => (
              <motion.li key={s.name} {...fadeUp} transition={{ duration: 0.6, delay: i * 0.1 }} className="relative flex items-center gap-4 md:block">
                <span className="relative block h-24 w-24 shrink-0 overflow-hidden rounded-2xl md:h-auto md:w-full md:aspect-[16/10]">
                  <Image src={s.img} alt={s.alt} width={s.w} height={s.h} sizes="(min-width: 768px) 380px, 96px" className="absolute inset-0 h-full w-full object-cover" />
                </span>
                <span className="block md:mt-4">
                  <span className="flex items-baseline gap-2">
                    <span className="text-3xl font-semibold leading-none text-[#A9D2C5] md:text-4xl">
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
          <div className="flex flex-wrap justify-center gap-x-4">
            {cfg.crossLinks.map((l) => (
              <Link key={l.href} href={l.href} className="inline-flex min-h-11 items-center text-sm font-semibold text-[#4A776D] hover:underline">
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
