/**
 * Sway Wellness Club — per-location Mindbody config (RiNo + Central Park).
 *
 * These are the recovery-led "club" locations converted from Upswell. Each is its
 * OWN Mindbody site (separate LLC), so every Mindbody call for these locations must
 * use that site's SiteId + a site-specific staff login token. Larimer (the full spa,
 * site 5739770) is intentionally NOT in here — it keeps using the default
 * MINDBODY_SITE_ID / MINDBODY_STAFF_USER env vars and the existing booking flows.
 *
 * IDs below were pulled live from the Mindbody API on 2026-06-07
 * (see /v6/site/sessiontypes + /v6/staff/staff for each site).
 *
 * Caps below match the LOUNGE_FINAL model locked May 26 (see the internal
 * dashboard app/internal/upswell/page.tsx, data-backed from the Upswell MT
 * exports): Lounge concurrent cap 15 RiNo / 18 CP, traditional sauna 4 seats
 * each, infrared 3 cabins RiNo / 2 cabins CP (Glow 3 + 4 since 2026-10-15). These are concurrent-in-one-window
 * counts (the dashboard's "9/12 per slot" figures are seats × 3 rotations =
 * throughput, not concurrent capacity). Mindbody's bookableitems still enforces
 * resource availability server-side, so these numbers are belt-and-suspenders for
 * the UI, not the source of truth.
 */

export type ClubLocationKey = "denver-rino" | "denver-central-park";

export type SaunaKey = "traditional" | "infrared";

export interface SaunaModality {
  key: SaunaKey;
  label: string;
  sessionTypeId: number;
  /** Mindbody "staff" id that represents this sauna as a bookable resource. */
  resourceStaffId: number;
  minutes: number;
  /** Concurrent guests this sauna can hold in one 25-min window. PLACEHOLDER. */
  capacity: number;
  /**
   * Individual cabins for a multi-cabin sauna (infrared only — the traditional
   * sauna is one shared room). Each cabin is its OWN Mindbody provider (a
   * dedicated "staff" resource), so a booking is routed to a specific cabin and
   * Mindbody/our occupancy gating enforces one guest per cabin at a time — a
   * real reservation, not just a note. `resourceStaffId` is that provider's
   * Mindbody staff id. Omit `cabins` entirely for single-room saunas; a cabin
   * without a `resourceStaffId` falls back to the pooled `resourceStaffId` above
   * (soft preference, label-only). Count should match `capacity`.
   */
  cabins?: { label: string; resourceStaffId?: number }[];
}

export interface ClubLocation {
  key: ClubLocationKey;
  /** Customer-facing location label. */
  label: string;
  /** Mindbody SiteId for this location. */
  siteId: string;
  /** Mindbody LocationId within the site. */
  locationId: number;
  phone: string;
  /** Customer-facing contact email for this club (no shared phone line yet —
   *  new per-location phone systems are being provisioned). */
  contactEmail: string;
  /** Env var names holding this site's staff API login (provisioned by John). */
  staffCreds: { userEnv: string; passEnv: string };
  remedyLounge: {
    sessionTypeId: number;
    /** "staff" id representing the Lounge resource. */
    resourceStaffId: number;
    /** Customer-facing service length. */
    serviceMinutes: number;
    /** Cleaning buffer baked into the Mindbody session type (85 = 75 + 10). */
    bufferMinutes: number;
    /** Concurrent guests in the Lounge. Effectively unconstrained. PLACEHOLDER. */
    capacity: number;
    price: string;
    memberPrice: string;
  };
  /** Lounge hero/carousel images (reused from the location page). */
  loungeImages: string[];
  saunas: SaunaModality[];
  /** Fake test provider(s) in Mindbody used for booking dry-runs (no real
   *  therapist hired yet). NOTE: the other appointment-instructor staff on these
   *  sites (Mackenzie, George, Sarah, Kyana, Halle, etc.) are wellness
   *  coordinators / front desk and must NOT be assigned bookable services. */
  testTherapistIds: number[];
  /** Massage + facial booking is open on the site (the /book hub cards are live and the club's
   *  pages say so). RiNo went live 11/18/2026; Central Park stays "coming soon" until set. */
  servicesLive: boolean;
  /** Treatments + boosts nobody can perform at this club yet (no provider assigned in its
   *  Mindbody): hidden from the booking flow so they never show "no times". */
  hiddenServiceIds: number[];
  /** This club's OWN Google Ads conversion labels (send_to), fired by lib/clubAds.ts. They are
   *  secondary actions used only by the club's campaigns through a custom goal, so Larimer's
   *  bidding never sees them. Never put a Larimer label here. Unset = no Ads conversion. */
  adsConversions?: { service?: string; lounge?: string; membership?: string };
}

