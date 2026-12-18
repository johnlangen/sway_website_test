import { NextResponse } from "next/server";
import { BonusError, BONUS_KINDS, bonusSlots, checkCode, type BonusKind } from "@/lib/holidayBonusBooking";
import { recordServerError } from "@/lib/ops/record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?code=&kind=&date=YYYY-MM-DD -> open start times that day at the code's spa */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind") as BonusKind;
  if (!BONUS_KINDS.includes(kind)) return NextResponse.json({ ok: false, error: "Choose a facial or a massage." }, { status: 400 });
  try {
    const c = await checkCode(q.get("code"));
    const slots = await bonusSlots(c.spa, kind, q.get("date") ?? "", new Date(), c.demo);
    return NextResponse.json({ ok: true, slots });
  } catch (e) {
    if (e instanceof BonusError) return NextResponse.json({ ok: false, reason: e.reason, error: e.message }, { status: e.status });
    await recordServerError("bonus", "denver-larimer", "times", String((e as Error)?.message ?? e)).catch(() => null);
    return NextResponse.json({ ok: false, error: "We couldn't load times just now. Please try again." }, { status: 500 });
  }
}
