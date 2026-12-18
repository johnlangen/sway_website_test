import { NextResponse, after } from "next/server";
import { recordCompletion, visitExtra } from "@/lib/ops/record";
import { partnerFromBody, withPartnerNote, partnerExtra } from "@/lib/partner";
import { getClubBySiteId } from "@/lib/clubLocations";
import { getMindbodyStaffToken } from "@/lib/mindbodyStaffToken";
import { recordBookingAttribution } from "@/lib/adAttribution";

export const runtime = "nodejs";

/* Allowed main-service session-type IDs */
const ALLOWED_SERVICE_IDS = new Set([
  // Legacy
  7, 13, 14, 15, 16, 49, // massages
  5, 6, 9, 10, 11, 12, // facials

  // Essential
  75, 88, 116, // Essential Facial, Essential Massage, Essential Maternity

  // Premier facials
  77, 78, 79, 80, 81,
  // Premier massages
  89, 98, 99, 100, 101, 102,

  // Ultimate facials
  82, 84, 85, 103, 104,
  // Ultimate massages
  90, 105, 106, 107, 108,

  // Post-standardization Larimer massage IDs (Aug 2026 Mindbody
  // standardization deactivated 88/99-108/116 on the Larimer site and
  // recreated them under new IDs; clubs still use the old IDs above)
  2816, 2817, // Essential Signature / Maternity (were 88 / 116)
  2821, 2822, 2823, 2824, // Premier Deep Tissue / Salt Stone / Sports / Maternity (were 100-102, 99)
  2830, 2831, 2832, 2833, // Ultimate Signature / Deep Tissue / Salt Stone / Sports (were 105-108)
]);

/* Allowed add-on (boost) session-type IDs */
const ALLOWED_ADDON_IDS = new Set([
  // Legacy boosts
  28, // Make it 80 Minutes
  25, // Infrared PEMF Mat
  26, // Cupping
  19, // Microcurrent Full
  18, // Microcurrent Mini
  20, // LED Light Therapy Full
  31, // LED Light Therapy Mini
  21, // Hydraderm
  22, // Dermaflash
  17, // Peel
  24, // Oxygen Infusion

  // New tier boosts
  73, // LED Boost Plus (+10 min)
  74, // LED Boost (no time)
  86, // Oxygen Boost (no time)
  87, // Oxygen Boost Plus (+10 min)
  91, // PEMF Recovery Boost (no time)
  109, // Dermaflash Boost Plus (+10 min)
  111, // CauseMedic Muscle Cream Boost (no time)
  112, // CauseMedic Muscle Cream Boost Plus (+10 min)
  113, // Cupping Boost (no time)
  114, // Cupping Boost Plus (+10 min)
  115, // Dermaflash Boost (no time)
  117, // Sculpt & Lift Boost Pro (+20 min)
]);

/* Time-extension boosts must be booked as SEPARATE appointments
 * immediately after the main appointment (they occupy real schedule time).
 * True add-ons (PEMF, Cupping, etc.) are attached via addappointmentaddon
 * as enhancements (no extra schedule time). */
const TIME_EXTENSION_IDS = new Set([
  // Legacy
  28, // Make it 80 Minutes (massage +30 min)
  19, // Microcurrent Full (facial +30 min)
  20, // LED Light Therapy Full (facial +30 min)
  // New tier boosts that add time (must be booked as separate appointments)
  73, // LED Boost Plus (+10 min)
  87, // Oxygen Boost Plus (+10 min)
  109, // Dermaflash Boost Plus (+10 min)
  112, // CauseMedic Muscle Cream Boost Plus (+10 min)
  114, // Cupping Boost Plus (+10 min)
  117, // Sculpt & Lift Boost Pro (+20 min)
]);

/* Map boost session-type IDs → Mindbody Resource IDs.
 * When a boost requires equipment (e.g. PEMF mat, facial devices),
 * we assign the resource to the appointment so Mindbody prevents
 * double-booking the same equipment at overlapping times. */
