"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { trackStep } from "@/lib/ops/client";
import Image from "next/image";
import Link from "next/link";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Phone } from "lucide-react";
import GoogleReviews, {
  ReviewBadge,
  ClassPassBadge,
} from "../../../components/GoogleReviews";
import { SwayCurve } from "../../../components/SwayCurve";
import { useRouter } from "next/navigation";
import { CHECKOUT_MODE, LARIMER_JOIN_PLANS, joinHref } from "@/lib/membershipOffers";
import MembershipJoinFlow, {
  type MembershipPlan,
} from "../../../components/MembershipJoinFlow";

/* ------------------------------------------------------------------
   NATIVE JOIN FLOW: Mindbody contract IDs (verified live 2026-06-10,
   scripts/list-contracts.mjs). Purchase happens on-site via
   /api/membership/purchase — no Mindbody-hosted page.
------------------------------------------------------------------ */

// Live Mindbody-hosted signup — what the public page uses until the native
// join flow launches. The flow is being tested at /membership-join-preview
// (noindex, unlinked); remove the nativeJoin gate to launch it here.
const MINDBODY_JOIN_URL =
  "https://clients.mindbodyonline.com/classic/ws?studioid=5739770&stype=40&prodid=100";

// Plans live in lib/membershipOffers.ts (the checkout page reads the same list).
const joinPlans: Record<string, MembershipPlan> = LARIMER_JOIN_PLANS;

/* ------------------------------------------------------------------
   MEMBERSHIP FAMILIES — the top-of-page selector. Each family gets an
   accent color that tints the content zone below (sage = spa heritage,
   slate = Aescape's tech photography, amber = the Remedy Room's warm
   light). Cream stays the base everywhere.
------------------------------------------------------------------ */

type FamilyKey = "spa" | "aescape" | "remedy";

const FAMILIES: Record<
  FamilyKey,
  { label: string; sub: string; price: string; image: string; accent: string; hash: string }
> = {
  spa: {
    label: "Massage & Facial",
    sub: "One treatment monthly, three tiers",
    price: "From $99/mo",
    image: "/assets/massage2.jpg",
    accent: "#4A776D",
    hash: "spa-memberships",
  },
  aescape: {
    label: "Aescape",
    sub: "AI robot massage, on your schedule",
    price: "$99/mo",
    image: "/assets/aescape-treatment.jpg",
    accent: "#44576D",
    hash: "aescape",
  },
  remedy: {
    label: "Remedy Room",
    sub: "Sauna, plunge, compression & LED",
    price: "$99/mo",
    image: "/assets/remedy-room.jpg",
    accent: "#B0713F",
    hash: "remedy",
  },
};

/* ------------------------------------------------------------------
   TIER DATA: all treatments now have durations
------------------------------------------------------------------ */

type TreatmentItem = { name: string; duration: string };

type MembershipTier = {
  key: string;
  name: string;
  price: string;
  dropInPrice: string;
  tagline: string;
  description: string;
  mostPopular?: boolean;
  facials: TreatmentItem[];
  massages: TreatmentItem[];
};

const tiers: MembershipTier[] = [
  {
    key: "essential",
    name: "Essential",
    price: "$99",
    dropInPrice: "$139",
    tagline: "50-minute signature treatments",
    description:
      "Signature facials and massages, the perfect entry to Sway.",
    facials: [{ name: "Essential Signature Facial", duration: "50 min" }],
    massages: [
      { name: "Essential Signature Massage", duration: "50 min" },
      { name: "Essential Maternity Massage", duration: "50 min" },
    ],
  },
  {
    key: "premier",
    name: "Premier",
    price: "$129",
    dropInPrice: "$169",
    tagline: "Targeted treatments",
    description:
      "Targeted products, advanced techniques, and extended durations.",
    mostPopular: true,
    facials: [
      { name: "Forever Young Anti-Aging Facial", duration: "50 min" },
      { name: "Pore Perfection Acne Facial", duration: "50 min" },
      { name: "Sensitive Silk Facial", duration: "50 min" },
      { name: "Glow Getter Hydration Facial", duration: "50 min" },
      { name: "Dr. Dennis Gross Vitamin C Facial", duration: "50 min" },
    ],
    massages: [
      { name: "Signature Massage", duration: "70 min" },
      { name: "Maternity Massage", duration: "70 min" },
      { name: "Deep Tissue", duration: "50 min" },
      { name: "Salt Stone Massage", duration: "50 min" },
      { name: "Sports Massage", duration: "50 min" },
      { name: "Lymphatic Drainage Massage", duration: "50 min" },
    ],
  },
  {
    key: "ultimate",
    name: "Ultimate",
    price: "$159",
    dropInPrice: "$199",
    tagline: "Tech-enhanced + longer treatments",
    description:
      "LED, microcurrent, oxygen infusion. Maximum duration and results.",
    facials: [
      { name: "Illuminate LED Facial", duration: "60 min" },
      { name: "Oxygen Infusion Facial", duration: "60 min" },
      { name: "Sculpt & Lift Microcurrent Facial", duration: "60 min" },
      { name: "Hydraderm", duration: "50 min" },
      { name: "Dr. Dennis Gross Vitamin C with LED", duration: "60 min" },
    ],
    massages: [
      { name: "Signature Massage", duration: "90 min" },
      { name: "Deep Tissue", duration: "70 min" },
      { name: "Salt Stone Massage", duration: "70 min" },
      { name: "Sports Massage", duration: "70 min" },
      { name: "Lymphatic Drainage Massage", duration: "70 min" },
    ],
  },
];

/* ------------------------------------------------------------------
   RECOVERY MEMBERSHIPS
------------------------------------------------------------------ */

