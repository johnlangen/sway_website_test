import { Metadata } from "next";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import { LAUNCH_SITES } from "@/lib/launchSites";

// Founding memberships on sale (lib/launchSites.ts, since 12/28/2026): descriptions and FAQ answers
// say so, matching the page's visible FAQ.
const LAUNCH = LAUNCH_SITES["knox-henderson"];
const FOUNDING = LAUNCH.founding;
const REMEDY = LAUNCH.remedyRoom ?? null;
const AESCAPE = LAUNCH.aescape ?? null;
const ON_SALE = FOUNDING.salesOpen;
const FROM = `$${FOUNDING.tiers.essential.price}`;

export const metadata: Metadata = {
  title: { absolute: "Sway Knox/Henderson | Dallas Spa & Wellness Club | Coming Soon" },
  description: ON_SALE
    ? `Sway Wellness Spa is coming to Knox/Henderson in Dallas, TX. Massage, facials, sauna, cold plunge, and the Remedy Room. Founding memberships are open, from ${FROM} a month.`
    : "Sway Wellness Spa is coming to Knox/Henderson in Dallas, TX. Massage, facials, sauna, cold plunge, and the Remedy Room. Join the waitlist for founding member pricing.",
  alternates: {
    canonical: "https://swaywellnessspa.com/locations/knox-henderson/",
  },
  openGraph: {
    type: "website",
    url: "https://swaywellnessspa.com/locations/knox-henderson/",
    title: "Sway Knox/Henderson | Dallas Spa & Wellness Club | Coming Soon",
    description:
      "Targeted facials, deeply effective massage, sauna, cold plunge, and the Remedy Room recovery circuit. Sway Wellness Spa opening soon in Dallas, TX.",
    images: [
      {
        url: "/assets/SWAY.jpg",
        width: 1200,
        height: 630,
        alt: "Sway Knox/Henderson Coming Soon · Wellness Spa in Dallas",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Sway Knox/Henderson | Dallas Spa & Wellness Club | Coming Soon",
    description: ON_SALE
      ? `Massage, facials, sauna, cold plunge, and the Remedy Room. Sway Wellness Spa opening soon in Dallas. Founding memberships are open, from ${FROM} a month.`
      : "Massage, facials, sauna, cold plunge, and the Remedy Room. Sway Wellness Spa opening soon in Dallas. Join the waitlist for founding member pricing.",
    images: ["/assets/SWAY.jpg"],
  },
  robots: { index: true, follow: true },
};

const daySpaJsonLd = {
  "@context": "https://schema.org",
  "@type": "DaySpa",
  name: "Sway Knox/Henderson",
  alternateName: "Sway Dallas",
  url: "https://swaywellnessspa.com/locations/knox-henderson/",
  image: ["https://swaywellnessspa.com/assets/SWAY.jpg"],
  priceRange: "$$",
  sameAs: [
    "https://www.instagram.com/swaywellnessclub/",
    "https://www.tiktok.com/@swaywellnessclub",
    "https://www.facebook.com/swaywellnessspa",
  ],
  address: {
    "@type": "PostalAddress",
    streetAddress: "2323 Henderson Ave",
    addressLocality: "Dallas",
    addressRegion: "TX",
    postalCode: "75206",
    addressCountry: "US",
  },
  areaServed: {
    "@type": "City",
    name: "Dallas",
    address: { "@type": "PostalAddress", addressRegion: "TX", addressCountry: "US" },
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
      name: "Dallas",
      item: "https://swaywellnessspa.com/locations/knox-henderson/",
    },
  ],
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "When is Sway Knox/Henderson opening?",
      acceptedAnswer: {
        "@type": "Answer",
        text: ON_SALE
          ? "Sway Knox/Henderson is coming soon to 2323 Henderson Ave in Dallas. The exact opening date will be announced on this page. Founding memberships are open now at swaywellnessspa.com/locations/knox-henderson/founding-membership, and founding members will be the first to know the date."
          : "Sway Knox/Henderson is coming soon to 2323 Henderson Ave in Dallas. Sign up as a Founding Member at swaywellnessspa.com/locations/knox-henderson/founding-membership to get early access, exclusive pricing, and opening-day perks.",
      },
    },
    {
      "@type": "Question",
      name: "What services will Sway Knox/Henderson offer?",
      acceptedAnswer: {
        "@type": "Answer",
        text: `Sway Knox/Henderson will offer expert-led massage therapy (Signature, Deep Tissue, Sports, Salt Stone, Lymphatic Drainage), advanced facials (Pore Perfection, Forever Young, Glow Getter, Vitamin C), and the Remedy Room recovery circuit featuring sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots${AESCAPE ? ", plus Aescape, the AI-powered robot massage" : ""}.`,
      },
    },
    {
      "@type": "Question",
      name: "What is a Founding Member at Sway Knox/Henderson?",
      acceptedAnswer: {
        "@type": "Answer",
        text: ON_SALE
          ? `Founding Members receive exclusive pricing and priority booking before Sway Knox/Henderson opens. Founding memberships are open to the first ${FOUNDING.cap} members, and you can join online at swaywellnessspa.com/locations/knox-henderson/founding-membership in about two minutes.`
          : "Founding Members receive exclusive pricing and priority booking before Sway Knox/Henderson opens. Benefits include VIP opening-day perks and guaranteed rates. Sign up at swaywellnessspa.com/locations/knox-henderson/founding-membership.",
      },
    },
    {
      "@type": "Question",
      name: "Where in Dallas will Sway be located?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Sway will be located at 2323 Henderson Ave in the Knox/Henderson neighborhood, one of Dallas's most vibrant dining and lifestyle districts. The spa will be easily accessible from Highland Park, Uptown, Lower Greenville, and Lakewood.",
      },
    },
    {
      "@type": "Question",
      name: "Does Sway Knox/Henderson have a sauna and cold plunge?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. Sway Knox/Henderson will feature the Remedy Room, our signature recovery circuit with sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots. Remedy Room sessions can be booked individually or with the Remedy Room membership, four visits a month.",
      },
    },
    {
      "@type": "Question",
      name: "How much are Sway Knox/Henderson memberships?",
      acceptedAnswer: {
        "@type": "Answer",
        text: ON_SALE
          ? `Founding memberships are $${FOUNDING.tiers.essential.price} a month for Essential (signature treatments), $${FOUNDING.tiers.premier.price} for Premier (enhanced treatments and extended durations) and $${FOUNDING.tiers.ultimate.price} for Ultimate (technology-infused treatments and extended durations). Each includes one massage or facial a month. Your first month is charged when you join.${REMEDY ? ` The Remedy Room membership is open now too: ${REMEDY.visits} visits a month for $${REMEDY.price}, at the regular rate.` : " Remedy Room membership pricing will be announced closer to opening."}${AESCAPE ? ` The Aescape membership is open now as well: ${AESCAPE.sessions === 2 ? "two" : AESCAPE.sessions} ${AESCAPE.sessionMinutes}-minute robot massage sessions a month for $${AESCAPE.price}, the founding price.` : ""}`
          : "Three membership tiers will be available: Essential (signature treatments), Premier (enhanced treatments and extended durations), and Ultimate (technology-infused treatments and extended durations), plus a Remedy Room membership for recovery circuit access. Founding member pricing will be announced before we open. Join the waitlist to be notified.",
      },
    },
    {
      "@type": "Question",
      name: "Can I use Sway gift cards at the Dallas location?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. Sway gift cards are valid at all participating Sway locations. Gift cards purchased now can be redeemed at Sway Knox/Henderson once the Dallas location opens. Purchase gift cards at swaywellnessspa.com/gift-cards.",
      },
    },
  ],
};

export default function DallasLayout({ children }: { children: React.ReactNode }) {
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
