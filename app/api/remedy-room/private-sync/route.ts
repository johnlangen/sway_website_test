import { NextResponse, type NextRequest } from "next/server";
import { OPS_COOKIE, opsKeyMatches } from "@/lib/ops/report";
import { recordServerError } from "@/lib/ops/record";
import { privateStore } from "@/lib/remedyPrivate/store";
import { syncPrivateGuests } from "@/lib/remedyPrivate/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/remedy-room/private-sync/  (Vercel cron every 5 minutes, vercel.json; or by hand with the
 * /ops/ key: ?key=… or the ops cookie)
 *
 * Private Remedy Room guests follow their host (lib/remedyPrivate/sync.ts, John 12/31/2026): host
 * cancelled → guest appointments cancelled; host moved → guests moved. One Mindbody call per run
 * while any private booking has guests on it, none otherwise.
 */
async function authorized(req: NextRequest) {
  const cron = process.env.CRON_SECRET;
  if (cron && req.headers.get("authorization") === `Bearer ${cron}`) return true;
  if (opsKeyMatches(req.nextUrl.searchParams.get("key") || req.cookies.get(OPS_COOKIE)?.value)) return true;
  // Same as the gift reconcile cron: without CRON_SECRET the cron is known by its user agent; a fake
  // call can at most run the sync once a minute, and the sync only acts on what Mindbody says.
  return !cron && /^vercel-cron\//.test(req.headers.get("user-agent") || "") && privateStore().put("private-sync-lock", 1, 60, true);
}

export async function GET(req: NextRequest) {
  if (!(await authorized(req))) return NextResponse.json({ error: "not found" }, { status: 404 });
  try {
    const results = await syncPrivateGuests(privateStore());
    return NextResponse.json({ ok: true, results });
  } catch (err: any) {
    console.error("[private-sync]", err?.message);
    await recordServerError("remedy_room", "denver-larimer", "private-sync", String(err?.message ?? err)).catch(() => {});
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