const recoveryMemberships = [
  {
    key: "aescape",
    name: "Aescape",
    image: "/assets/aescapeMobile.jpg",
    price: "$99",
    valueLine: "Under $25 per session",
    cta: "Become an Aescape Member",
    // No joinUrl yet: Aescape contracts (111/119/120) are SoldOnline:false in
    // Mindbody, so the online store can't sell them. Falls back to phone.
    joinUrl: undefined as string | undefined,
    description:
      "AI-powered robot massage with real-time muscle mapping and personalized pressure zones.",
    details: "4×30 min or 2×60 min sessions per month",
    highlights: [
      "Real-time muscle mapping",
      "Personalized pressure",
      "Zero-gravity positioning",
    ],
  },
  {
    key: "remedy",
    name: "Remedy Room",
    image: "/assets/remedyRoomMobile.jpg",
    price: "$99",
    valueLine: "Under $25 per visit",
    cta: "Become a Remedy Room Member",
    // Mindbody contract 102 (Remedy Room Membership | 4 Sessions, SoldOnline)
    joinUrl:
      "https://clients.mindbodyonline.com/classic/ws?studioid=5739770&stype=40&prodid=102",
    description:
      "Our full recovery circuit. Everything you need to reset and recover.",
    details: "4 visits per month",
    highlights: [
      "Traditional sauna",
      "Cold plunge",
      "Lymphatic compression boots",
      "LED light therapy",
    ],
  },
];

/* ------------------------------------------------------------------
   BOOSTS DATA
------------------------------------------------------------------ */

const facialBoosts = [
  { name: "Dermaflash", price: "$10" },
  { name: "Dermaflash Plus", price: "$20", note: "+10 min" },
  { name: "LED", price: "$10" },
  { name: "LED Plus", price: "$20", note: "+10 min" },
  { name: "Oxygen", price: "$10" },
  { name: "Oxygen Plus", price: "$20", note: "+10 min" },
  { name: "Sculpt & Lift Microcurrent Pro", price: "$25", note: "+20 min" },
];

const massageBoosts = [
  { name: "CBD", price: "$10" },
  { name: "CBD Plus", price: "$20", note: "+10 min" },
  { name: "Cupping", price: "$10" },
  { name: "Cupping Plus", price: "$20", note: "+10 min" },
  { name: "PEMF", price: "$10" },
];

/* ------------------------------------------------------------------
   MEMBERSHIP FAQ — answers sourced from the actual Mindbody membership
   agreement (rollover, Family Share, suspension, cancellation). Keep
   claims in sync with the agreement terms if those ever change.
------------------------------------------------------------------ */

const membershipFaqs = [
  {
    q: "How does my monthly treatment work?",
    a: "Every month your membership includes one facial or massage from your tier's menu. Book it online or by phone. As a member you also get 50% off every boost and 50% off the Remedy Room, plus member pricing on any additional services.",
  },
  {
    // Spa tiers only — Aescape and Remedy memberships do not roll over.
    q: "What if I miss a month?",
    a: "Your massage or facial treatment rolls over. Unused treatments stay good for 12 months while your membership is active, and you can redeem a rollover treatment alongside your regular monthly treatment. Aescape and Remedy Room memberships work differently: those sessions don't roll over, so use them within your billing month.",
    spaOnly: true,
  },
  {
    q: "Is there an enrollment fee?",
    a: "No. Your monthly rate is all you pay. No enrollment fee, no annual fee, no hidden charges.",
  },
  {
    q: "Can I share my membership?",
    a: "Yes, two ways. Family Share lets you designate one family member or significant other who can redeem your treatments. And you can bring a friend anytime, they pay member pricing instead of drop-in rates.",
  },
  {
    q: "Can I pause my membership?",
    a: "Yes. Life happens, so you can suspend your membership for up to 3 months per calendar year.",
  },
  {
    q: "How do I cancel my membership?",
    a: "A quick call or email to the spa takes care of it. Reach us at (303) 476-6150 or contact@swaywellnessspa.com.",
  },
  {
    q: "What if I need to cancel an appointment?",
    a: "Please give us at least 24 hours' notice to cancel or reschedule. If you cancel within 24 hours or miss your appointment, that month's treatment is used. If you don't have a treatment available, a fee of 50% of the regular price applies.",
  },
  {
    q: "Where can I use my membership?",
    a: "Your massage and facial membership works at Spavia day spas nationwide, and your home spa is Sway Larimer. Menus vary by location, so call the spa you're visiting to book. Aescape and Remedy Room memberships are used here at Sway Larimer.",
  },
];

/* ------------------------------------------------------------------
   MEMBER PERKS
------------------------------------------------------------------ */

// Perks every membership family gets. Rollover is NOT universal — it is a
// spa-tier benefit only (Aescape and Remedy memberships don't roll over), so
// it is appended for family === "spa" at the render site instead of living here.
const memberPerks = [
  "50% off all boosts",
  "50% off Remedy Room",
  "Private member lounge",
  "Bring a friend at member pricing",
  "10% off retail",
];

/* ------------------------------------------------------------------
   DURATION PILL COLOR — graduates by length so longer = more premium
------------------------------------------------------------------ */

function durationClass(duration: string) {
  const mins = parseInt(duration, 10);
  if (mins >= 90) return "bg-[#113D33] text-white";
  if (mins >= 70) return "bg-[#4A776D] text-white";
  if (mins >= 60) return "bg-[#9ABFB3]/40 text-[#113D33]";
  return "bg-[#4A776D]/10 text-[#4A776D]";
}

/* ------------------------------------------------------------------
   COMPONENT
------------------------------------------------------------------ */

