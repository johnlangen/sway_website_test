// /api/mindbody/book-appointment/route.ts

import { NextResponse, after } from "next/server";
import { recordCompletion, visitExtra } from "@/lib/ops/record";
import { getMindbodyStaffToken } from "@/lib/mindbodyStaffToken";
import { recordBookingAttribution } from "@/lib/adAttribution";
import { partnerFromBody, withPartnerNote, partnerExtra } from "@/lib/partner";

/**
 * Maps SessionTypeId -> StaffId
 *
 * IMPORTANT:
 * - Availability staff MUST match booking staff in Mindbody
 * - Do NOT accept staffId from the frontend
 */
function resolveStaffId(sessionTypeId: number): number | null {
  // Remedy Room
  if ([96, 97].includes(sessionTypeId)) {
    return 100000014;
  }

  // Aescape sessions (2951 = The Brady Protocol, 30 min, launched 2026-10-15)
  if ([92, 93, 94, 95, 2951].includes(sessionTypeId)) {
    return 100000040;
  }

  return null;
}

export async function POST(req: Request) {
  const body = await req.json();

  const {
    clientId,
    sessionTypeId,
    startDateTime,
    locationId = 1,
    notes: notesFromFlow,
    // Google Ads click id captured at landing (lib/gclid.ts). Optional and
    // purely for attribution, never affects booking behaviour.
    gclid,
  } = body;

  // Partner tag from a partner page (lib/partner.ts; e.g. the Maven Hotel page). Allow-listed.
  // It only adds a front-desk line to the notes and a field to the ledger row. With no tag,
  // `notes` is exactly what the flow sent.
  const partnerTag = partnerFromBody(body);
  const notes = withPartnerNote(notesFromFlow, partnerTag, sessionTypeId);

  if (!clientId || !sessionTypeId || !startDateTime) {
    return NextResponse.json(
      { error: "Missing required booking fields" },
      { status: 400 }
    );
  }

  const resolvedStaffId = resolveStaffId(Number(sessionTypeId));

  if (!resolvedStaffId) {
    return NextResponse.json(
      { error: `Unsupported session type: ${sessionTypeId}` },
      { status: 400 }
    );
  }

  try {
    const token = await getMindbodyStaffToken();

    const res = await fetch(
      "https://api.mindbodyonline.com/public/v6/appointment/addappointment",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "Api-Key": process.env.MINDBODY_API_KEY!,
          SiteId: process.env.MINDBODY_SITE_ID!,
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ClientId: clientId,
          SessionTypeId: sessionTypeId,
          StaffId: resolvedStaffId,
          LocationId: locationId,
          StartDateTime: startDateTime,
          ApplyPayment: false,
          SendEmail: true,
          ...(typeof notes === "string" && notes.trim()
            ? { Notes: notes.trim() }
            : {}),
        }),
      }
    );

    const data = await res.json();

    if (!res.ok) {
      return NextResponse.json(
        {
          error: "Booking failed",
          details: data,
        },
        { status: res.status }
      );
    }

    // Attribution only: remember which ad click produced this appointment
    // (same store as /api/service/book). Runs after Mindbody confirmed the
    // booking and fails open, so it can never fail a booking.
    const apptId = data?.Appointment?.Id;
    if (typeof gclid === "string" && gclid && apptId) {
      await recordBookingAttribution({
        gclid,
        appointmentId: apptId,
        clientId,
        sessionTypeId,
        startDateTime: data.Appointment?.StartDateTime ?? startDateTime,
        siteId: process.env.MINDBODY_SITE_ID ?? null,
      });
    }

    // First-party completion ledger (lib/ops): after the response, never affects the booking.
    if (apptId) {
      const st = Number(sessionTypeId);
      const when = visitExtra(data.Appointment?.StartDateTime ?? startDateTime);
      after(() =>
        recordCompletion(req, {
          flow: st === 96 || st === 97 ? "remedy_room" : "aescape",
          location: "denver-larimer",
          item: st,
          ref: apptId,
          extra: { gclid: typeof gclid === "string" && !!gclid, brady: st === 2951, ...when, ...partnerExtra(partnerTag) },
        })
      );
    }

    return NextResponse.json({
      success: true,
      appointment: data.Appointment ?? data,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Server error" },
      { status: 500 }
    );
  }
}
