// Send a bounced gift again to a corrected address (12/10/2026, the Spavia site's ops fix of 12/9).
//   POST …/api/ops/gift-resend/?key=…&token=<the gift link's #gift= value>&email=<corrected address>
// The "Gift card email not delivered" alert carries the gift link; its #gift= part is the token.
// Same rules as the buyer's own "Send to a different email" (lib/giftCards/delivery.ts
// resendBouncedGift): only while the gift's latest email has bounced, 3 times per gift, never to the
// address that bounced. The purchase record takes the new address; delivery checks follow the new email.
import { NextResponse } from "next/server";
import { opsKeyMatches } from "@/lib/ops/report";
import { giftStore, GiftError } from "@/lib/giftCards/store";
import { resendBouncedGift } from "@/lib/giftCards/delivery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const q = new URL(req.url).searchParams;
  if (!opsKeyMatches(q.get("key"))) return NextResponse.json({ error: "not found" }, { status: 404 });
  try {
    const sent = await resendBouncedGift(giftStore(), String(q.get("token") || "").replace(/^#?gift=/, ""), String(q.get("email") || ""), "ops");
    return NextResponse.json({ ok: true, sent }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const message = e instanceof GiftError ? e.message : e instanceof Error ? e.message : "failed";
    return NextResponse.json({ ok: false, message }, { status: e instanceof GiftError ? e.status : 500 });
  }
}
