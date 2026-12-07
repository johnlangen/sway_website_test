import { Metadata } from "next";
import ValentinesDayWellnessBlogLayout from "./Article";
import { VALENTINE_FAQS } from "./faqs";

// Rewritten for 2027 on 12/7/2026. The visible "Updated December 2026" byline, dateModified here and
// the sitemap's lastModified move together.
const title = "Valentine's Day Spa Ideas in Denver for 2027 | Sway Wellness Spa";
const description =
  "Valentine's Day is Sunday, February 14, 2027, and Super Bowl Sunday too. Three plans at Sway in Denver, with times and prices: a spa date for two, a Galentine's day with friends, or a visit on your own. Plus gift cards.";
const url = "https://swaywellnessspa.com/blog/valentines-day-wellness/";
const image = "https://swaywellnessspa.com/assets/blog6.jpg";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  keywords: [
    "Valentine's Day spa Denver",
    "Valentine's Day 2027 Denver",
    "Galentine's Day spa",
    "couples massage Denver",
    "Valentine's Day gift card",
    "Remedy Room Denver",
    "Sway Wellness Spa",
  ],
  alternates: { canonical: url },
  openGraph: {
    title: "Valentine's Day at Sway: Three Ways to Spend It in Denver",
    description,
    url,
    siteName: "Sway Wellness Spa",
    images: [{ url: image, width: 1214, height: 1220, alt: "Two friends in spa robes at Sway" }],
    locale: "en_US",
    type: "article",
  },
};

export default function Page() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: "Valentine's Day at Sway: Three Ways to Spend It in Denver (2027)",
    description,
    image,
    author: {
      "@type": "Organization",
      name: "Sway Wellness Spa",
      url: "https://swaywellnessspa.com",
      logo: "https://swaywellnessspa.com/assets/swaylogo3.png",
    },
    publisher: {
      "@type": "Organization",
      name: "Sway Wellness Spa",
      logo: {
        "@type": "ImageObject",
        url: "https://swaywellnessspa.com/assets/homepage_photo_outside.jpg",
      },
    },
    datePublished: "2025-02-01",
    dateModified: "2026-12-07",
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
  };
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: VALENTINE_FAQS.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
      <ValentinesDayWellnessBlogLayout />
    </div>
  );
}
