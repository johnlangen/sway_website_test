import { Metadata } from "next";
import { LAUNCH_SITES } from "@/lib/launchSites";

const FOUNDING = LAUNCH_SITES["knox-henderson"].founding;
const ON_SALE = FOUNDING.salesOpen;
const FROM = `$${FOUNDING.tiers.essential.price}`;

export const metadata: Metadata = {
  title: "Spa Memberships Dallas | Sway Wellness Club Knox/Henderson",
  description: ON_SALE
    ? `Sway Knox/Henderson spa memberships: Essential, Premier, and Ultimate tiers with a massage or facial every month. Dallas location coming soon. Founding memberships are open, from ${FROM} a month.`
    : "Sway Knox/Henderson spa memberships: Essential, Premier, and Ultimate tiers with massage, facials, sauna, cold plunge, and recovery. Dallas location coming soon. Join the waitlist for founding member pricing.",
  alternates: {
    canonical: "https://swaywellnessspa.com/locations/knox-henderson/membership/",
  },
  openGraph: {
    type: "website",
    url: "https://swaywellnessspa.com/locations/knox-henderson/membership/",
    title: "Spa Memberships Dallas | Sway Wellness Club Knox/Henderson",
    description: ON_SALE
      ? `Three membership tiers, Essential, Premier, and Ultimate, at Sway Knox/Henderson in Dallas. Founding memberships are open, from ${FROM} a month.`
      : "Three membership tiers, Essential, Premier, and Ultimate, at Sway Knox/Henderson in Dallas. Join the waitlist for founding member pricing.",
    images: [
      {
        url: "/assets/OG/og-join-the-club.jpg",
        width: 1200,
        height: 630,
        alt: "Sway Knox/Henderson Spa Memberships",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Spa Memberships Dallas | Sway Wellness Club Knox/Henderson",
    description:
      "Three membership tiers at Sway Knox/Henderson. Essential, Premier, and Ultimate. Dallas location coming soon.",
    images: ["/assets/OG/og-join-the-club.jpg"],
  },
  robots: { index: true, follow: true },
};

export default function DallasMembershipLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
