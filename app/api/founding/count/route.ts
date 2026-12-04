import { NextResponse } from "next/server";
import { foundingClaimed, launchFoundingClaimed } from "@/lib/clubFoundingCount";
import { CLUB_FOUNDING } from "@/lib/clubFounding";
import type { ClubLocationKey } from "@/lib/clubLocations";
import { getLaunchSite } from "@/lib/launchSites";

export const runtime = "nodejs";

/**
 * GET /api/founding/count/?club=denver-rino → { claimed, cap }. Cached 30 min. claimed null = unknown.
 * Also answers for a launch site that sells founding memberships (?club=union-market, since 12/4/2026).
 */
export async function GET(req: Request) {
  const launch = getLaunchSite(new URL(req.url).searchParams.get("club"));
  if (launch) {
    const claimed = await launchFoundingClaimed(launch);
    return NextResponse.json(
      { claimed, cap: launch.founding.cap },
      { headers: { "Cache-Control": claimed === null ? "no-store" : "public, s-maxage=1800, stale-while-revalidate=3600" } },
    );
  }
  const club = new URL(req.url).searchParams.get("club") as ClubLocationKey | null;
  if (!club || !(club in CLUB_FOUNDING)) return NextResponse.json({ error: "Unknown club" }, { status: 400 });
  const claimed = await foundingClaimed(club);
  return NextResponse.json(
    { claimed, cap: CLUB_FOUNDING[club].cap },
    { headers: { "Cache-Control": claimed === null ? "no-store" : "public, s-maxage=1800, stale-while-revalidate=3600" } },
  );
}
