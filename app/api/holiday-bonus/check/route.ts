import { NextResponse } from "next/server";
import { BonusError, BONUS_KIND_LABEL, bookableRange, checkCode } from "@/lib/holidayBonusBooking";
import { recordServerError } from "@/lib/ops/record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { code } -> the spa it's for and what can be booked. Never returns the code's flag. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { code?: unknown };
  try {
    const c = await checkCode(body.code);
    return NextResponse.json({
      ok: true,
      code: c.code,
      demo: c.demo,
      spa: { slug: c.site.slug, name: c.site.name, address: c.site.address, phone: c.site.phone },
      firstName: String(c.record.recipient_name ?? "").trim().split(/\s+/)[0] || null,
      kinds: Object.entries(BONUS_KIND_LABEL).map(([id, label]) => ({ id, label })),
      range: bookableRange(new Date(), c.demo),
    });
  } catch (e) {
    if (e instanceof BonusError) return NextResponse.json({ ok: false, reason: e.reason, error: e.message }, { status: e.status });
    await recordServerError("bonus", "denver-larimer", "check", String((e as Error)?.message ?? e)).catch(() => null);
    return NextResponse.json({ ok: false, reason: "error", error: "Something went wrong. Please try again, or call the spa." }, { status: 500 });
  }
}