export default function MembershipPage() {
  const [selectedTier, setSelectedTier] = useState("premier");
  const [boostsOpen, setBoostsOpen] = useState(false);
  // Which membership the join modal is open for (null = closed).
  const [joinKey, setJoinKey] = useState<string | null>(null);
  // Join opens the checkout PAGE (lib/membershipOffers.ts CHECKOUT_MODE; "popup" = the old pop-up).
  // `from` names the button, so the checkout knows which one people use.
  const router = useRouter();
  const openJoin = (key: string, from: string) => {
    if (CHECKOUT_MODE["denver-larimer"] !== "page") return setJoinKey(key);
    const test = new URLSearchParams(window.location.search).has("memtest") ? "&memtest=1" : "";
    router.push(joinHref("denver-larimer", key, { from }) + test);
  };
  // Keyed by question text, not index: the FAQ list is filtered per family, so
  // an index would open the wrong question after switching tabs.
  const [openFaq, setOpenFaq] = useState<string | null>(null);

  // LAUNCHED 2026-06-13: native join flow is live for all visitors (payment
  // path verified via $1 live-charge test). To roll back to the
  // Mindbody-hosted links instantly, set this to false.
  const nativeJoin = true;

  const activeTier = tiers.find((t) => t.key === selectedTier)!;
  const joinPlan = joinKey ? joinPlans[joinKey] : null;

  // Which membership family the page is showing. Deep links from ads/blog
  // (#aescape, #remedy) pre-select; switching updates the hash in place so
  // shares/backtracks land on the same view.
  const [family, setFamily] = useState<FamilyKey>("spa");
  useEffect(() => {
    const h = window.location.hash;
    if (h === "#aescape") setFamily("aescape");
    else if (h === "#remedy") setFamily("remedy");
  }, []);
  // A tap on a card brings its section into view and lights it up briefly (John 12/16, after the
  // Spavia site's membership page): the section swapped below the fold before, out of sight.
  const familyRef = useRef<HTMLDivElement>(null);
  const scrollPending = useRef(false);
  const [flash, setFlash] = useState(false);
  const revealFamily = () => {
    if (!scrollPending.current) return;
    scrollPending.current = false;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Land the section's CONTENT (heading through the Join button) in the middle of what's visible
    // under the fixed header, not the wrapper's top edge: block "start" left the cards on screen and
    // the Join button at the bottom edge (John 12/16: "never in view right"). Taller than the screen
    // (phones): the heading goes just under the header instead.
    const section = familyRef.current?.querySelector("section") ?? familyRef.current;
    if (!section) return;
    const cs = getComputedStyle(section);
    const r = section.getBoundingClientRect();
    const top = r.top + parseFloat(cs.paddingTop || "0");
    const bottom = r.bottom - parseFloat(cs.paddingBottom || "0");
    const headerBottom = document.querySelector("header.sway-header")?.getBoundingClientRect().bottom ?? 0;
    const avail = window.innerHeight - headerBottom;
    const h = bottom - top;
    const gap = h <= avail - 32 ? (avail - h) / 2 : 16;
    window.scrollTo({ top: Math.max(0, window.scrollY + top - headerBottom - gap), behavior: reduce ? "auto" : "smooth" });
    setFlash(true);
    window.setTimeout(() => setFlash(false), 1600);
  };
  const selectFamily = (k: FamilyKey) => {
    scrollPending.current = true;
    trackStep("membership", "family-pick", k);
    if (k === family) revealFamily();
    setFamily(k);
    try {
      history.replaceState(null, "", `#${FAMILIES[k].hash}`);
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: "membership_family_selected", membership_family: k });
    } catch {}
  };

  // Tier carousel: arrows (desktop) + swipe (mobile) cycle through the tiers.
  const tierIndex = tiers.findIndex((t) => t.key === selectedTier);
  const goPrevTier = () =>
    setSelectedTier(tiers[(tierIndex - 1 + tiers.length) % tiers.length].key);
  const goNextTier = () =>
    setSelectedTier(tiers[(tierIndex + 1) % tiers.length].key);

  // Tallest tier (most treatment rows) — used as an invisible height spacer so
  // the card locks to a consistent height and flipping never jumps.
  const tallestTier = tiers.reduce((a, b) =>
    Math.max(b.facials.length, b.massages.length) >
    Math.max(a.facials.length, a.massages.length)
      ? b
      : a
  );

  // Tier card halves. The price + Join half sits beside the treatment list on
  // desktop and directly above it on phones, so the Join button is right under
  // the price (John 12/16). The treatment half also renders once invisibly for
  // the tallest tier (the height spacer) so flipping never jumps.
  const tierPrice = (tier: MembershipTier) => (
    <>
      <div className="mt-6 lg:mt-8 text-center">
        <p className="text-[11px] uppercase tracking-[0.15em] text-[#4A776D]">
          {tier.tagline}
        </p>
        <div className="mt-1">
          <span className="text-4xl font-bold">{tier.price}</span>
          <span className="text-sm text-gray-500 ml-1">/ month</span>
        </div>
        <p className="mt-1 text-xs text-gray-400">
          <span className="line-through">{tier.dropInPrice}</span> drop-in
          <span className="mx-1.5">·</span>1 facial or massage per month
        </p>
        <p className="mt-1.5 text-xs font-semibold text-[#4A776D]">
          Save $
          {(parseInt(tier.dropInPrice.slice(1), 10) -
            parseInt(tier.price.slice(1), 10)) *
            12}{" "}
          a year vs drop-in pricing
        </p>
      </div>

      {/* CTA — price lives on the card; button states the action */}
      {nativeJoin ? (
        <button
          onClick={() => openJoin(tier.key, "tier")}
          className="mt-5 block w-full rounded-full bg-[#113D33] py-3 text-center text-sm font-semibold text-white transition hover:bg-[#0e3029]"
        >
          Become a {tier.name} Member
        </button>
      ) : (
        <a
          href={MINDBODY_JOIN_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-5 block w-full rounded-full bg-[#113D33] py-3 text-center text-sm font-semibold text-white transition hover:bg-[#0e3029]"
        >
          Become a {tier.name} Member <span className="sr-only">(opens in new tab)</span>
        </a>
      )}
      <p className="mt-3 text-center text-[11px] text-gray-400">
        No enrollment fee &middot; Unused treatments roll over &middot; Pause up
        to 3 months a year
      </p>
    </>
  );

  const tierTreatments = (tier: MembershipTier) => (
    <>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <div>
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#4A776D]">
            Facials ({tier.facials.length})
          </h2>
          <ul className="space-y-2">
            {tier.facials.map((t, idx) => (
              <li key={idx} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2 text-[#113D33]/80">
                  <Check className="w-3.5 h-3.5 text-[#4A776D] shrink-0" />
                  {t.name}
                </span>
                <span className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${durationClass(t.duration)}`}>
                  {t.duration}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#4A776D]">
            Massages ({tier.massages.length})
          </h2>
          <ul className="space-y-2">
            {tier.massages.map((t, idx) => (
              <li key={idx} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2 text-[#113D33]/80">
                  <Check className="w-3.5 h-3.5 text-[#4A776D] shrink-0" />
                  {t.name}
                </span>
                <span className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${durationClass(t.duration)}`}>
                  {t.duration}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );

  // Same swipe + slide for both halves of the tier card.
  const tierSwipe = {
    drag: "x" as const,
    dragConstraints: { left: 0, right: 0 },
    dragElastic: 0.18,
    onDragEnd: (_: unknown, info: { offset: { x: number } }) => {
      if (info.offset.x < -60) goNextTier();
      else if (info.offset.x > 60) goPrevTier();
    },
    initial: { opacity: 0, x: 40 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -40 },
    transition: { duration: 0.25 },
  };

  return (
    <div className="min-h-screen font-vance bg-[#F7F4E9] text-[#113D33]">
      {/* HERO — club-style: text left, clean photo right (no overlay fade) */}
      <section className="sway-page-hero px-4 sm:px-6 pt-24 sm:pt-28 md:pt-36 pb-7 md:pb-14">
        <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-10 md:gap-14 items-center">
        <div>
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="text-xs md:text-sm uppercase tracking-[0.2em] text-[#4A776D] mb-3"
        >
          Sway Larimer &middot; Denver, CO{" "}
          &middot;{" "}
          <Link href="/membership?choose=1" className="underline underline-offset-4 hover:text-[#113D33] transition normal-case tracking-normal">
            Change location
          </Link>
        </motion.p>

        <SwayCurve
          width={130}
          strokeWidth={2.2}
          animate
          className="text-[#4A776D] block mb-5"
        />

        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="text-3xl sm:text-4xl md:text-6xl font-semibold tracking-tight mb-4 leading-[1.1]"
        >
          The Sway Membership
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.2 }}
          className="text-base md:text-lg text-[#113D33]/75 max-w-lg mb-6"
        >
          A membership for how you recover: monthly massage &amp; facial,
          Aescape robot massage, or the Remedy Room. From $99 a month, no
          enrollment fee.
        </motion.p>

        {/* Phone demoted out of the hero — it still lives in the "Have
            questions?" CTA bar below and inside the join flow footer. */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.3 }}
          className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-4"
        >
          <ReviewBadge />
          <span className="hidden sm:block opacity-30">|</span>
          <ClassPassBadge />
        </motion.div>

        <p className="sr-only">
          Sway Wellness Spa Larimer memberships: three tiers. Essential
          ($99/month), Premier ($129/month), Ultimate ($159/month), plus
          Aescape robot massage ($99/month), Remedy Room recovery circuit
          ($99/month), and Ultimate Tech Recovery package ($99/month). All
          members get 50% off boosts, private lounge access, bring a friend at
          member pricing, and 10% off retail. The three spa tiers also include
          rollover credits. Located at 1428
          Larimer St. on Larimer Square in Denver, CO 80202. Voted #4 Best Day
          Spa in America by USA Today 10Best. Call (303) 476-6150 or visit
          swaywellnessspa.com.
        </p>
        </div>

        {/* Desktop only: on mobile the selector cards below carry the
            photography, and hiding this puts the family selector above
            the fold. */}
        <div className="relative hidden md:block">
          <Image
            src="/assets/OG/og-home.jpg"
            alt="Inside Sway Wellness Spa on Larimer Square"
            width={1200}
            height={630}
            className="rounded-3xl shadow-lg w-full h-[440px] object-cover"
          />
        </div>
        </div>
      </section>

      {/* ============================================================
          FAMILY SELECTOR — the page's main navigation. Three photo cards;
          the content zone below crossfades to the selected family.
      ============================================================ */}
      <section className="px-4 sm:px-6 pb-2 -mt-2">
        <p className="text-center text-xs uppercase tracking-[0.3em] text-[#4A776D] mb-5">
          Choose Your Membership
        </p>
        <div className="max-w-6xl mx-auto grid grid-cols-3 gap-2.5 sm:gap-4 lg:gap-6">
          {(Object.keys(FAMILIES) as FamilyKey[]).map((k) => {
            const f = FAMILIES[k];
            const active = family === k;
            return (
              <button
                key={k}
                onClick={() => selectFamily(k)}
                aria-pressed={active}
                className={`group relative overflow-hidden rounded-2xl sm:rounded-3xl text-left transition-all duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#113D33]/30 ${
                  active
                    ? "shadow-[0_28px_55px_-15px_rgba(17,61,51,0.42)] scale-[1.02]"
                    : "shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)] opacity-75 hover:opacity-100 hover:scale-[1.01]"
                }`}
                style={active ? { boxShadow: `0 28px 55px -15px ${f.accent}66, inset 0 0 0 3px ${f.accent}` } : undefined}
              >
                <div className="relative h-32 sm:h-40 md:h-48 w-full">
                  <Image
                    src={f.image}
                    alt={f.label}
                    fill
                    priority
                    sizes="(max-width: 1024px) 33vw, 340px"
                    className={`object-cover transition-transform duration-500 ${active ? "scale-105" : "group-hover:scale-105"}`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
                  <div className="absolute bottom-0 inset-x-0 p-2.5 sm:p-4 text-white">
                    <p className="text-xs sm:text-base md:text-lg font-semibold leading-tight">{f.label}</p>
                    <p className="hidden sm:block text-[11px] md:text-xs text-white/75 mt-0.5">{f.sub}</p>
                    <p className="text-[10px] sm:text-[11px] font-semibold text-white/90 mt-0.5 sm:mt-1">{f.price}</p>
                  </div>
                  {active && (
                    <span
                      className="absolute top-2 right-2 sm:top-3 sm:right-3 w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center shadow-md"
                      style={{ backgroundColor: f.accent }}
                    >
                      <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* ============================================================
          FAMILY CONTENT ZONE — accent tint crossfades behind the panel
      ============================================================ */}
      <div className="relative">
        {(Object.keys(FAMILIES) as FamilyKey[]).map((k) => (
          <motion.div
            key={k}
            aria-hidden
            initial={false}
            animate={{ opacity: family === k ? 1 : 0 }}
            transition={{ duration: 0.7, ease: "easeInOut" }}
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(90% 55% at 50% 0%, ${FAMILIES[k].accent}24 0%, transparent 72%)`,
            }}
          />
        ))}
        <AnimatePresence mode="wait">
        <motion.div
          key={family}
          ref={familyRef}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          // Only once the NEW section has finished coming in (y back to 0), never on the old one's exit
          onAnimationComplete={(d) => {
            if (d && typeof d === "object" && (d as { y?: number }).y === 0) requestAnimationFrame(revealFamily);
          }}
          className={`relative scroll-mt-24 transition-[background-color,box-shadow] duration-700 ease-out sm:scroll-mt-28 ${flash ? "bg-[#D7E5DD]/45 shadow-[inset_0_0_0_2px_rgba(74,119,109,0.35)]" : "bg-transparent"}`}
        >
        {family === "spa" && (
      <section id="spa-memberships" className="scroll-mt-28 px-4 sm:px-6 pt-12 md:pt-16 pb-10">
        <div className="text-center mb-7 md:mb-10">
          <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D] mb-3">
            Choose Your Tier
          </p>
          <h2 className="text-2xl md:text-3xl font-semibold">
            Spa Memberships
          </h2>
          <SwayCurve
            width={140}
            strokeWidth={2.4}
            animate
            className="text-[#4A776D] mx-auto block mt-4"
          />
        </div>

        {/* One combined tabbed card: switch tier -> see price, treatments, CTA */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="max-w-6xl mx-auto [backface-visibility:hidden] [-webkit-backface-visibility:hidden]"
          style={{ willChange: "transform, opacity" }}
        >
          {/* One full-width card, same edges as the selector cards above: tier
              switcher + price + Join on the left, the treatment menu on the
              right (stacked on phones, Join first). Arrows live inside the card
              beside the switcher; swipe on mobile. */}
          <div className="bg-white text-[#113D33] rounded-3xl shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)] p-5 sm:p-7 lg:p-10 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-10">
          <div className="max-w-md mx-auto w-full lg:max-w-none">
          <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrevTier}
            aria-label="Previous membership"
            className="hidden sm:flex shrink-0 h-10 w-10 items-center justify-center rounded-full bg-[#113D33]/[0.06] text-[#113D33] hover:bg-[#113D33] hover:text-white transition"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
            {/* Tier switcher with prices (comparison) */}
            <div className="flex-1 min-w-0 grid grid-cols-3 gap-1.5 rounded-2xl bg-[#113D33]/10 p-1.5">
              {tiers.map((tier) => {
                const isSel = selectedTier === tier.key;
                return (
                  <button
                    aria-pressed={isSel}
                    key={tier.key}
                    onClick={() => setSelectedTier(tier.key)}
                    className={`relative rounded-xl py-2.5 px-1 text-center transition-colors duration-200 ${
                      isSel
                        ? "bg-[#113D33] text-white shadow-sm"
                        : "text-[#113D33]/75 hover:text-[#113D33]"
                    }`}
                  >
                    {tier.mostPopular && (
                      <span
                        className={`absolute -top-2 left-1/2 -translate-x-1/2 rounded-full px-2 py-0.5 text-[8px] font-semibold uppercase tracking-wide whitespace-nowrap ${
                          isSel ? "bg-[#9ABFB3] text-[#113D33]" : "bg-[#113D33] text-white"
                        }`}
                      >
                        Popular
                      </span>
                    )}
                    <span className="block text-sm font-bold">{tier.name}</span>
                    <span
                      className={`block text-[11px] ${
                        isSel ? "text-white/70" : "text-[#113D33]/75"
                      }`}
                    >
                      {tier.price}/mo
                    </span>
                  </button>
                );
              })}
            </div>

          <button
            type="button"
            onClick={goNextTier}
            aria-label="Next membership"
            className="hidden sm:flex shrink-0 h-10 w-10 items-center justify-center rounded-full bg-[#113D33]/[0.06] text-[#113D33] hover:bg-[#113D33] hover:text-white transition"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          </div>

            <AnimatePresence mode="wait">
              <motion.div key={selectedTier} {...tierSwipe} className="touch-pan-y">
                {tierPrice(activeTier)}
              </motion.div>
            </AnimatePresence>
          </div>

            {/* Treatment menu. Height locked to the tallest tier from sm up
                (invisible spacer) so flipping never jumps; natural height on
                phones to avoid big empty gaps under shorter tiers. */}
            <div className="mt-6 lg:mt-0 rounded-2xl bg-[#F7F4E9]/70 p-5 sm:p-6">
              <div className="relative">
                <div
                  aria-hidden
                  className="hidden sm:block invisible pointer-events-none"
                >
                  {tierTreatments(tallestTier)}
                </div>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={selectedTier}
                    {...tierSwipe}
                    className="touch-pan-y sm:absolute sm:inset-0"
                  >
                    {tierTreatments(activeTier)}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>

          {/* Mobile swipe hint */}
          <p className="sm:hidden mt-3 text-center text-[11px] text-[#113D33]/75">
            Swipe to compare memberships
          </p>

          {/* Social proof adjacent to the pricing decision */}
          <div className="mt-5 flex justify-center">
            <ReviewBadge />
          </div>
        </motion.div>
      </section>
        )}

        {family === "aescape" && (
      <section id="aescape" className="scroll-mt-28 px-4 sm:px-6 pt-12 md:pt-16 pb-10">
        <div className="text-center mb-7 md:mb-10">
          <p className="text-xs uppercase tracking-[0.3em] text-[#44576D] mb-3">
            Recovery &amp; Tech
          </p>
          <h2 className="text-2xl md:text-3xl font-semibold">The Aescape Membership</h2>
          <SwayCurve width={140} strokeWidth={2.4} animate className="text-[#44576D] mx-auto block mt-4" />
        </div>

        {/* Same edges as the selector cards. Phones: price + Join first, then
            what you get, photos last (John 12/16: the Join sat below the photos). */}
        <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-8 md:gap-12 lg:gap-16 items-center">
          {/* Photo collage */}
          <div className="order-2 md:order-1 grid grid-cols-2 gap-3">
            <div className="relative col-span-2 h-40 sm:h-64 lg:h-72 rounded-3xl overflow-hidden shadow-lg">
              <Image src="/assets/aescapeblog7.jpg" alt="Aescape robot massage session at Sway" fill sizes="(max-width: 768px) 100vw, 560px" className="object-cover" />
            </div>
            <div className="relative h-28 sm:h-44 rounded-2xl overflow-hidden shadow-md">
              <Image src="/assets/aescape-treatment.jpg" alt="Aescape precision robotic arms" fill sizes="280px" className="object-cover" />
            </div>
            <div className="relative h-28 sm:h-44 rounded-2xl overflow-hidden shadow-md">
              <Image src="/assets/aescapeMobile.jpg" alt="Aescape session room at Sway Larimer" fill sizes="280px" className="object-cover" />
            </div>
          </div>

          {/* Details + join */}
          <div className="order-1 md:order-2">
            <div className="mb-4">
              <span className="text-4xl font-bold">$99</span>
              <span className="text-sm text-[#113D33]/75 ml-1">/ month</span>
              <span className="block text-sm font-semibold text-[#44576D] mt-1">
                Under $25 per session
              </span>
            </div>
            <p className="text-[11px] uppercase tracking-wider text-[#44576D] mb-3">
              Pick your monthly format · same price
            </p>
            <div className="space-y-2 max-w-sm">
              <button
                onClick={() => openJoin("aescape30", "card")}
                className="block w-full rounded-full bg-[#44576D] py-3 text-center text-sm font-semibold text-white transition hover:bg-[#36465a]"
              >
                Join · 4×30 min sessions
              </button>
              <button
                onClick={() => openJoin("aescape60", "card")}
                className="block w-full rounded-full border-2 border-[#44576D] py-3 text-center text-sm font-semibold text-[#44576D] transition hover:bg-[#44576D] hover:text-white"
              >
                Join · 2×60 min sessions
              </button>
            </div>
            <p className="mt-3 text-xs text-[#113D33]/75">
              No enrollment fee &middot; Pause up to 3 months a year
            </p>
            <div className="mt-6 pt-6 border-t border-[#113D33]/10 max-w-md">
              <p className="text-base text-[#113D33]/75 leading-relaxed mb-4">
                AI-powered robot massage with real-time muscle mapping and
                personalized pressure zones. Book on your schedule: early,
                late, or between meetings.
              </p>
              <ul className="space-y-2">
                {[
                  "Real-time muscle mapping",
                  "Personalized pressure, saved between visits",
                  "Zero-gravity positioning",
                  "All member perks: 50% off boosts, lounge access & more",
                ].map((h) => (
                  <li key={h} className="flex items-center gap-2.5 text-sm text-[#113D33]/75">
                    <Check className="w-4 h-4 shrink-0 text-[#44576D]" />
                    {h}
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/locations/denver-larimer/book-aescape"
              className="mt-5 inline-block text-sm font-semibold text-[#44576D] underline underline-offset-4 hover:text-[#113D33] transition"
            >
              Not ready? Book a one-time session from $49
            </Link>
          </div>
        </div>
      </section>
        )}

        {family === "remedy" && (
      <section id="remedy" className="scroll-mt-28 px-4 sm:px-6 pt-12 md:pt-16 pb-10">
        <div className="text-center mb-7 md:mb-10">
          <p className="text-xs uppercase tracking-[0.3em] text-[#B0713F] mb-3">
            Recovery &amp; Tech
          </p>
          <h2 className="text-2xl md:text-3xl font-semibold">The Remedy Room Membership</h2>
          <SwayCurve width={140} strokeWidth={2.4} animate className="text-[#B0713F] mx-auto block mt-4" />
        </div>

        {/* Same edges as the selector cards. Phones: price + Join first, then
            what you get, photos last (John 12/16). */}
        <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-8 md:gap-12 lg:gap-16 items-center">
          {/* Details + join (left on desktop so the two panels feel distinct) */}
          <div>
            <div className="mb-4">
              <span className="text-4xl font-bold">$99</span>
              <span className="text-sm text-[#113D33]/75 ml-1">/ month</span>
              <span className="block text-sm font-semibold text-[#B0713F] mt-1">
                Under $25 per visit &middot; 4 visits per month
              </span>
            </div>
            <div className="max-w-sm">
              <button
                onClick={() => openJoin("remedy", "card")}
                className="block w-full rounded-full bg-[#B0713F] py-3 text-center text-sm font-semibold text-white transition hover:bg-[#955e33]"
              >
                Become a Remedy Room Member
              </button>
            </div>
            <p className="mt-3 text-xs text-[#113D33]/75">
              No enrollment fee &middot; Pause up to 3 months a year
            </p>
            <div className="mt-6 pt-6 border-t border-[#113D33]/10 max-w-md">
              <p className="text-base text-[#113D33]/75 leading-relaxed mb-4">
                Our full recovery circuit, four times a month. Forty guided
                minutes through heat, cold, compression, and light.
              </p>
              <ul className="space-y-2">
                {[
                  "Traditional sauna",
                  "Cold plunge",
                  "Lymphatic compression boots",
                  "LED light therapy",
                ].map((h) => (
                  <li key={h} className="flex items-center gap-2.5 text-sm text-[#113D33]/75">
                    <Check className="w-4 h-4 shrink-0 text-[#B0713F]" />
                    {h}
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/locations/denver-larimer/book-remedy-room"
              className="mt-5 inline-block text-sm font-semibold text-[#B0713F] underline underline-offset-4 hover:text-[#113D33] transition"
            >
              Not ready? Drop in for $49
            </Link>
          </div>

          {/* Photo collage */}
          <div className="grid grid-cols-2 gap-3">
            <div className="relative col-span-2 h-40 sm:h-64 lg:h-72 rounded-3xl overflow-hidden shadow-lg">
              <Image src="/assets/remedy-room2.jpg" alt="The Remedy Room recovery circuit at Sway" fill sizes="(max-width: 768px) 100vw, 560px" className="object-cover" />
            </div>
            <div className="relative h-28 sm:h-44 rounded-2xl overflow-hidden shadow-md">
              <Image src="/assets/remedy-room.jpg" alt="Cold plunge in the Remedy Room" fill sizes="280px" className="object-cover" />
            </div>
            <div className="relative h-28 sm:h-44 rounded-2xl overflow-hidden shadow-md">
              <Image src="/assets/remedy-room3.jpg" alt="LED light therapy in the Remedy Room" fill sizes="280px" className="object-cover" />
            </div>
          </div>
        </div>
      </section>
        )}
        </motion.div>
        </AnimatePresence>
      </div>

      {/* ALL-MEMBER PERKS: always visible */}
      <section className="px-4 sm:px-6 py-8 md:py-10">
        <div className="max-w-6xl mx-auto rounded-3xl bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)] px-6 py-7 md:px-10 md:py-9">
          <p className="text-center text-xs uppercase tracking-[0.3em] text-[#4A776D] mb-5">
            Every Member Gets
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-3 lg:max-w-4xl lg:mx-auto">
            {(family === "spa"
              ? [...memberPerks, "Rollover credits"]
              : memberPerks
            ).map((perk, idx) => (
              <span
                key={idx}
                className="flex items-center gap-2.5 text-sm text-[#113D33]/90"
              >
                <Check className="w-4 h-4 text-[#4A776D] shrink-0" />
                {perk}
              </span>
            ))}
          </div>
          <p className="mt-5 pt-4 border-t border-[#113D33]/10 text-center text-xs text-[#113D33]/75">
            Your membership works at all Sway and Spavia locations nationwide.
          </p>
        </div>
      </section>

      {/* ============================================================
          BOOSTS: COLLAPSED
      ============================================================ */}
      <section className="px-4 sm:px-6 py-1">
        <div className="max-w-6xl mx-auto">
          <button
            aria-expanded={boostsOpen}
            onClick={() => setBoostsOpen(!boostsOpen)}
            className="w-full flex items-center justify-center gap-2 text-sm md:text-base text-[#4A776D] hover:text-[#113D33] transition py-3"
          >
            <span className="font-semibold">
              Boosts &middot; Members Save 50%
            </span>
            <motion.span
              animate={{ rotate: boostsOpen ? 180 : 0 }}
              transition={{ duration: 0.2 }}
            >
              <ChevronDown className="w-4 h-4" />
            </motion.span>
          </button>
          <AnimatePresence>
            {boostsOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                <div className="grid md:grid-cols-2 gap-4 pt-4 pb-2">
                  <div className="bg-white rounded-xl shadow-sm p-4">
                    <h3 className="text-xs font-semibold text-[#4A776D] uppercase tracking-wider mb-3">
                      Facial Boosts
                    </h3>
                    <ul className="space-y-2">
                      {facialBoosts.map((b, idx) => (
                        <li
                          key={idx}
                          className="flex items-center justify-between text-sm"
                        >
                          <span className="text-[#113D33]/80">
                            {b.name}
                            {b.note && (
                              <span className="text-[#113D33]/75 ml-1 text-xs">
                                {b.note}
                              </span>
                            )}
                          </span>
                          <span className="font-semibold text-[#113D33]">
                            {b.price}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="bg-white rounded-xl shadow-sm p-4">
                    <h3 className="text-xs font-semibold text-[#4A776D] uppercase tracking-wider mb-3">
                      Massage Boosts
                    </h3>
                    <ul className="space-y-2">
                      {massageBoosts.map((b, idx) => (
                        <li
                          key={idx}
                          className="flex items-center justify-between text-sm"
                        >
                          <span className="text-[#113D33]/80">
                            {b.name}
                            {b.note && (
                              <span className="text-[#113D33]/75 ml-1 text-xs">
                                {b.note}
                              </span>
                            )}
                          </span>
                          <span className="font-semibold text-[#113D33]">
                            {b.price}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <p className="text-xs text-[#113D33]/75 text-center pb-2">
                  Member prices shown. Drop-in rates are 2× listed price.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* ============================================================
          MEMBERSHIP FAQ — objection handling, terms stated plainly
      ============================================================ */}
      <section className="px-4 sm:px-6 pt-12 md:pt-16 pb-6">
        {/* Same 1:2 split as the spa tier card above on desktop: heading left, questions right */}
        <div className="max-w-6xl mx-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-10 lg:items-start">
        <div className="text-center lg:text-left mb-7 lg:mb-0 lg:sticky lg:top-28">
          <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D] mb-3">
            The Fine Print, Minus the Fine Print
          </p>
          <h2 className="text-2xl md:text-3xl font-semibold">
            Membership Questions
          </h2>
          <SwayCurve
            width={140}
            strokeWidth={2.4}
            animate
            className="text-[#4A776D] mx-auto lg:mx-0 block mt-4"
          />
        </div>

        <div className="max-w-2xl mx-auto w-full lg:max-w-none space-y-2.5">
          {membershipFaqs
            .filter((faq) => family === "spa" || !faq.spaOnly)
            .map((faq) => {
            const isOpen = openFaq === faq.q;
            return (
              <div
                key={faq.q}
                className="rounded-xl bg-white shadow-sm overflow-hidden"
              >
                <button
                  onClick={() => setOpenFaq(isOpen ? null : faq.q)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left"
                  aria-expanded={isOpen}
                >
                  <span className="text-sm font-semibold text-[#113D33]/90">
                    {faq.q}
                  </span>
                  <motion.span
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={{ duration: 0.2 }}
                    className="shrink-0"
                  >
                    <ChevronDown className="w-4 h-4 text-[#4A776D]" />
                  </motion.span>
                </button>
                <AnimatePresence>
                  {isOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25, ease: "easeInOut" }}
                      className="overflow-hidden"
                    >
                      <p className="px-4 pb-4 text-sm leading-relaxed text-[#113D33]/75">
                        {faq.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
        </div>
      </section>

      {/* PHONE CTA BAR */}
      <section className="px-4 sm:px-6 py-10 md:py-12">
        <div className="max-w-6xl mx-auto bg-white rounded-3xl shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)] p-6 md:px-10 md:py-8 text-center md:flex md:items-center md:justify-between md:gap-8 md:text-left">
          <div>
            <p className="text-sm text-[#4A776D] uppercase tracking-widest mb-2">
              Prefer to talk?
            </p>
            <p className="hidden md:block text-sm text-[#113D33]/75">
              Call to learn more or sign up over the phone
            </p>
          </div>
          <a
            href="tel:+13034766150"
            className="text-2xl md:text-3xl font-bold text-[#113D33] hover:text-[#4A776D] transition inline-flex items-center gap-3"
          >
            <Phone className="w-6 h-6" />
            (303) 476-6150
          </a>
          <p className="md:hidden text-sm text-[#113D33]/75 mt-2">
            Call to learn more or sign up over the phone
          </p>
        </div>
      </section>

      {/* REVIEWS */}
      <section className="bg-[#EBE4D1] px-6 py-16 md:py-20 text-[#113D33]">
        <GoogleReviews />
      </section>

      {/* BRAND SECTION */}
      <section className="relative h-[50vh] min-h-[360px]">
        <Image
          src="/assets/membership_background_logo.jpg"
          alt="The Sway Way"
          fill
          className="object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="relative h-full flex flex-col items-center justify-center text-center px-6">
          <SwayCurve
            width={160}
            strokeWidth={2.2}
            animate
            className="text-white/85 mb-6"
          />
          <h2 className="text-3xl md:text-5xl font-bold mb-4 text-white">
            The Sway Way
          </h2>
          <p className="max-w-2xl text-base md:text-lg mb-7 text-gray-200">
            An inclusive club built around recovery, longevity, and feeling
            good in your body.
          </p>
          {nativeJoin ? (
            <button
              onClick={() => openJoin(selectedTier, "final")}
              className="group relative px-8 py-4 bg-[#D7E5DD] text-[#113D33] font-bold rounded-full uppercase hover:bg-white transition"
            >
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 sway-cta-flourish pointer-events-none">
                <SwayCurve width={40} strokeWidth={1.4} className="text-[#113D33]" />
              </span>
              Join the Club
            </button>
          ) : (
            <a
              href={MINDBODY_JOIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative px-8 py-4 bg-[#D7E5DD] text-[#113D33] font-bold rounded-full uppercase hover:bg-white transition"
            >
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 sway-cta-flourish pointer-events-none">
                <SwayCurve width={40} strokeWidth={1.4} className="text-[#113D33]" />
              </span>
              Join the Club <span className="sr-only">(opens in new tab)</span>
            </a>
          )}
        </div>
      </section>

      {/* Sticky mobile Join bar — keeps the join action reachable through the
          long scroll. Hidden on desktop. Right padding clears the chat widget. */}
      <div className="h-24 md:hidden" aria-hidden="true" />
      {(() => {
        const barBase =
          "md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/10 bg-[#0b1f1a]/95 backdrop-blur pl-4 pr-20 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]";
        if (family === "aescape") {
          return (
            <div className={`${barBase} flex items-center justify-between gap-2`}>
              <span className="leading-tight min-w-0">
                <span className="block text-[10px] uppercase tracking-[0.15em] text-[#9ABFB3]">
                  Aescape Membership
                </span>
                <span className="block text-white font-semibold text-sm">
                  $99<span className="text-gray-400 font-normal"> / month</span>
                </span>
              </span>
              <span className="flex gap-1.5 shrink-0">
                <button
                  onClick={() => openJoin("aescape30", "sticky")}
                  className="rounded-full bg-white text-[#113D33] px-3.5 py-2.5 text-xs font-semibold"
                >
                  4×30
                </button>
                <button
                  onClick={() => openJoin("aescape60", "sticky")}
                  className="rounded-full border border-white/40 text-white px-3.5 py-2.5 text-xs font-semibold"
                >
                  2×60
                </button>
              </span>
            </div>
          );
        }
        if (family === "remedy") {
          return (
            <button
              onClick={() => openJoin("remedy", "sticky")}
              className={`${barBase} flex items-center justify-between gap-3 text-left w-full`}
            >
              <span className="leading-tight min-w-0">
                <span className="block text-[10px] uppercase tracking-[0.15em] text-[#9ABFB3]">
                  Remedy Room Membership
                </span>
                <span className="block text-white font-semibold text-sm">
                  $99<span className="text-gray-400 font-normal"> / month</span>
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-white text-[#113D33] px-7 py-2.5 text-sm font-semibold">
                Join
              </span>
            </button>
          );
        }
        const stickyInner = (
          <>
            <span className="leading-tight min-w-0">
              <span className="block text-[10px] uppercase tracking-[0.15em] text-[#9ABFB3]">
                {activeTier.name} Membership
              </span>
              <span className="block text-white font-semibold text-sm">
                {activeTier.price}
                <span className="text-gray-400 font-normal"> / month</span>
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-white text-[#113D33] px-7 py-2.5 text-sm font-semibold">
              Join
            </span>
          </>
        );
        const stickyClass =
          "md:hidden fixed bottom-0 inset-x-0 z-40 flex items-center justify-between gap-3 border-t border-white/10 bg-[#0b1f1a]/95 backdrop-blur pl-4 pr-20 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-left";
        return nativeJoin ? (
          <button onClick={() => openJoin(selectedTier, "sticky")} className={stickyClass}>
            {stickyInner}
          </button>
        ) : (
          <a
            href={MINDBODY_JOIN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={stickyClass}
          >
            {stickyInner}
            <span className="sr-only">(opens in new tab)</span>
          </a>
        );
      })()}

      {/* NATIVE JOIN FLOW MODAL */}
      <AnimatePresence>
        {joinPlan && (
          <MembershipJoinFlow
            plan={joinPlan}
            onClose={() => setJoinKey(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
