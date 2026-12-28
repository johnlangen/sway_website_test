"use client";

import LaunchLocationPage, { type LaunchPageConfig } from "@/app/components/LaunchLocationPage";
import { launchMembershipPicks } from "@/app/components/LaunchMembershipPicker";
import { LAUNCH_SITES, LAUNCH_TIER_KEYS } from "@/lib/launchSites";
import { FOUNDING_TIER_CONTENT } from "@/lib/foundingTiers";

// The page itself is app/components/LaunchLocationPage.tsx (shared with Union Market, redesigned
// 12/3/2026). This file is what is true of Knox/Henderson.
//
// Founding memberships are on sale on the site since 12/28/2026 (lib/launchSites.ts salesOpen).
// While true, this page leads with joining and the waitlist becomes the quiet second option, as at
// Union Market. With it false, it reads as a waitlist page again.
const LAUNCH = LAUNCH_SITES["knox-henderson"];
const FOUNDING = LAUNCH.founding;
// The Remedy Room membership sold before opening: a regular membership, not founding.
const REMEDY = LAUNCH.remedyRoom ?? null;
// The Aescape membership sold before opening (since 12/28/2026, Danette: "Staci will be bringing in
// Aescape"): two 60-minute robot massage sessions a month at the founding price.
const AESCAPE = LAUNCH.aescape ?? null;
const REMEDY_HREF = "/locations/knox-henderson/founding-membership/join/?tier=remedy&from=membership";
const ON_SALE = FOUNDING.salesOpen;
const LEAD = FOUNDING.tiers.essential;
const LEAD_SAVING = LEAD.visit !== undefined ? LEAD.visit - LEAD.price : null;

