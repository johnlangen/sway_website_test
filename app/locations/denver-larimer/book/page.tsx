"use client";

import { useEffect, useRef, useState } from "react";
import { useFlowTrack, useBookingDetail, trackStep } from "@/lib/ops/client";
import EmailSuggestion, { useEmailSuggestion } from "@/app/components/EmailSuggestion";
import { treatmentImage } from "@/lib/treatmentImages";
import { useWeekAvailability, weekIsoDays, toDayAvailability } from "@/lib/useWeekAvailability";
import { weekMonthLabel, monthAbbr, fullDayLabel } from "@/lib/weekLabel";
import Link from "next/link";
import { trackCrossSell } from "@/lib/trackCrossSell";
import { findPostBookingSuggestion, type PostBookingSuggestion } from "@/lib/postBookingSuggestion";
import { SwayCurve } from "../../../components/SwayCurve";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { ReviewBadge } from "@/app/components/GoogleReviews";
import AwardLine from "@/app/components/AwardLine";
import { groupByPartOfDay, PartOfDayHeading } from "@/app/components/sessionGroups";
import { LarimerParkingNote } from "@/app/components/LarimerParkingNote";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import { AddToHomeScreen } from "@/app/components/AddToHomeScreen";
import NextAvailableBanner from "../NextAvailableBanner";
import { getClosingHour } from "@/lib/locationHours";
import { rotateSameTimeSlots } from "@/lib/slotRotation";
import { useDialogA11y } from "@/lib/useDialogA11y";
import { readGclid } from "@/lib/gclid";
import { readPartner, partnerParam } from "@/lib/partner";

/** "Become a member" from booking: count the tap, and flag the tab so the join can be credited to booking. */
function markJoinFromBooking(step: "join-welcome" | "join-click") {
  trackStep("service", step);
  try {
    sessionStorage.setItem("sway_join_from", "booking");
  } catch {}
}

/* ================================================================
   NEW TIER-AWARE BOOKING FLOW
   Steps: category → treatment → boosts → time → account → confirm → booking → done

   Key design decisions:
   - No email gate before browsing — zero friction to explore treatments
   - Optional "Sway member?" shortcut on treatment step for returning members
   - Email collected at account step (after time selection — user is invested)
   - Silent membership check personalizes account + confirm steps
   - Card skipped entirely if member has card on file
   - Treatments organized by Essential / Premier / Ultimate with "All" default
   - Massage session type IDs are the post-standardization Larimer IDs
     (Aug 2026 Mindbody standardization deactivated 88/99-108/116 and
     recreated them as 2816-2833). Facials, boosts, 98 Premier Signature,
     and 89/90 Lymphatic kept their original IDs. Clubs still use old IDs.
================================================================ */

type Step =
  | "welcome"
  | "category"
  | "treatment"
  | "boosts"
  | "time"
  | "account"
  | "name"
  | "confirm"
  | "booking"
  | "done"
  | "waitlisted";

type Category = "massage" | "facial";
type MembershipTier = "essential" | "premier" | "ultimate" | null;

/* ----------------------------------------------------------------
   TREATMENT & BOOST DATA
---------------------------------------------------------------- */

type Treatment = {
  id: number;
  name: string;
  duration: string;
  durationMinutes: number;
  description: string;
  tier: "essential" | "premier" | "ultimate";
  image: string;
  concerns?: string[];
  badge?: string; // curated merchandising tag, e.g. "Therapist favorite"
};

type Boost = {
  id: number;
  name: string;
  type: "boost" | "boost_plus" | "boost_pro";
  family: string; // e.g. "led", "oxygen", "cupping" — can't select two from same family
  addsMinutes: number;
  memberPrice: string;
  dropInPrice: string;
  description: string;
  fullDescription?: string; // longer description shown on hover/tap
  resourceId?: number;
  recommended?: boolean; // data-driven "most added" spotlight (no extra therapist time)
};

const FACIAL_TREATMENTS: Treatment[] = [
  // Essential — 50 min, $99 member / $139 drop-in
  { id: 75, name: "Essential Signature Facial", duration: "50 min", durationMinutes: 50, description: "A classic facial customized to your skin type: cleanse, exfoliate, extract, and hydrate.", tier: "essential", image: "/assets/facial1.jpg", concerns: ["hydration", "sensitive", "brightening", "acne", "anti-aging"] },
  // Premier — 50 min, $129 member / $169 drop-in. Value add: targeted products + dermapore technology
  { id: 78, name: "Premier Forever Young Anti-Aging Facial", duration: "50 min", durationMinutes: 50, description: "Hydrates, brightens, and tightens the skin while supporting collagen production.", tier: "premier", image: "/assets/facial2.jpg", concerns: ["anti-aging", "hydration"], badge: "Guest favorite" },
  { id: 80, name: "Premier Pore Perfection Acne Facial", duration: "50 min", durationMinutes: 50, description: "Targets congestion, bacteria, and inflammation for clearer, healthier skin.", tier: "premier", image: "/assets/facial4.jpg", concerns: ["acne", "texture"] },
  { id: 81, name: "Premier Sensitive Silk Facial", duration: "50 min", durationMinutes: 50, description: "Calms redness, strengthens the skin barrier, and supports sensitive skin types.", tier: "premier", image: "/assets/facial5.jpg", concerns: ["sensitive"] },
  { id: 79, name: "Premier Glow Getter Hydration Facial", duration: "50 min", durationMinutes: 50, description: "Correcting peptides and antioxidants instantly smooth and firm for radiant, hydrated skin.", tier: "premier", image: "/assets/facial3.jpg", concerns: ["hydration", "anti-aging", "brightening"], badge: "Guest favorite" },
  { id: 77, name: "Premier Dr. Dennis Gross Vitamin C Facial", duration: "50 min", durationMinutes: 50, description: "A brightening facial powered by Vitamin C to improve tone, clarity, and radiance.", tier: "premier", image: "/assets/facial6.jpg", concerns: ["brightening", "anti-aging"] },
  // Ultimate — 50–60 min, $159 member / $199 drop-in. Value add: +10 min, tech + scalp/hand
  { id: 85, name: "Ultimate Illuminate LED Facial", duration: "60 min", durationMinutes: 60, description: "An advanced facial infused with LED light therapy to brighten, even skin tone, and support collagen.", tier: "ultimate", image: "/assets/facial2.jpg", concerns: ["brightening", "anti-aging"] },
  { id: 82, name: "Ultimate Oxygen Infusion Facial", duration: "60 min", durationMinutes: 60, description: "A high-performance oxygenating facial to deeply hydrate, plump, and revitalize.", tier: "ultimate", image: "/assets/facial3.jpg", concerns: ["hydration", "anti-aging"] },
  { id: 103, name: "Ultimate Sculpt & Lift Microcurrent Facial", duration: "60 min", durationMinutes: 60, description: "Microcurrent technology to re-educate muscles, smooth fine lines, and restore natural energy.", tier: "ultimate", image: "/assets/facial5.jpg", concerns: ["anti-aging"] },
  { id: 104, name: "Ultimate Hydraderm", duration: "50 min", durationMinutes: 50, description: "Advanced technology resurfaces your skin while delivering intensive hydration using result-driven serums.", tier: "ultimate", image: "/assets/facial4.jpg", concerns: ["hydration", "texture"] },
  { id: 84, name: "Ultimate Dr. Dennis Gross Vitamin C w/ LED", duration: "60 min", durationMinutes: 60, description: "A result-driven Vitamin C facial enhanced with LED light therapy for brightening and collagen support.", tier: "ultimate", image: "/assets/facial6.jpg", concerns: ["brightening", "anti-aging"] },
];

const MASSAGE_TREATMENTS: Treatment[] = [
  // Essential — 50 min, $99 member / $139 drop-in
  { id: 2816, name: "Essential Signature Massage", duration: "50 min", durationMinutes: 50, description: "A foundational full-body massage with light to medium pressure for relaxation and tension relief.", tier: "essential", image: "/assets/massage7.jpg", concerns: ["relaxation", "pain-relief"] },
  { id: 2817, name: "Essential Maternity Massage", duration: "50 min", durationMinutes: 50, description: "A gentle prenatal massage designed for expectant mothers. Recommended after the first trimester.", tier: "essential", image: "/assets/massage5.jpg", concerns: ["prenatal"] },
  // Premier — $129 member / $169 drop-in. Value add: +20 min for swedish, or advanced techniques
  { id: 98, name: "Premier Signature Massage", duration: "70 min", durationMinutes: 70, description: "Extended full-body massage with light to medium pressure for a deeply relaxing experience.", tier: "premier", image: "/assets/massage7.jpg", concerns: ["relaxation"] },
  { id: 2824, name: "Premier Maternity Massage", duration: "70 min", durationMinutes: 70, description: "Extended prenatal massage with additional time for comfort and relief. Recommended after the first trimester.", tier: "premier", image: "/assets/massage5.jpg", concerns: ["prenatal"] },
  { id: 2821, name: "Premier Deep Tissue Massage", duration: "50 min", durationMinutes: 50, description: "Corrective massage to release deep muscle tension and restore balance.", tier: "premier", image: "/assets/massage2.jpg", concerns: ["pain-relief", "recovery"] },
  { id: 2822, name: "Premier Salt Stone Massage", duration: "50 min", durationMinutes: 50, description: "Warm Himalayan salt stones melt tension and promote deep relaxation.", tier: "premier", image: "/assets/massage4.jpg", concerns: ["relaxation", "pain-relief"] },
  { id: 2823, name: "Premier Sports Massage", duration: "50 min", durationMinutes: 50, description: "Supports recovery, range of motion, and reduces fatigue.", tier: "premier", image: "/assets/massage5.jpg", concerns: ["recovery", "pain-relief"] },
  { id: 89, name: "Premier Lymphatic Drainage Massage", duration: "50 min", durationMinutes: 50, description: "Gentle techniques to stimulate lymph flow and support detoxification.", tier: "premier", image: "/assets/massage6.jpg", concerns: ["detox", "recovery"] },
  // Ultimate — $159 member / $199 drop-in. Value add: +20 min to advanced techniques
  { id: 2830, name: "Ultimate Signature Massage", duration: "90 min", durationMinutes: 90, description: "Our longest full-body massage with light to medium pressure for complete relaxation and restoration.", tier: "ultimate", image: "/assets/massage7.jpg", concerns: ["relaxation"] },
  { id: 2831, name: "Ultimate Deep Tissue Massage", duration: "70 min", durationMinutes: 70, description: "Extended deep tissue for full recovery and rebalancing.", tier: "ultimate", image: "/assets/massage2.jpg", concerns: ["pain-relief", "recovery"] },
  { id: 2832, name: "Ultimate Salt Stone Massage", duration: "70 min", durationMinutes: 70, description: "Extended salt stone therapy for deep penetration and release.", tier: "ultimate", image: "/assets/massage4.jpg", concerns: ["relaxation", "pain-relief"] },
  { id: 2833, name: "Ultimate Sports Massage", duration: "70 min", durationMinutes: 70, description: "Extended sports therapy with stretching and deep kneading.", tier: "ultimate", image: "/assets/massage5.jpg", concerns: ["recovery", "pain-relief"] },
  { id: 90, name: "Ultimate Lymphatic Drainage Massage", duration: "70 min", durationMinutes: 70, description: "Extended lymphatic therapy for deeper detoxification and recovery.", tier: "ultimate", image: "/assets/massage6.jpg", concerns: ["detox", "recovery"] },
];

const FACIAL_BOOSTS: Boost[] = [
  { id: 74, name: "LED Boost", type: "boost", family: "led", addsMinutes: 0, memberPrice: "$10", dropInPrice: "$20", description: "Red light therapy.", fullDescription: "This non-invasive treatment uses targeted light wavelengths to recharge your skin at the cellular level, reduce inflammation, and stimulate collagen and elastin production. LED Light Therapy activates ATP, your cells' energy source, to support faster healing, ease muscle tension, and leave your skin visibly firmer, calmer, and more radiant.", resourceId: 6 },
  { id: 86, name: "Oxygen Boost", type: "boost", family: "oxygen", addsMinutes: 0, memberPrice: "$10", dropInPrice: "$20", description: "Cooling oxygen infusion.", fullDescription: "A pressurized stream of oxygen delivers hydrating serums deep into the skin, plumping fine lines and restoring a dewy, refreshed glow. Ideal for dull or dehydrated skin that needs an instant pick-me-up.", resourceId: 4 },
  { id: 115, name: "Dermaflash Boost", type: "boost", family: "dermaflash", addsMinutes: 0, memberPrice: "$10", dropInPrice: "$20", description: "Exfoliates and removes peach fuzz.", recommended: true, fullDescription: "A gentle exfoliating treatment that removes dead skin cells and fine vellus hair (peach fuzz) to reveal a smoother, brighter complexion. Allows skincare products to penetrate more effectively and creates a flawless canvas for makeup.", resourceId: 5 },
  { id: 73, name: "LED Boost Plus", type: "boost_plus", family: "led", addsMinutes: 10, memberPrice: "$20", dropInPrice: "$40", description: "Extended LED therapy.", fullDescription: "An extended session of targeted LED light therapy for deeper cellular activation. The additional time allows for greater collagen stimulation, enhanced healing, and more pronounced anti-inflammatory benefits.", resourceId: 6 },
  { id: 87, name: "Oxygen Boost Plus", type: "boost_plus", family: "oxygen", addsMinutes: 10, memberPrice: "$20", dropInPrice: "$40", description: "Extended oxygen infusion.", fullDescription: "An extended oxygen infusion session for deeper serum penetration and more intensive hydration. The additional time targets multiple areas for a more comprehensive, luminous result.", resourceId: 4 },
  { id: 109, name: "Dermaflash Boost Plus", type: "boost_plus", family: "dermaflash", addsMinutes: 10, memberPrice: "$20", dropInPrice: "$40", description: "Extended dermaflash.", fullDescription: "An extended dermaflash session with more thorough exfoliation across the full face and neck. The additional time allows your esthetician to address more areas for an even smoother, more radiant complexion.", resourceId: 5 },
  { id: 117, name: "Sculpt & Lift Microcurrent Pro", type: "boost_pro", family: "microcurrent", addsMinutes: 20, memberPrice: "$25", dropInPrice: "$50", description: "Full-face microcurrent sculpting.", fullDescription: "Low-level electrical currents stimulate facial muscles to lift, tone, and contour. This non-invasive treatment mimics the body's natural bioelectrical currents to re-educate muscles, boost collagen production, and deliver a visible lifting effect, often called a 'non-surgical facelift.'", resourceId: 7 },
];

const MASSAGE_BOOSTS: Boost[] = [
  // Boost — $10 member / $20 drop-in, no time added
  { id: 111, name: "CBD Boost", type: "boost", family: "causemedic", addsMinutes: 0, memberPrice: "$10", dropInPrice: "$20", description: "Soothing CBD muscle cream for deep relaxation and recovery.", fullDescription: "A CBD-infused muscle cream applied to targeted tension areas during your massage. The active ingredients work synergistically with massage techniques to reduce inflammation, soothe sore muscles, and promote deeper relaxation and recovery." },
  { id: 113, name: "Cupping Boost", type: "boost", family: "cupping", addsMinutes: 0, memberPrice: "$10", dropInPrice: "$20", description: "Suction therapy for deep tension release.", recommended: true, fullDescription: "Silicone cups create gentle suction on the skin, lifting connective tissue, increasing blood flow, and releasing deep-seated muscle tension. Cupping helps break up adhesions and promotes faster recovery, especially effective for the back, shoulders, and neck." },
  { id: 91, name: "PEMF Boost", type: "boost", family: "pemf", addsMinutes: 0, memberPrice: "$10", dropInPrice: "$20", description: "Electromagnetic field therapy for recovery.", fullDescription: "Pulsed Electromagnetic Field therapy uses low-frequency electromagnetic waves to stimulate cellular repair, reduce inflammation, and accelerate recovery. Applied during your massage, PEMF enhances circulation and helps your body heal at a deeper level." },
  // Boost Plus — $20 member / $40 drop-in, +10 min
  { id: 112, name: "CBD Boost Plus", type: "boost_plus", family: "causemedic", addsMinutes: 10, memberPrice: "$20", dropInPrice: "$40", description: "Extended CBD muscle cream treatment for deeper recovery.", fullDescription: "An extended CBD muscle cream session with additional time for your massage therapist to work the active ingredients into multiple areas. The extra duration allows for more thorough application across back, legs, and shoulders for comprehensive relief." },
  { id: 114, name: "Cupping Boost Plus", type: "boost_plus", family: "cupping", addsMinutes: 10, memberPrice: "$20", dropInPrice: "$40", description: "Extended cupping therapy for full-body tension release.", fullDescription: "An extended cupping session covering more areas of the body. The additional time allows your massage therapist to address the full back, shoulders, and legs, ideal for athletes or anyone carrying significant tension across multiple muscle groups." },
];

/* ----------------------------------------------------------------
   PRICING
---------------------------------------------------------------- */

const TIER_PRICING = {
  essential: { member: 99, dropIn: 139 },
  premier: { member: 129, dropIn: 169 },
  ultimate: { member: 159, dropIn: 199 },
};

const TIER_RANK = { essential: 1, premier: 2, ultimate: 3 };

// Upgrade pricing formula: (target drop-in - $15) - current member price
// Essential→Premier: (169-15)-99 = $55, Premier→Ultimate: (199-15)-129 = $55, Essential→Ultimate: (199-15)-99 = $85
const getUpgradeCost = (currentTier: string, targetTier: string): number => {
  const current = TIER_PRICING[currentTier as keyof typeof TIER_PRICING];
  const target = TIER_PRICING[targetTier as keyof typeof TIER_PRICING];
  if (!current || !target) return 0;
  return (target.dropIn - 15) - current.member;
};
const BOOST_LIMITS: Record<string, number> = { essential: 99, premier: 99, ultimate: 0 };

const FACIAL_CONCERNS = [
  { id: "acne", label: "Acne" },
  { id: "anti-aging", label: "Anti-Aging" },
  { id: "hydration", label: "Hydration" },
  { id: "sensitive", label: "Sensitive" },
  { id: "brightening", label: "Brightening" },
  { id: "texture", label: "Texture" },
];

const MASSAGE_CONCERNS = [
  { id: "relaxation", label: "Relaxation" },
  { id: "pain-relief", label: "Pain Relief" },
  { id: "prenatal", label: "Prenatal" },
  { id: "recovery", label: "Recovery" },
  { id: "detox", label: "Detox" },
];

