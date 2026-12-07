import { Metadata } from "next";
import { notFound } from "next/navigation";
import LaunchGiftCardsPage from "@/app/components/LaunchGiftCardsPage";
import { giftCheckoutPath, giftSite } from "@/lib/giftCards/sites";

// Gift cards on sale before opening (12/7/2026). Until then this page was a hidden "coming soon".
const title = "Gift Cards Union Market | Sway Wellness Spa Washington, DC";
const description =
  "Buy a Sway Union Market gift card online: any amount, emailed in minutes or on a date you pick. Good at Sway Union Market once it opens in Washington, DC, and at any open Sway or Spavia spa until then. Never expires.";

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: "https://swaywellnessspa.com/locations/union-market/gift-cards/",
  },
  openGraph: {
    type: "website",
    url: "https://swaywellnessspa.com/locations/union-market/gift-cards/",
    title,
    description,
    images: [{ url: "/assets/OG/og-gift-cards.jpg", width: 1200, height: 630, alt: "Sway Union Market Gift Cards" }],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/assets/OG/og-gift-cards.jpg"],
  },
  robots: { index: true, follow: true },
};

export default function Page() {
  const site = giftSite("union-market");
  if (!site?.opening) notFound();
  // Buy buttons open the site's own gift checkout; GIFT_CHECKOUT_BUTTONS=mindbody (+ redeploy) points them at Mindbody's store
  const native = process.env.GIFT_CHECKOUT_BUTTONS !== "mindbody";
  return (
    <LaunchGiftCardsPage
      slug={site.slug}
      spaName={site.name}
      place="Union Market"
      cityState="Washington, DC"
      opening={site.opening}
      zone={site.zone}
      contactEmail={site.contactEmail}
      buyHref={native ? giftCheckoutPath(site.slug) : site.mindbodyUrl}
      external={!native}
    />
  );
}
