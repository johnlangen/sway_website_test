import { Metadata } from "next";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import HolidayGiftPopup from "@/app/components/gift/HolidayGiftPopup";

export const metadata: Metadata = {
  title: { absolute: "Massage, Facials, Sauna & Cold Plunge near Central Park, Denver | Sway" },
  description:
    "Sway Central Park (formerly Upswell), 2271 Clinton St, Aurora, next to Denver's Central Park: massage, facials, infrared and traditional saunas, and cold plunges. Book online. $25 first Lounge visit, locals only.",
  alternates: {
    canonical: "https://swaywellnessspa.com/locations/denver-central-park/",
  },
  openGraph: {
    type: "website",
    url: "https://swaywellnessspa.com/locations/denver-central-park/",
    title: "Sway Central Park · Massage, Facials, Sauna & Cold Plunge (formerly Upswell Studio)",
    description:
      "Hot, cold, still. Saunas, cold plunges and a warm soak in the Remedy Lounge, plus massage and facials, open daily near Denver's Central Park.",
    images: [
      {
        url: "/assets/SWAY.jpg",
        width: 1200,
        height: 630,
        alt: "Sway Wellness Spa Central Park recovery lounge near Denver's Central Park neighborhood",
      },
    ],
    siteName: "Sway Wellness Spa",
  },
  twitter: {
    card: "summary_large_image",
    title: "Sway Central Park · Massage, Facials, Sauna & Cold Plunge (formerly Upswell Studio)",
    description:
      "Hot, cold, still. Saunas, cold plunges and a warm soak in the Remedy Lounge, plus massage and facials, open daily near Central Park.",
    images: ["/assets/SWAY.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const localBusinessJsonLd = {
  "@context": "https://schema.org",
  "@type": "DaySpa",
  name: "Sway Wellness Spa · Central Park",
  alternateName: "Upswell Studio",
  description:
    "A recovery-led wellness club near Denver's Central Park neighborhood, formerly Upswell Studio. The Sway Remedy Lounge is open daily with traditional sauna, infrared, cold plunges, a warm soak, and compression therapy, plus massage and facials with licensed massage therapists and estheticians.",
  image: "https://swaywellnessspa.com/assets/centralpark1.jpg",
  "@id": "https://swaywellnessspa.com/locations/denver-central-park/",
  telephone: "+1-303-293-5501",
  url: "https://swaywellnessspa.com/locations/denver-central-park/",
  address: {
    "@type": "PostalAddress",
    streetAddress: "2271 Clinton St",
    addressLocality: "Aurora",
    addressRegion: "CO",
    postalCode: "80010",
    addressCountry: "US",
  },
  geo: {
    "@type": "GeoCoordinates",
    latitude: 39.7494,
    longitude: -104.8688,
  },
  makesOffer: [
    {
      "@type": "Offer",
      itemOffered: {
        "@type": "Service",
        name: "Sway Remedy Lounge",
        description:
          "A recovery session with traditional and infrared saunas, cold plunges, a warm soak, compression therapy, and lounge access.",
      },
    },
    // Massage + facials live 12/10/2026. No Salt Stone or Lymphatic Drainage here yet (hiddenServiceIds in lib/clubLocations.ts).
    {
      "@type": "Offer",
      itemOffered: {
        "@type": "Service",
        name: "Massage",
        description:
          "Signature (light to medium pressure), deep tissue, sports and maternity massage in 50, 70 and 90 minute lengths, with a licensed massage therapist.",
      },
    },
    {
      "@type": "Offer",
      itemOffered: {
        "@type": "Service",
        name: "Facial",
        description:
          "Signature, anti-aging, acne, sensitive-skin and hydration facials, plus oxygen infusion, microcurrent and Hydraderm, with a licensed esthetician.",
      },
    },
  ],
  // Mirrors the Google Business Profile hours (checked 2026-09-28) and the
  // HOURS list on page.tsx. Change all three together.
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday"],
      opens: "16:00",
      closes: "20:00",
    },
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Tuesday", "Wednesday", "Thursday"],
      opens: "08:00",
      closes: "11:00",
    },
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Tuesday", "Wednesday", "Thursday"],
      opens: "16:00",
      closes: "20:00",
    },
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Friday", "Saturday"],
      opens: "08:00",
      closes: "14:00",
    },
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Sunday"],
      opens: "08:00",
      closes: "18:00",
    },
  ],
  hasMap: "https://www.google.com/maps/place/?q=place_id:ChIJw3MZ6UZ9bIcRmE9mIeK__KU",
  priceRange: "$$",
  sameAs: [
    "https://www.instagram.com/swaywellnessclub/",
    "https://www.facebook.com/swaywellnessspa",
    "https://www.tiktok.com/@swaywellnessclub",
  ],
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "Is this the old Upswell?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. Sway took over both Upswell locations in June 2026 and now operates them as Sway Wellness Spa. Same recovery space, now with massage and facials too.",
      },
    },
    {
      "@type": "Question",
      name: "What's included in the Sway Remedy Lounge?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Access to the traditional dry sauna, infrared sauna cabins, cold plunges, a warm soak, compression therapy, and lounge.",
      },
    },
    {
      "@type": "Question",
      name: "Do I need a membership?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "No. Drop-ins are welcome. For unlimited access, the Remedy Lounge Membership is $129/month and you can join online in about 2 minutes.",
      },
    },
    {
      "@type": "Question",
      name: "When can I book a massage?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Now. Massage and facials are open at Sway Central Park and you can book online. Choose Massage or Facial on the booking page, pick your treatment, then your massage therapist or esthetician and time. Founding memberships are open too.",
      },
    },
    {
      "@type": "Question",
      name: "What massages can I book at Sway Central Park?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Signature Massage (light to medium pressure), Deep Tissue, Sports and Maternity, in 50, 70 and 90 minute lengths with a licensed massage therapist. Drop-in from $139.",
      },
    },
    {
      "@type": "Question",
      name: "What facials does Sway Central Park offer?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Signature, Forever Young, Pore Perfection, Sensitive Silk and Glow Getter facials, plus Oxygen Infusion, Sculpt & Lift Microcurrent and Hydraderm, 50 to 60 minutes with a licensed esthetician. Drop-in from $139.",
      },
    },
    {
      "@type": "Question",
      name: "Does Sway Central Park offer gift cards?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. Purchase one online in any amount: it's emailed right away or on the date you choose, it never expires, and it can be used at any Sway.",
      },
    },
    {
      "@type": "Question",
      name: "What about my Upswell membership?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Existing Upswell members were carried over automatically, so no action is needed. Current members roll into Sway at the Founding rate.",
      },
    },
  ],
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
      name: "Denver Central Park",
      item: "https://swaywellnessspa.com/locations/denver-central-park/",
    },
  ],
};

export default function DenverCentralParkLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {/* The global Bowtie chat + Attentive offer are Larimer-specific. Hide
          them on all Central Park pages until the clubs get their own widgets.
          ACTIVATION (docs/bowtie-club-chat-activation.md): change to
          <HideFloatingWidgets attentiveOnly /> so Central Park's own Bowtie
          chat (token sway_central_park) shows while Attentive stays hidden. */}
      <HideFloatingWidgets />
      <HolidayGiftPopup slug="denver-central-park" spaName="Sway Central Park" />
      {children}
    </>
  );
}