const BOOST_RESOURCE_MAP: Record<number, number> = {
  // Legacy
  25: 3, // Infrared PEMF Mat → PEMF resource
  24: 4, // Oxygen Infusion → Oxygen Infusion resource
  22: 5, // Dermaflash → Dermaflash resource
  20: 6, // LED Light Therapy Full → LED resource
  31: 6, // LED Light Therapy Mini → LED resource
  19: 7, // Microcurrent Full → Microcurrent resource
  18: 7, // Microcurrent Mini → Microcurrent resource
  21: 8, // Hydraderm → Hydraderm resource
  // New tier boosts with resources
  74: 6, // LED Boost → LED resource
  73: 6, // LED Boost Plus → LED resource
  86: 4, // Oxygen Boost → Oxygen resource
  87: 4, // Oxygen Boost Plus → Oxygen resource
  115: 5, // Dermaflash Boost → Dermaflash resource
  109: 5, // Dermaflash Boost Plus → Dermaflash resource
  91: 3, // PEMF Recovery Boost → PEMF resource
  117: 7, // Sculpt & Lift Boost Pro → Microcurrent resource
  // No resource: 111/112 (CauseMedic), 113/114 (Cupping), 28 (Make it 80), 17 (Peel)
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      clientId,
      sessionTypeId,
      startDateTime,
      staffId,
      staffRequested = true,
      locationId = 1,
      addOnIds = [],
      notes: notesFromFlow,
      siteId: siteIdRaw,
      // Google Ads click id captured at landing (lib/gclid.ts). Optional and
      // purely for attribution — never affects booking behaviour.
      gclid,
    } = body;

    // Partner tag from a partner page (lib/partner.ts; e.g. the Maven Hotel page). Allow-listed.
    // It only adds a front-desk line to the notes and a field to the ledger row. With no tag,
    // `notes` is exactly what the flow sent.
    const partnerTag = partnerFromBody(body);
    const notes = withPartnerNote(notesFromFlow, partnerTag, sessionTypeId);

    // Optional siteId override for the Sway Wellness Club locations. Defaults to Larimer.
    const siteId =
      (typeof siteIdRaw === "string" && siteIdRaw) || process.env.MINDBODY_SITE_ID!;

    console.log("[SERVICE BOOK] Incoming", {
      clientId,
      sessionTypeId,
      startDateTime,
      staffId,
      addOnIds,
      notes: notes ? "(has notes)" : "(none)",
    });

    /* ── Validate required fields ───────────────── */

    if (!clientId || !sessionTypeId || !startDateTime || !staffId) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const stid = Number(sessionTypeId);
    const sid = Number(staffId);
    // clientId can be a large number or UUID string — keep as-is
    const cid = String(clientId);

    if (!ALLOWED_SERVICE_IDS.has(stid)) {
      return NextResponse.json(
        { error: "Unsupported sessionTypeId" },
        { status: 400 }
      );
    }

    if (!Number.isFinite(sid) || !cid) {
      return NextResponse.json(
        { error: "Invalid staffId or clientId" },
        { status: 400 }
      );
    }

    if (typeof startDateTime !== "string" || !startDateTime.includes("T")) {
      return NextResponse.json(
        { error: "Invalid startDateTime" },
        { status: 400 }
      );
    }

    /* ── Validate add-on IDs ───────────────── */

    const validAddOns: number[] = [];
    if (Array.isArray(addOnIds)) {
      for (const aid of addOnIds) {
        const n = Number(aid);
        if (!Number.isFinite(n) || !ALLOWED_ADDON_IDS.has(n)) {
          return NextResponse.json(
            { error: `Unsupported addOnId: ${aid}` },
            { status: 400 }
          );
        }
        validAddOns.push(n);
      }
    }

    /* ── Book main appointment ───────────────── */

    const token = await getMindbodyStaffToken(siteId);

    const mbHeaders = {
      Accept: "application/json",
      "Content-Type": "application/json",
      "Api-Key": process.env.MINDBODY_API_KEY!,
      SiteId: siteId,
      Authorization: `Bearer ${token}`,
    };

    // Collect resource IDs needed by true add-ons (not time-extensions)
    // so Mindbody reserves the equipment and prevents double-booking
    const trueAddOnResourceIds = validAddOns
      .filter((id) => !TIME_EXTENSION_IDS.has(id) && BOOST_RESOURCE_MAP[id])
      .map((id) => BOOST_RESOURCE_MAP[id]);

    // Deduplicate (in case two boosts map to same resource)
    const mainResourceIds = [...new Set(trueAddOnResourceIds)];

    if (mainResourceIds.length > 0) {
      console.log("[SERVICE BOOK] Assigning resources to main appointment:", mainResourceIds);
    }

    const mainRes = await fetch(
      "https://api.mindbodyonline.com/public/v6/appointment/addappointment",
      {
        method: "POST",
        headers: mbHeaders,
        body: JSON.stringify({
          ClientId: cid,
          SessionTypeId: stid,
          StaffId: sid,
          StaffRequested: !!staffRequested,
          LocationId: Number(locationId),
          StartDateTime: startDateTime,
          ApplyPayment: false,
          SendEmail: true,
          ...(mainResourceIds.length > 0 ? { ResourceIds: mainResourceIds } : {}),
          ...(typeof notes === "string" && notes.trim()
            ? { Notes: notes.trim() }
            : {}),
        }),
      }
    );

    let mainData = await mainRes.json();
    let resourceWarning: string | null = null;

    // If resource assignment fails (race condition — someone else grabbed it),
    // retry without resources so the booking still goes through
    if (!mainRes.ok && mainResourceIds.length > 0 && mainData?.Error?.Code === "InvalidResource") {
      console.warn("[SERVICE BOOK] Resource unavailable, retrying without resources:", mainResourceIds);

      const retryRes = await fetch(
        "https://api.mindbodyonline.com/public/v6/appointment/addappointment",
        {
          method: "POST",
          headers: mbHeaders,
          body: JSON.stringify({
            ClientId: cid,
            SessionTypeId: stid,
            StaffId: sid,
            StaffRequested: !!staffRequested,
            LocationId: Number(locationId),
            StartDateTime: startDateTime,
            ApplyPayment: false,
            SendEmail: true,
            ...(typeof notes === "string" && notes.trim()
              ? { Notes: notes.trim() }
              : {}),
          }),
        }
      );

      mainData = await retryRes.json();

      if (!retryRes.ok) {
        console.error("[SERVICE BOOK] Main appointment rejected (retry)", mainData);
        return NextResponse.json(
          { error: "Booking failed", details: mainData },
          { status: retryRes.status }
        );
      }

      resourceWarning = "Equipment may not be available at this time. Please call (303) 476-6150 to confirm.";
      console.log("[SERVICE BOOK] Main appointment booked (without resources)", mainData);
    } else if (!mainRes.ok) {
      console.error("[SERVICE BOOK] Main appointment rejected", mainData);
      return NextResponse.json(
        { error: "Booking failed", details: mainData },
        { status: mainRes.status }
      );
    } else {
      console.log("[SERVICE BOOK] Main appointment booked", mainData);
    }

    /* ── Attach boosts ─────────────────────────── */

    const mainApptId = mainData.Appointment?.Id;
    const mainEndDateTime = mainData.Appointment?.EndDateTime;

    // Attribution only: remember which ad click produced this appointment so
    // a later job can upload an offline conversion once it's COMPLETED (real
    // attendance, not a booking that no-shows). Fails open, never throws.
    if (typeof gclid === "string" && gclid && mainApptId) {
      await recordBookingAttribution({
        gclid,
        appointmentId: mainApptId,
        clientId,
        sessionTypeId,
        startDateTime: mainData.Appointment?.StartDateTime ?? startDateTime,
        siteId,
      });
    }

    // First-party completion ledger (lib/ops): after the response, never affects the booking.
    if (mainApptId) {
      const opsLocation =
        siteId === process.env.MINDBODY_SITE_ID ? "denver-larimer" : getClubBySiteId(siteId)?.key ?? "denver-larimer";
      after(() =>
        recordCompletion(req, {
          flow: "service",
          location: opsLocation,
          item: sessionTypeId,
          ref: mainApptId,
          extra: { boosts: Array.isArray(addOnIds) ? addOnIds.length : 0, gclid: typeof gclid === "string" && !!gclid, ...visitExtra(mainData.Appointment?.StartDateTime ?? startDateTime), ...partnerExtra(partnerTag) },
        })
      );
    }

    const addOnResults: any[] = [];

    // Split boosts into time-extensions (separate appointments) vs
    // true add-ons (enhancements via addappointmentaddon)
    const timeExtensions = validAddOns.filter((id) => TIME_EXTENSION_IDS.has(id));
    const trueAddOns = validAddOns.filter((id) => !TIME_EXTENSION_IDS.has(id));

    // 1) Time-extension boosts → book as separate appointments chained after main
    //    These occupy real schedule time (e.g., 30 min block after the 50 min service)
    //    Multiple extensions are chained: main → ext1 → ext2

    /* ── Book time-extension appointments ──
     * Strategy: try WITHOUT a resource first (works for massage extensions).
     * If Mindbody rejects with InvalidResource (needs a room), retry with
     * each resource until one succeeds. This handles both:
     *   - Massage "Make it 80 Min" → no resource needed
     *   - Facial Super Boosts → require a device resource */

    // Resource IDs to try when a time-extension requires one.
    // We try the specific mapped resource first, then fall back to others.
    const FALLBACK_RESOURCE_IDS = [7, 6, 2, 5, 4];

    let nextExtStart = mainEndDateTime;

    for (const extId of timeExtensions) {
      console.log(
        `[SERVICE BOOK] Booking time-extension ${extId} at ${nextExtStart}`
      );

      if (!nextExtStart) {
        console.error("[SERVICE BOOK] No start time for time extension, cannot schedule");
        addOnResults.push({ addOnId: extId, success: false, error: "Missing start time for extension" });
        continue;
      }

      let booked = false;

      // First: try without any resource
      try {
        console.log(`[SERVICE BOOK] Trying extension ${extId} without resource at ${nextExtStart}`);

        const extRes = await fetch(
          "https://api.mindbodyonline.com/public/v6/appointment/addappointment",
          {
            method: "POST",
            headers: mbHeaders,
            body: JSON.stringify({
              ClientId: cid,
              SessionTypeId: extId,
              StaffId: sid,
              StaffRequested: !!staffRequested,
              LocationId: Number(locationId),
              StartDateTime: nextExtStart,
              ApplyPayment: false,
              SendEmail: false,
            }),
          }
        );

        const extData = await extRes.json();

        if (extRes.ok) {
          console.log(`[SERVICE BOOK] Time-extension ${extId} booked (no resource needed)`, extData);
          addOnResults.push({
            addOnId: extId,
            success: true,
            appointmentId: extData.Appointment?.Id,
          });
          nextExtStart = extData.Appointment?.EndDateTime ?? null;
          booked = true;
        } else if (extData?.Error?.Code === "InvalidResource") {
          // Needs a resource — fall through to resource retry below
          console.log(`[SERVICE BOOK] Extension ${extId} requires a resource, trying available resources...`);
        } else {
          // Some other error — report and move on
          console.error(`[SERVICE BOOK] Time-extension ${extId} failed`, extData);
          addOnResults.push({ addOnId: extId, success: false, details: extData });
          booked = true; // stop retrying
        }
      } catch (extErr: any) {
        console.error(`[SERVICE BOOK] Time-extension ${extId} error`, extErr);
        addOnResults.push({ addOnId: extId, success: false, error: extErr?.message || "Unknown error" });
        booked = true;
      }

      // Second: if it needs a resource, try the mapped resource first, then fallbacks
      if (!booked) {
        const mappedResource = BOOST_RESOURCE_MAP[extId];
        const resourcesToTry = mappedResource
          ? [mappedResource, ...FALLBACK_RESOURCE_IDS.filter((r) => r !== mappedResource)]
          : FALLBACK_RESOURCE_IDS;

        for (const resourceId of resourcesToTry) {
          try {
            console.log(`[SERVICE BOOK] Trying extension ${extId} with resource ${resourceId}`);

            const extRes = await fetch(
              "https://api.mindbodyonline.com/public/v6/appointment/addappointment",
              {
                method: "POST",
                headers: mbHeaders,
                body: JSON.stringify({
                  ClientId: cid,
                  SessionTypeId: extId,
                  StaffId: sid,
                  StaffRequested: !!staffRequested,
                  LocationId: Number(locationId),
                  StartDateTime: nextExtStart,
                  ResourceIds: [resourceId],
                  ApplyPayment: false,
                  SendEmail: false,
                }),
              }
            );

            const extData = await extRes.json();

            if (extRes.ok) {
              console.log(
                `[SERVICE BOOK] Time-extension ${extId} booked with resource ${resourceId}`,
                extData
              );
              addOnResults.push({
                addOnId: extId,
                success: true,
                appointmentId: extData.Appointment?.Id,
              });
              nextExtStart = extData.Appointment?.EndDateTime ?? null;
              booked = true;
              break;
            }

            // Resource unavailable → try next table
            const errCode = extData?.Error?.Code;
            if (errCode === "InvalidResource") {
              console.log(
                `[SERVICE BOOK] Resource ${resourceId} unavailable for extension ${extId}, trying next...`
              );
              continue;
            }

            // Any other error → stop retrying
            console.error(`[SERVICE BOOK] Time-extension ${extId} failed`, extData);
            addOnResults.push({ addOnId: extId, success: false, details: extData });
            booked = true;
            break;
          } catch (extErr: any) {
            console.error(`[SERVICE BOOK] Time-extension ${extId} error`, extErr);
            addOnResults.push({ addOnId: extId, success: false, error: extErr?.message || "Unknown error" });
            booked = true;
            break;
          }
        }
      }

      if (!booked) {
        console.error(`[SERVICE BOOK] Time-extension ${extId} failed on all resources`);
        addOnResults.push({
          addOnId: extId,
          success: false,
          error: "No available resource (all rooms occupied)",
        });
      }
    }

    // 2) True add-ons (PEMF, Cupping, etc.) → attach as enhancements
    //    These don't occupy extra schedule time — attached to the parent appointment.
    for (const addOnId of trueAddOns) {
      console.log(
        `[SERVICE BOOK] Attaching add-on ${addOnId} to appointment ${mainApptId}`
      );

      try {
        const addOnRes = await fetch(
          "https://api.mindbodyonline.com/public/v6/appointment/addappointmentaddon",
          {
            method: "POST",
            headers: mbHeaders,
            body: JSON.stringify({
              AppointmentId: mainApptId,
              SessionTypeId: addOnId,
              StaffId: sid,
              ApplyPayment: false,
            }),
          }
        );

        const addOnData = await addOnRes.json();

        if (!addOnRes.ok) {
          console.error(
            `[SERVICE BOOK] Add-on ${addOnId} failed`,
            addOnData
          );
          addOnResults.push({
            addOnId,
            success: false,
            details: addOnData,
          });
        } else {
          console.log(
            `[SERVICE BOOK] Add-on ${addOnId} attached`,
            addOnData
          );
          addOnResults.push({
            addOnId,
            success: true,
            addOnAppointmentId: addOnData.AddOnAppointmentId,
          });
        }
      } catch (addOnErr: any) {
        console.error(`[SERVICE BOOK] Add-on ${addOnId} error`, addOnErr);
        addOnResults.push({
          addOnId,
          success: false,
          error: addOnErr?.message || "Unknown error",
        });
      }
    }

    return NextResponse.json({
      success: true,
      appointment: mainData.Appointment ?? mainData,
      addOns: addOnResults,
      ...(resourceWarning ? { resourceWarning } : {}),
    });
  } catch (err: any) {
    console.error("[SERVICE BOOK] Server error", err);
    return NextResponse.json(
      { error: err?.message || "Server error" },
      { status: 500 }
    );
  }
}
