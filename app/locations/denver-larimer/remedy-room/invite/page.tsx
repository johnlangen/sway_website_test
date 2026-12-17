import type { Metadata } from "next";
import PrivateHostPage from "@/app/components/remedyPrivate/PrivateHostPage";

// The host's private invite page (lib/remedyPrivate). Private link from their email: never indexed,
// not in the sitemap.
export const metadata: Metadata = {
  title: { absolute: "Invite your friend | Private Remedy Room | Sway Larimer" },
  description: "Invite a friend to your private Remedy Room session at Sway Larimer.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <PrivateHostPage />;
}