/* ----------------------------------------------------------------
   CONCERN VISUALS — a small icon + intent color per treatment so the
   list reads at a glance instead of as a wall of identical rows.
   Differentiation is carried by COLOR (the icon set is intentionally
   tiny). Keyed off a treatment's primary (first) concern.
---------------------------------------------------------------- */
const ICON_D: Record<string, string> = {
  sparkle: "M12 3l1.6 4.9L18.5 9l-4.9 1.6L12 15l-1.6-4.4L5.5 9l4.9-1.1L12 3z",
  droplet: "M12 3s5.5 5.8 5.5 9.5a5.5 5.5 0 11-11 0C6.5 8.8 12 3 12 3z",
  sun: "M12 7a5 5 0 100 10 5 5 0 000-10zM12 2v2m0 16v2m10-10h-2M4 12H2m15.07-7.07l-1.42 1.42M6.34 17.66l-1.41 1.41m12.73 0l-1.41-1.41M6.34 6.34L4.93 4.93",
  bolt: "M13 2L4.5 13.5H11l-1 8.5L19.5 10.5H13l0-8.5z",
  heart: "M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733C11.285 4.876 9.623 3.75 7.688 3.75 5.099 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z",
  refresh: "M3 16.5l5.25-5.25 3.75 3.75L21 6m0 0h-5.25M21 6v5.25",
  shield: "M12 3l7 3v5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6l7-3z",
};
const CONCERN_VISUAL: Record<string, { color: string; icon: keyof typeof ICON_D }> = {
  relaxation: { color: "#4A776D", icon: "sparkle" },
  "pain-relief": { color: "#B4663A", icon: "bolt" },
  prenatal: { color: "#B06A86", icon: "heart" },
  recovery: { color: "#3E6F8E", icon: "refresh" },
  detox: { color: "#5B8A72", icon: "droplet" },
  acne: { color: "#6E8BA3", icon: "droplet" },
  "anti-aging": { color: "#A6803A", icon: "sparkle" },
  hydration: { color: "#4E8FA6", icon: "droplet" },
  sensitive: { color: "#9A7AA0", icon: "shield" },
  brightening: { color: "#C29A3B", icon: "sun" },
  texture: { color: "#7A8C5A", icon: "sparkle" },
};
function getConcernVisual(concerns?: string[]) {
  const key = concerns?.find((c) => CONCERN_VISUAL[c]);
  return (key && CONCERN_VISUAL[key]) || { color: "#4A776D", icon: "sparkle" as keyof typeof ICON_D };
}


// Boost families → icon + intent color, same visual language as the treatment list.
const BOOST_VISUAL: Record<string, { color: string; icon: keyof typeof ICON_D }> = {
  cupping: { color: "#B4663A", icon: "refresh" },
  causemedic: { color: "#4A776D", icon: "sparkle" },
  pemf: { color: "#3E6F8E", icon: "bolt" },
  led: { color: "#C29A3B", icon: "sun" },
  oxygen: { color: "#4E8FA6", icon: "droplet" },
  dermaflash: { color: "#9A7AA0", icon: "sparkle" },
  microcurrent: { color: "#B06A86", icon: "bolt" },
};
function getBoostVisual(family: string) {
  return BOOST_VISUAL[family] || { color: "#4A776D", icon: "sparkle" as keyof typeof ICON_D };
}

function getTreatmentPrice(tier: "essential" | "premier" | "ultimate", isMember: boolean, memberTier: MembershipTier): number {
  if (isMember && memberTier) {
    if (TIER_RANK[memberTier] >= TIER_RANK[tier]) return 0; // included in membership
    return getUpgradeCost(memberTier, tier); // per-visit upcharge
  }
  return TIER_PRICING[tier].dropIn;
}

/* ----------------------------------------------------------------
   HELPERS
---------------------------------------------------------------- */

function formatISO(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function addDays(d: Date, n: number): Date { const r = new Date(d); r.setDate(r.getDate() + n); return r; }
function parseMindbodyDateTime(raw: string) {
  const hasTZ = raw.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(raw) || /[+-]\d{4}$/.test(raw);
  if (hasTZ) return new Date(raw);
  const [datePart, timePart = "00:00:00"] = raw.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh = 0, mm = 0, ss = 0] = timePart.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm, ss);
}
function formatTime12h(raw: string): string {
  const d = parseMindbodyDateTime(raw);
  let h = d.getHours(); const m = String(d.getMinutes()).padStart(2, "0"); const ampm = h >= 12 ? "PM" : "AM"; h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}
function formatTimeRange(raw: string, minutes: number): string {
  const s = parseMindbodyDateTime(raw); const e = new Date(s.getTime() + minutes * 60000);
  const fmt = (d: Date) => { let h = d.getHours(); const m = String(d.getMinutes()).padStart(2, "0"); const a = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return `${h}:${m} ${a}`; };
  return `${fmt(s)} \u2013 ${fmt(e)}`;
}
function normalizeEmail(raw: string): string { return raw.trim().toLowerCase(); }
function isValidEmail(raw: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw); }
function onlyDigits(s: string): string { return s.replace(/\D/g, ""); }
function luhnCheck(num: string): boolean {
  let sum = 0; let dbl = false;
  for (let i = num.length - 1; i >= 0; i--) { let d = parseInt(num[i], 10); if (dbl) { d *= 2; if (d > 9) d -= 9; } sum += d; dbl = !dbl; }
  return sum % 10 === 0;
}
function detectCardType(digits: string): string {
  if (/^3[47]/.test(digits)) return "AmEx"; if (/^4/.test(digits)) return "Visa";
  if (/^5[1-5]/.test(digits)) return "MasterCard"; if (/^6(?:011|5)/.test(digits)) return "Discover"; return "Unknown";
}

type DisplaySlot = { startDateTime: string; staffId: number | null; staffName: string | null; staffType?: string | null; availableResourceIds: number[] };

/* ----------------------------------------------------------------
   PROGRESS BAR — matches book-service exactly
---------------------------------------------------------------- */

function ProgressBarNew({ step }: { step: Step }) {
  const displaySteps = ["Type", "Service", "Boosts", "Time", "Account", "Confirm"];
  const stepToIdx: Partial<Record<Step, number>> = {
    category: 0,
    treatment: 1,
    boosts: 2,
    time: 3,
    account: 4,
    name: 4,
    confirm: 5,
  };
  if (step === "welcome" || step === "booking" || step === "done" || step === "waitlisted") return null;
  const displayIdx = stepToIdx[step] ?? 0;
  const pct = ((displayIdx + 1) / displaySteps.length) * 100;
  return (
    <div className="animate-fade-in">
      <div className="h-1 rounded-full bg-[#113D33]/8 overflow-hidden">
        <div className="h-full bg-[#113D33] rounded-full transition-all duration-500 ease-out" style={{ width: `${pct}%` }} />
      </div>
      <div className="hidden sm:flex justify-between mt-2">
        {displaySteps.map((label, i) => (
          <span key={label} className={`text-[10px] uppercase tracking-wider transition-colors duration-300 ${i <= displayIdx ? "text-[#113D33] font-semibold" : "text-[#113D33]/25"}`}>{label}</span>
        ))}
      </div>
    </div>
  );
}

/* ================================================================
   COMPONENT
================================================================ */

const SAVED_EMAIL_KEY = "sway_booking_email";
const SAVED_CLIENT_KEY = "sway_booking_client_id";

type WaitlistTime = "any" | "morning" | "afternoon" | "evening";
const WAITLIST_TIMES: { key: WaitlistTime; label: string; hint: string; note: string }[] = [
  { key: "any", label: "Any time", hint: "", note: "" },
  { key: "morning", label: "Morning", hint: "before 12", note: "Morning (before 12)" },
  { key: "afternoon", label: "Afternoon", hint: "12 to 4", note: "Afternoon (12 to 4)" },
  { key: "evening", label: "Evening", hint: "after 4", note: "Evening (after 4)" },
];

