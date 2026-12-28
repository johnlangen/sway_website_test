// Mindbody API calls this site made, per America/Denver day (lib/ops/mindbodyCalls.ts), for Atlas's
// Mindbody API usage page (John 12/27/2026). Ops key only.
//   GET …/api/ops/mindbody-calls/?key=…&from=2026-12-27&to=2026-12-31   (max 120 days)
//   {"tz":"America/Denver","days":[{"day","total","calls":{"<endpoint>|<siteId>":n}}]}
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { OPS_COOKIE, opsKeyMatches } from "@/lib/ops/report";
import { opsDay } from "@/lib/ops/record";
import { feedDays } from "@/lib/ops/feeds";
import { mindbodyCallDays } from "@/lib/ops/mindbodyCalls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (!opsKeyMatches(q.get("key") || (await cookies()).get(OPS_COOKIE)?.value))
    return NextResponse.json({ error: "not found" }, { status: 404 });
  const days = feedDays(q.get("from"), q.get("to"), opsDay());
  return NextResponse.json(
    { tz: "America/Denver", days: await mindbodyCallDays(days) },
    { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } }
  );
}
