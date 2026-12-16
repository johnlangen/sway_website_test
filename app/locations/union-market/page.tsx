"use client";

import LaunchLocationPage, { type LaunchPageConfig } from "@/app/components/LaunchLocationPage";
import { launchMembershipPicks } from "@/app/components/LaunchMembershipPicker";
import { LAUNCH_SITES, LAUNCH_TIER_KEYS } from "@/lib/launchSites";
import { FOUNDING_TIER_CONTENT } from "@/lib/foundingTiers";

// The page itself is app/components/LaunchLocationPage.tsx (shared with Knox/Henderson, redesigned
// 12/3/2026). This file is what is true of Union Market.
//
// Founding memberships are on sale on the site (lib/launchSites.ts salesOpen). While true, this
// page leads with joining and the waitlist becomes the quiet second option. With it false, it
// reads as a waitlist page again.
const FOUNDING = LAUNCH_SITES["union-market"].founding;
// The Remedy Room membership sold before opening: a regular membership, not founding, so it sits in
// its own cream box under the founding card (John 11/23/2026).
const REMEDY = LAUNCH_SITES["union-market"].remedyRoom ?? null;
const REMEDY_HREF = "/locations/union-market/founding-membership/join/?tier=remedy&from=membership";
// The Aescape membership sold before opening (since 12/15/2026): two 60-minute robot massage
// sessions a month at the founding price, in its own box under the Remedy Room one.
const AESCAPE = LAUNCH_SITES["union-market"].aescape ?? null;
const ON_SALE = FOUNDING.salesOpen;
const LEAD = FOUNDING.tiers.essential;
const LEAD_SAVING = LEAD.visit !== undefined ? LEAD.visit - LEAD.price : null;