const cfg: LaunchPageConfig = {
  slug: "knox-henderson",
  track: "kh",
  shortName: "Sway Knox/Henderson",
  eyebrowPlace: "Dallas, TX",
  whereLine: "2323 Henderson Ave, Dallas, TX 75206",
  heroLine: ON_SALE
    ? `Massage, facials, the Remedy Room${AESCAPE ? " and Aescape robot massage" : ""} are coming to Knox/Henderson. Founding memberships are open now, ahead of opening day.`
    : `Massage, facials, the Remedy Room${AESCAPE ? " and Aescape robot massage" : ""} are coming to Knox/Henderson. Join the waitlist to hear first.`,
  intro: AESCAPE ? (
    <>
      <strong>Sway Knox/Henderson</strong> is bringing our award-winning wellness experience to the Knox/Henderson neighborhood. Expect targeted facials, deeply
      effective massage, the <strong>Remedy Room</strong> recovery circuit with sauna, cold plunge, LED light therapy, and lymphatic drainage compression
      boots, and <strong>Aescape</strong> robot massage.
    </>
  ) : (
    <>
      <strong>Sway Knox/Henderson</strong> is bringing our award-winning wellness experience to the Knox/Henderson neighborhood. Expect targeted facials, deeply
      effective massage, and the <strong>Remedy Room</strong> recovery circuit with sauna, cold plunge, LED light therapy, and lymphatic drainage compression
      boots.
    </>
  ),
  onSale: ON_SALE,
  cap: FOUNDING.cap,
  saving: LEAD_SAVING,
  tiers: LAUNCH_TIER_KEYS.map((key) => ({
    key,
    name: FOUNDING_TIER_CONTENT[key].name,
    minutes: FOUNDING_TIER_CONTENT[key].minutes,
    upTo: FOUNDING_TIER_CONTENT[key].upTo,
    short: FOUNDING_TIER_CONTENT[key].short,
    ...(ON_SALE
      ? {
          price: FOUNDING.tiers[key].price,
          visit: FOUNDING.tiers[key].visit,
          href: `/locations/knox-henderson/founding-membership/join/?tier=${key}`,
          track: `kh-hero-tier-${key}`,
        }
      : {}),
  })),
  // The "Choose your membership" cards (founding + Remedy Room), as at Union Market. Each opens the
  // founding page on that membership.
  picker: ON_SALE ? launchMembershipPicks(LAUNCH, "/locations/knox-henderson") : undefined,
  aescape: AESCAPE ? { sessionMinutes: AESCAPE.sessionMinutes } : undefined,
  remedy: ON_SALE && REMEDY ? { price: REMEDY.price, visits: REMEDY.visits, href: REMEDY_HREF } : undefined,
  foundingHref: "/locations/knox-henderson/founding-membership",
  timeline: ON_SALE
    ? [
        { when: "Today", what: "Pick a tier and join online in about two minutes. Your first month is charged when you join." },
        { when: "Before we open", what: "Founding members are the first to know the opening date." },
        { when: "Opening day", what: "Doors open at 2323 Henderson Ave. Book your first massage or facial." },
        { when: "Every month after", what: "One massage or facial, 50 to 90 minutes, that is yours." },
      ]
    : [
        { when: "Today", what: "Join the waitlist. It takes a minute." },
        { when: "Next", what: "Founding memberships go live. The waitlist hears first." },
        { when: "Opening day", what: "Doors open at 2323 Henderson Ave, with priority booking for founding members." },
      ],
  // Bearings from 2323 Henderson Ave (just east of US-75). Directions only.
  neighbors: [
    { name: "Knox Street", bearing: 275, ring: 1 },
    { name: "Highland Park", bearing: 318, ring: 1 },
    { name: "Lower Greenville", bearing: 68, ring: 1 },
    { name: "Uptown", bearing: 222, ring: 1 },
    { name: "Park Cities", bearing: 350, ring: 2 },
    { name: "M Streets", bearing: 38, ring: 2 },
    { name: "Lakewood", bearing: 98, ring: 2 },
    { name: "Deep Ellum", bearing: 168, ring: 2 },
    { name: "Oak Lawn", bearing: 252, ring: 2, labelUp: true },
  ],
  neighborhoodTitle: "Knox/Henderson: The Perfect Fit",
  neighborhood: [
    "Sway will be located at 2323 Henderson Ave in the heart of Knox/Henderson, one of Dallas's most walkable dining and lifestyle districts. Nestled between Highland Park, Uptown, and Lower Greenville, the neighborhood is known for its boutique shopping, locally owned restaurants, and fitness studios. Whether you're recovering from a workout at a nearby gym or winding down after a long week, Sway fits right into the Knox/Henderson lifestyle.",
    "We chose Knox/Henderson because it reflects what Sway is all about: a community that values wellness, quality, and taking time to recharge. Easily accessible from Lakewood, Oak Lawn, Deep Ellum, and the Park Cities, Sway will be the neighborhood spa that Knox/Henderson deserves.",
  ],
  prizeValue: "$1,700",
  // Keep in step with the FAQPage JSON-LD in layout.tsx
  faqs: [
    {
      q: "When is Sway Knox/Henderson opening?",
      a: ON_SALE
        ? "We're coming soon to Knox/Henderson at 2323 Henderson Ave, Dallas, TX. The exact opening date will be announced here. Founding memberships are open now, and founding members will be the first to know the date."
        : "We're coming soon to Knox/Henderson at 2323 Henderson Ave, Dallas, TX. The exact opening date will be announced here. Sign up as a Founding Member to get notified first and receive exclusive opening-day perks.",
    },
    {
      q: "Where in Dallas will Sway be located?",
      a: "Sway Knox/Henderson will be at 2323 Henderson Ave in Dallas, easily accessible from Highland Park, Uptown, Lower Greenville, Lakewood, and the Park Cities.",
    },
    {
      q: "What treatments will Sway Knox/Henderson offer?",
      a: `Sway Knox/Henderson will offer the full Sway experience: massage therapy (Signature, Deep Tissue, Sports, Salt Stone, Lymphatic Drainage), targeted facials (Pore Perfection, Forever Young, Glow Getter, Vitamin C), and the Remedy Room recovery circuit (sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots)${AESCAPE ? ", and Aescape, the AI-powered robot massage" : ""}.`,
    },
    {
      q: "Does Sway Knox/Henderson have a sauna and cold plunge?",
      a: "Yes. The Remedy Room at Sway Knox/Henderson will feature a sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots. You can book individual sessions or join the Remedy Room membership for four visits a month.",
    },
    {
      q: "How much are Sway Knox/Henderson memberships?",
      a: ON_SALE
        ? `Founding memberships are $${FOUNDING.tiers.essential.price} a month for Essential (signature treatments), $${FOUNDING.tiers.premier.price} for Premier (enhanced treatments and extended durations) and $${FOUNDING.tiers.ultimate.price} for Ultimate (technology-infused treatments and extended durations). Each includes one massage or facial a month${LEAD_SAVING !== null ? `, and each is $${LEAD_SAVING} less than a single visit at that tier` : ""}. Your first month is charged when you join.${REMEDY ? ` The Remedy Room membership is open now too: ${REMEDY.visits} visits a month for $${REMEDY.price}, at the regular rate (it is not a founding membership).` : " Remedy Room membership pricing will be announced closer to opening."}${AESCAPE ? ` The Aescape membership is open now as well: ${AESCAPE.sessions === 2 ? "two" : AESCAPE.sessions} ${AESCAPE.sessionMinutes}-minute robot massage sessions a month for $${AESCAPE.price}, the founding price.` : ""}`
        : "Three membership tiers will be available: Essential (signature treatments), Premier (enhanced treatments and extended durations), and Ultimate (technology-infused treatments and extended durations), plus a Remedy Room membership for recovery circuit access. Founding member pricing will be announced before we open. Join the waitlist to be notified.",
    },
    ON_SALE
      ? {
          q: "Can I become a founding member now?",
          a: `Yes. Founding memberships are open to the first ${FOUNDING.cap} members, and you can join online on our Founding Membership page in about two minutes. Not ready yet? Join the waitlist and we'll keep you posted.`,
        }
      : {
          q: "Can I join the waitlist now?",
          a: "Yes. Visit our Founding Membership page to join the waitlist. You'll be the first to know when founding memberships go live and will get priority booking and VIP perks on opening day.",
        },
    {
      q: "Are Sway gift cards valid at the Dallas location?",
      a: "Yes. Sway gift cards are valid at all participating Sway locations. Gift cards purchased now can be redeemed at Sway Knox/Henderson once we open.",
    },
  ],
  instagram: {
    title: "Stay in the know.",
    subtitle: "Follow @swaywellnessclub on Instagram for Sway Knox/Henderson opening news, build updates, and behind-the-scenes from the team.",
  },
  crossLinks: [
    { href: "/locations/denver-larimer", label: "Denver Larimer (Now Open)" },
    { href: "/locations/union-market", label: "Union Market, DC (Coming Soon)" },
  ],
  finalTitle: "Be first in Dallas.",
  finalBody: ON_SALE
    ? `Founding memberships are open for the first ${FOUNDING.cap} members, from $${FOUNDING.tiers.essential.price} a month, before Sway Knox/Henderson opens in Dallas.`
    : "Join the waitlist for exclusive founding member pricing and VIP access when Sway Knox/Henderson opens in Knox/Henderson.",
};

export default function SwayKnoxHendersonComingSoonPage() {
  return <LaunchLocationPage cfg={cfg} />;
}
