import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MembershipCheckout from "@/app/components/MembershipCheckout";
import { LAUNCH_SITES } from "@/lib/launchSites";
import { launchCheckout } from "@/lib/membershipOffers";

/**
 * Founding membership checkout for Sway Knox/Henderson:
 *   /locations/knox-henderson/founding-membership/join/?tier=essential|premier|ultimate
 * and for its Remedy Room membership sold before opening (a regular membership, not founding):
 *   /locations/knox-henderson/founding-membership/join/?tier=remedy
 * No Aescape here (John 12/28/2026). On sale since 12/28/2026 (lib/launchSites.ts salesOpen): the
 * founding contracts 137-139 and Remedy Room contract 102 start 2027-02-12 in Mindbody.
 * The same checkout page every Sway membership uses (app/components/MembershipCheckout.tsx).
 * A card page: not indexed, and nothing about the guest is put in the URL. ?memtest=1 runs
 * Mindbody's no-charge test sale (works whether or not lib/launchSites.ts salesOpen is true).
 * ?memtest=1&preview=welcome opens on the welcome screen, to look at the celebration.
 */
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ tier?: string }> }): Promise<Metadata> {
  const tier = ((await searchParams).tier || "").toLowerCase();
  const remedy = tier === "remedy" && Boolean(LAUNCH_SITES["knox-henderson"]?.remedyRoom);
  const aescape = tier === "aescape" && Boolean(LAUNCH_SITES["knox-henderson"]?.aescape);
  return {
    title: remedy
      ? "Join | Remedy Room Membership | Sway Knox/Henderson"
      : aescape
        ? "Join | Aescape Membership | Sway Knox/Henderson"
        : "Join | Founding Membership | Sway Knox/Henderson",
    robots: { index: false, follow: false },
  };
}

export default async function KnoxHendersonFoundingJoinPage({
  searchParams,
}: {
  searchParams: Promise<{ tier?: string; from?: string; memtest?: string; preview?: string }>;
}) {
  const site = LAUNCH_SITES["knox-henderson"];
  if (!site) notFound();
  const q = await searchParams;
  const found = launchCheckout(site, q.tier);
  return (
    <MembershipCheckout
      config={found.config}
      initialPlan={found.initialPlan}
      test={q.memtest !== undefined}
      previewWelcome={q.memtest !== undefined && q.preview === "welcome"}
      from={q.from ?? "founding"}
    />
  );
}
