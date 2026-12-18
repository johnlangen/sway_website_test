import { NextResponse } from "next/server";
import { BonusError, BONUS_KIND_LABEL, bookBonus, type BookResult, type BonusRecordRead, type Guest } from "@/lib/holidayBonusBooking";
import { recordAlert, recordCompletion, recordServerError } from "@/lib/ops/record";
import { sendOpsAlertEmail } from "@/lib/ops/alertEmail";
import { FROM } from "@/lib/giftCards/delivery";
import { giftSite } from "@/lib/giftCards/sites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

async function sendEmail(to: string[], subject: string, text: string, replyTo?: string) {
  if (!process.env.RESEND_API_KEY || !process.env.VERCEL) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to, subject, text, html: `<div style="font-family:Georgia,serif;font-size:15px;line-height:1.6;color:#113D33;white-space:pre-line">${esc(text)}</div>`, ...(replyTo ? { reply_to: replyTo } : {}) }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return Boolean(res?.ok);
}

/** The guest's confirmation, and for a flagged code the heads-up to John (ops alert list) + the spa */
async function notify(b: BookResult, record: BonusRecordRead, g: Guest) {
  const site = giftSite(b.spa.slug)!;
  const service = BONUS_KIND_LABEL[b.kind];
  await sendEmail(
    [g.email],
    `You're booked: ${service} at ${b.spa.name}`,
    [
      `Hi ${g.firstName},`,
      `Your holiday bonus is booked: a ${service} at ${b.spa.name}, ${b.when}.`,
      `${b.spa.name}\n${b.spa.address}\n${b.spa.phone}`,
      "Please arrive 15 minutes early.",
      `Need a different time? Call ${b.spa.phone} ahead of your appointment and the front desk will move it. A missed appointment or a late cancellation uses up the bonus.`,
      "See you soon,\nSway",
    ].join("\n\n"),
    site.contactEmail,
  );
  if (!b.flagged) return;
  const lines = [
    `A flagged holiday bonus code was just booked online at ${b.spa.name}.`,
    `Flag: ${record.desk_flag}`,
    `Code: ${record.code} (gift card ${record.gift_card_barcode ?? "?"}, sale ${record.sale_id ?? "?"})`,
    `Booked: ${service}, ${b.when}`,
    `Name given: ${g.firstName} ${g.lastName} · ${g.email} · ${g.phone}`,
    `Mindbody appointment ${b.appointmentId ?? "(id not returned, check the schedule)"}; red alert on the profile: ${b.redAlert ? "added" : "NOT added, please add it by hand"}; $0 bonus session applied: ${b.paid ? "yes" : "no, apply it at checkout"}.`,
  ];
  await sendOpsAlertEmail(`Flagged bonus booked: ${b.spa.name}, ${b.when}`, lines, "the website's holiday bonus booking");
  await sendEmail([site.contactEmail], `Heads up: flagged bonus booking, ${b.when}`, lines.join("\n\n"));
  await recordAlert("bonus-flagged", `Flagged bonus booked: ${b.spa.name}, ${b.when}`, lines).catch(() => null);
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const guest: Guest = {
    firstName: String(body.firstName ?? "").trim().slice(0, 40),
    lastName: String(body.lastName ?? "").trim().slice(0, 40),
    email: String(body.email ?? "").trim().toLowerCase().slice(0, 120),
    phone: String(body.phone ?? "").replace(/[^\d+]/g, "").slice(0, 16),
  };
  if (!guest.firstName || !guest.lastName) return NextResponse.json({ ok: false, error: "Please enter your first and last name." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(guest.email)) return NextResponse.json({ ok: false, error: "Please enter a valid email." }, { status: 400 });
  if (guest.phone.replace(/\D/g, "").length < 10) return NextResponse.json({ ok: false, error: "Please enter a mobile number." }, { status: 400 });

  try {
    const r = await bookBonus({ code: body.code, kind: body.kind, start: body.start, staffId: body.staffId, guest }, notify);
    if (!r.demo)
      await recordCompletion(req, {
        flow: "bonus",
        location: r.spa.slug,
        item: r.kind,
        label: `Holiday bonus ${BONUS_KIND_LABEL[r.kind]}`,
        ...(r.appointmentId ? { ref: r.appointmentId } : {}),
        value: 0,
        extra: { start: r.start, flagged: r.flagged, newProfile: r.clientCreated, paid: Boolean(r.paid) },
      }).catch(() => null);
    // The flag is staff-only: a real guest never sees whether their code was flagged
    const { flagged, redAlert, appointmentId, clientCreated, paid, ...safe } = r;
    void appointmentId; void clientCreated; void paid;
    return NextResponse.json(r.demo ? { ...safe, flagged, redAlert } : safe);
  } catch (e) {
    if (e instanceof BonusError) {
      if (e.reason === "uncertain") {
        const lines = [`An online holiday bonus booking got no answer from Mindbody. The code is marked used; check the schedule for code ${String(body.code ?? "")} and call the guest if nothing was booked.`, `Guest: ${guest.firstName} ${guest.lastName} · ${guest.email} · ${guest.phone}`];
        await sendOpsAlertEmail("Holiday bonus booking unconfirmed", lines, "the website's holiday bonus booking");
        await recordAlert("bonus-uncertain", "Holiday bonus booking unconfirmed", lines).catch(() => null);
      }
      if (e.status >= 500) await recordServerError("bonus", "denver-larimer", "book", e.reason).catch(() => null);
      return NextResponse.json({ ok: false, reason: e.reason, error: e.message }, { status: e.status });
    }
    await recordServerError("bonus", "denver-larimer", "book", String((e as Error)?.message ?? e)).catch(() => null);
    return NextResponse.json({ ok: false, reason: "error", error: "Something went wrong. Please try again, or call the spa." }, { status: 500 });
  }
}
