import type { Metadata } from "next";
import PrivateJoinPage from "@/app/components/remedyPrivate/PrivateJoinPage";

// The friend's accept page for a private Remedy Room invite (lib/remedyPrivate). Private link: never
// indexed, not in the sitemap.
export const metadata: Metadata = {
  title: { absolute: "You're invited | Private Remedy Room | Sway Larimer" },
  description: "Accept your invite to a private Remedy Room session at Sway Larimer.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <PrivateJoinPage />;
}