export const CLUB_LOCATIONS: Record<ClubLocationKey, ClubLocation> = {
  "denver-rino": {
    key: "denver-rino",
    label: "RiNo",
    siteId: "5754020",
    locationId: 1,
    phone: "(303) 225-0480",
    contactEmail: "contact@swayrino.com",
    // Both club sites use John's shared Manager login (MINDBODY_STAFF_USER2/PASS2),
    // which has access to all three Sway sites. Larimer keeps Jocelyn's
    // MINDBODY_STAFF_USER/PASS untouched.
    staffCreds: {
      userEnv: "MINDBODY_STAFF_USER2",
      passEnv: "MINDBODY_STAFF_PASS2",
    },
    remedyLounge: {
      sessionTypeId: 132,
      resourceStaffId: 100000004,
      serviceMinutes: 75,
      bufferMinutes: 10,
      capacity: 15,
      price: "$49",
      memberPrice: "$25",
    },
    loungeImages: ["/assets/rino1.jpeg", "/assets/rino2.jpeg"],
    saunas: [
      {
        key: "traditional",
        label: "Traditional Sauna",
        sessionTypeId: 133,
        resourceStaffId: 100000005,
        minutes: 25,
        capacity: 4,
      },
      {
        key: "infrared",
        label: "Infrared Sauna",
        sessionTypeId: 134,
        resourceStaffId: 100000006,
        minutes: 25,
        capacity: 3,
        // RiNo's 3 infrared cabins are physically labeled "Glow 1-3". Each is
        // its own Mindbody provider (created 2026-06-23).
        cabins: [
          { label: "Glow 1", resourceStaffId: 100000015 },
          { label: "Glow 2", resourceStaffId: 100000016 },
          { label: "Glow 3", resourceStaffId: 100000017 },
        ],
      },
    ],
    // "Esty" — fake test provider configured for massage + facial dry-runs.
    testTherapistIds: [100000013],
    servicesLive: true,
    // Created 11/19/2026 (~/spavia-agents/sway/rino_ads/01_conversion_actions.py): "RiNo – Massage/Facial
    // Booking", "RiNo – Remedy Lounge Booking (non-member)", "RiNo – Membership Join".
    adsConversions: {
      service: "AW-17421817568/FjugCJO51bsdEOCtr_NA",
      lounge: "AW-17421817568/PBdTCJa51bsdEOCtr_NA",
      membership: "AW-17421817568/4-NwCJm51bsdEOCtr_NA",
    },
    // 11/18/2026: no esthetician assigned in RiNo's Mindbody for the Dr. Dennis Gross Vitamin C
    // facials (77, 84) or Illuminate LED (85), nor the LED boosts (74, 73). John: hide the 3 facials.
    hiddenServiceIds: [77, 84, 85, 74, 73],
  },

  "denver-central-park": {
    key: "denver-central-park",
    label: "Central Park",
    siteId: "5754021",
    locationId: 1,
    phone: "(303) 293-5501",
    contactEmail: "contact@swaycentralpark.com",
    // Shares John's Manager login (see RiNo note above).
    staffCreds: {
      userEnv: "MINDBODY_STAFF_USER2",
      passEnv: "MINDBODY_STAFF_PASS2",
    },
    remedyLounge: {
      sessionTypeId: 132,
      resourceStaffId: 100000002,
      serviceMinutes: 75,
      bufferMinutes: 10,
      capacity: 18,
      price: "$49",
      memberPrice: "$25",
    },
    // .jpg, not .png: the June audit re-encoded these (commit 4b86ec6).
    loungeImages: ["/assets/centralpark1.jpg", "/assets/centralpark2.jpg"],
    // NOTE: Central Park has Infrared/Traditional SWAPPED vs RiNo.
    // CP: ST 133 = Infrared (staff 100000003), ST 134 = Traditional (staff 100000004).
    saunas: [
      {
        key: "traditional",
        label: "Traditional Sauna",
        sessionTypeId: 134,
        resourceStaffId: 100000004,
        minutes: 25,
        capacity: 4,
      },
      {
        key: "infrared",
        label: "Infrared Sauna",
        sessionTypeId: 133,
        resourceStaffId: 100000003,
        minutes: 25,
        capacity: 2,
        // CP infrared cabins, each its own Mindbody provider (created
        // 2026-06-23). NOTE: CP staff ids differ from RiNo's.
        // 2026-10-15: Glow 1 + Glow 2 (staff 100000016 / 100000017) were
        // REMOVED from the club, so only Glow 3 + 4 are bookable. Mindbody
        // still lists the old cabins even with schedules/staff deactivated,
        // so this list (and capacity) is what keeps them out of online booking.
        cabins: [
          { label: "Glow 3", resourceStaffId: 100000018 },
          { label: "Glow 4", resourceStaffId: 100000019 },
        ],
      },
    ],
    // "Esty" — fake test provider configured for massage + facial dry-runs.
    testTherapistIds: [100000014],
    // Massage + facials live 12/10/2026 (John: "make it live like rino and larimer").
    servicesLive: true,
    // Mindbody audit 12/10/2026: no session types for the Vitamin C facials (77, 84), Illuminate LED (85),
    // the LED boosts (74, 73) or Salt Stone (101, 107); Lymphatic Drainage (89, 90) exists but no massage
    // therapist is assigned to it. Remove an id here once Mindbody has it and someone can perform it.
    // Page copy follows this list (ClubLocationPage massageKinds, ClubTreatments).
    hiddenServiceIds: [77, 84, 85, 74, 73, 101, 107, 89, 90],
    // Created 1/1/2027 (~/spavia-agents/sway/cp_ads/01_conversion_actions.py): "Central Park – Massage/Facial
    // Booking", "Central Park – Remedy Lounge Booking (non-member)", "Central Park – Membership Join".
    // Secondary; only Central Park's campaigns bid on them (custom goal "Central Park – Bookings + Membership").
    adsConversions: {
      service: "AW-17421817568/MkTDCNC-stodEOCtr_NA",
      lounge: "AW-17421817568/NJP8CNO-stodEOCtr_NA",
      membership: "AW-17421817568/SvKUCNa-stodEOCtr_NA",
    },
  },
};

export function getClubLocation(key: string): ClubLocation | null {
  return (CLUB_LOCATIONS as Record<string, ClubLocation>)[key] ?? null;
}

/** Look up a club location by Mindbody SiteId (used by site-aware API routes). */
export function getClubBySiteId(siteId: string): ClubLocation | null {
  return (
    Object.values(CLUB_LOCATIONS).find((l) => l.siteId === siteId) ?? null
  );
}

/** All site IDs that are "club" sites (i.e. not the default Larimer site). */
export function isClubSiteId(siteId: string | undefined | null): boolean {
  if (!siteId) return false;
  return Object.values(CLUB_LOCATIONS).some((l) => l.siteId === siteId);
}
