// app/aescape/page.tsx
import { Metadata } from "next";
import AescapeContent from "../components/AescapeContent";
import { AESCAPE_FAQS } from "@/lib/aescape";
import "./aescape.css";

export const metadata: Metadata = {
  title: { absolute: "Aescape Robot Massage in Denver | AI-Powered Massage at Sway" },
  description:
    "Aescape, the AI-powered robot massage, at Sway Larimer in downtown Denver. Body mapping, two robotic arms and your own pressure. 15, 30, 45 or 60 minutes from $49, or $99 a month as a member. Book online.",
  alternates: { canonical: "https://swaywellnessspa.com/aescape/" },

  openGraph: {
    type: "article",
    url: "https://swaywellnessspa.com/aescape/",
    title: "Aescape Robot Massage in Denver | AI-Powered Massage at Sway",
    description:
      "AI-powered robot massage with personalized pressure mapping at Sway, a modern wellness club on Larimer Square in Denver.",
    images: [
      {
        url: "/assets/OG/og-aescape.jpg",
        width: 1200,
        height: 630,
        alt: "Aescape Robot Massage at Sway Wellness Spa Denver",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: "Aescape Robot Massage in Denver | AI-Powered Massage at Sway",
    description:
      "AI-powered robot massage with body mapping and dual robotic arms at Sway in Denver. Sessions 15–60 minutes.",
    images: ["/assets/OG/og-aescape.jpg"],
  },

  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
};

export default function Page() {
  return (
    <div>
      <AescapeContent />

      {/* Breadcrumb JSON-LD */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: "https://swaywellnessspa.com/" },
              { "@type": "ListItem", position: 2, name: "Aescape", item: "https://swaywellnessspa.com/aescape/" },
            ],
          }),
        }}
      />

      {/* Service JSON-LD */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Service",
            serviceType: "Aescape Robot Massage",
            provider: {
              "@type": "LocalBusiness",
              name: "Sway Wellness Spa",
              image: "https://swaywellnessspa.com/assets/OG/og-aescape.jpg",
              address: {
                "@type": "PostalAddress",
                streetAddress: "1428 Larimer St.",
                addressLocality: "Denver",
                addressRegion: "CO",
                postalCode: "80202",
                addressCountry: "US",
              },
              telephone: "+1-303-476-6150",
              url: "https://swaywellnessspa.com/aescape/",
            },
          }),
        }}
      />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            // The same questions the page shows (lib/aescape.ts)
            mainEntity: AESCAPE_FAQS.map((f) => ({
              "@type": "Question",
              name: f.question,
              acceptedAnswer: { "@type": "Answer", text: f.answer },
            })),
          }),
        }}
      />
    </div>
  );
}
