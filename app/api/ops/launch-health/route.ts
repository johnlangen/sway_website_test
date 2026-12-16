// "Is the pre-opening membership checkout working?" for a launch site, as JSON: the same data as
// the panel on /ops/ (lib/ops/launchHealth.ts, John 12/15/2026). Read-only: live contract check,
// checkout counts per plan over 7 and 28 days, clicks on every entry point, and plain-word flags.
// Counts only, no names, emails or phones. Ops key via ?key= or the dashboard cookie; else 404.
//   GET …/api/ops/launch-health/?key=…&location=union-market[&fresh=1]
// Answers are kept 5 minutes per server instance; fresh=1 reads Mindbody and the store again.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { OPS_COOKIE, opsKeyMatches } from "@/lib/ops/report";
import { launchHealth } from "@/lib/ops/launchHealth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (!opsKeyMatches(q.get("key") || (await cookies()).get(OPS_COOKIE)?.value))
    return NextResponse.json({ error: "not found" }, { status: 404 });
  const health = await launchHealth(q.get("location") || "union-market", q.get("fresh") === "1");
  if (!health) return NextResponse.json({ error: "Unknown location." }, { status: 404 });
  return NextResponse.json(health, { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
}
