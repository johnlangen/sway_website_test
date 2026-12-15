import { Metadata } from "next";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import { LAUNCH_SITES } from "@/lib/launchSites";

// Founding memberships on sale (lib/launchSites.ts): descriptions and FAQ answers say so, matching
// the page's visible FAQ.
const FOUNDING = LAUNCH_SITES["union-market"].founding;
// The Remedy Room membership sold before opening (a regular membership, not founding).
const REMEDY = LAUNCH_SITES["union-market"].remedyRoom ?? null;
// The Aescape membership sold before opening (since 12/15/2026). Keep in step with page.tsx.
const AESCAPE = LAUNCH_SITES["union-market"].aescape ?? null;
const ON_SALE = FOUNDING.salesOpen;
const FROM = `$${FOUNDING.tiers.essential.price}`;
const SAVING = FOUNDING.tiers.essential.visit !== undefined ? FOUNDING.tiers.essential.visit - FOUNDING.tiers.essential.price : null;

export const metadata: Metadata = {
  title: { absolute: "Sway Union Market | Spa & Wellness Club in Washington, DC | Coming Soon" },
  description: ON_SALE
    ? `Sway Wellness Spa is coming to Union Market in Washington, DC. Massage, facials, sauna, cold plunge, the Remedy Room, and Aescape robot massage. Founding memberships are open, from ${FROM} a month.`
    : "Sway Wellness Spa is coming to Union Market in Washington, DC. Massage, facials, sauna, cold plunge, the Remedy Room, and Aescape robot massage. Join the waitlist for founding member pricing.",
  alternates: {
    canonical: "https://swaywellnessspa.com/locations/union-market/",
  },
  openGraph: {
    type: "website",
    url: "https://swaywellnessspa.com/locations/union-market/",
    title: "Sway Union Market | Spa & Wellness Club in Washington, DC | Coming Soon",
    description:
      "Targeted facials, deeply effective massage, sauna, cold plunge, the Remedy Room, and Aescape robot massage. Sway Wellness Spa opening soon in Union Market, Washington, DC.",
    images: [
      {
        url: "/assets/SWAY.jpg",
        width: 1200,
        height: 630,
        alt: "Sway Union Market Coming Soon – Wellness Spa in Washington, DC",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Sway Union Market | Spa & Wellness Club in Washington, DC | Coming Soon",
    description: ON_SALE
      ? `Massage, facials, sauna, cold plunge, the Remedy Room, and Aescape robot massage. Sway Wellness Spa opening soon in Union Market, DC. Founding memberships are open, from ${FROM} a month.`
      : "Massage, facials, sauna, cold plunge, the Remedy Room, and Aescape robot massage. Sway Wellness Spa opening soon in Union Market, DC. Join the waitlist for founding member pricing.",
    images: ["/assets/SWAY.jpg"],
  },
  robots: { index: true, follow: true },
};

const daySpaJsonLd = {
  "@context": "https://schema.org",
  "@type": "DaySpa",
  name: "Sway Union Market",
  url: "https://swaywellnessspa.com/locations/union-market/",
  image: ["https://swaywellnessspa.com/assets/SWAY.jpg"],
  priceRange: "$$",
  sameAs: [
    "https://www.instagram.com/swaywellnessclub/",
    "https://www.tiktok.com/@swaywellnessclub",
    "https://www.facebook.com/swaywellnessspa",
  ],
  address: {
    "@type": "PostalAddress",
    addressLocality: "Washington",
    addressRegion: "DC",
    addressCountry: "US",
  },
  areaServed: {
    "@type": "City",
    name: "Washington",
    address: { "@type": "PostalAddress", addressRegion: "DC", addressCountry: "US" },
  },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    {
      "@type": "ListItem",
      position: 1,
      name: "Home",
      item: "https://swaywellnessspa.com/",
    },
    {
      "@type": "ListItem",
      position: 2,
      name: "Locations",
      item: "https://swaywellnessspa.com/locations/",
    },
    {
      "@type": "ListItem",
      position: 3,
      name: "Union Market",
      item: "https://swaywellnessspa.com/locations/union-market/",
    },
  ],
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "When is Sway Union Market opening?",
      acceptedAnswer: {
        "@type": "Answer",
        text: ON_SALE
          ? "Sway Union Market in Washington, DC is coming soon. The exact opening date will be announced on this page. Founding memberships are open now at swaywellnessspa.com/locations/union-market/founding-membership, and founding members will be the first to know the date."
          : "Sway Union Market in Washington, DC is coming soon. Sign up as a Founding Member at swaywellnessspa.com/locations/union-market/founding-membership to receive early access, exclusive pricing, and opening-day perks.",
      },
    },
    {
      "@type": "Question",
      name: "What services will Sway Union Market offer?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Sway Union Market will offer expert-led massage therapy (Signature, Deep Tissue, Sports, Salt Stone, Lymphatic Drainage), advanced facials (Pore Perfection, Forever Young, Glow Getter, Vitamin C), the Remedy Room recovery circuit featuring sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots, and Aescape, the AI-powered robot massage.",
      },
    },
    {
      "@type": "Question",
      name: "Where in Union Market will Sway be located?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Sway's Union Market location will be in the heart of the Union Market district in Washington, DC. The exact address will be announced closer to opening. Union Market is easily accessible from NoMa, Ivy City, Capitol Hill, and the greater DC metro area.",
      },
    },
    {
      "@type": "Question",
      name: "Does Sway Union Market have a sauna and cold plunge?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. Sway Union Market will feature the Remedy Room, our signature recovery circuit with sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots. Remedy Room sessions can be booked individually or included with a membership.",
      },
    },
    {
      "@type": "Question",
      name: "How much are Sway Union Market memberships?",
      acceptedAnswer: {
        "@type": "Answer",
        text: ON_SALE
          ? `Founding memberships are $${FOUNDING.tiers.essential.price} a month for Essential (signature treatments), $${FOUNDING.tiers.premier.price} for Premier (enhanced treatments and extended durations) and $${FOUNDING.tiers.ultimate.price} for Ultimate (technology-infused treatments and extended durations). Each includes one massage or facial a month${SAVING !== null ? `, and each is $${SAVING} less than a single visit at that tier` : ""}. Your first month is charged when you join.${REMEDY ? ` The Remedy Room membership is open now too: ${REMEDY.visits} visits a month for $${REMEDY.price}, at the regular rate (it is not a founding membership).` : " Remedy Room membership pricing will be announced closer to opening."}${AESCAPE ? ` The Aescape membership is open now as well: ${AESCAPE.sessions === 2 ? "two" : AESCAPE.sessions} ${AESCAPE.sessionMinutes}-minute robot massage sessions a month for $${AESCAPE.price}, the founding price.` : ""}`
          : "Three membership tiers will be available: Essential (signature treatments), Premier (enhanced treatments and extended durations), and Ultimate (technology-infused treatments and extended durations), plus a Remedy Room membership for recovery circuit access. Founding member pricing will be announced before we open. Join the waitlist to be notified.",
      },
    },
    {
      "@type": "Question",
      name: "Can I become a founding member at Sway Union Market?",
      acceptedAnswer: {
        "@type": "Answer",
        text: ON_SALE
          ? `Yes. Founding memberships are open to the first ${FOUNDING.cap} members, and you can join online at swaywellnessspa.com/locations/union-market/founding-membership in about two minutes.`
          : "Yes. Founding Members receive exclusive pricing and priority booking before Sway Union Market opens. Benefits include VIP opening-day perks and guaranteed rates. Sign up at swaywellnessspa.com/locations/union-market/founding-membership.",
      },
    },
    {
      "@type": "Question",
      name: "Can I use Sway gift cards at the Union Market location?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes, and you can buy a Sway Union Market gift card online now at swaywellnessspa.com/locations/union-market/gift-cards. It can be used at Sway Union Market once we open in DC, and until then at any open Sway or Spavia spa in the United States. Gift cards never expire.",
      },
    },
  ],
};

export default function GeorgetownLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(daySpaJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {/* Larimer's Attentive "$40 off" popup and Larimer Bowtie chat load
          site-wide from app/layout.tsx. Neither belongs here, so hide both
          on every page under this layout. */}
      <HideFloatingWidgets />
      {children}
    </>
  );
}