export default function NewBookingFlow() {
  const [step, setStep] = useState<Step>("welcome");
  // Scroll to top on step change
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [step]);
  // Move keyboard/screen-reader focus to the new step's content on step
  // change — otherwise focus is lost when the previous step's button
  // unmounts (WCAG 2.4.3 Focus Order). preventScroll keeps the smooth
  // scroll-to-top above as the only scroller.
  const stepContentRef = useRef<HTMLDivElement>(null);
  const prevStepRef = useRef<Step | null>(null);
  useEffect(() => {
    if (prevStepRef.current !== null && prevStepRef.current !== step) {
      stepContentRef.current?.focus({ preventScroll: true });
    }
    prevStepRef.current = step;
  }, [step]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<Category>("massage");
  const [autoCheckDone, setAutoCheckDone] = useState(false);

  // Email & membership
  const [email, setEmail] = useState("");
  // "Did you mean ...@gmail.com?" under the email field (a typo here makes an account that never gets its confirmation)
  const emailCheck = useEmailSuggestion(email, "service", "booking");
  const [clientId, setClientId] = useState<string | null>(null);
  const [memberTier, setMemberTier] = useState<MembershipTier>(null);
  const [isMember, setIsMember] = useState(false);
  const [memberFirstName, setMemberFirstName] = useState<string | null>(null);
  const [hasCardOnFile, setHasCardOnFile] = useState(false);
  const [homeLocation, setHomeLocation] = useState<string | null>(null);
  const [hasAescapeMembership, setHasAescapeMembership] = useState(false);
  const [hasRemedyMembership, setHasRemedyMembership] = useState(false);

  // Deep link: /locations/denver-larimer/book/?treatment=2822 opens with that treatment already
  // chosen (used by partner pages such as /themavenhotel/). Exactly what tapping Massage or Facial
  // and then the treatment does. Without the parameter, or with an id that isn't on the menu
  // below, the flow starts as it always has.
  const preselectedRef = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const want = Number(new URLSearchParams(window.location.search).get("treatment"));
    if (!want) return;
    const cat: Category | null = MASSAGE_TREATMENTS.some((t) => t.id === want) ? "massage" : FACIAL_TREATMENTS.some((t) => t.id === want) ? "facial" : null;
    const t = cat && (cat === "massage" ? MASSAGE_TREATMENTS : FACIAL_TREATMENTS).find((x) => x.id === want);
    // Maternity keeps its trimester confirmation: those links start at the treatment list instead.
    if (!cat || !t || /maternity/i.test(t.name)) return;
    preselectedRef.current = true;
    setCategory(cat);
    setTreatmentTierFilter(t.tier);
    setSelectedTreatment(t);
    window.dataLayer?.push({ event: "booking_start", booking_flow: cat });
    window.dataLayer?.push({ event: "booking_service_selected", booking_flow: cat, service_name: t.name, service_tier: t.tier });
    setStep(BOOST_LIMITS[t.tier] === 0 ? "time" : "boosts");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-check saved email on mount
  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem(SAVED_EMAIL_KEY) : null;
    if (!saved || autoCheckDone) return;
    setAutoCheckDone(true);
    setEmail(saved);
    setLoading(true);
    const savedClientId = typeof window !== "undefined" ? localStorage.getItem(SAVED_CLIENT_KEY) : null;
    const url = `/api/membership/check?email=${encodeURIComponent(saved)}${savedClientId ? `&clientId=${savedClientId}` : ""}`;
    fetch(url)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        // If multiple clients and no saved clientId, clear and show fresh welcome
        if (data?.multipleClients) { clearSavedEmail(); setEmail(""); setLoading(false); return; }
        if (!data || !data.found) { clearSavedEmail(); setEmail(""); setLoading(false); return; }
        setClientId(data.clientId ?? null);
        setIsMember(data.isMember ?? false);
        setMemberTier(data.tier ?? null);
        setMemberFirstName(data.firstName ?? null);
        setHasCardOnFile(data.hasCardOnFile ?? false);
        setHomeLocation(data.homeLocation ?? null);
        setHasAescapeMembership(data.hasAescapeMembership ?? false);
        setHasRemedyMembership(data.hasRemedyMembership ?? false);
        setMemberCheckDone(true);
        // Pre-fill name state for notes prefix; flag stub if blank.
        const existingFirst = typeof data.firstName === "string" ? data.firstName.trim() : "";
        const existingLast = typeof data.lastName === "string" ? data.lastName.trim() : "";
        if (existingFirst) setFirstName(existingFirst);
        if (existingLast) setLastName(existingLast);
        if (data.clientId && (!existingFirst || !existingLast)) {
          setNeedsNameUpdate(true);
        }
        if (data.isMember && data.tier) setTreatmentTierFilter(data.tier);
        if (!preselectedRef.current) setStep("category"); // skip welcome (a ?treatment= deep link is already past it)
      })
      .catch(() => { clearSavedEmail(); setEmail(""); })
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Treatment
  const [selectedTreatment, setSelectedTreatment] = useState<Treatment | null>(null);
  // Maternity trimester confirmation dialog (null = closed).
  const [maternityConfirmFor, setMaternityConfirmFor] = useState<Treatment | null>(null);
  const maternityDialogRef = useDialogA11y<HTMLDivElement>(
    maternityConfirmFor !== null,
    () => setMaternityConfirmFor(null)
  );
  // Set when a guest pivots from maternity massage to facials, so the facial
  // list opens with a note explaining WHY they're here (the dialog that told
  // them is gone by then). Cleared on any later category change.
  const [firstTrimesterPivot, setFirstTrimesterPivot] = useState(false);
  const [treatmentTierFilter, setTreatmentTierFilter] = useState<"essential" | "premier" | "ultimate">("premier");
  const [expandedTreatmentId, setExpandedTreatmentId] = useState<number | null>(null);
  const [boostInfoId, setBoostInfoId] = useState<number | null>(null);
  const [activeConcern, setActiveConcern] = useState<string | null>(null);
  const [showMemberInput, setShowMemberInput] = useState(false);
  const [memberCheckDone, setMemberCheckDone] = useState(false);

  // Boosts
  const [selectedBoosts, setSelectedBoosts] = useState<Boost[]>([]);

  // Time
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [weekStart, setWeekStart] = useState(today);
  const [selectedDate, setSelectedDate] = useState(formatISO(today));
  const [slots, setSlots] = useState<DisplaySlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<DisplaySlot | null>(null);
  /* Waitlist (John 11/16): on a fully booked day the guest can join Mindbody's appointment
     waitlist for that day instead of picking a time. They go through the same account and card
     steps; the last step calls /api/service/waitlist instead of booking. selectedSlot then holds
     a placeholder (noon, the filtered specialist or none) so those steps work unchanged; every
     place that shows a time checks waitlistMode first. Larimer has First to Claim on, so a
     cancellation texts everyone waiting and the first to reply "11" is booked. */
  const [waitlistMode, setWaitlistMode] = useState(false);
  /* Preferred time of day (John 11/17). Mindbody still holds the whole day and First to Claim
     texts about any opening, so this is a preference for the desk + demand data, not a filter. */
  const [waitlistTime, setWaitlistTime] = useState<WaitlistTime>("any");
  const [filteredTherapist, setFilteredTherapist] = useState<number | null>(null);
  const [allTherapists, setAllTherapists] = useState<{ id: number; name: string }[]>([]);

  // Card
  const [cardContext, setCardContext] = useState<"create_account" | "add_card" | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [mobilePhone, setMobilePhone] = useState("");
  const [cardSaving, setCardSaving] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(true);
  // Returning Mindbody record has blank FirstName/LastName (stub from
  // ClassPass/ResortPass/etc). Force a "name" step that PATCHes the record
  // before booking so the appointment isn't nameless on the schedule.
  const [needsNameUpdate, setNeedsNameUpdate] = useState(false);
  const [needsPhoneUpdate, setNeedsPhoneUpdate] = useState(false);
  const [nameSaving, setNameSaving] = useState(false);
  const cardHolderRef = useRef<HTMLInputElement | null>(null);
  const cardNumberRef = useRef<HTMLInputElement | null>(null);
  const expMonthRef = useRef<HTMLSelectElement | null>(null);
  const expYearRef = useRef<HTMLSelectElement | null>(null);
  const postalCodeRef = useRef<HTMLInputElement | null>(null);
  // Billing address — required by Mindbody AVS Address verification
  const billingAddressRef = useRef<HTMLInputElement | null>(null);
  const billingCityRef = useRef<HTMLInputElement | null>(null);
  const billingStateRef = useRef<HTMLInputElement | null>(null);

  // Confirm/booking
  const [boostWarning, setBoostWarning] = useState<string | null>(null);
  const bookingLock = useRef(false);

  // For someone else
  const [forSomeoneElse, setForSomeoneElse] = useState(false);
  const [guestFirstName, setGuestFirstName] = useState("");
  const [guestLastName, setGuestLastName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [isSurprise, setIsSurprise] = useState(false);

  /* -- helpers -- */
  const saveEmail = (e: string) => { try { localStorage.setItem(SAVED_EMAIL_KEY, e); } catch {} };
  const saveClientId = (id: string) => { try { localStorage.setItem(SAVED_CLIENT_KEY, id); } catch {} };
  const clearSavedEmail = () => { try { localStorage.removeItem(SAVED_EMAIL_KEY); localStorage.removeItem(SAVED_CLIENT_KEY); } catch {} };
  const handleSwitchAccount = () => {
    clearSavedEmail();
    setEmail(""); setClientId(null); setIsMember(false); setMemberTier(null);
    setMemberFirstName(null); setHasCardOnFile(false); setHomeLocation(null);
    setHasAescapeMembership(false); setHasRemedyMembership(false);
    setMemberCheckDone(false); setWelcomeShowEmail(false); setWelcomeResult(null);
    setSelectedTreatment(null); setSelectedBoosts([]); setSelectedSlot(null);
    setNeedsNameUpdate(false); setNeedsPhoneUpdate(false);
    setFirstName(""); setLastName("");
    setStep("welcome");
  };

  /* -- computed -- */
  const treatments = category === "facial" ? FACIAL_TREATMENTS : MASSAGE_TREATMENTS;
  const boosts = category === "facial" ? FACIAL_BOOSTS : MASSAGE_BOOSTS;
  const filteredTreatments = treatments.filter((t) => t.tier === treatmentTierFilter);
  const selectedPrice = selectedTreatment ? getTreatmentPrice(selectedTreatment.tier, isMember, memberTier) : 0;

  useEffect(() => { if (memberTier) setTreatmentTierFilter(memberTier); }, [memberTier]);

  // Welcome step: member check then advance to category
  const [welcomeShowEmail, setWelcomeShowEmail] = useState(false);
  const [welcomeResult, setWelcomeResult] = useState<"found" | "not_found" | "multiple" | null>(null);
  const [welcomeMultipleClients, setWelcomeMultipleClients] = useState<{firstName: string; lastName: string; clientId: string}[]>([]);

  const applyMemberData = (data: any, normalized: string) => {
    setClientId(data.clientId ?? null);
    setIsMember(data.isMember ?? false);
    setMemberTier(data.tier ?? null);
    setMemberFirstName(data.firstName ?? null);
    setHasCardOnFile(data.hasCardOnFile ?? false);
    setHomeLocation(data.homeLocation ?? null);
    setHasAescapeMembership(data.hasAescapeMembership ?? false);
    setHasRemedyMembership(data.hasRemedyMembership ?? false);
    setMemberCheckDone(true);
    if (data.clientId) saveClientId(data.clientId);
    // Pre-fill firstName/lastName from the API response so the notes-prefix
    // generator (and any visible UI) always has the full name handy. Detect
    // stub records (clientId present but blank first/last name) and force a
    // "name" step before booking.
    const existingFirst = typeof data.firstName === "string" ? data.firstName.trim() : "";
    const existingLast = typeof data.lastName === "string" ? data.lastName.trim() : "";
    if (existingFirst) setFirstName(existingFirst);
    if (existingLast) setLastName(existingLast);
    if (data.clientId && (!existingFirst || !existingLast)) {
      setNeedsNameUpdate(true);
    } else {
      setNeedsNameUpdate(false);
    }
    const hasAnyMembership = (data.isMember && data.tier) || data.hasAescapeMembership || data.hasRemedyMembership;
    if (hasAnyMembership) {
      saveEmail(normalized);
      if (data.tier) setTreatmentTierFilter(data.tier);
      setWelcomeResult("found");
      setTimeout(() => setStep("category"), 1500);
    } else {
      setWelcomeResult("not_found");
    }
  };

  const handleWelcomeMemberCheck = async () => {
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) { setError("Please enter a valid email address"); return; }
    if (emailCheck.holdSubmit()) return;
    setLoading(true); setError(null); setWelcomeResult(null);
    try {
      const res = await fetch(`/api/membership/check?email=${encodeURIComponent(normalized)}`);
      if (!res.ok) { setError("Something went wrong. Please try again or continue as a guest."); setLoading(false); return; }
      const data = await res.json();
      if (data.multipleClients?.length > 1) {
        setWelcomeMultipleClients(data.multipleClients);
        setWelcomeResult("multiple");
      } else {
        applyMemberData(data, normalized);
      }
    } catch {
      setError("Unable to check membership right now. Please try again.");
    }
    setLoading(false);
  };

  const handleWelcomeClientSelect = async (clientId: string) => {
    const normalized = normalizeEmail(email);
    setLoading(true); setError(null);
    try {
      const res = await fetch(`/api/membership/check?email=${encodeURIComponent(normalized)}&clientId=${clientId}`);
      if (!res.ok) { setError("Something went wrong. Please try again."); setLoading(false); return; }
      const data = await res.json();
      applyMemberData(data, normalized);
    } catch {
      setError("Unable to check membership right now. Please try again.");
    }
    setLoading(false);
  };

  // Optional member check from treatment step shortcut
  const handleMemberCheck = async () => {
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) { setError("Please enter a valid email address"); return; }
    if (emailCheck.holdSubmit()) return;
    setLoading(true); setError(null);
    try {
      const res = await fetch(`/api/membership/check?email=${encodeURIComponent(normalized)}`);
      if (!res.ok) { setMemberCheckDone(true); setShowMemberInput(false); setLoading(false); return; }
      const data = await res.json();
      setClientId(data.clientId ?? null);
      setIsMember(data.isMember ?? false);
      setMemberTier(data.tier ?? null);
      setMemberFirstName(data.firstName ?? null);
      setHasCardOnFile(data.hasCardOnFile ?? false);
      setHomeLocation(data.homeLocation ?? null);
      setMemberCheckDone(true);
      setShowMemberInput(false);
      // Pre-fill name state for notes prefix; flag stub if blank.
      const existingFirst = typeof data.firstName === "string" ? data.firstName.trim() : "";
      const existingLast = typeof data.lastName === "string" ? data.lastName.trim() : "";
      if (existingFirst) setFirstName(existingFirst);
      if (existingLast) setLastName(existingLast);
      if (data.clientId && (!existingFirst || !existingLast)) {
        setNeedsNameUpdate(true);
      }
      if (data.isMember && data.tier) setTreatmentTierFilter(data.tier);
    } catch {
      setMemberCheckDone(true);
      setShowMemberInput(false);
    }
    finally { setLoading(false); }
  };

  /* -- fetch full staff roster for this treatment (once, not date-dependent) -- */
  useEffect(() => {
    if (step !== "time" || !selectedTreatment) return;
    let cancelled = false;
    fetch(`/api/service/staff-list?sessionTypeId=${selectedTreatment.id}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !Array.isArray(data?.staff)) return;
        setAllTherapists(data.staff);
      })
      .catch(() => { /* fail silently — slots will still populate names */ });
    return () => { cancelled = true; };
  }, [step, selectedTreatment?.id]);

  /* -- availability -- */
  const [staffSchedules, setStaffSchedules] = useState<Record<number, { start: string; end: string }[]>>({});
  const [schedulesLoaded, setSchedulesLoaded] = useState(false);
  useEffect(() => {
    if (step !== "time" || !selectedTreatment) return;
    let cancelled = false;
    setLoading(true); setSlots([]); setSelectedSlot(null); setStaffSchedules({}); setSchedulesLoaded(false);
    fetch(`/api/service/availability?sessionTypeId=${selectedTreatment.id}&date=${selectedDate}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const newSlots: DisplaySlot[] = data.slots ?? [];
        setSlots(newSlots);
        // Note: allTherapists is populated by the staff-list fetch, not from slots
        // Only fetch staff schedules if boosts add time (needed for extension filtering)
        const extMin = selectedBoosts.reduce((s, b) => s + b.addsMinutes, 0);
        if (extMin > 0) {
          const staffIds = [...new Set(newSlots.map((s) => s.staffId).filter((id): id is number => id !== null))];
          if (staffIds.length > 0) {
            Promise.all(staffIds.map((sid) =>
              fetch(`/api/service/staff-schedule?staffId=${sid}&date=${selectedDate}`)
                .then((r) => r.json()).then((d) => ({ staffId: sid, appointments: Array.isArray(d.appointments) ? d.appointments : [] }))
                .catch(() => ({ staffId: sid, appointments: [] as { start: string; end: string }[] }))
            )).then((results) => {
              if (cancelled) return;
              const map: Record<number, { start: string; end: string }[]> = {};
              for (const r of results) map[r.staffId] = r.appointments;
              setStaffSchedules(map);
              setSchedulesLoaded(true);
            });
          } else {
            setSchedulesLoaded(true);
          }
        } else {
          setSchedulesLoaded(true);
        }
      })
      .catch(() => { if (!cancelled) setError("Failed to load availability. Please try again or call (303) 476-6150."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, selectedTreatment, selectedDate, selectedBoosts.length]);

  /* -- time-extension filtering + displayed slots -- */
  const totalExtMinutes = selectedBoosts.reduce((sum, b) => sum + b.addsMinutes, 0);
  const displayedSlots = (() => {
    // Wait for staff schedules before showing slots when boosts add time
    if (totalExtMinutes > 0 && !schedulesLoaded) return [];
    let s = slots;

    // Filter out slots where time-extension boosts won't fit
    if (totalExtMinutes > 0 && selectedTreatment) {
      const staffLastSlot: Record<number, Date> = {};
      for (const sl of slots) {
        if (sl.staffId === null) continue;
        const t = parseMindbodyDateTime(sl.startDateTime);
        if (!staffLastSlot[sl.staffId] || t > staffLastSlot[sl.staffId]) staffLastSlot[sl.staffId] = t;
      }

      s = s.filter((slot) => {
        const slotStart = parseMindbodyDateTime(slot.startDateTime);
        const serviceEnd = new Date(slotStart);
        serviceEnd.setMinutes(serviceEnd.getMinutes() + selectedTreatment.durationMinutes);
        const extensionsEnd = new Date(serviceEnd);
        extensionsEnd.setMinutes(extensionsEnd.getMinutes() + totalExtMinutes);

        // Don't allow if extensions run past closing time
        const closingHour = getClosingHour("denver-larimer", slotStart.getDay());
        const closing = new Date(slotStart);
        closing.setHours(closingHour, 0, 0, 0);
        if (extensionsEnd > closing) return false;

        // Don't allow if extensions run past therapist's shift end
        if (slot.staffId !== null) {
          const lastSlot = staffLastSlot[slot.staffId];
          if (lastSlot) {
            const shiftEnd = new Date(lastSlot);
            shiftEnd.setMinutes(shiftEnd.getMinutes() + selectedTreatment.durationMinutes);
            if (extensionsEnd > shiftEnd) return false;
          }

          // Check against staff's next booked appointment
          const appts = staffSchedules[slot.staffId];
          if (appts && appts.length > 0) {
            const nextAppt = appts.map((a) => parseMindbodyDateTime(a.start)).filter((start) => start > serviceEnd).sort((a, b) => a.getTime() - b.getTime())[0];
            if (nextAppt && extensionsEnd > nextAppt) return false;
          }
        }
        return true;
      });
    }

    if (filteredTherapist !== null) s = s.filter((sl) => sl.staffId === filteredTherapist);
    const req = selectedBoosts.map((b) => b.resourceId).filter((r): r is number => r !== undefined);
    const hasResourceData = s.some((sl) => sl.availableResourceIds.length > 0);
    if (req.length > 0 && hasResourceData) s = s.filter((sl) => req.every((r) => sl.availableResourceIds.includes(r)));
    // No therapist filter: collapse same-time slots and rotate the assignee
    // so ties don't always go to the lowest staff ID
    if (filteredTherapist === null) s = rotateSameTimeSlots(s);
    return s;
  })();

  const grouped = groupByPartOfDay(
    displayedSlots,
    (s) => parseMindbodyDateTime(s.startDateTime).getHours()
  );

  /* -- Aescape fallback on full or thin days (Jocelyn, 10/21) --
     When the chosen day has no (or 2 or fewer) massage/facial times, offer the closest Aescape
     length (45 for 50-min treatments, else 60) at the times nearest what the guest was looking at:
     the time they picked before changing days, else the few times still open, else one per part of
     the day. Each time is one tap into the Aescape flow (?session&date&at&go=1 preselects it and
     continues; a saved guest with a card on file lands on the confirm screen). Read-only
     availability check. Never for maternity treatments (Aescape isn't for pregnancy). */
  const lastPickedMinute = useRef<number | null>(null);
  useEffect(() => {
    if (!selectedSlot) return;
    const d = parseMindbodyDateTime(selectedSlot.startDateTime);
    lastPickedMinute.current = d.getHours() * 60 + d.getMinutes();
  }, [selectedSlot]);
  const fallbackDay =
    step === "time" &&
    !loading &&
    !(totalExtMinutes > 0 && !schedulesLoaded) &&
    !!selectedTreatment &&
    !/maternity/i.test(selectedTreatment.name) &&
    displayedSlots.length <= 2;
  const openSlotKey = displayedSlots.map((sl) => sl.startDateTime.slice(11, 16)).join(",");
  const [aescapeFallback, setAescapeFallback] = useState<{
    session: string;
    minutes: number;
    date: string;
    times: { at: string; label: string }[];
    failed?: boolean;
  } | null>(null);
  useEffect(() => {
    setAescapeFallback(null);
    if (!fallbackDay || !selectedTreatment) return;
    let cancelled = false;
    const sixty = selectedTreatment.durationMinutes > 50;
    const session = sixty ? "60" : "45";
    const minutes = sixty ? 60 : 45;
    const date = selectedDate;
    const now = parseMindbodyDateTime(new Date().toLocaleString("sv-SE", { timeZone: "America/Denver" }).replace(" ", "T"));
    fetch(`/api/aescape/availability?sessionTypeId=${sixty ? 93 : 94}&date=${date}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (!Array.isArray(data?.windows)) {
          setAescapeFallback({ session, minutes, date, times: [], failed: true });
          return;
        }
        // Same 10-min grid as book-aescape, so ?at= always finds the time there
        const times: Date[] = [];
        for (const w of data.windows as { start: string; bookableEnd: string }[]) {
          const c = parseMindbodyDateTime(w.start);
          const last = parseMindbodyDateTime(w.bookableEnd);
          const rem = c.getMinutes() % 10;
          c.setMinutes(c.getMinutes() + (rem ? 10 - rem : 0), 0, 0);
          for (; c <= last; c.setMinutes(c.getMinutes() + 10)) if (c.getTime() >= now.getTime() + 30 * 60000) times.push(new Date(c));
        }
        const mins = (d: Date) => d.getHours() * 60 + d.getMinutes();
        const targets =
          lastPickedMinute.current !== null
            ? [lastPickedMinute.current]
            : openSlotKey
              ? openSlotKey.split(",").map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)))
              : [];
        let pick: Date[] = [];
        if (targets.length) {
          const dist = (d: Date) => Math.min(...targets.map((t) => Math.abs(mins(d) - t)));
          for (const t of [...times].sort((a, b) => dist(a) - dist(b))) {
            if (pick.every((p) => Math.abs(mins(p) - mins(t)) >= 30)) pick.push(t);
            if (pick.length === 3) break;
          }
        } else {
          pick = [times.find((t) => t.getHours() < 12), times.find((t) => t.getHours() >= 12 && t.getHours() < 17), times.find((t) => t.getHours() >= 17)].filter(
            (t): t is Date => !!t
          );
          for (const t of times) {
            if (pick.length >= 3) break;
            if (pick.every((p) => Math.abs(mins(p) - mins(t)) >= 30)) pick.push(t);
          }
        }
        pick.sort((a, b) => a.getTime() - b.getTime());
        setAescapeFallback({
          session,
          minutes,
          date,
          times: pick.map((t) => {
            const at = `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
            return { at, label: formatTime12h(`${date}T${at}:00`) };
          }),
        });
      })
      .catch(() => {
        if (!cancelled) setAescapeFallback({ session, minutes, date, times: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fallbackDay, selectedDate, selectedTreatment?.id, openSlotKey]);

  // Tracking (12/21/2026): "aescape-fallback-shown" once per day looked at when the Aescape times
  // card is on screen (variant = category); the tap is "aescape-fallback-tap". The link carries
  // &from=fallback so the Aescape flow records "from-fallback" and "fallback-booked" (done screen).
  const fallbackShownRef = useRef<Set<string>>(new Set());
  const fallbackCardVisible = !!aescapeFallback && !aescapeFallback.failed && aescapeFallback.times.length > 0 && !loading && (displayedSlots.length === 0 || !selectedSlot);
  useEffect(() => {
    if (!fallbackCardVisible || !aescapeFallback) return;
    const key = `${category}:${aescapeFallback.date}`;
    if (fallbackShownRef.current.has(key)) return;
    fallbackShownRef.current.add(key);
    trackStep("service", "aescape-fallback-shown", category);
  }, [fallbackCardVisible, aescapeFallback, category]);

  const fallbackDayLabel =
    selectedDate === formatISO(today)
      ? "today"
      : new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const aescapeFallbackCard = !aescapeFallback ? null : aescapeFallback.failed ? (
    <Link
      href="/locations/denver-larimer/book-aescape"
      className="mt-2 w-full flex items-center justify-center gap-2 rounded-xl border border-[#4A776D]/30 bg-[#4A776D]/5 hover:bg-[#4A776D]/10 px-4 py-3 text-sm font-semibold text-[#113D33] transition focus:outline-none focus:ring-2 focus:ring-[#4A776D]/30"
    >
      <span>Try <span className="text-[#4A776D]">Aescape AI Massage</span>, often same-day availability</span>
      <span className="text-[#4A776D]">&rarr;</span>
    </Link>
  ) : aescapeFallback.times.length === 0 ? null : (
    <div className="rounded-2xl border border-[#4A776D]/30 bg-[#4A776D]/5 p-4 text-left">
      <p className="font-semibold text-[#113D33]">
        {displayedSlots.length === 0
          ? `No ${category} times left ${fallbackDayLabel === "today" ? "today" : `on ${fallbackDayLabel}`}.`
          : `Only ${displayedSlots.length} ${category} ${displayedSlots.length === 1 ? "time" : "times"} left ${fallbackDayLabel === "today" ? "today" : `on ${fallbackDayLabel}`}.`}
      </p>
      <p className="mt-1 text-sm text-[#113D33]/70">
        {category === "facial"
          ? `Want a reset that day instead? A ${aescapeFallback.minutes}-minute Aescape robotic massage is open:`
          : `A ${aescapeFallback.minutes}-minute Aescape robotic massage is open that day:`}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {aescapeFallback.times.map((t) => (
          <Link
            key={t.at}
            href={`/locations/denver-larimer/book-aescape/?session=${aescapeFallback.session}&date=${aescapeFallback.date}&at=${t.at}&go=1&from=fallback`}
            data-track={`aescape_fallback ${t.at}`}
            onClick={() => { trackCrossSell(category, "aescape_fallback"); trackStep("service", "aescape-fallback-tap", category); }}
            className="rounded-xl bg-white py-3 text-center text-sm font-semibold text-[#113D33] shadow-sm hover:shadow-md transition-shadow focus:outline-none focus:ring-2 focus:ring-[#113D33]/40"
          >
            {t.label}
          </Link>
        ))}
      </div>
      <p className="mt-2 text-xs text-[#113D33]/75">Tap a time to book it on Aescape. Compression apparel is provided at check-in.</p>
    </div>
  );

  /* ----------------------------------------------------------------
     HANDLERS
  ---------------------------------------------------------------- */

  const handleCategorySelect = (cat: Category) => { setCategory(cat); setSelectedTreatment(null); setSelectedBoosts([]); setActiveConcern(null); setStep("treatment"); window.dataLayer?.push({ event: "booking_start", booking_flow: cat }); };


  const proceedWithTreatment = (t: Treatment) => { setSelectedTreatment(t); setSelectedBoosts([]); window.dataLayer?.push({ event: "booking_service_selected", booking_flow: category, service_name: t.name, service_tier: t.tier }); setStep(BOOST_LIMITS[t.tier] === 0 ? "time" : "boosts"); };
  // Maternity massage is contraindicated in the first trimester — staff asked
  // for an explicit confirmation at booking (two first-trimester bookings
  // slipped through in one week, July 2026). Guests who aren't past week 13
  // get a one-tap pivot to facials, which are first-trimester friendly.
  const handleTreatmentSelect = (t: Treatment) => {
    if (/maternity/i.test(t.name)) {
      setMaternityConfirmFor(t);
      window.dataLayer?.push({ event: "maternity_confirm_shown", booking_flow: category });
      return;
    }
    proceedWithTreatment(t);
  };
  const boostLimit = selectedTreatment ? BOOST_LIMITS[selectedTreatment.tier] ?? 2 : 2;
  const handleBoostToggle = (boost: Boost) => {
    setSelectedBoosts((prev) => {
      const alreadySelected = prev.find((b) => b.id === boost.id);
      if (alreadySelected) return prev.filter((b) => b.id !== boost.id);
      if (prev.length >= boostLimit) return prev; // at limit
      // Remove any existing boost from the same family (can't have LED + LED Plus)
      const withoutSameFamily = prev.filter((b) => b.family !== boost.family);
      return [...withoutSameFamily, boost];
    });
  };
  const handleBoostsContinue = () => { window.dataLayer?.push({ event: "booking_boosts_done", booking_flow: category, boosts: selectedBoosts.map((b) => b.name) }); setStep("time"); };

  const handleTimeContinue = (forWaitlist = false) => {
    if (!selectedSlot && !forWaitlist) return;
    window.dataLayer?.push({ event: "booking_time_selected", booking_flow: category, booking_date: selectedDate });
    // Stub returning client (clientId but blank name) — collect name before
    // anything else. Defense against booking under a nameless profile, which
    // creates schedule entries with no first/last on the calendar.
    if (memberCheckDone && clientId && needsNameUpdate) {
      window.dataLayer?.push({ event: "booking_email_entered", booking_flow: category, client_type: "returning", is_member: isMember });
      if (hasCardOnFile) {
        setCardContext(null);
      } else {
        setCardContext("add_card");
      }
      setStep("name");
      return;
    }
    // If member already identified via shortcut and has card on file, skip to confirm
    if (memberCheckDone && hasCardOnFile && clientId) {
      window.dataLayer?.push({ event: "booking_email_entered", booking_flow: category, client_type: "returning", is_member: isMember });
      window.dataLayer?.push({ event: "booking_card_entered", booking_flow: category, card_source: "on_file" });
      setStep("confirm");
      return;
    }
    // If member identified but no card, go to account with card form
    if (memberCheckDone && clientId) {
      setCardContext("add_card");
      setStep("account");
      return;
    }
    // If member identified but new client
    if (memberCheckDone && !clientId) {
      setCardContext("create_account");
      setStep("account");
      return;
    }
    // Default: go to account for email entry
    setCardContext(null);
    setStep("account");
  };

  /* Waitlist entry point (full day): placeholder slot, then the normal account / card path. */
  const startWaitlist = () => {
    if (!selectedTreatment) return;
    trackStep("service", "waitlist-start", `${category}-${selectedTreatment.id}`);
    window.dataLayer?.push({ event: "booking_waitlist_start", booking_flow: category, booking_date: selectedDate });
    setWaitlistMode(true);
    setWaitlistTime("any");
    setSelectedSlot({
      startDateTime: `${selectedDate}T12:00:00`,
      staffId: filteredTherapist,
      staffName: filteredTherapist !== null ? allTherapists.find((t) => t.id === filteredTherapist)?.name ?? null : null,
      availableResourceIds: [],
    });
    handleTimeContinue(true);
  };
  // Back on the time step means the guest is choosing again: drop the placeholder.
  useEffect(() => {
    if (step === "time" && waitlistMode) {
      setWaitlistMode(false);
      setSelectedSlot(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // Account step: email check + card handling
  const handleAccountEmailSubmit = async () => {
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) { setError("Please enter a valid email address"); return; }
    if (emailCheck.holdSubmit()) return;
    setLoading(true); setError(null);
    try {
      const res = await fetch(`/api/membership/check?email=${encodeURIComponent(normalized)}`);
      if (res.ok) {
        const data = await res.json();
        setClientId(data.clientId ?? null);
        setIsMember(data.isMember ?? false);
        setMemberTier(data.tier ?? null);
        setMemberFirstName(data.firstName ?? null);
        setHasCardOnFile(data.hasCardOnFile ?? false);
        setHomeLocation(data.homeLocation ?? null);
        setMemberCheckDone(true);
        saveEmail(normalized);
        window.dataLayer?.push({ event: "booking_email_entered", booking_flow: category, client_type: data.found ? "returning" : "new", is_member: data.isMember ?? false });
        // Pre-fill name state for notes prefix; detect stubs (blank name)
        const existingFirst = typeof data.firstName === "string" ? data.firstName.trim() : "";
        const existingLast = typeof data.lastName === "string" ? data.lastName.trim() : "";
        if (existingFirst) setFirstName(existingFirst);
        if (existingLast) setLastName(existingLast);
        const stubMissingName = !!data.clientId && (!existingFirst || !existingLast);
        // Returning client with no phone on file: prompt for it (SMS reminders +
        // front-desk contact). New clients already give a phone at the card step.
        const missingPhone = !!data.clientId && data.hasPhone === false;
        if (stubMissingName || missingPhone) {
          if (stubMissingName) setNeedsNameUpdate(true);
          if (missingPhone) setNeedsPhoneUpdate(true);
          // If they have a card on file, "name" step will route to "confirm"
          // afterward. Otherwise, route to account/add_card to collect a card.
          if (data.hasCardOnFile) {
            setCardContext(null);
          } else {
            setCardContext("add_card");
          }
          setStep("name");
          return;
        }
        // If member with card on file — skip straight to confirm
        if (data.hasCardOnFile && data.clientId) {
          window.dataLayer?.push({ event: "booking_card_entered", booking_flow: category, card_source: "on_file" });
          setCardContext(null);
          setStep("confirm");
          return;
        }
        // Known client but no card
        if (data.clientId) {
          setCardContext("add_card");
        } else {
          setCardContext("create_account");
        }
      } else {
        // API error — continue as unknown
        setCardContext("create_account");
        setMemberCheckDone(true);
      }
    } catch {
      setCardContext("create_account");
      setMemberCheckDone(true);
    }
    finally { setLoading(false); }
  };

  const clearCardRefs = () => {
    if (cardHolderRef.current) cardHolderRef.current.value = "";
    if (cardNumberRef.current) cardNumberRef.current.value = "";
    if (expMonthRef.current) expMonthRef.current.value = "";
    if (expYearRef.current) expYearRef.current.value = "";
    if (postalCodeRef.current) postalCodeRef.current.value = "";
    if (billingAddressRef.current) billingAddressRef.current.value = "";
    if (billingCityRef.current) billingCityRef.current.value = "";
    if (billingStateRef.current) billingStateRef.current.value = "";
  };

  const validateCardFields = (): string | null => {
    const holder = cardHolderRef.current?.value?.trim() ?? "";
    const digits = onlyDigits(cardNumberRef.current?.value ?? "");
    const month = expMonthRef.current?.value ?? "";
    const year = expYearRef.current?.value ?? "";
    const postal = postalCodeRef.current?.value?.trim() ?? "";
    const billingAddress = billingAddressRef.current?.value?.trim() ?? "";
    const billingCity = billingCityRef.current?.value?.trim() ?? "";
    const billingState = billingStateRef.current?.value?.trim() ?? "";
    if (!holder) return "Name on card is required";
    if (digits.length < 13 || digits.length > 19) return "Invalid card number";
    if (!luhnCheck(digits)) return "Invalid card number";
    if (!month || !year) return "Expiration date is required";
    if (new Date(parseInt(year), parseInt(month), 0) < new Date()) return "Card is expired";
    if (!billingAddress) return "Billing street address is required";
    if (!billingCity) return "Billing city is required";
    if (!billingState) return "Billing state is required";
    if (postal.length < 3) return "Postal code is required";
    return null;
  };

  const handleSaveCardAndContinue = async () => {
    const err = validateCardFields();
    if (err) { setError(err); return; }
    setCardSaving(true); setError(null);
    const cardHolder = cardHolderRef.current?.value?.trim() ?? "";
    const digits = onlyDigits(cardNumberRef.current?.value ?? "");
    const expMonth = expMonthRef.current?.value ?? "";
    const expYear = expYearRef.current?.value ?? "";
    const postalCode = postalCodeRef.current?.value?.trim() ?? "";
    const address = billingAddressRef.current?.value?.trim() ?? "";
    const city = billingCityRef.current?.value?.trim() ?? "";
    const stateCode = billingStateRef.current?.value?.trim() ?? "";
    const cardType = detectCardType(digits);
    try {
      if (cardContext === "create_account") {
        if (!firstName.trim() || !lastName.trim() || !mobilePhone.trim()) { setError("First name, last name, and phone are required"); setCardSaving(false); return; }
        const phoneDigits = mobilePhone.replace(/\D/g, "");
        if (phoneDigits.length < 10) { setError("Please enter a valid phone number (at least 10 digits)"); setCardSaving(false); return; }
        const res = await fetch("/api/mindbody/add-client-with-card", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ firstName: firstName.trim(), lastName: lastName.trim(), email: normalizeEmail(email), mobilePhone: mobilePhone.trim(), cardNumber: digits, expMonth, expYear, postalCode, cardHolder, cardType, address, city, state: stateCode, sendPromotionalEmails: marketingOptIn, sendPromotionalTexts: marketingOptIn }) });
        const data = await res.json();
        if (!res.ok) {
          // If the client was created in Mindbody but the card silently failed,
          // switch into "add_card" mode so the next retry uses /update-client-card
          // (avoids "duplicate email" errors on retry).
          if (data?.cardSaveFailed && data?.clientId) {
            setClientId(String(data.clientId));
            setCardContext("add_card");
          }
          throw new Error(data?.error ?? "Failed to create account");
        }
        setClientId(data.clientId);
      } else {
        const res = await fetch("/api/mindbody/update-client-card", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientId, cardNumber: digits, expMonth, expYear, postalCode, cardHolder, cardType, address, city, state: stateCode, firstName: firstName.trim(), lastName: lastName.trim() }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error ?? "Failed to save card");
      }
      clearCardRefs();
      window.dataLayer?.push({ event: "booking_card_entered", booking_flow: category });
      setStep("confirm");
    } catch (e: any) { setError(e?.message ?? "Failed to save card. Call (303) 476-6150 for help."); }
    finally { setCardSaving(false); }
  };

  const handleSaveNameAndContinue = async () => {
    setError(null);
    if (!clientId) { setError("Missing client ID. Please start again."); setStep("welcome"); return; }
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedPhone = mobilePhone.trim();
    if (!trimmedFirst || !trimmedLast) { setError("Please enter your first and last name."); return; }
    if (needsPhoneUpdate && trimmedPhone.replace(/\D/g, "").length < 10) { setError("Please enter a valid mobile phone number."); return; }
    setNameSaving(true);
    try {
      const res = await fetch("/api/mindbody/update-client", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          firstName: trimmedFirst,
          lastName: trimmedLast,
          ...(needsPhoneUpdate ? { mobilePhone: trimmedPhone } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "We couldn't save your name. Please try again.");
      setNeedsNameUpdate(false);
      setNeedsPhoneUpdate(false);
      // Route forward: if we still need a card, go to account/add_card.
      // Otherwise (card on file) jump straight to confirm.
      if (cardContext === "add_card") {
        setStep("account");
      } else {
        window.dataLayer?.push({ event: "booking_card_entered", booking_flow: category, card_source: "on_file" });
        setStep("confirm");
      }
    } catch (e: any) { setError(e?.message ?? "Something went wrong."); }
    finally { setNameSaving(false); }
  };

  /* -- Week-strip availability dots: one ?days=7 request per shown week
     (and specialist filter), cached; see lib/useWeekAvailability.ts -- */
  const weekAvail = useWeekAvailability(
    step === "time" && selectedTreatment ? `${selectedTreatment.id}|${formatISO(weekStart)}|${filteredTherapist ?? "any"}` : null,
    async () => {
      if (!selectedTreatment) return null;
      const res = await fetch(`/api/service/availability?sessionTypeId=${selectedTreatment.id}&date=${formatISO(weekStart)}&days=7${filteredTherapist ? `&staffId=${filteredTherapist}` : ""}`);
      if (!res.ok) return null;
      const data = await res.json();
      const open = new Set<string>((Array.isArray(data.slots) ? data.slots : []).map((sl: { startDateTime: string }) => sl.startDateTime.slice(0, 10)));
      return toDayAvailability(weekIsoDays(weekStart), open, !!data.partial);
    }
  );

  // First-party funnel (lib/ops): each step + the treatment picked + errors shown + value at done.
  useFlowTrack(
    "service",
    // Waitlist joins count as their own steps (wl-account ... waitlisted) so they never inflate the booking funnel.
    waitlistMode && step !== "time" && step !== "waitlisted" ? `wl-${step}` : step,
    selectedTreatment ? `${category}-${selectedTreatment.id}` : category,
    error,
    selectedTreatment ? TIER_PRICING[selectedTreatment.tier].dropIn + selectedBoosts.reduce((sum, b) => sum + parseInt(b.dropInPrice.replace("$", ""), 10), 0) : undefined
  );
  // Detail for the dashboard's Booking card (who they are, saved card or new, failed Book taps, going back). Watches state only.
  useBookingDetail("service", { step, cardContext, lookup: welcomeResult, variant: selectedTreatment ? `${category}-${selectedTreatment.id}` : category });

  /* Waitlist offer seen: once per treatment + date + specialist the card is shown for. Same
     condition as the card on the time step. */
  const waitlistOffered =
    step === "time" && !loading && !(totalExtMinutes > 0 && !schedulesLoaded) && displayedSlots.length === 0 &&
    !!selectedTreatment && !/maternity/i.test(selectedTreatment.name);
  const waitlistOfferSeen = useRef(new Set<string>());
  useEffect(() => {
    if (!waitlistOffered || !selectedTreatment) return;
    const key = `${selectedTreatment.id}|${selectedDate}|${filteredTherapist ?? "any"}`;
    if (waitlistOfferSeen.current.has(key)) return;
    waitlistOfferSeen.current.add(key);
    trackStep("service", "waitlist-offered", `${category}-${selectedTreatment.id}`);
    window.dataLayer?.push({ event: "booking_waitlist_offered", booking_flow: category, booking_date: selectedDate });
  }, [waitlistOffered, selectedTreatment, selectedDate, filteredTherapist, category]);

  /* -- "Complete your visit" suggestion on the confirmation screen --
     First fit wins (see lib/postBookingSuggestion.ts): Aescape warm-up
     before a massage, else Remedy Room after, else the other service the
     same day. Read-only availability checks; no fit means plain buttons.
     Fetched in parallel with the booking call (handleFinalConfirmAndBook) so
     the confirmation screen appears with its card already in place. */
  const [suggestion, setSuggestion] = useState<PostBookingSuggestion | null>(null);

  const handleFinalConfirmAndBook = async () => {
    if (bookingLock.current) return;
    bookingLock.current = true;
    if (forSomeoneElse && guestPhone.trim()) {
      const guestPhoneDigits = guestPhone.replace(/\D/g, "");
      if (guestPhoneDigits.length < 10) { setError("Please enter a valid guest phone number (at least 10 digits)"); bookingLock.current = false; return; }
    }
    window.dataLayer?.push({ event: "booking_confirmed", booking_flow: category });
    setStep("booking"); setError(null);
    // "Complete your visit" check runs alongside the booking (read-only), so
    // the confirmation shows up with its card instead of popping it in after.
    const suggestionPromise = findPostBookingSuggestion({
      category,
      startDateTime: selectedSlot!.startDateTime,
      totalMinutes: (selectedTreatment?.durationMinutes ?? 0) + selectedBoosts.reduce((sum, b) => sum + b.addsMinutes, 0),
    }).catch(() => null);
    try {
      // Prepend booker name + Mountain Time stamp so front desk can recover
      // the booker from notes if the Mindbody calendar entry ever shows blank
      // (defense-in-depth for the rare case where MB silently drops a name).
      const fn = firstName.trim();
      const ln = lastName.trim();
      const fullName = [fn, ln].filter(Boolean).join(" ").trim();
      const bookerLabel = fullName || email.trim() || "(unknown)";
      const bookedAt = new Date().toLocaleString("en-US", { timeZone: "America/Denver", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
      const noteParts = [
        `Booked: ${bookerLabel} \u00B7 ${bookedAt} MT \u2014 ${selectedTreatment?.name}`,
        `Booked online (NEW)`,
      ];
      if (forSomeoneElse && guestFirstName && guestPhone) {
        noteParts.push(`BOOKING FOR: ${[guestFirstName, guestLastName].filter(Boolean).join(" ")}`, `Phone: ${guestPhone}`);
        if (guestEmail) noteParts.push(`Email: ${guestEmail}`);
        if (isSurprise) noteParts.push("\u26A0\uFE0F SURPRISE \u2014 do not contact guest");
      }
      const res = await fetch("/api/service/book", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, sessionTypeId: selectedTreatment!.id, startDateTime: selectedSlot!.startDateTime, staffId: selectedSlot!.staffId, staffRequested: filteredTherapist !== null, addOnIds: selectedBoosts.map((b) => b.id), notes: noteParts.join(" | "), gclid: readGclid(), ...readPartner() }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Booking failed");
      if (data.addOns?.some((a: any) => !a.success)) setBoostWarning("Some boosts couldn\u2019t be added automatically. Call (303) 476-6150 to add them.");
      // Compute booking value (drop-in equivalent — represents business value of booking,
      // independent of whether customer paid via membership or per-visit)
      const bookingValueTreatment = selectedTreatment ? TIER_PRICING[selectedTreatment.tier].dropIn : 0;
      const bookingValueBoosts = selectedBoosts.reduce((sum, b) => sum + parseInt(b.dropInPrice.replace("$", ""), 10), 0);
      const bookingValue = bookingValueTreatment + bookingValueBoosts;
      const txnTimestamp = Date.now();
      // Fire conversions
      const gtagFn = (window as any).gtag;
      if (typeof gtagFn === "function") {
        gtagFn("event", "conversion", { send_to: "AW-17421817568/T3o8CK-LoukbEOCtr_NA", transaction_id: `${clientId}-${txnTimestamp}`, value: bookingValue, currency: "USD" });
        gtagFn("event", "conversion", { send_to: "AW-17421817568/ArEMCLWJ0P0bEOCtr_NA", transaction_id: `${clientId}-${txnTimestamp}-svc`, value: bookingValue, currency: "USD" });
      }
      window.dataLayer?.push({ event: "service_booking_complete", booking_flow: category, service_name: selectedTreatment?.name, service_tier: selectedTreatment?.tier, member_tier: memberTier ?? "none", is_member: isMember, value: bookingValue, currency: "USD", ...partnerParam() });
      // Never hold the confirmation more than 2.5s for the suggestion.
      setSuggestion(await Promise.race([suggestionPromise, new Promise<null>((r) => setTimeout(() => r(null), 2500))]));
      setStep("done");
    } catch (e: any) { setError(e?.message ? `${e.message} Call (303) 476-6150 to complete your booking.` : "Booking failed. Call (303) 476-6150 to complete your booking."); setStep("confirm"); }
    finally { bookingLock.current = false; }
  };

  /* Waitlist: same last step as a booking, but joins Mindbody's appointment waitlist for the
     day (no time, no boosts, nothing booked or charged). See app/api/service/waitlist. */
  const handleJoinWaitlist = async () => {
    if (bookingLock.current || !selectedTreatment || !clientId) return;
    bookingLock.current = true;
    setStep("booking"); setError(null);
    try {
      const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ") || email.trim() || "(unknown)";
      const joinedAt = new Date().toLocaleString("en-US", { timeZone: "America/Denver", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
      const timeNote = WAITLIST_TIMES.find((t) => t.key === waitlistTime)?.note;
      const notes = [
        `Website waitlist: ${fullName} \u00B7 ${joinedAt} MT`,
        timeNote ? `Prefers: ${timeNote}` : "",
        selectedBoosts.length ? `Wanted boosts: ${selectedBoosts.map((b) => b.name).join(", ")}` : "",
      ].filter(Boolean).join(" | ");
      const res = await fetch("/api/service/waitlist", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, sessionTypeId: selectedTreatment.id, date: selectedDate, staffId: filteredTherapist, timePref: waitlistTime, notes }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "We couldn't add you to the waitlist just now.");
      window.dataLayer?.push({ event: "booking_waitlist_joined", booking_flow: category, service_name: selectedTreatment.name, booking_date: selectedDate, is_member: isMember, time_pref: waitlistTime });
      setStep("waitlisted");
    } catch (e: any) {
      setError(`${e?.message || "We couldn't add you to the waitlist just now."} Call (303) 476-6150 and we'll add you.`);
      setStep("confirm");
    } finally { bookingLock.current = false; }
  };

  const handleBack = () => {
    setError(null);
    if (step === "account" && cardContext) {
      // If on card form within account, go back to email portion
      // But if email was already entered via treatment shortcut, go back to time
      if (memberCheckDone && email) {
        setStep("time");
        return;
      }
      setCardContext(null);
      return;
    }
    const map: Partial<Record<Step, Step>> = { category: "welcome", treatment: "category", boosts: "treatment", time: "boosts", account: "time", name: "time", confirm: "account" };
    let prev = map[step];
    // If member with card on file skipped account, back from confirm goes to time
    // (or "name" if a stub-update is still required before booking)
    if (step === "confirm" && isMember && hasCardOnFile) prev = needsNameUpdate ? "name" : "time";
    // Skip boosts step for Ultimate (0 boosts allowed)
    if (prev === "boosts" && selectedTreatment && BOOST_LIMITS[selectedTreatment.tier] === 0) prev = "treatment";
    if (prev) setStep(prev);
  };


  /* -- styles (matched to book-service) -- */
  const inputClass = "w-full rounded-xl border border-[#113D33]/20 bg-white px-4 py-3 text-[#113D33] placeholder:text-[#113D33]/70 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 text-base transition-shadow duration-200";
  const primaryBtn = "w-full rounded-full bg-[#113D33] text-white py-4 text-lg font-semibold hover:bg-[#0e3029] active:scale-[0.98] transition-all duration-200 disabled:opacity-30 disabled:active:scale-100 shadow-lg";
  const secondaryBtn = "w-full rounded-full border-2 border-[#113D33] text-[#113D33] py-3 text-base font-semibold hover:bg-[#113D33] hover:text-white active:scale-[0.98] transition-all duration-200";

  /* (progress bar is rendered by ProgressBarNew component) */

  /* ================================================================
     RENDER
  ================================================================ */

  return (
    <div className="min-h-screen bg-[#F7F4E9] font-vance">
      {/* Hide Attentive's "$40 Off" chip + Bowtie chat while booking: they cover
          the sticky CTA on mobile and the first-visit offer is irrelevant (and
          locals/first-visit-only) once a guest is in the funnel. Restored on unmount. */}
      <HideFloatingWidgets />
      {/* Sticky header — matches book-service: top-[56px] to sit below nav */}
      {step !== "welcome" && step !== "done" && step !== "waitlisted" && (
        <div
          data-booking-header="true"
          className="sticky top-[56px] z-30 border-b border-[#113D33]/10 bg-[#F7F4E9]/95 backdrop-blur-md"
        >
          <div className="max-w-3xl mx-auto px-4 py-3">
            <div className="flex items-center justify-between mb-2">
              {step !== "booking" && step !== "category" ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-[#113D33] hover:bg-[#113D33]/5 active:bg-[#113D33]/10 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#113D33]/25"
                  aria-label="Go back"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                  <span className="font-medium">Back</span>
                </button>
              ) : (
                <span className="w-16" />
              )}
              <div className="text-sm font-semibold text-[#113D33]" aria-live="polite">
                {step === "category" ? "" :
                 step === "treatment" ? "" :
                 step === "boosts" ? "Customize with boosts" :
                 step === "time" ? "Pick your specialist & time" :
                 step === "account" ? (cardContext ? (cardContext === "create_account" ? "Create your account" : "Payment details") : "Your account") :
                 step === "name" ? "Confirm your name" :
                 step === "confirm" ? (waitlistMode ? "Join the waitlist" : "Review and confirm") :
                 step === "booking" ? (waitlistMode ? "Joining the waitlist" : "Booking your appointment") : ""}
              </div>
              <span className="w-16" />
            </div>
            {step !== "booking" && (
              <ProgressBarNew step={step} />
            )}
          </div>
        </div>
      )}

      <div className={`px-4 pb-20 ${step === "welcome" ? "pt-16 md:pt-20" : "pt-24 md:pt-28"}`}>
        <div ref={stepContentRef} tabIndex={-1} className={`focus:outline-none mx-auto ${step === "welcome" || step === "category" || step === "treatment" ? "max-w-3xl" : "max-w-xl"}`}>
        {/* Error banner */}
        <AnimatePresence>
          {error && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
              role="alert" className="mb-4 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-red-700 text-sm flex items-start justify-between gap-2">
              <span dangerouslySetInnerHTML={{ __html: error.replace(/\(303\) 476-6150/g, '<a href="tel:+13034766150" class="underline font-semibold">(303) 476-6150</a>') }} />
              <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600 shrink-0">&times;</button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Persistent identity banner — members + remembered guests */}
        {memberCheckDone && clientId && ["category", "treatment", "boosts", "time", "account", "confirm"].includes(step) && (
          <div className={`mb-4 flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 ${(isMember || hasAescapeMembership || hasRemedyMembership) ? "bg-[#113D33] text-white" : "bg-white border border-[#113D33]/10 text-[#113D33]"}`}>
            {(isMember || hasAescapeMembership || hasRemedyMembership) && <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
            <p className="text-sm">
              <span className="font-bold">{memberFirstName ?? email}</span>
              {isMember && memberTier && <> · <span className="capitalize font-semibold">{memberTier}</span> Member</>}
              {hasAescapeMembership && !isMember && <> · <span className="font-semibold">Aescape Member</span></>}
              {hasRemedyMembership && !isMember && <> · <span className="font-semibold">Remedy Room Member</span></>}
              {homeLocation && <span className={(isMember || hasAescapeMembership || hasRemedyMembership) ? "text-white/60 ml-1" : "text-[#113D33]/75 ml-1"}>· {homeLocation}</span>}
            </p>
            <button onClick={handleSwitchAccount} className={`text-xs underline underline-offset-2 ml-2 ${(isMember || hasAescapeMembership || hasRemedyMembership) ? "text-white/70 hover:text-white" : "text-[#113D33]/75 hover:text-[#113D33]"}`}>Switch</button>
          </div>
        )}

        {/* ===== WELCOME ===== */}
        {step === "welcome" && loading && (
          <div className="text-center pt-24">
            <div className="inline-block w-8 h-8 border-3 border-[#113D33]/20 border-t-[#113D33] rounded-full animate-spin" />
            <p className="mt-3 text-sm text-[#113D33]/75">Loading your account...</p>
          </div>
        )}
        {step === "welcome" && !loading && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center pt-8 md:pt-12">
            <p className="text-sm md:text-base uppercase tracking-[0.2em] text-[#4A776D] mb-4">Sway Wellness Spa</p>
            <SwayCurve width={150} strokeWidth={2.2} animate className="text-[#4A776D]/85 mx-auto block mb-5" />
            <h1 className="text-3xl md:text-5xl font-semibold tracking-tight text-[#113D33] mb-3 leading-tight">Book Your Experience</h1>
            <p className="text-base md:text-lg text-[#113D33]/75 max-w-md mx-auto mb-10">How would you like to get started?</p>

            <div className={`grid gap-4 max-w-lg mx-auto ${welcomeShowEmail ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
              {/* Member card */}
              <div className="bg-white rounded-2xl border border-[#113D33]/10 overflow-hidden shadow-sm hover:shadow-md transition-shadow">
                {!welcomeShowEmail ? (
                  <button onClick={() => setWelcomeShowEmail(true)} className="w-full p-6 text-left">
                    <div className="w-10 h-10 rounded-full bg-[#113D33] flex items-center justify-center mb-4">
                      <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                    </div>
                    <h2 className="text-lg font-bold text-[#113D33] mb-1">I&apos;m a Member</h2>
                    <p className="text-sm text-[#113D33]/75">Sway or Spavia membership</p>
                  </button>
                ) : welcomeResult === "found" ? (
                  <div className="p-6 text-center space-y-2">
                    <div className="w-12 h-12 rounded-full bg-[#4A776D]/10 flex items-center justify-center mx-auto">
                      <svg className="w-6 h-6 text-[#4A776D]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                    </div>
                    <h2 className="text-lg font-bold text-[#113D33]">Welcome back, {memberFirstName}!</h2>
                    <p className="text-sm text-[#4A776D] font-semibold capitalize">{memberTier} Member</p>
                    {homeLocation && <p className="text-xs text-[#113D33]/75 mt-1">{homeLocation}</p>}
                  </div>
                ) : welcomeResult === "multiple" ? (
                  <div className="p-6 space-y-3">
                    <p className="text-sm font-bold text-[#113D33]">We found multiple accounts. Which one are you?</p>
                    <div className="flex flex-col gap-2">
                      {welcomeMultipleClients.map((c) => (
                        <button key={c.clientId} onClick={() => handleWelcomeClientSelect(c.clientId)}
                          className="w-full py-3 px-4 rounded-xl border border-[#113D33]/15 text-sm font-semibold text-[#113D33] hover:bg-[#113D33]/5 transition-colors text-left">
                          {c.firstName} {c.lastName}
                        </button>
                      ))}
                    </div>
                    <button onClick={() => { setWelcomeResult(null); setEmail(""); }} className="text-xs text-[#113D33]/75 hover:text-[#113D33] w-full text-center pt-1">
                      Try a different email
                    </button>
                  </div>
                ) : welcomeResult === "not_found" ? (
                  <div className="p-6 space-y-3">
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-center">
                      <p className="text-sm text-amber-800">We didn&apos;t find a membership with this email.</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => { setWelcomeResult(null); setEmail(""); }}
                        className="flex-1 py-3 rounded-xl border border-[#113D33]/15 text-sm font-semibold text-[#113D33] hover:bg-[#113D33]/5 transition-colors">
                        Try another email
                      </button>
                      <button onClick={() => setStep("category")}
                        className="flex-1 py-3 rounded-xl bg-[#113D33] text-white text-sm font-semibold hover:bg-[#0e3029] transition-colors">
                        Continue as guest
                      </button>
                    </div>
                    <p className="text-center text-sm text-[#113D33]/75">
                      Not a member yet?{" "}
                      <Link href="/locations/denver-larimer/membership/?from=booking" onClick={() => markJoinFromBooking("join-click")} className="font-semibold text-[#4A776D] underline underline-offset-2">
                        Join a membership
                      </Link>
                    </p>
                  </div>
                ) : (
                  <div className="p-6 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#113D33]">Enter your email</h3>
                      <button type="button" aria-label="Close" onClick={() => { setWelcomeShowEmail(false); setError(null); setWelcomeResult(null); }} className="text-xs text-[#113D33]/75 hover:text-[#113D33]">✕</button>
                    </div>
                    <input
                      type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleWelcomeMemberCheck()}
                      placeholder="you@example.com" className={inputClass} aria-label="Email" autoFocus
                    />
                    <EmailSuggestion check={emailCheck} onUse={setEmail} />
                    <button onClick={handleWelcomeMemberCheck} disabled={loading || !email.trim()}
                      className="w-full py-3 bg-[#113D33] text-white rounded-xl text-sm font-semibold disabled:opacity-30 transition-opacity">
                      {loading ? "Checking..." : "Continue"}
                    </button>
                  </div>
                )}
              </div>

              {/* New guest card */}
              <button onClick={() => setStep("category")}
                className="bg-white rounded-2xl border border-[#113D33]/10 p-6 text-left shadow-sm hover:shadow-md transition-shadow">
                <div className="w-10 h-10 rounded-full bg-[#4A776D]/10 flex items-center justify-center mb-4">
                  <svg className="w-5 h-5 text-[#4A776D]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
                </div>
                <h2 className="text-lg font-bold text-[#113D33] mb-1">Continue as Guest</h2>
                <p className="text-sm text-[#113D33]/75">Browse treatments &amp; book your visit</p>
              </button>

              {/* A third way in, as on the Spavia site (John 11/12). Counted as the service flow's
                  join-welcome step; the membership checkout then reports from-booking and
                  joined-from-booking (sessionStorage flag). */}
              {!welcomeShowEmail && (
                <Link
                  href="/locations/denver-larimer/membership/?from=booking"
                  onClick={() => markJoinFromBooking("join-welcome")}
                  className="sm:col-span-2 flex items-center justify-between gap-4 rounded-2xl border border-[#113D33]/15 bg-[#113D33]/[0.04] px-6 py-4 text-left transition-colors hover:bg-[#113D33]/[0.08]"
                >
                  <span>
                    <span className="block text-base font-bold text-[#113D33]">Become a member</span>
                    <span className="block text-sm text-[#113D33]/75">A massage or facial every month, from $99/mo</span>
                  </span>
                  <svg aria-hidden="true" className="w-5 h-5 shrink-0 text-[#4A776D]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
                </Link>
              )}
            </div>

            {/* Phone CTA */}
            <p className="mt-8 text-sm text-[#113D33]/75">
              Prefer to call? <a href="tel:+13034766150" className="text-[#4A776D] underline underline-offset-2 font-medium">(303) 476-6150</a>
            </p>
          </motion.div>
        )}

        {/* ===== CATEGORY ===== */}
        {step === "category" && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
            {/* Location pill */}
            <div className="inline-flex items-center gap-2 bg-[#113D33]/5 rounded-full px-5 py-2 mb-5">
              <svg className="w-4 h-4 text-[#113D33]/75" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span className="text-sm font-semibold text-[#113D33]">Sway Larimer</span>
              <span className="text-[#113D33]/30">|</span>
              <Link href="/book?choose=1" className="text-sm text-[#4A776D] hover:text-[#113D33] transition-colors font-medium">
                Switch location
              </Link>
            </div>
            <h1 className="text-3xl md:text-5xl font-bold text-[#113D33] mb-4 leading-tight">
              Book Your Experience
            </h1>
            <p className="text-base md:text-lg text-[#113D33]/75 max-w-xl mx-auto">
              Choose your treatment to get started.
            </p>
            <p className="text-[11px] text-[#113D33]/75 mt-3 uppercase tracking-wider">
              Voted #4 Best Day Spa in America · USA Today 10Best
            </p>

            {/* Main category cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-10">
              {([
                { cat: "massage" as Category, label: "Massage", img: "/assets/massage2.jpg", sub: "Deep Tissue, Sports, Salt Stone & more", price: "From $139", dur: "50 min" },
                { cat: "facial" as Category, label: "Facial", img: "/assets/facialExperiences.jpg", sub: "Forever Young, LED, Microcurrent & more", price: "From $139", dur: "50 min" },
              ]).map((item) => (
                <button key={item.cat} onClick={() => handleCategorySelect(item.cat)}
                  className="group relative overflow-hidden rounded-2xl bg-white/70 border border-[#113D33]/10 hover:bg-white hover:shadow-lg hover:-translate-y-1 transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 text-left">
                  <div className="relative h-44 md:h-52 w-full overflow-hidden">
                    <Image src={item.img} alt={item.label} fill className="object-cover transition-transform duration-500 group-hover:scale-105" sizes="(max-width: 640px) 100vw, 50vw" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent" />
                    <div className="absolute bottom-3 right-3">
                      <div className="bg-white/95 rounded-lg px-3 py-1.5 text-right">
                        <div className="text-sm font-bold text-[#113D33]">{item.price}</div>
                        <div className="text-[10px] text-[#113D33]/75">{item.dur}</div>
                      </div>
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold leading-tight text-[#113D33]">{item.label}</h2>
                        <p className="text-sm text-[#113D33]/75 mt-0.5">{item.sub}</p>
                      </div>
                      <div className="shrink-0 w-8 h-8 rounded-full bg-[#113D33]/5 flex items-center justify-center group-hover:bg-[#113D33]/10 transition-colors">
                        <svg className="w-4 h-4 text-[#113D33] transition-transform duration-300 group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {/* Aescape & Remedy Room — link to their booking flows */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-5 mb-12">
              {([
                { label: "Aescape Robot Massage", img: "/assets/aescape-treatment.jpg", sub: "AI-powered precision massage", price: "From $49", dur: "15–60 min", href: "/locations/denver-larimer/book-aescape/" },
                { label: "Remedy Room", img: "/assets/remedy-room.jpg", sub: "Sauna, cold plunge, compression & LED. Shared, or private for up to three", price: "$49", dur: "40 min", href: "/locations/denver-larimer/book-remedy-room/" },
              ]).map((item) => (
                <Link key={item.label} href={item.href}
                  className="group relative overflow-hidden rounded-2xl bg-white/70 border border-[#113D33]/10 hover:bg-white hover:shadow-lg hover:-translate-y-1 transition-all duration-300 text-left">
                  <div className="relative h-36 md:h-44 w-full overflow-hidden">
                    <Image src={item.img} alt={item.label} fill className="object-cover transition-transform duration-500 group-hover:scale-105" sizes="(max-width: 640px) 100vw, 50vw" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent" />
                    <div className="absolute bottom-3 right-3">
                      <div className="bg-white/95 rounded-lg px-3 py-1.5 text-right">
                        <div className="text-sm font-bold text-[#113D33]">{item.price}</div>
                        <div className="text-[10px] text-[#113D33]/75">{item.dur}</div>
                      </div>
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold leading-tight text-[#113D33]">{item.label}</h2>
                        <p className="text-sm text-[#113D33]/75 mt-0.5">{item.sub}</p>
                      </div>
                      <div className="shrink-0 w-8 h-8 rounded-full bg-[#113D33]/5 flex items-center justify-center group-hover:bg-[#113D33]/10 transition-colors">
                        <svg className="w-4 h-4 text-[#113D33] transition-transform duration-300 group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>

            {/* Phone CTA */}
            <div className="bg-[#113D33] rounded-2xl p-6 md:p-8 text-center text-white">
              <p className="text-base md:text-lg mb-2">Prefer to book with our team?</p>
              <a href="tel:3034766150" className="text-2xl md:text-3xl font-bold hover:opacity-80 transition">(303) 476-6150</a>
            </div>
          </motion.div>
        )}

        {/* ===== EMAIL ===== */}
        {/* ===== TREATMENT ===== */}
        {step === "treatment" && (() => {
          const activePricingTier = treatmentTierFilter;
          const tierIncluded = isMember && memberTier && TIER_RANK[memberTier] >= TIER_RANK[treatmentTierFilter];
          const isUpgrade = isMember && memberTier && TIER_RANK[memberTier] < TIER_RANK[treatmentTierFilter];
          const upgradeCost = isUpgrade && memberTier ? getUpgradeCost(memberTier, treatmentTierFilter) : 0;
          const savings = TIER_PRICING[activePricingTier].dropIn - TIER_PRICING[activePricingTier].member;
          return (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            {/* Hero — compact for members, full for guests */}
            <div className="text-center mb-2">
              {!isMember && (
                <p className="text-sm md:text-base uppercase tracking-[0.2em] text-[#4A776D] mb-4">
                  Sway Wellness Spa
                </p>
              )}
              <h1 className={`font-bold text-[#113D33] leading-tight ${isMember ? "text-2xl md:text-3xl mb-2" : "text-3xl md:text-5xl mb-4"}`}>
                {category === "massage" ? "Massage" : "Facial"}
              </h1>
              {!isMember && (
                <>
                  <p className="text-base md:text-lg text-[#113D33]/75 max-w-xl mx-auto mb-4">
                    {category === "massage"
                      ? "Licensed massage therapists, from light to medium Signature to deep tissue and sports."
                      : "Personalized, result-driven facials designed to support healthy, radiant skin, customized by your esthetician."}
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4 mb-2">
                    <ReviewBadge />
                    <span className="hidden sm:block opacity-30">|</span>
                    {/* TZR 2027 #1 in ClassPass's place (John 12/17): stronger proof, no extra line on a phone */}
                    <AwardLine where="book" short />
                  </div>
                </>
              )}
            </div>

            {/* Category switch — change massage/facial without going back a step */}
            <div className="flex justify-center">
              <div className="inline-flex bg-[#113D33]/10 rounded-full p-1 gap-0.5">
                {(["massage", "facial"] as const).map((cat) => {
                  const isActive = category === cat;
                  return (
                    <button
                      aria-pressed={isActive}
                      key={cat}
                      onClick={() => {
                        if (cat === category) return;
                        setCategory(cat);
                        setFirstTrimesterPivot(false);
                        setSelectedTreatment(null);
                        setSelectedBoosts([]);
                        setActiveConcern(null);
                        setExpandedTreatmentId(null);
                      }}
                      className={`relative px-7 py-2.5 rounded-full text-sm font-semibold transition-colors duration-200 ${isActive ? "bg-[#113D33] text-white shadow-sm" : "text-[#113D33]/75 hover:text-[#113D33]"}`}
                    >
                      {cat === "massage" ? "Massage" : "Facial"}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* First-trimester pivot note: keeps the "why" visible after the
                maternity dialog closes and the guest lands on facials. */}
            {firstTrimesterPivot && category === "facial" && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="max-w-xl mx-auto rounded-2xl bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)] px-5 py-4 text-center"
              >
                <p className="text-sm text-[#113D33]/85">
                  <span className="font-semibold text-[#113D33]">
                    Facials are safe and wonderful at every stage of pregnancy
                  </span>
                  . That&apos;s why we brought you here. Once you&apos;re past
                  your first trimester, we&apos;d love to welcome you back for
                  your maternity massage.
                </p>
                <button
                  onClick={() => setFirstTrimesterPivot(false)}
                  className="mt-2 text-xs text-[#4A776D] underline underline-offset-2 hover:text-[#113D33] transition"
                >
                  Got it
                </button>
              </motion.div>
            )}

            {/* Tier toggle */}
            <div className="flex justify-center">
              <div className="inline-flex bg-[#113D33]/10 rounded-full p-1 gap-0.5">
                {(["essential", "premier", "ultimate"] as const).map((tier) => {
                  const isActive = treatmentTierFilter === tier;
                  const isMyTier = isMember && memberTier === tier;
                  return (
                    <button aria-pressed={isActive} key={tier} onClick={() => { setTreatmentTierFilter(tier); setExpandedTreatmentId(null); setActiveConcern(null); }}
                      className={`relative px-5 py-2.5 rounded-full text-sm font-semibold transition-all duration-200 ${isActive ? "bg-[#113D33] text-white shadow-sm" : "text-[#113D33]/75 hover:text-[#113D33]"} ${isMyTier && !isActive ? "ring-1 ring-[#9ABFB3]" : ""}`}>
                      {tier.charAt(0).toUpperCase() + tier.slice(1)}
                      {isMyTier && <span className="ml-1 text-xs">{isActive ? " ✓" : ""}</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Animated price + concern filters + cards — all keyed to tier */}
            <AnimatePresence mode="wait">
              <motion.div
                key={treatmentTierFilter}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                {/* Concern filters — hide when tier has ≤3 treatments */}
                {filteredTreatments.length > 3 && (
                  <div className="flex flex-wrap justify-center gap-2 mb-4">
                    {(category === "facial" ? FACIAL_CONCERNS : MASSAGE_CONCERNS).map((c) => {
                      const isActive = activeConcern === c.id;
                      const matchCount = filteredTreatments.filter((t) => t.concerns?.includes(c.id)).length;
                      if (matchCount === 0) return null;
                      return (
                        <button
                          aria-pressed={isActive}
                          key={c.id}
                          onClick={() => { setActiveConcern(isActive ? null : c.id); setExpandedTreatmentId(null); }}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-200 ${
                            isActive
                              ? "bg-[#4A776D] text-white shadow-sm"
                              : "bg-[#113D33]/[0.06] text-[#113D33]/75 hover:bg-[#113D33]/[0.1] hover:text-[#113D33]"
                          }`}>
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                {/* Pricing / included info */}
                <div className="text-center mb-4">
                  {tierIncluded ? (
                    <>
                      <p className="text-sm text-[#4A776D] font-medium">
                        <svg className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                        Included in your {memberTier} membership · {category === "facial" ? (
                          treatmentTierFilter === "essential" ? "50 min" :
                          treatmentTierFilter === "premier" ? "50 min + dermapore technology" :
                          "50–60 min + tech enhancements"
                        ) : (
                          treatmentTierFilter === "essential" ? "50 min" :
                          treatmentTierFilter === "premier" ? "50–70 min + advanced techniques" :
                          "70–90 min + advanced techniques"
                        )}
                      </p>
                      <p className="text-xs text-[#113D33]/75 mt-1">Credits applied at checkout if applicable</p>
                    </>
                  ) : isUpgrade ? (
                    <>
                      <p className="text-sm text-[#113D33]/80 font-medium">
                        Access with your {memberTier} membership · <span className="text-[#4A776D] font-bold">+${upgradeCost} this visit</span>
                      </p>
                      <p className="text-xs text-[#113D33]/75 mt-1">
                        Credits may apply at checkout
                      </p>
                      <p className="text-xs text-[#113D33]/75 mt-1 max-w-lg mx-auto">
                        {category === "facial" ? (
                          treatmentTierFilter === "premier" ? "50 min, targeted products for your skin concern + dermapore technology" :
                          "50–60 min, tech enhancements + scalp/hand treatment"
                        ) : (
                          treatmentTierFilter === "premier" ? "+20 min for Signature, or advanced techniques for targeted results" :
                          "+20 min duration added to advanced technique massages"
                        )}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm text-[#113D33]/75">${TIER_PRICING[treatmentTierFilter].dropIn} drop-in · <span className="text-[#4A776D] font-semibold">${TIER_PRICING[treatmentTierFilter].member}/mo as member</span></p>
                      <p className="text-xs text-[#113D33]/75 mt-1.5 max-w-lg mx-auto">
                        {category === "facial" ? (
                          treatmentTierFilter === "essential" ? "50-minute customized facial" :
                          treatmentTierFilter === "premier" ? "50 min, targeted products for your skin concern + dermapore technology" :
                          "50–60 min, tech enhancements + scalp/hand treatment"
                        ) : (
                          treatmentTierFilter === "essential" ? "50-minute customized massage" :
                          treatmentTierFilter === "premier" ? "+20 min for Signature, or advanced techniques for targeted results" :
                          "+20 min duration added to advanced technique massages"
                        )}
                      </p>
                    </>
                  )}
                </div>

                {/* Treatment cards — one tap to select, tier-distinct, icon-anchored */}
                <div className="space-y-2.5">
                  {filteredTreatments.map((t, i) => {
                    const isUltimate = t.tier === "ultimate";
                    const isPremier = t.tier === "premier";
                    const matchesConcern = !activeConcern || (t.concerns?.includes(activeConcern) ?? false);
                    const img = treatmentImage(t.name);
                    return (
                    <motion.div
                      key={t.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: matchesConcern ? 1 : 0.35, y: 0, scale: matchesConcern ? 1 : 0.98 }}
                      transition={{ duration: 0.2, delay: i * 0.04 }}
                      className="[backface-visibility:hidden] [-webkit-backface-visibility:hidden]"
                      style={{ willChange: "transform, opacity" }}>
                      {/* Visual styling lives on the button (not the animated wrapper) with a
                          specific transition — combining transition-all + box-shadow + framer
                          entry animation causes an end-of-animation flash on mobile. */}
                      <button
                        aria-label={`Select ${t.name}`}
                        onClick={() => handleTreatmentSelect(t)}
                        className={`group w-full text-left rounded-xl border overflow-hidden px-4 py-4 flex items-center gap-3.5 transition-[box-shadow,border-color] duration-200 hover:shadow-md [backface-visibility:hidden] [-webkit-backface-visibility:hidden] ${
                          isUltimate
                            ? "bg-white border-l-[3px] border-l-[#B0883C] border-[#B0883C]/30"
                            : isPremier
                            ? "bg-white border-l-[3px] border-l-[#4A776D] border-[#113D33]/10"
                            : "bg-white border-[#113D33]/8"
                        }`}>
                        {img && (
                          <span className="shrink-0 w-16 h-16 rounded-lg overflow-hidden relative bg-[#113D33]/5">
                            <Image src={img} alt="" fill sizes="64px" className="object-cover" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isUltimate && <span className="text-[#B0883C] text-xs">✦</span>}
                            <h3 className="font-semibold text-[15px] text-[#113D33] leading-tight">{t.name}</h3>
                            {t.badge && (
                              <span className={`text-[10px] font-semibold tracking-wide rounded-full px-2 py-0.5 ${isUltimate ? "text-[#8A6A2E] bg-[#B0883C]/10" : "text-[#4A776D] bg-[#4A776D]/10"}`}>{t.badge}</span>
                            )}
                          </div>
                          <p className="text-[13px] text-[#113D33]/75 mt-0.5 leading-snug">{t.description}</p>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0 self-center">
                          <div className="text-right">
                            {/* Duration is the headline differentiator across tiers (50 / 70 / 90 min) */}
                            <div className="text-base font-bold text-[#113D33] leading-none">{t.duration}</div>
                            <div className="mt-1 text-xs font-semibold">
                              {tierIncluded ? (
                                <span className={isUltimate ? "text-[#B0883C]" : "text-[#4A776D]"}>Included</span>
                              ) : isUpgrade ? (
                                <span className={isUltimate ? "text-[#B0883C]" : "text-[#4A776D]"}>+${upgradeCost}</span>
                              ) : (
                                <span className={isUltimate ? "text-[#B0883C]" : "text-[#113D33]/70"}>${TIER_PRICING[t.tier].dropIn}</span>
                              )}
                            </div>
                          </div>
                          <svg className="w-4 h-4 text-[#113D33]/25 group-hover:text-[#113D33]/50 group-hover:translate-x-0.5 transition-[transform,color] duration-200" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                          </svg>
                        </div>
                      </button>
                    </motion.div>
                    );
                  })}
                </div>
                {/* Boost seed — primes the enhancement decision before the next step */}
                {treatmentTierFilter !== "ultimate" && (
                  <p className="text-center text-xs text-[#113D33]/75 mt-4">
                    <span className="text-[#4A776D]">✦</span> Add a boost to elevate your results. You&rsquo;ll choose right after.
                  </p>
                )}
              </motion.div>
            </AnimatePresence>
          </motion.div>
          );
        })()}

        {/* ===== BOOSTS ===== */}
        {step === "boosts" && (() => {
          const boostGroups = [
            { key: "boost", label: "Boost", subtitle: "No extra time", price: isMember ? "$10" : "$20", items: boosts.filter((b) => b.type === "boost") },
            { key: "boost_plus", label: "Boost Plus", subtitle: "+10 minutes", price: isMember ? "$20" : "$40", items: boosts.filter((b) => b.type === "boost_plus") },
            { key: "boost_pro", label: "Boost Pro", subtitle: "+20 minutes", price: isMember ? "$25" : "$50", items: boosts.filter((b) => b.type === "boost_pro") },
          ].filter((g) => g.items.length > 0);

          return (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            {/* Service recap — photo-less, matches the treatment-card visual language */}
            {selectedTreatment && (() => {
              const rUlt = selectedTreatment.tier === "ultimate";
              const rVis = getConcernVisual(selectedTreatment.concerns);
              return (
              <div className="bg-white rounded-2xl border border-[#113D33]/10 shadow-sm px-4 py-3.5 flex items-center gap-3.5">
                <span className="shrink-0 w-11 h-11 rounded-xl flex items-center justify-center" style={rUlt ? { backgroundColor: "#ffffff", border: "1px solid #B0883C66" } : { backgroundColor: `${rVis.color}1A` }} aria-hidden="true">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke={rUlt ? "#B0883C" : rVis.color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={ICON_D[rVis.icon]} /></svg>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[15px] text-[#113D33] leading-tight">{selectedTreatment.name}</p>
                  <p className="text-xs text-[#113D33]/75 mt-0.5">{selectedTreatment.duration} · {selectedPrice === 0 ? "Included" : `$${selectedPrice}`}</p>
                </div>
                <svg className="w-5 h-5 text-[#4A776D] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              </div>
              );
            })()}

            <div className="text-center">
              <h2 className="text-2xl font-bold text-[#113D33]">Customize your experience</h2>
              <p className="mt-1 text-sm text-[#113D33]/75">
                {isMember && selectedPrice === 0 ? (
                  <>Your {category} is included. Make it even better from <span className="font-semibold text-[#113D33]">$10</span>.</>
                ) : (
                  <>Add science-backed enhancements to your {category}.</>
                )}
                {selectedTreatment?.tier !== "ultimate" && <span className="block mt-1 text-[#4A776D] font-medium">One per type. Mix and match across categories.</span>}
              </p>
            </div>

            {/* Member savings banner */}
            {isMember ? (
              <div className="bg-[#113D33] text-white rounded-xl px-4 py-3 text-center">
                <p className="text-sm font-semibold">50% off all boosts with your membership ✓</p>
              </div>
            ) : (
              <div className="bg-[#113D33]/5 border border-[#113D33]/10 rounded-xl px-4 py-3 text-center">
                <p className="text-sm text-[#113D33]">
                  <span className="font-bold">Members save 50%</span> on every boost.{" "}
                  <Link href="/locations/denver-larimer/membership" className="underline underline-offset-2 font-semibold text-[#4A776D]">Join the club &rarr;</Link>
                </p>
              </div>
            )}

            {/* Grouped boosts */}
            {boostGroups.map((group) => (
              <div key={group.key}>
                {/* Group header */}
                <div className="flex items-center gap-3 mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-[#113D33] uppercase tracking-wide">{group.label}</h3>
                      <span className="text-[11px] text-[#4A776D] font-semibold bg-[#4A776D]/10 rounded-full px-2.5 py-0.5">{group.subtitle}</span>
                    </div>
                    <p className="text-xs text-[#113D33]/75 mt-0.5">
                      {isMember ? <>{group.price} each <span className="line-through opacity-60">{group.key === "boost" ? "$20" : group.key === "boost_plus" ? "$40" : "$50"}</span></> : <>{group.price} each · {group.key === "boost" ? "$10" : group.key === "boost_plus" ? "$20" : "$25"} for members</>}
                    </p>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {[...group.items].sort((a, b) => (b.recommended ? 1 : 0) - (a.recommended ? 1 : 0)).map((b) => {
                    const sel = selectedBoosts.some((sb) => sb.id === b.id);
                    const familyConflict = !sel && selectedBoosts.some((sb) => sb.family === b.family);
                    const atLimit = !sel && !familyConflict && selectedBoosts.length >= boostLimit;
                    const disabled = atLimit;
                    const showInfo = boostInfoId === b.id;
                    const bv = getBoostVisual(b.family);
                    return (
                      <div key={b.id} className="relative">
                        <button aria-pressed={sel} onClick={() => !disabled && handleBoostToggle(b)} disabled={disabled}
                          className={`group w-full text-left rounded-xl border px-4 py-3.5 flex items-center gap-3.5 transition-[box-shadow,border-color] duration-200 [backface-visibility:hidden] [-webkit-backface-visibility:hidden] ${sel ? "bg-[#113D33] border-[#113D33]" : disabled ? "bg-white/50 border-[#113D33]/5 opacity-40 cursor-not-allowed" : familyConflict ? "bg-white border-[#113D33]/20 border-dashed hover:shadow-md" : b.recommended ? "bg-[#4A776D]/[0.06] border-[#4A776D] hover:shadow-md" : "bg-white border-[#113D33]/10 hover:shadow-md"}`}>
                          {/* Boost icon tile — same visual language as the treatment list */}
                          <span className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center" style={sel ? { backgroundColor: "rgba(255,255,255,0.15)" } : { backgroundColor: `${bv.color}1F` }} aria-hidden="true">
                            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke={sel ? "#ffffff" : bv.color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={ICON_D[bv.icon]} /></svg>
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className={`font-semibold text-sm leading-tight ${sel ? "text-white" : "text-[#113D33]"}`}>{b.name.replace(/ Boost$| Boost Plus$| Boost Pro$/, "")}</h4>
                              {b.recommended && !sel && (
                                <span className="text-[10px] font-semibold text-[#4A776D] bg-[#4A776D]/10 rounded-full px-2 py-0.5 whitespace-nowrap">Most popular</span>
                              )}
                              {b.fullDescription && (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setBoostInfoId(showInfo ? null : b.id); }}
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${sel ? "border-white/50 hover:border-white" : "border-[#113D33]/20 hover:border-[#113D33]/40"}`}
                                >
                                  <span className={`text-[10px] font-bold leading-none ${sel ? "text-white/70" : "text-[#113D33]/75"}`}>i</span>
                                </button>
                              )}
                            </div>
                            <p className={`text-xs mt-0.5 leading-snug ${sel ? "text-white/70" : "text-[#113D33]/75"}`}>{b.description}</p>
                          </div>
                          <div className={`w-5 h-5 rounded-full border-2 shrink-0 self-center flex items-center justify-center ${sel ? "bg-white border-white" : familyConflict ? "border-[#113D33]/30" : "border-[#113D33]/20"}`}>
                            {sel && <svg className="w-3 h-3 text-[#113D33]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                            {familyConflict && <svg className="w-3 h-3 text-[#113D33]/75" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" /></svg>}
                          </div>
                        </button>
                        {/* Info tooltip — shown on tap (mobile) or hover via i icon */}
                        <AnimatePresence>
                          {showInfo && b.fullDescription && (
                            <motion.div
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              transition={{ duration: 0.15 }}
                              className="absolute z-20 left-0 right-0 top-full mt-1 bg-[#113D33] text-white text-xs leading-relaxed rounded-xl px-4 py-3 shadow-lg"
                            >
                              <button
                                onClick={() => setBoostInfoId(null)}
                                className="absolute top-2 right-2 text-white/70 hover:text-white"
                              >
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                              </button>
                              {b.fullDescription}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            <button onClick={handleBoostsContinue} className={primaryBtn}>{selectedBoosts.length > 0 ? `Continue with ${selectedBoosts.length} boost${selectedBoosts.length > 1 ? "s" : ""}` : "Continue"}</button>
          </motion.div>
          );
        })()}

        {/* ===== TIME ===== */}
        {step === "time" && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            {/* Treatment recap — photo-less, matches the treatment-card visual language */}
            {selectedTreatment && (() => {
              const rUlt = selectedTreatment.tier === "ultimate";
              const rVis = getConcernVisual(selectedTreatment.concerns);
              const rIncluded = isMember && memberTier && TIER_RANK[memberTier] >= TIER_RANK[selectedTreatment.tier];
              return (
              <div className="bg-white rounded-2xl border border-[#113D33]/10 shadow-sm overflow-hidden">
                <div className="px-4 py-3.5 flex items-center gap-3.5">
                  <span className="shrink-0 w-11 h-11 rounded-xl flex items-center justify-center" style={rUlt ? { backgroundColor: "#ffffff", border: "1px solid #B0883C66" } : { backgroundColor: `${rVis.color}1A` }} aria-hidden="true">
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke={rUlt ? "#B0883C" : rVis.color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={ICON_D[rVis.icon]} /></svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[15px] text-[#113D33] leading-tight">{selectedTreatment.name}</p>
                    <p className="text-xs text-[#113D33]/75 mt-0.5">
                      {selectedTreatment.duration}
                      {selectedBoosts.length > 0 && ` + ${selectedBoosts.reduce((s, b) => s + b.addsMinutes, 0)} min boosts`}
                    </p>
                  </div>
                  <p className={`text-sm font-bold shrink-0 ${rIncluded ? (rUlt ? "text-[#B0883C]" : "text-[#4A776D]") : "text-[#113D33]"}`}>{rIncluded ? "Included" : `$${selectedPrice}`}</p>
                </div>
                {selectedBoosts.length > 0 && (
                  <div className="px-4 py-2 border-t border-[#113D33]/5 flex flex-wrap gap-2">
                    {selectedBoosts.map((b) => (
                      <span key={b.id} className="text-xs bg-[#113D33]/5 text-[#113D33]/70 rounded-full px-2.5 py-1">+ {b.name}</span>
                    ))}
                  </div>
                )}
              </div>
              );
            })()}
            {/* "Choose a Day" header with month */}
            <div className="text-center pt-4">
              <h2 className="text-2xl font-bold text-[#113D33]">Choose a Day</h2>
              <p className="text-sm text-[#113D33]/75 mt-1" aria-live="polite">
                {weekMonthLabel(weekStart)}
              </p>
            </div>
            {/* Week navigator */}
            <div className="bg-white/60 rounded-2xl p-3 border border-[#113D33]/5">
              <div className="flex items-center justify-center gap-1">
                <button aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))} disabled={formatISO(weekStart) <= formatISO(today)} className="p-2 rounded-full hover:bg-[#113D33]/5 disabled:opacity-20 transition">
                  <svg aria-hidden="true" className="w-4 h-4 text-[#113D33]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
                </button>
                <div className="flex gap-1.5 overflow-x-auto scrollbar-hide px-1">
                  {Array.from({ length: 7 }).map((_, i) => {
                    const d = addDays(weekStart, i); const iso = formatISO(d); const isSel = iso === selectedDate; const isToday = iso === formatISO(today);
                    const avail = weekAvail[iso];
                    return (<button key={iso} aria-pressed={isSel} aria-current={isToday ? "date" : undefined} aria-label={`${d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}${avail === true ? ", open times" : avail === false ? ", fully booked" : ""}`} onClick={() => { setSelectedDate(iso); setSelectedSlot(null); }}
                      className={`${avail === false && !isSel ? "opacity-40 " : ""}flex flex-col items-center justify-center rounded-2xl px-3 py-2 min-w-[52px] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/40 ${isSel ? "bg-[#113D33] text-white shadow-lg shadow-[#113D33]/20" : "bg-white text-[#113D33] shadow-sm hover:shadow-md hover:-translate-y-0.5"}`}>
                      <span className="text-[10px] font-semibold tracking-wider uppercase">{d.toLocaleDateString("en-US", { weekday: "short" })}</span>
                      <span className="text-lg font-bold leading-tight">{d.getDate()}</span>
                      <span className="text-[9px] font-semibold tracking-wider uppercase opacity-80">{monthAbbr(d)}</span>
                      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full mt-0.5 ${avail === true ? (isSel ? "bg-white" : "bg-[#4A776D]") : "bg-transparent"}`} />
                    </button>);
                  })}
                </div>
                <button aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))} className="p-2 rounded-full hover:bg-[#113D33]/5 transition">
                  <svg aria-hidden="true" className="w-4 h-4 text-[#113D33]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
                </button>
              </div>
            </div>

            {/* Therapist filter */}
            {allTherapists.length >= 1 && (
              <div className="text-center">
                <p className="text-[10px] uppercase tracking-[0.15em] font-semibold text-[#113D33]/75 mb-2">Specialist</p>
                <div className="flex flex-wrap gap-2 justify-center">
                  <button aria-pressed={filteredTherapist === null} onClick={() => setFilteredTherapist(null)} className={`px-4 py-2 rounded-full text-sm font-semibold transition ${filteredTherapist === null ? "bg-[#113D33] text-white" : "bg-white text-[#113D33] border border-[#113D33]/15 hover:border-[#113D33]/30"}`}>All specialists</button>
                  {allTherapists.map((t) => (<button aria-pressed={filteredTherapist === t.id} key={t.id} onClick={() => setFilteredTherapist(t.id)} className={`px-4 py-2 rounded-full text-sm font-semibold transition ${filteredTherapist === t.id ? "bg-[#113D33] text-white" : "bg-white text-[#113D33] border border-[#113D33]/15 hover:border-[#113D33]/30"}`}>{t.name}</button>))}
                </div>
              </div>
            )}

            {/* "Pick a Time" header */}
            <h3 className="text-xl font-bold text-[#113D33] text-center">Pick a Time</h3>

            {/* Next available banner */}
            {!loading && displayedSlots.length === 0 && selectedTreatment && (
              <NextAvailableBanner
                type="service"
                sessionTypeId={selectedTreatment.id}
                currentDate={selectedDate}
                staffId={filteredTherapist}
                staffName={allTherapists.find((t) => t.id === filteredTherapist)?.name ?? null}
                onJumpToDate={(d) => { setSelectedDate(d); const jumpDate = new Date(d + "T12:00:00"); jumpDate.setHours(0,0,0,0); setWeekStart(jumpDate); }}
              />
            )}
            {/* Waitlist on a full day (see startWaitlist). Not for maternity: that booking has its own trimester check. */}
            {!loading && !(totalExtMinutes > 0 && !schedulesLoaded) && displayedSlots.length === 0 && selectedTreatment && !/maternity/i.test(selectedTreatment.name) && (
              <div className="rounded-2xl border border-[#113D33]/15 bg-white p-5 text-left shadow-sm" data-track="waitlist-card">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-[#4A776D]">Fully booked {fallbackDayLabel}</p>
                <h3 className="mt-1 text-lg font-bold text-[#113D33]">Join the waitlist</h3>
                <p className="mt-1 text-sm text-[#113D33]/80 leading-relaxed">
                  If a {selectedTreatment.name.replace(/^(Essential|Premier|Ultimate) /, "")} opens up {fallbackDayLabel}
                  {filteredTherapist !== null && allTherapists.find((t) => t.id === filteredTherapist) ? ` with ${allTherapists.find((t) => t.id === filteredTherapist)!.name}` : ""}, we&apos;ll text you.
                  Reply to claim it and you&apos;re booked. No charge to join.
                </p>
                <button onClick={startWaitlist} className="mt-4 w-full rounded-full bg-[#113D33] py-3 text-sm font-semibold text-white transition hover:bg-[#0e3029] focus:outline-none focus:ring-2 focus:ring-[#113D33]/40">
                  Join the waitlist for {fallbackDayLabel}
                </button>
              </div>
            )}
            {/* Aescape fallback on a full day: real times, one tap (see aescapeFallbackCard) */}
            {!loading && displayedSlots.length === 0 && aescapeFallbackCard}
            {/* Slots */}
            {loading || (totalExtMinutes > 0 && !schedulesLoaded) ? <div role="status" className="text-center py-12 text-[#113D33]/75">Loading availability...</div>
            : displayedSlots.length === 0 ? <div role="status" className="text-center py-12 text-[#113D33]/75">
              <p>No availability on this date.</p>
              <p className="text-xs mt-1">Try another date or specialist.</p>
              <p className="mt-4 text-xs text-[#113D33]/75">
                <Link href="/locations/denver-larimer/book-remedy-room" className="underline hover:text-[#4A776D] transition">Explore The Remedy Room</Link>. Sauna, cold plunge & more
              </p>
            </div>
            : (
              <div className="space-y-5">
                {grouped.map((grp) => (
                  <div key={grp.key}>
                    <PartOfDayHeading part={grp} className="mb-2" />
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {grp.items.map((s, i) => {
                        const isSel = selectedSlot?.startDateTime === s.startDateTime && selectedSlot?.staffId === s.staffId;
                        return (<button key={`${s.startDateTime}-${s.staffId}-${i}`} aria-pressed={isSel} aria-label={`${formatTime12h(s.startDateTime)}${filteredTherapist !== null && s.staffName ? ` with ${s.staffName}` : ""}`} onClick={() => setSelectedSlot(s)}
                          className={`rounded-xl py-3 px-2 text-center transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/40 ${isSel ? "bg-[#113D33] text-white shadow-lg shadow-[#113D33]/20 scale-[1.02]" : "bg-white text-[#113D33] shadow-sm hover:shadow-md hover:-translate-y-0.5"}`}>
                          <span className="font-semibold text-sm">{formatTime12h(s.startDateTime)}</span>
                          {filteredTherapist !== null && s.staffName && <span className={`block text-xs mt-0.5 ${isSel ? "text-white/70" : "text-[#113D33]/75"}`}>{s.staffName}</span>}
                        </button>);
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {/* Aescape fallback on a thin day (2 or fewer times left), below the times; hidden once a time is picked */}
            {!loading && displayedSlots.length > 0 && !selectedSlot && aescapeFallbackCard}
            {/* Selected time confirmation card */}
            {selectedSlot && selectedTreatment && (
              <div className="bg-white/80 backdrop-blur-sm border border-[#113D33]/10 rounded-2xl p-4 text-sm text-left shadow-sm">
                <p className="text-[10px] uppercase tracking-wider text-[#113D33]/75 mb-1">Your appointment</p>
                <p className="font-semibold text-[#113D33]">{formatTimeRange(selectedSlot.startDateTime, selectedTreatment.durationMinutes + selectedBoosts.reduce((s, b) => s + b.addsMinutes, 0))}</p>
                <p className="text-xs text-[#113D33]/75 mt-0.5">
                  {selectedTreatment.name}
                  {selectedBoosts.length > 0 && ` + ${selectedBoosts.length} boost${selectedBoosts.length > 1 ? "s" : ""}`}
                  {selectedSlot.staffName && filteredTherapist ? ` with ${selectedSlot.staffName}` : ""}
                </p>
              </div>
            )}

            {selectedSlot && <button onClick={() => handleTimeContinue()} className={primaryBtn}>Continue</button>}
          </motion.div>
        )}

        {/* ===== NAME (returning client with blank FirstName/LastName) ===== */}
        {step === "name" && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <div className="text-center pt-4">
              <h2 className="text-2xl font-bold text-[#113D33]">One quick thing</h2>
              <p className="mt-2 text-sm text-[#113D33]/75">We found your account, but we&apos;re missing {needsNameUpdate && needsPhoneUpdate ? "your name and phone number" : needsNameUpdate ? "your name" : "a phone number"}. Add it so we can confirm your appointment.</p>
            </div>
            <div className="bg-white rounded-2xl border border-black/5 p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#113D33] mb-1">First name</label>
                  <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputClass} autoComplete="given-name" aria-label="First name" autoFocus />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#113D33] mb-1">Last name</label>
                  <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputClass} autoComplete="family-name" aria-label="Last name" />
                </div>
              </div>
              {needsPhoneUpdate && (
                <div>
                  <label className="block text-xs font-medium text-[#113D33] mb-1">Mobile phone</label>
                  <input type="tel" inputMode="tel" value={mobilePhone} onChange={(e) => setMobilePhone(e.target.value)} placeholder="(303) 555-1234" className={inputClass} autoComplete="tel" aria-label="Mobile phone" />
                </div>
              )}
              <button
                onClick={handleSaveNameAndContinue}
                disabled={nameSaving || !firstName.trim() || !lastName.trim() || (needsPhoneUpdate && mobilePhone.replace(/\D/g, "").length < 10)}
                className={primaryBtn}
              >
                {nameSaving ? "Saving..." : "Continue"}
              </button>
            </div>
          </motion.div>
        )}

        {/* ===== CARD ===== */}
        {step === "account" && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            {/* Phase 1: Email entry (if not already checked) */}
            {!cardContext ? (
              <>
                <div className="text-center pt-4">
                  <h2 className="text-2xl font-bold text-[#113D33]">Almost there!</h2>
                  <p className="mt-2 text-sm text-[#113D33]/75">{waitlistMode ? "Enter your email to join the waitlist." : "Enter your email to complete your booking."}</p>
                </div>

                {/* Service recap */}
                {selectedTreatment && selectedSlot && (
                  <div className="bg-white/80 backdrop-blur-sm border border-[#113D33]/10 rounded-2xl p-4 flex items-center gap-3">
                    <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0">
                      <Image src={category === "facial" ? "/assets/facialExperiences.jpg" : "/assets/massage2.jpg"} alt={selectedTreatment.name} fill className="object-cover" sizes="56px" />
                    </div>
                    <div>
                      <p className="font-semibold text-sm text-[#113D33]">{selectedTreatment.name}</p>
                      <p className="text-xs text-[#113D33]/75">
                        {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · {waitlistMode ? "Waitlist, any time that day" : formatTime12h(selectedSlot.startDateTime)}
                      </p>
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-2xl border border-black/5 p-6 space-y-4">
                  <label className="block text-sm font-medium text-[#113D33]">Email address</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleAccountEmailSubmit()} placeholder="you@example.com" className={inputClass} aria-label="Email" autoFocus />
                  <EmailSuggestion check={emailCheck} onUse={setEmail} />
                  <p className="text-xs text-gray-400 flex items-center gap-1.5">
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                    We use your email to find or create your Mindbody account. You won&apos;t be charged today.
                  </p>
                  <button onClick={handleAccountEmailSubmit} disabled={loading || !email.trim()} className={primaryBtn}>{loading ? "Checking..." : "Continue"}</button>
                </div>
              </>
            ) : (
              /* Phase 2: Card entry (skipped if member has card on file) */
              <>
                {/* Member welcome */}
                {isMember && memberFirstName && (
                  <div className="bg-[#113D33] text-white rounded-2xl p-5 text-center">
                    <p className="text-lg font-semibold">Welcome back, {memberFirstName}!</p>
                    <p className="text-sm text-white/70 mt-1">Your <span className="font-bold capitalize">{memberTier}</span> membership pricing has been applied.</p>
                    {homeLocation && <p className="text-xs text-white/70 mt-1">Member at {homeLocation}</p>}
                  </div>
                )}

                <div className="text-center pt-2">
                  <h2 className="text-2xl font-bold text-[#113D33]">{cardContext === "create_account" ? "Create your account" : "Add payment card"}</h2>
                  <p className="mt-1 text-sm text-[#113D33]/75">Required to hold your appointment. You won&apos;t be charged today.</p>
                </div>
                <div className="bg-white rounded-2xl border border-black/5 p-6 space-y-4">
                  {cardContext === "create_account" && (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div><label className="block text-xs font-medium text-[#113D33] mb-1">First name</label><input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputClass} aria-label="First name" autoFocus /></div>
                        <div><label className="block text-xs font-medium text-[#113D33] mb-1">Last name</label><input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputClass} aria-label="Last name" /></div>
                      </div>
                      <div><label className="block text-xs font-medium text-[#113D33] mb-1">Mobile phone</label><input type="tel" value={mobilePhone} onChange={(e) => setMobilePhone(e.target.value)} placeholder="(303) 555-1234" className={inputClass} aria-label="Mobile phone" /></div>
                      <label className="flex items-center gap-2 text-sm text-[#113D33]/70 cursor-pointer"><input type="checkbox" checked={marketingOptIn} onChange={(e) => setMarketingOptIn(e.target.checked)} className="rounded border-gray-300" />Send me wellness tips and offers</label>
                      <hr className="border-gray-100" />
                    </>
                  )}
                  <div><label className="block text-xs font-medium text-[#113D33] mb-1">Name on card</label><input ref={cardHolderRef} type="text" className={inputClass} aria-label="Name on card" data-lpignore="true" data-1p-ignore="true" /></div>
                  <div><label className="block text-xs font-medium text-[#113D33] mb-1">Card number</label><input ref={cardNumberRef} type="text" inputMode="numeric" className={inputClass} placeholder="•••• •••• •••• ••••" aria-label="Card number" data-lpignore="true" data-1p-ignore="true" /></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className="block text-xs font-medium text-[#113D33] mb-1">Month</label><select ref={expMonthRef} className={inputClass} aria-label="Expiration month"><option value="">MM</option>{Array.from({ length: 12 }, (_, i) => { const m = String(i + 1).padStart(2, "0"); return <option key={m} value={m}>{m}</option>; })}</select></div>
                    <div><label className="block text-xs font-medium text-[#113D33] mb-1">Year</label><select ref={expYearRef} className={inputClass} aria-label="Expiration year"><option value="">YYYY</option>{Array.from({ length: 12 }, (_, i) => { const y = String(new Date().getFullYear() + i); return <option key={y} value={y}>{y}</option>; })}</select></div>
                  </div>
                  <div><label className="block text-xs font-medium text-[#113D33] mb-1">Billing street address</label><input ref={billingAddressRef} type="text" className={inputClass} autoComplete="billing street-address" placeholder="123 Main St" aria-label="Billing street address" data-lpignore="true" data-1p-ignore="true" /></div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2"><label className="block text-xs font-medium text-[#113D33] mb-1">City</label><input ref={billingCityRef} type="text" className={inputClass} autoComplete="billing address-level2" aria-label="Billing city" data-lpignore="true" data-1p-ignore="true" /></div>
                    <div><label className="block text-xs font-medium text-[#113D33] mb-1">State</label><input ref={billingStateRef} type="text" maxLength={2} className={inputClass} autoComplete="billing address-level1" placeholder="CO" aria-label="Billing state" data-lpignore="true" data-1p-ignore="true" /></div>
                  </div>
                  <div><label className="block text-xs font-medium text-[#113D33] mb-1">Zip code</label><input ref={postalCodeRef} type="text" className={inputClass} autoComplete="billing postal-code" aria-label="Billing ZIP code" data-lpignore="true" data-1p-ignore="true" /></div>
                  <button onClick={handleSaveCardAndContinue} disabled={cardSaving} className={primaryBtn}>{cardSaving ? "Saving..." : "Save & continue"}</button>
                </div>

                {/* Non-member upsell */}
                {!isMember && selectedTreatment && (
                  <div className="bg-[#113D33]/[0.04] border border-[#113D33]/10 rounded-2xl p-4 text-center">
                    <p className="text-sm text-[#113D33]">
                      <span className="font-bold">Save ${TIER_PRICING[selectedTreatment.tier].dropIn - TIER_PRICING[selectedTreatment.tier].member}/visit</span> with a {selectedTreatment.tier} membership.{" "}
                      <Link href="/locations/denver-larimer/membership" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 font-semibold text-[#4A776D]">Learn more<span className="sr-only"> about membership</span> &rarr; <span className="sr-only">(opens in new tab)</span></Link>
                    </p>
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}

        {/* ===== CONFIRM ===== */}
        {step === "confirm" && selectedTreatment && selectedSlot && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <div className="text-center pt-4"><h2 className="text-2xl font-bold text-[#113D33]">{waitlistMode ? "Join the waitlist" : "Confirm your booking"}</h2></div>
            <div className="bg-white border border-[#113D33]/10 rounded-2xl overflow-hidden shadow-[0_10px_30px_rgba(0,0,0,0.08)]">
              {/* Service image header */}
              <div className="relative h-44 w-full overflow-hidden">
                <Image src={category === "facial" ? "/assets/facialExperiences.jpg" : "/assets/massage2.jpg"} alt={selectedTreatment.name} fill className="object-cover" sizes="100vw" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
                <div className="absolute bottom-4 left-5">
                  <p className="text-xs uppercase tracking-wider text-white/70 font-semibold capitalize">{selectedTreatment.tier} {category}</p>
                  <h3 className="text-xl font-bold text-white drop-shadow-sm">{selectedTreatment.name}</h3>
                </div>
              </div>

              <div className="p-5 text-left space-y-4">
                {selectedBoosts.length > 0 && !waitlistMode && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-[#113D33]/75 font-semibold">Boosts</p>
                    {selectedBoosts.map((b) => <p key={b.id} className="text-sm text-[#113D33]/75">+ {b.name}</p>)}
                  </div>
                )}

                {selectedSlot.staffName && filteredTherapist && (
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#113D33]/10 flex items-center justify-center"><span className="text-sm font-semibold text-[#113D33]">{selectedSlot.staffName.charAt(0)}</span></div>
                    <div><p className="text-[10px] uppercase tracking-wider text-[#113D33]/75">{category === "facial" ? "Esthetician" : "Massage Therapist"}</p><p className="text-sm font-medium text-[#113D33]">{selectedSlot.staffName}</p></div>
                  </div>
                )}

                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#113D33]/75 font-semibold">When</p>
                  <p className="text-sm font-medium text-[#113D33]">
                    {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} &middot; {waitlistMode ? (waitlistTime === "any" ? "Waitlist, any time that day" : `Waitlist, ${WAITLIST_TIMES.find((t) => t.key === waitlistTime)!.label.toLowerCase()} preferred`) : formatTimeRange(selectedSlot.startDateTime, selectedTreatment.durationMinutes + selectedBoosts.reduce((s, b) => s + b.addsMinutes, 0))}
                  </p>
                </div>

                {waitlistMode && (
                  <div>
                    <p id="waitlist-time-label" className="text-[10px] uppercase tracking-wider text-[#113D33]/75 font-semibold">What time works best?</p>
                    <div role="radiogroup" aria-labelledby="waitlist-time-label" className="mt-2 grid grid-cols-2 gap-2">
                      {WAITLIST_TIMES.map((t) => {
                        const on = waitlistTime === t.key;
                        return (
                          <button
                            key={t.key}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            data-track={`waitlist-time-${t.key}`}
                            onClick={() => setWaitlistTime(t.key)}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/40 ${on ? "border-[#113D33] bg-[#113D33]/[0.06] font-semibold text-[#113D33]" : "border-[#113D33]/15 bg-white text-[#113D33]/85 hover:border-[#113D33]/40"}`}
                          >
                            <span aria-hidden="true" className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? "border-[#113D33]" : "border-[#113D33]/40"}`}>
                              {on && <span className="h-2 w-2 rounded-full bg-[#113D33]" />}
                            </span>
                            <span>
                              {t.label}
                              {t.hint && <span className="block text-xs font-normal text-[#113D33]/70">{t.hint}</span>}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-xs text-[#113D33]/75">We&apos;ll still text you about any opening that day, so you can grab one outside this window too.</p>
                  </div>
                )}

                {waitlistMode ? (
                  <div className="rounded-xl bg-[#113D33]/[0.04] p-4 text-sm text-[#113D33]/85 leading-relaxed space-y-2" data-track="waitlist-how">
                    <p className="font-semibold text-[#113D33]">How the waitlist works</p>
                    <p>If someone cancels, we text everyone on the waitlist for that day. The first to reply gets the spot and is booked automatically.</p>
                    <p>Nothing is booked or charged when you join. Once you claim a spot, it&apos;s a regular appointment and our usual cancellation policy applies.</p>
                    {selectedBoosts.length > 0 && <p>Boosts are added once you&apos;re booked. We&apos;ve noted the ones you picked.</p>}
                  </div>
                ) : (<>
                <div className="pt-3 border-t border-[#113D33]/10 space-y-2">
                  {/* Itemized pricing */}
                  {(() => {
                    const tierCovers = isMember && memberTier ? TIER_RANK[memberTier] >= TIER_RANK[selectedTreatment.tier] : false;
                    const isUpgradeVisit = isMember && memberTier && TIER_RANK[memberTier] < TIER_RANK[selectedTreatment.tier];
                    const treatmentPrice = getTreatmentPrice(selectedTreatment.tier, isMember, memberTier);
                    const treatmentDropIn = TIER_PRICING[selectedTreatment.tier].dropIn;
                    const isMemberPricing = tierCovers || isUpgradeVisit;
                    const boostTotal = selectedBoosts.reduce((sum, b) => sum + parseInt((isMemberPricing ? b.memberPrice : b.dropInPrice).replace("$", "")), 0);
                    const boostDropInTotal = selectedBoosts.reduce((sum, b) => sum + parseInt(b.dropInPrice.replace("$", "")), 0);
                    const total = treatmentPrice + boostTotal;
                    const totalDropIn = treatmentDropIn + boostDropInTotal;
                    const hasBoosts = selectedBoosts.length > 0;

                    return (
                      <>
                        {(hasBoosts || isUpgradeVisit) && (
                          <div className="space-y-1 text-sm text-[#113D33]/75">
                            <div className="flex justify-between">
                              <span>{selectedTreatment.name}</span>
                              <span>{tierCovers ? "Included" : isUpgradeVisit ? `+$${treatmentPrice} upcharge` : `$${treatmentPrice}`}</span>
                            </div>
                            {selectedBoosts.map((b) => <div key={b.id} className="flex justify-between"><span>+ {b.name}</span><span>{isMemberPricing ? b.memberPrice : b.dropInPrice}</span></div>)}
                          </div>
                        )}
                        <div className="flex items-baseline justify-between">
                          <span className="text-[#113D33] font-medium">{tierCovers ? "Member total" : isUpgradeVisit ? "This visit" : "Total"}</span>
                          <span className="text-2xl font-bold text-[#113D33]">{tierCovers && !hasBoosts ? "Included*" : `$${total}`}</span>
                        </div>
                        {!isMember && (
                          <div className="flex items-baseline justify-between text-[#113D33]/75 text-sm">
                            <span>Drop-in price</span>
                            <span>${totalDropIn}</span>
                          </div>
                        )}
                        {(tierCovers || isUpgradeVisit) && hasBoosts && (
                          <div className="flex items-baseline justify-between text-[#113D33]/75 text-sm">
                            <span>Drop-in price</span>
                            <span>${totalDropIn}</span>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                <p className="text-xs text-[#113D33]/75">Reservation under <span className="font-medium text-[#113D33]/70">{email}</span></p>

                {/* Member pricing note */}
                <div className="rounded-xl bg-[#113D33]/[0.04] p-3 text-xs text-[#113D33]/70 leading-relaxed">
                  Your monthly membership credit will be applied at checkout. If your credit has already been used this month, standard pricing applies for this visit.
                </div>

                {/* Security note */}
                <div className="flex items-start gap-2.5 rounded-xl bg-[#113D33]/[0.03] p-3 text-xs text-[#113D33]/75">
                  <svg className="w-4 h-4 shrink-0 mt-0.5 text-[#113D33]/75" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                  No charge today. Your card is stored for no-show / late cancellation protection.
                </div>
                </>)}
              </div>
            </div>
            {/* For someone else */}
            {!waitlistMode && <div className="bg-white rounded-2xl border border-black/5 p-6">
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={forSomeoneElse} onChange={(e) => setForSomeoneElse(e.target.checked)} className="rounded border-gray-300" /><span className="text-sm text-[#113D33]">This booking is for someone else</span></label>
              {forSomeoneElse && (
                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3"><input type="text" value={guestFirstName} onChange={(e) => setGuestFirstName(e.target.value)} placeholder="Their first name *" className={inputClass} aria-label="Guest first name" /><input type="text" value={guestLastName} onChange={(e) => setGuestLastName(e.target.value)} placeholder="Last name" className={inputClass} aria-label="Guest last name" /></div>
                  <input type="tel" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} placeholder="Their phone *" className={inputClass} aria-label="Guest phone" />
                  <input type="email" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} placeholder="Their email (optional)" className={inputClass} aria-label="Guest email" />
                  <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={isSurprise} onChange={(e) => setIsSurprise(e.target.checked)} className="rounded border-gray-300" /><span className="text-xs text-[#113D33]/75">This is a surprise. Don&apos;t contact them</span></label>
                </div>
              )}
            </div>}
            {waitlistMode ? (
              <>
                <button onClick={handleJoinWaitlist} className={primaryBtn}>Join the waitlist</button>
                <p className="text-xs text-center text-[#113D33]/75">Texts go to the mobile number on your account.</p>
              </>
            ) : (
              <>
                <button onClick={handleFinalConfirmAndBook} disabled={forSomeoneElse && (!guestFirstName.trim() || !guestPhone.trim())} className={primaryBtn}>Confirm & book</button>
                <p className="text-xs text-center text-[#113D33]/75">Your card will not be charged today. It is held to secure your appointment.</p>
              </>
            )}
                {category === "massage" && !/maternity/i.test(selectedTreatment?.name ?? "") && (
                  <p className="mt-2 text-xs text-[#113D33]/75">
                    Expecting? Massage is for after the first trimester.
                    Facials are a lovely first-trimester option.
                  </p>
                )}
          </motion.div>
        )}

        {/* ===== BOOKING (loading) ===== */}
        {step === "booking" && (
          <div className="text-center py-24">
            <div className="inline-block w-10 h-10 border-4 border-[#113D33]/20 border-t-[#113D33] rounded-full animate-spin" />
            <p className="mt-4 text-[#113D33] font-semibold">{waitlistMode ? "Adding you to the waitlist..." : "Booking your appointment..."}</p>
            <p className="text-sm text-[#113D33]/75 mt-1">Please don&apos;t close this page</p>
          </div>
        )}

        {/* ===== WAITLISTED ===== */}
        {step === "waitlisted" && selectedTreatment && (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center pt-4 space-y-6">
            <div className="relative rounded-2xl overflow-hidden mb-8">
              <div className="relative h-48 w-full">
                <Image src={category === "facial" ? "/assets/facialExperiences.jpg" : "/assets/massage2.jpg"} alt={selectedTreatment.name} fill className="object-cover" sizes="100vw" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#113D33] via-[#113D33]/40 to-transparent" />
              </div>
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6">
                <div className="w-14 h-14 rounded-full bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center mb-3">
                  <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                </div>
                <h2 className="text-2xl md:text-3xl font-bold text-white">You&apos;re on the waitlist</h2>
              </div>
            </div>
            <div className="text-left space-y-1">
              <p className="text-[#113D33] font-semibold text-lg">{selectedTreatment.name}</p>
              <p className="text-[#113D33]/75 text-sm">
                {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })} &middot; {waitlistTime === "any" ? "any time that day" : `${WAITLIST_TIMES.find((t) => t.key === waitlistTime)!.label.toLowerCase()} preferred`}
                {selectedSlot?.staffName ? ` with ${selectedSlot.staffName}` : ""}
              </p>
              <p className="text-[#113D33]/80 text-sm mt-4 leading-relaxed">
                If a spot opens, we&apos;ll text the mobile number on your account. Reply to the text to claim it and you&apos;re booked. Others on the list get the same text, so reply quickly.
              </p>
              <p className="text-[#113D33]/75 text-sm">Nothing is booked yet, and you haven&apos;t been charged. Questions? Call (303) 476-6150.</p>
            </div>
            <div className="pt-2 space-y-3">
              <button
                onClick={() => { setWaitlistMode(false); setSelectedSlot(null); setStep("time"); }}
                className="w-full rounded-full border border-[#113D33]/20 py-3 text-sm font-semibold text-[#113D33] hover:bg-[#113D33]/5 transition"
              >
                Look for another day
              </button>
              {category === "massage" && (
                <Link href="/locations/denver-larimer/book-aescape" className="block w-full rounded-full bg-[#113D33] py-3 text-sm font-semibold text-white hover:bg-[#0e3029] transition">
                  Try Aescape robot massage instead
                </Link>
              )}
            </div>
          </motion.div>
        )}

        {/* ===== DONE ===== */}
        {step === "done" && selectedTreatment && (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center pt-4 space-y-6">
            {/* Image hero with checkmark */}
            <div className="relative rounded-2xl overflow-hidden mb-8">
              <div className="relative h-48 w-full">
                <Image src={category === "facial" ? "/assets/facialExperiences.jpg" : "/assets/massage2.jpg"} alt={selectedTreatment.name} fill className="object-cover" sizes="100vw" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#113D33] via-[#113D33]/40 to-transparent" />
              </div>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-full bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center mb-3">
                  <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                </div>
                <h2 className="text-2xl md:text-3xl font-bold text-white">You&apos;re booked!</h2>
              </div>
            </div>

            {/* Booking details */}
            <div className="text-left space-y-1">
              <p className="text-[#113D33] font-semibold text-lg">{selectedTreatment.name}</p>
              {selectedBoosts.length > 0 && <p className="text-[#113D33]/75 text-sm">+ {selectedBoosts.map((b) => b.name).join(", ")}</p>}
              {selectedSlot && (
                <p className="text-[#113D33]/75 text-sm">
                  {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} &middot; {formatTimeRange(selectedSlot.startDateTime, selectedTreatment.durationMinutes + selectedBoosts.reduce((s, b) => s + b.addsMinutes, 0))}
                  {selectedSlot.staffName ? ` with ${selectedSlot.staffName}` : ""}
                </p>
              )}
              <p className="text-[#113D33]/75 text-sm mt-4">A confirmation has been sent to {email}.</p>
              <p className="text-[#113D33]/75 text-sm">Please arrive 15 minutes early.</p>
            </div>

            <LarimerParkingNote />

            {/* Highest-intent moment to pitch the home-screen install */}
            <AddToHomeScreen variant="card" />

            {boostWarning && <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900 leading-relaxed">{boostWarning}</div>}

            {/* Upsells */}
            <div className="pt-6 space-y-3">
              <p className="text-xs uppercase tracking-[0.15em] font-semibold text-[#113D33]/75">Add another service</p>
              {suggestion && (() => {
                const otherCat: Category = category === "massage" ? "facial" : "massage";
                const startOver = () => { setSelectedTreatment(null); setSelectedBoosts([]); setSelectedSlot(null); setSlots([]); setBoostWarning(null); setError(null); setCardContext(null); setForSomeoneElse(false); };
                const card = {
                  aescape_warmup: {
                    image: "/assets/aescapeblog6.jpg", alt: "Aescape's robotic arms working on a guest's calf",
                    title: "Warm up first · 15-min Aescape",
                    body: `Loosen up on Aescape at ${suggestion.label}, right before your massage. 15 minutes · $49.`,
                    cta: `Add the ${suggestion.label} warm-up`,
                    href: `/locations/denver-larimer/book-aescape/?session=express&date=${suggestion.date}&at=${suggestion.at}`,
                  },
                  remedy_room_after: {
                    image: "/assets/remedy-room.jpg", alt: "A guest relaxing under warm red light in the Remedy Room at Sway Larimer",
                    title: "Recover after · Remedy Room",
                    body: `Sauna, cold plunge, and the recovery lounge at ${suggestion.label}, right after your ${category}. 40 minutes · $49, members $25.`,
                    cta: `Add Remedy Room at ${suggestion.label}`,
                    href: `/locations/denver-larimer/book-remedy-room/?date=${suggestion.date}&at=${suggestion.at}`,
                  },
                  facial_same_day: {
                    image: "/assets/facialExperiences.jpg", alt: "A facial at Sway Larimer",
                    title: "Make it a spa day · Add a facial",
                    body: `Facials are open at ${suggestion.label}, right ${suggestion.relation} your massage.`,
                    cta: "Choose a facial",
                    href: null,
                  },
                  massage_same_day: {
                    image: "/assets/massage2.jpg", alt: "A massage at Sway Larimer",
                    title: "Make it a spa day · Add a massage",
                    body: `Massages are open at ${suggestion.label}, right ${suggestion.relation} your facial.`,
                    cta: "Choose a massage",
                    href: null,
                  },
                }[suggestion.kind];
                const inner = (
                  <>
                    <div className="relative h-32 w-full">
                      <Image src={card.image} alt={card.alt} fill className="object-cover" sizes="(max-width: 640px) 100vw, 640px" />
                      <span className="absolute top-3 left-3 rounded-full bg-[#113D33] text-white text-[11px] font-semibold uppercase tracking-[0.12em] px-3 py-1">Recommended</span>
                    </div>
                    <div className="p-4">
                      <p className="font-semibold text-[#113D33]">{card.title}</p>
                      <p className="mt-1 text-sm text-[#113D33]/70 leading-relaxed">{card.body}</p>
                      <span className="mt-3 flex w-full items-center justify-center rounded-full bg-[#113D33] text-white py-3 text-sm font-semibold">{card.cta}</span>
                    </div>
                  </>
                );
                const cardClass = "block w-full text-left rounded-2xl overflow-hidden border-2 border-[#113D33] bg-white hover:shadow-[0_10px_30px_-18px_rgba(17,61,51,0.35)] transition-shadow";
                return card.href ? (
                  <Link href={card.href} onClick={() => trackCrossSell(category, suggestion.kind)} className={cardClass}>{inner}</Link>
                ) : (
                  <button type="button" onClick={() => { trackCrossSell(category, suggestion.kind); startOver(); handleCategorySelect(otherCat); }} className={cardClass}>{inner}</button>
                );
              })()}
              {suggestion?.kind !== "remedy_room_after" && (
                <Link href="/locations/denver-larimer/book-remedy-room" onClick={() => trackCrossSell(category, "remedy_room")} className={secondaryBtn + " inline-flex items-center justify-center"}>Book Remedy Room</Link>
              )}
              <button onClick={() => { trackCrossSell(category, "massage_facial"); setSelectedTreatment(null); setSelectedBoosts([]); setSelectedSlot(null); setSlots([]); setBoostWarning(null); setError(null); setCardContext(null); setForSomeoneElse(false); setStep("category"); }} className={secondaryBtn}>Book Another Massage or Facial</button>
            </div>

            <div className="pt-4 space-y-2">
              <Link href="/locations/denver-larimer" className="text-sm text-[#113D33]/75 hover:text-[#113D33] underline underline-offset-4">&larr; Back to Sway Larimer</Link>
              <a href="tel:+13034766150" className="block text-sm text-[#113D33]/75 hover:text-[#113D33]">(303) 476-6150</a>
            </div>
          </motion.div>
        )}
        </div>
      </div>

      {/* MATERNITY TRIMESTER CONFIRMATION */}
      <AnimatePresence>
        {maternityConfirmFor && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-4"
            onClick={() => setMaternityConfirmFor(null)}
          >
            <motion.div
              ref={maternityDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label="Maternity massage timing check"
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.25 }}
              className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-xs uppercase tracking-[0.2em] text-[#4A776D] mb-2">
                One quick check
              </p>
              <h2 className="text-xl font-semibold text-[#113D33] mb-3">
                Will you be past your first trimester?
              </h2>
              <p className="text-sm text-[#113D33]/75 leading-relaxed mb-5">
                Maternity massage is designed for after the first trimester
                (13+ weeks). It&apos;s the safest, most comfortable way to
                enjoy it. Please confirm you&apos;ll be past week 13 at the
                time of your appointment.
              </p>
              <div className="space-y-2.5">
                <button
                  onClick={() => {
                    const t = maternityConfirmFor;
                    setMaternityConfirmFor(null);
                    window.dataLayer?.push({ event: "maternity_confirm_continue", booking_flow: category });
                    if (t) proceedWithTreatment(t);
                  }}
                  className="block w-full rounded-full bg-[#113D33] py-3 text-center text-sm font-semibold text-white transition hover:bg-[#0e3029]"
                >
                  Yes, I&apos;ll be 13+ weeks, continue
                </button>
                <button
                  onClick={() => {
                    setMaternityConfirmFor(null);
                    window.dataLayer?.push({ event: "maternity_confirm_to_facials", booking_flow: category });
                    setFirstTrimesterPivot(true);
                    setCategory("facial");
                    setSelectedTreatment(null);
                    setSelectedBoosts([]);
                    setActiveConcern(null);
                    setExpandedTreatmentId(null);
                  }}
                  className="block w-full rounded-full border-2 border-[#113D33] py-3 text-center text-sm font-semibold text-[#113D33] transition hover:bg-[#113D33] hover:text-white"
                >
                  Not yet · show me facials instead
                </button>
              </div>
              <p className="mt-4 text-center text-xs text-[#113D33]/75">
                Facials are a wonderful first-trimester option. Questions?{" "}
                <a href="tel:+13034766150" className="underline">
                  (303) 476-6150
                </a>
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
