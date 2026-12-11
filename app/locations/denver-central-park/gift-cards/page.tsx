import { Metadata } from "next";
import ClubGiftCardsPage from "../../../components/ClubGiftCardsPage";
import { CLUB_GIFT_CARDS } from "../../../components/clubGiftCardsConfig";
import { holidayBonusOpen } from "@/lib/holidayBonus";

// Rebuilt hourly so the holiday offer's question appears and disappears by date in the page itself
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Gift Cards Central Park | Sway Wellness Club Denver",
  description:
    "Give the gift of recovery near Denver's Central Park. Buy Sway Central Park gift cards online with instant delivery. Redeemable for massages, facials, and Remedy Lounge sessions with saunas, cold plunge, and warm soak. Never expires.",
  alternates: {
    canonical: "https://swaywellnessspa.com/locations/denver-central-park/gift-cards/",
  },
  openGraph: {
    type: "website",
    url: "https://swaywellnessspa.com/locations/denver-central-park/gift-cards/",
    title: "Gift Cards Central Park | Sway Wellness Club Denver",
    description:
      "Give the gift of recovery near Denver's Central Park. Purchase Sway Central Park gift cards online for massages, facials, and Remedy Lounge sessions with saunas, cold plunge, and warm soak.",
    images: [
      {
        url: "/assets/OG/og-gift-cards.jpg",
        width: 1200,
        height: 630,
        alt: "Sway Wellness Club Gift Cards",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Gift Cards Central Park | Sway Wellness Club Denver",
    description:
      "Give the gift of recovery near Denver's Central Park. Purchase Sway Central Park gift cards online for massages, facials, and Remedy Lounge sessions with saunas, cold plunge, and warm soak.",
    images: ["/assets/OG/og-gift-cards.jpg"],
  },
  robots: { index: true, follow: true },
};

// Buy buttons open the site's own gift checkout (live 10/28); GIFT_CHECKOUT_BUTTONS=mindbody (+ redeploy) points them back at Mindbody
const nativeCheckout = process.env.GIFT_CHECKOUT_BUTTONS !== "mindbody" ? "/locations/denver-central-park/gift-cards/checkout/" : undefined;

export default function Page() {
  return <ClubGiftCardsPage club={CLUB_GIFT_CARDS["central-park"]} checkoutUrl={nativeCheckout} holidayOn={Boolean(nativeCheckout) && holidayBonusOpen("denver-central-park", "America/Denver")} />;
}