const cfg: LaunchPageConfig = {
  slug: "union-market",
  track: "um",
  shortName: "Sway Union Market",
  eyebrowPlace: "Washington, DC",
  whereLine: "Union Market district, Washington, DC",
  heroLine: ON_SALE
    ? "Massage, facials, the Remedy Room and Aescape robot massage are coming to DC. Founding memberships are open now, ahead of opening day."
    : "Massage, facials, the Remedy Room and Aescape robot massage are coming to DC. Join the waitlist to hear first.",
  intro: (
    <>
      <strong>Sway Union Market</strong> is bringing our award-winning wellness experience to Washington, DC. Expect targeted facials, deeply effective massage,
      the <strong>Remedy Room</strong> recovery circuit with sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots, and <strong>Aescape</strong> robot massage.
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
          href: `/locations/union-market/founding-membership/join/?tier=${key}`,
          track: `um-hero-tier-${key}`,
        }
      : {}),
  })),
  // Three cards at the top of the membership section, Larimer's way (John 12/15/2026: under the
  // founding card "the remedy and aescape get buried"). Each opens the founding page on that membership.
  picker: ON_SALE ? launchMembershipPicks(LAUNCH_SITES["union-market"], "/locations/union-market") : undefined,
  aescape: AESCAPE ? { sessionMinutes: AESCAPE.sessionMinutes } : undefined,
  remedy: ON_SALE && REMEDY ? { price: REMEDY.price, visits: REMEDY.visits, href: REMEDY_HREF } : undefined,
  foundingHref: "/locations/union-market/founding-membership",
  // Gift cards are on sale before opening (John 12/9/2026: "go ahead and build it"). Same claims as the gift card page.
  gift: {
    href: "/locations/union-market/gift-cards/",
    title: "Give Sway Union Market as a gift",
    body: "Any amount, emailed in minutes or on the date you pick. Until we open, it works at any open Sway or Spavia spa in the U.S. Never expires.",
    cta: "Buy a Gift Card",
  },
  timeline: ON_SALE
    ? [
        { when: "Today", what: "Pick a tier and join online in about two minutes. Your first month is charged when you join." },
        { when: "Before we open", what: "Founding members are the first to know the opening date." },
        { when: "Opening day", what: "Doors open in Union Market. Book your first massage or facial." },
        { when: "Every month after", what: "One massage or facial, 50 to 90 minutes, that is yours." },
      ]
    : [
        { when: "Today", what: "Join the waitlist. It takes a minute." },
        { when: "Next", what: "Founding memberships go live. The waitlist hears first." },
        { when: "Opening day", what: "Doors open in Union Market, with priority booking for founding members." },
      ],
  // Bearings from the Union Market district (NE DC). Directions only: see gotcha notes on Georgetown copy.
  neighbors: [
    { name: "NoMa", bearing: 235, ring: 1 },
    { name: "Eckington", bearing: 305, ring: 1 },
    { name: "Ivy City", bearing: 50, ring: 1 },
    { name: "Trinidad", bearing: 110, ring: 1 },
    { name: "H Street", bearing: 165, ring: 1 },
    { name: "Capitol Hill", bearing: 190, ring: 2 },
    { name: "Brookland", bearing: 5, ring: 2 },
    { name: "Shaw", bearing: 272, ring: 2 },
  ],
  neighborhoodTitle: "Union Market: DC's Wellness Destination",
  neighborhood: [
    "Sway Union Market will call one of Washington, DC's fastest-growing neighborhoods home. Known for its food halls, converted warehouses, and a vibrant mix of makers, restaurants, and fitness studios, Union Market is the ideal setting for a modern wellness club. Whether you live in Union Market, NoMa, Ivy City, Capitol Hill, or the greater DC metro area, Sway will be a short trip from wherever you are.",
    "We chose Union Market because it mirrors the Sway philosophy: a neighborhood that values quality experiences, community, and balance. From post-workout recovery sessions to monthly facial memberships, Sway Union Market will be the wellness ritual the nation's capital has been waiting for.",
  ],
  prizeValue: "$1,700",
  // Keep in step with the FAQPage JSON-LD in layout.tsx
  faqs: [
    {
      q: "When is Sway Union Market opening?",
      a: ON_SALE
        ? "Sway Union Market is coming soon to Washington, DC. The exact opening date will be announced here. Founding memberships are open now, and founding members will be the first to know the date."
        : "Sway Union Market is coming soon to Washington, DC. The exact opening date will be announced here. Sign up as a Founding Member to get notified first and receive exclusive opening-day perks.",
    },
    {
      q: "Where in DC will Sway Union Market be located?",
      a: "Sway Union Market will be located in the Union Market district of Washington, DC. The exact address will be announced closer to opening. The location will be easily accessible from NoMa, Ivy City, Capitol Hill, and the broader DC metro area.",
    },
    {
      q: "What treatments will Sway Union Market offer?",
      a: "Sway Union Market will offer the full Sway experience: massage therapy (Signature, Deep Tissue, Sports, Salt Stone, Lymphatic Drainage), targeted facials (Pore Perfection, Forever Young, Glow Getter, Vitamin C), the Remedy Room recovery circuit (sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots), and Aescape, the AI-powered robot massage.",
    },
    {
      q: "Does Sway Union Market have a sauna and cold plunge?",
      a: "Yes. The Remedy Room at Sway Union Market will feature a sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots. You can book individual sessions or join the Remedy Room membership for four visits a month.",
    },
    {
      q: "How much are Sway Union Market memberships?",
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
      q: "Are Sway gift cards valid at the Union Market location?",
      a: "Yes, and you can buy a Sway Union Market gift card online now, on our Union Market gift cards page. It can be used at Sway Union Market once we open in DC, and until then at any open Sway or Spavia spa in the United States. Gift cards never expire.",
    },
  ],
  crossLinks: [
    { href: "/locations/denver-larimer", label: "Denver Larimer (Now Open)" },
    { href: "/locations/knox-henderson", label: "Dallas, TX (Coming Soon)" },
  ],
  finalTitle: "Be first in DC.",
  finalBody: ON_SALE
    ? `Founding memberships are open for the first ${FOUNDING.cap} members, from $${FOUNDING.tiers.essential.price} a month, before Sway Union Market opens in Washington, DC.`
    : "Join the waitlist for exclusive founding member pricing and VIP access when Sway Union Market opens in Washington, DC.",
};

export default function SwayUnionMarketComingSoonPage() {
  return <LaunchLocationPage cfg={cfg} />;
}
