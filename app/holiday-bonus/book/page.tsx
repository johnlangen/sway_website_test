import type { Metadata } from "next";
import BonusBookFlow from "./BonusBookFlow";

export const metadata: Metadata = {
  title: { absolute: "Book Your Holiday Bonus | Sway Wellness" },
  description: "Book the free 30-minute express facial or massage that came with your Sway holiday gift card. Enter your bonus code to choose a time.",
  robots: { index: false, follow: false },
  alternates: { canonical: "https://swaywellnessspa.com/holiday-bonus/book/" },
};

export default function Page() {
  return <BonusBookFlow />;
}
