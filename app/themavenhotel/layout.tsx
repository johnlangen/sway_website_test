import type { Metadata } from "next";
import { MAVEN_FAQS, MAVEN_OFFERS } from "./content";

// Title, descriptions and JSON-LD for the Maven Hotel guest page. Offers, prices and FAQ come
// from ./content.ts, the same data the visible page renders, so they always match it.
const URL = "https://swaywellnessspa.com/themavenhotel/";
const TITLE = "The Maven Hotel × Sway | Massage & Recovery on Larimer Square";
const DESCRIPTION =
  "For Maven Hotel guests: the Brady Protocol (30 min, $69), Salt Stone Massage (50 min $169 or 70 min $199) and the Remedy Room (40 min, $49) at Sway Wellness Spa, 0.6 miles from the hotel.";
const SHORT_DESCRIPTION =
  "The Brady Protocol, Salt Stone Massage and the Remedy Room at Sway on Larimer Square, 0.6 miles from The Maven Hotel in Denver.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: [
    "Maven Hotel spa",
    "Maven Hotel Denver massage",
    "Dairy Block spa",
    "Larimer Square massage",
    "Brady Protocol Denver",
    "salt stone massage Denver",
    "sauna and cold plunge Denver",
    "hotel guest spa Denver",
    "Sway Wellness Spa",
    "LoDo spa Denver",
  ],
  alternates: {
    canonical: URL,
  },
  openGraph: {
    title: "Maven Hotel × Sway Wellness Spa | Massage & Recovery",
    description: SHORT_DESCRIPTION,
    url: URL,
    siteName: "Sway Wellness Spa",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Maven Hotel × Sway Wellness Spa",
    description: SHORT_DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

export default function MavenHotelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const provider = {
    "@type": "DaySpa",
    name: "Sway Wellness Spa",
    url: "https://swaywellnessspa.com",
    address: {
      "@type": "PostalAddress",
      streetAddress: "1428 Larimer St.",
      addressLocality: "Denver",
      addressRegion: "CO",
      postalCode: "80202",
      addressCountry: "US",
    },
    telephone: "+1-303-476-6150",
  };

  // One Service per experience, one Offer per bookable option, at the booking flow's price.
  const jsonLd = MAVEN_OFFERS.map((offer) => ({
    "@context": "https://schema.org",
    "@type": "Service",
    name: `${offer.title} · The Maven Hotel × Sway`,
    description: offer.schemaDescription,
    image: `https://swaywellnessspa.com${offer.image}`,
    provider,
    areaServed: {
      "@type": "Place",
      name: "LoDo / Larimer Square, Denver",
    },
    offers: offer.options.map((option) => ({
      "@type": "Offer",
      name: option.schemaName,
      price: option.price.toFixed(2),
      priceCurrency: "USD",
      url: `https://swaywellnessspa.com${option.href}`,
      availability: "https://schema.org/InStock",
    })),
  }));

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: MAVEN_FAQS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: "https://swaywellnessspa.com",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Maven Hotel Guest Experience",
        item: URL,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {children}
    </>
  );
}
