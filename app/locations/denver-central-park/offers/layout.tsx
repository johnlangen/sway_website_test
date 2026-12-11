// app/locations/denver-central-park/offers/layout.tsx
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Central Park Massage, Facial, Sauna & Cold Plunge Offers | Sway Central Park",
  description:
    "$40 off your first massage or facial (code FTVO40, Mon-Fri, locals only). First Remedy Lounge visit $25 (code FTVORL, any day, locals only). Sway Central Park, 2271 Clinton St, Aurora.",
  alternates: {
    canonical: "/locations/denver-central-park/offers/",
  },
  openGraph: {
    type: "website",
    url: "https://swaywellnessspa.com/locations/denver-central-park/offers/",
    title: "Central Park Massage, Facial, Sauna & Cold Plunge Offers | Sway Central Park",
    description:
      "$40 off your first massage or facial (Mon-Fri, locals only) and a $25 first Remedy Lounge visit (locals only) near Denver's Central Park.",
    images: [
      {
        url: "/assets/centralpark1.jpg",
        width: 1200,
        height: 800,
        alt: "Recovery pools at Sway Central Park",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Central Park Massage, Facial, Sauna & Cold Plunge Offers | Sway Central Park",
    description:
      "$40 off your first massage or facial (Mon-Fri, locals only) and a $25 first Remedy Lounge visit (locals only) near Central Park.",
    images: ["/assets/centralpark1.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function CentralParkOffersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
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
        name: "Denver – Central Park",
        item: "https://swaywellnessspa.com/locations/denver-central-park/",
      },
      {
        "@type": "ListItem",
        position: 3,
        name: "Offers",
        item: "https://swaywellnessspa.com/locations/denver-central-park/offers/",
      },
    ],
  };

  const offersJsonLd = {
    "@context": "https://schema.org",
    "@type": "OfferCatalog",
    name: "Sway Wellness Club Central Park – Offers",
    url: "https://swaywellnessspa.com/locations/denver-central-park/offers/",
    description:
      "Current offers, introductory pricing, and membership deals at Sway Wellness Club near Central Park in Denver.",
    numberOfItems: 4,
    itemListElement: [
      {
        "@type": "Offer",
        name: "First Massage or Facial (FTVO40)",
        description:
          "$40 off your first massage or facial at any tier (Essential $99, Premier $129, Ultimate $159; regularly $139, $169, $199). Locals only. Valid Monday to Friday for first-time guests. Use code FTVO40 at check-in.",
        price: "99.00",
        priceCurrency: "USD",
        eligibleCustomerType: "http://schema.org/NewCustomer",
        availability: "https://schema.org/InStock",
        url: "https://swaywellnessspa.com/locations/denver-central-park/offers/",
        seller: {
          "@type": "DaySpa",
          "@id": "https://swaywellnessspa.com/locations/denver-central-park/",
          name: "Sway Wellness Spa · Central Park",
        },
      },
      {
        "@type": "Offer",
        name: "First Remedy Lounge Visit (FTVORL)",
        description:
          "$25 for your first 75-minute Remedy Lounge session (traditional dry sauna, infrared sauna cabins, cold plunges, a warm soak, compression therapy). Regularly $49. Locals only. Valid any day for first-time guests. Use code FTVORL at check-in.",
        price: "25.00",
        priceCurrency: "USD",
        eligibleCustomerType: "http://schema.org/NewCustomer",
        availability: "https://schema.org/InStock",
        url: "https://swaywellnessspa.com/locations/denver-central-park/offers/",
        seller: {
          "@type": "DaySpa",
          "@id": "https://swaywellnessspa.com/locations/denver-central-park/",
          name: "Sway Wellness Spa · Central Park",
        },
      },
      {
        "@type": "Offer",
        name: "Remedy Lounge Membership",
        description:
          "Unlimited Remedy Lounge access at Sway Central Park. One 75-minute session every day. Month-to-month, no enrollment fee, freeze up to 3 months a year.",
        price: "129.00",
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
        url: "https://swaywellnessspa.com/locations/denver-central-park/membership/",
        seller: {
          "@type": "DaySpa",
          "@id": "https://swaywellnessspa.com/locations/denver-central-park/",
          name: "Sway Wellness Spa · Central Park",
        },
      },
      {
        "@type": "Offer",
        name: "Remedy Lounge Session",
        description:
          "A 75-minute recovery session with traditional dry sauna, infrared sauna cabins, cold plunges, a warm soak, and compression therapy. $49 drop-in. Unlimited with the $129/mo Remedy Lounge Membership.",
        price: "49.00",
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
        url: "https://swaywellnessspa.com/locations/denver-central-park/offers/",
        seller: {
          "@type": "DaySpa",
          "@id": "https://swaywellnessspa.com/locations/denver-central-park/",
          name: "Sway Wellness Spa · Central Park",
        },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(offersJsonLd) }}
      />
      {children}
    </>
  );
}
