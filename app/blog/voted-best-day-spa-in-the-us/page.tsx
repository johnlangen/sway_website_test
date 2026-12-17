import { Metadata } from "next";
import VotedBestDaySpaArticle from "./Article";

const URL = "https://swaywellnessspa.com/blog/voted-best-day-spa-in-the-us/";
const TITLE = "Sway Voted #1 U.S. Day Spa: The Zoe Report Readers' Choice 2027";
const DESCRIPTION =
  "Readers of The Zoe Report voted Sway the #1 day spa in the U.S. for 2027. What the award is, and what's inside Sway on Larimer Square in Denver.";
const IMAGE = "https://swaywellnessspa.com/assets/homepage_photo_outside.jpg";

export const metadata: Metadata = {
  title: { absolute: `${TITLE} | Sway Wellness Spa` },
  description: DESCRIPTION,
  alternates: { canonical: URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: URL,
    siteName: "Sway Wellness Spa",
    images: [{ url: IMAGE, width: 1200, height: 630, alt: "Sway Wellness Spa on Larimer Square in Denver" }],
    locale: "en_US",
    type: "article",
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE] },
  robots: { index: true, follow: true },
};

export default function Page() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        headline: TITLE,
        description: DESCRIPTION,
        image: IMAGE,
        author: { "@type": "Organization", name: "Sway Wellness Spa", url: "https://swaywellnessspa.com" },
        publisher: { "@type": "Organization", name: "Sway Wellness Spa", logo: { "@type": "ImageObject", url: "https://swaywellnessspa.com/assets/swaylogo3.png" } },
        datePublished: "2026-12-17",
        dateModified: "2026-12-17",
        mainEntityOfPage: { "@type": "WebPage", "@id": URL },
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "What award did Sway win?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Sway Wellness Spa was voted #1 in The Zoe Report's Readers' Choice Awards for the Best U.S. Day Spas of 2027. Sway was also voted #4 Best Day Spa in America by USA Today 10Best in 2025 and 2026.",
            },
          },
          {
            "@type": "Question",
            name: "Where is Sway Wellness Spa?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Sway Wellness Spa is at 1428 Larimer St., Denver, CO 80202, on Larimer Square. Book online at swaywellnessspa.com and arrive 15 minutes early.",
            },
          },
        ],
      },
    ],
  };

  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <VotedBestDaySpaArticle />
    </div>
  );
}
