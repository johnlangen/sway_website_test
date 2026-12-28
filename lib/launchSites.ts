/**
 * Sway spas that are not open yet but have their OWN Mindbody site and sell founding memberships on
 * the website (Union Market first, Nov 2026; modeled on the Spavia site's founding checkout).
 *
 * Each is a separate franchise-owned Mindbody site, so every call carries its SiteId and a staff
 * login that exists ON THAT SITE. None of Sway Denver's logins work there: the owner (or the
 * franchise coach) adds a staff user for the website and its username/password go in Vercel as
 * MINDBODY_STAFF_USER_<siteId> / MINDBODY_STAFF_PASS_<siteId>. If John's shared Manager login
 * (MINDBODY_STAFF_USER2) is added to the site instead, it is picked up with no Vercel change.
 *
 * Besides founding, a launch site can sell its Remedy Room membership (remedyRoom below) and its
 * Aescape membership (aescape below) before opening: the regular membership on a contract that
 * starts when the spa does. Neither is one of the founding spots.
 *
 * What is sold is decided by Mindbody, not by this file: the purchase route re-reads the contract
 * before every sale and refuses when its name, price or billing date no longer match (see
 * lib/launchFounding.ts). The numbers here are what the PAGE shows.
 *
 * Billing, read live 11/23/2026 (contracts 137-139 at Union Market, sold online, "charged on a
 * specific date" 2027-02-05): the first month is charged at signup, the membership starts on that
 * date, and the next charge is a month after it. Same as the Spavia founding checkout and
 * Mindbody's own store.
 */

export type LaunchSiteKey = "union-market" | "knox-henderson";
export type LaunchTierKey = "essential" | "premier" | "ultimate";
/** Everything the website can sell at a launch site: the founding tiers, plus the Remedy Room and Aescape memberships. */
export type LaunchPlanKey = LaunchTierKey | "remedy" | "aescape";

export interface LaunchSite {
  key: LaunchSiteKey;
  /** "Sway Union Market" */
  shortName: string;
  /** "Union Market" */
  place: string;
  cityLine: string;
  siteId: string;
  /** Mindbody LocationId founding memberships are sold at (the spa itself; the contracts are restricted to it). */
  locationId: number;
  /** IANA zone of the Mindbody site: "today" for a sale is the spa's day, not Denver's. */
  timezone: string;
  /** Where a guest who gets stuck is sent. No spa phone line exists before opening. */
  helpEmail: string;
  founding: {
    /**
     * The founding page's Join buttons open the website checkout. Keep false until one no-charge
     * test purchase (?memtest=1 on the join page) has passed on this site: no real sale should be
     * the first time a new Mindbody site is exercised. The join page works with ?memtest=1 either way.
     */
    salesOpen: boolean;
    /** Founding spots, as the founding page has said since the waitlist opened. */
    cap: number;
    /**
     * price = the founding rate (checked against the Mindbody contract before every sale).
     * regular = the spa's regular monthly membership, visit = its single-visit price: what the
     * founding rate is shown against. Display only, read from the spa's own Mindbody.
     */
    tiers: Record<LaunchTierKey, { contractId: number; price: number; regular?: number; visit?: number }>;
  };
  /**
   * The Remedy Room membership, sold before opening. NOT a founding membership (Emily 11/23/2026:
   * "it isn't a founding membership? It's just the remedy room membership, with a different start
   * date"): the regular price, no founding rate, not one of the founding spots. It is the spa's
   * REGULAR Remedy Room contract, with one setting changed until opening: "clients charged on" is
   * the spa's start date instead of the sale date, like the founding contracts (first month charged
   * at signup, next charge a month after the start). The owner switches that setting back at
   * opening. Sold on the same switch as founding (founding.salesOpen).
   * visits = sessions a month, visitMinutes = one session, visit = the single-visit price.
   * opens = the spa's start date (yyyy-mm-dd): before it, the site sells this contract only while
   * Mindbody has it starting on a fixed date; from that day on, "on the sale date" is fine too.
   */
  remedyRoom?: { contractId: number; price: number; visits: number; visitMinutes: number; visit?: number; opens: string };
  /**
   * The Aescape membership, sold before opening (Union Market, 12/15/2026, after the owner signed
   * for an Aescape robot; John: "its regular price but we frame it as founding price ... we just do
   * 1 plan 2 x 60"). Like the Remedy Room membership it is the spa's REGULAR contract with one
   * setting changed until opening: "clients charged on" is the founding contracts' start date
   * (first month charged at signup, next charge a month after the start). The page calls $99 the
   * founding price; it never says the price is locked or will rise. It is NOT one of the founding
   * spots (the cap counts the massage and facial tiers), so its sale is recorded founding: false.
   * sessions = sessions a month, sessionMinutes = one session, visit = the single-session price.
   * opens = the start date the contract carries (yyyy-mm-dd): before it, the site sells this
   * contract only while Mindbody has it starting on a fixed date.
   */
  aescape?: { contractId: number; price: number; sessions: number; sessionMinutes: number; visit?: number; opens: string };
}

export const LAUNCH_SITES: Record<LaunchSiteKey, LaunchSite> = {
  "union-market": {
    key: "union-market",
    shortName: "Sway Union Market",
    place: "Union Market",
    cityLine: "Washington, DC",
    siteId: "5757939",
    locationId: 1,
    timezone: "America/New_York",
    helpEmail: "contact@swaywellnessspa.com",
    founding: {
      // On sale since 11/23/2026: staff login added to this Mindbody site and John's no-charge
      // test passed ($89 due today, starts Feb 5, 2027).
      salesOpen: true,
      cap: 150,
      tiers: {
        // regular + visit: Union Market's Mindbody on 11/23/2026 (memberships $99 / $129 / $159 a
        // month, "Massage Treatments" and "Skin Care Treatments" $139 / $169 / $199).
        essential: { contractId: 137, price: 89, regular: 99, visit: 139 },
        premier: { contractId: 138, price: 119, regular: 129, visit: 169 },
        ultimate: { contractId: 139, price: 149, regular: 159, visit: 199 },
      },
    },
    // Contract 102 "Remedy Room Membership | 4 Sessions": the regular contract, set on 11/23/2026 to
    // start 2027-02-05 (moved in Mindbody to 2027-03-05 by 12/15/2026; `opens` below follows Mindbody) until the spa opens (John, after the owner asked for one contract rather than
    // a separate pre-opening copy; that copy, 145, was made the same day and retired). $49 = "The
    // Remedy Room Experience | 40 min" in Union Market's Mindbody. AT OPENING the owner switches 102
    // back to "on the sale date" in Mindbody; nothing changes here (see lib/launchFounding.ts). If the
    // opening date moves, change `opens` (and the date on the contracts in Mindbody).
    remedyRoom: { contractId: 102, price: 99, visits: 4, visitMinutes: 40, visit: 49, opens: "2027-03-05" },
    // Contract 120 "Aescape Premier Membership 2 sessions x 60 min $99": the regular contract (the
    // same one Larimer sells), set on 12/15/2026 to sold online + start 2027-04-01, the date the
    // founding contracts carried that day, with agreement terms adapted from contract 102's (two
    // 60-minute sessions a month, no rollover, three-month minimum). Its pricing option (102338)
    // is 2 sessions that expire after a month: no rollover. $139 = "Aescape Massage | 60 min" in
    // Union Market's Mindbody. AT OPENING the owner switches 120 back to "on the sale date".
    aescape: { contractId: 120, price: 99, sessions: 2, sessionMinutes: 60, visit: 139, opens: "2027-04-01" },
  },
  "knox-henderson": {
    key: "knox-henderson",
    shortName: "Sway Knox/Henderson",
    place: "Knox/Henderson",
    cityLine: "Dallas, TX",
    // Mindbody site live 12/28/2026 (Danette: "MB Merchant Live"); John added the website's staff
    // user (the shared Manager login, MINDBODY_STAFF_USER2) the same day. Location 1 = the spa.
    siteId: "5758076",
    locationId: 1,
    timezone: "America/Chicago",
    helpEmail: "contact@swaywellnessspa.com",
    founding: {
      // On sale since 12/28/2026 (John: "end to end push with everything but aescape live"). That
      // day contracts 137-139 were switched in Mindbody from "charged on the sale date" to the
      // specific date 2027-02-12 (the Launch Board's estimated opening), and the site's own contract
      // check passed against them. If the opening moves, change the date on 137-139 and 102 in
      // Mindbody and `remedyRoom.opens` below.
      salesOpen: true,
      cap: 150,
      tiers: {
        // visit: Knox/Henderson's Mindbody 12/28/2026 ("Massage Treatments" and "Skin Care
        // Treatments" $139 / $169 / $199). No regular Essential/Premier contract exists there yet
        // (only "Ultimate Membership - $159"), so no regular price is shown.
        essential: { contractId: 137, price: 89, visit: 139 },
        premier: { contractId: 138, price: 119, visit: 169 },
        ultimate: { contractId: 139, price: 149, visit: 199 },
      },
    },
    // Contract 102 "Remedy Room Membership | 4 Sessions" ($99, sold online; John 12/28: "yes add
    // remedy room"): the regular contract, set in Mindbody on 12/28/2026 to start 2027-02-12 with the
    // founding ones. $49 = "The Remedy Room Experience | 40 min" there. AT OPENING the owner switches
    // 102 back to "on the sale date"; from `opens` on, the site sells it that way (lib/launchFounding.ts).
    remedyRoom: { contractId: 102, price: 99, visits: 4, visitMinutes: 40, visit: 49, opens: "2027-02-12" },
    // Contract 120 "Aescape Premier Membership 2 sessions x 60 min $99": Danette 12/28/2026, "Staci
    // will be bringing in Aescape". Set in Mindbody 12/28 to sold online + start 2027-02-12, with the
    // agreement terms copied from Union Market's contract 120 (two 60-minute sessions a month, no
    // rollover, three-month minimum); same pricing option (102338) as Union Market. $139 = "Aescape
    // Massage | 60 min" in Knox/Henderson's Mindbody on 12/28 (January repricing may lower it; update
    // `visit` when Mindbody changes). AT OPENING the owner switches 120 back to "on the sale date".
    aescape: { contractId: 120, price: 99, sessions: 2, sessionMinutes: 60, visit: 139, opens: "2027-02-12" },
  },
};

export const LAUNCH_TIER_KEYS: LaunchTierKey[] = ["essential", "premier", "ultimate"];

export function getLaunchSite(key: string | null | undefined): LaunchSite | null {
  return key && key in LAUNCH_SITES ? LAUNCH_SITES[key as LaunchSiteKey] : null;
}

export function getLaunchSiteBySiteId(siteId: string | null | undefined): LaunchSite | null {
  if (!siteId) return null;
  return Object.values(LAUNCH_SITES).find((s) => s.siteId === String(siteId)) ?? null;
}

export const isLaunchSiteId = (siteId: string | null | undefined) => getLaunchSiteBySiteId(siteId) !== null;

/** The tier a contract id sells at this site, or null when the website doesn't sell it. */
export function launchTierForContract(site: LaunchSite, contractId: number): LaunchTierKey | null {
  return LAUNCH_TIER_KEYS.find((t) => site.founding.tiers[t].contractId === contractId) ?? null;
}

/** The plan a contract id sells at this site (a founding tier or the Remedy Room membership), or null. */
export function launchPlanForContract(site: LaunchSite, contractId: number): LaunchPlanKey | null {
  if (site.remedyRoom && site.remedyRoom.contractId === contractId) return "remedy";
  if (site.aescape && site.aescape.contractId === contractId) return "aescape";
  return launchTierForContract(site, contractId);
}

/** Contract id and page price of a plan at this site, or null when the site doesn't sell it. */
export function launchPlanPrice(site: LaunchSite, plan: LaunchPlanKey): { contractId: number; price: number } | null {
  if (plan === "remedy") return site.remedyRoom ? { contractId: site.remedyRoom.contractId, price: site.remedyRoom.price } : null;
  if (plan === "aescape") return site.aescape ? { contractId: site.aescape.contractId, price: site.aescape.price } : null;
  return site.founding.tiers[plan] ?? null;
}

/** The plans a launch site sells beside its founding tiers (each on the spa's regular contract). */
export function launchExtraPlans(site: LaunchSite): ("remedy" | "aescape")[] {
  return [...(site.remedyRoom ? (["remedy"] as const) : []), ...(site.aescape ? (["aescape"] as const) : [])];
}

/** The start date an extra plan's contract must carry until it has passed (its fixed-start rule). */
export function launchPlanOpens(site: LaunchSite, plan: LaunchPlanKey): string | undefined {
  return plan === "remedy" ? site.remedyRoom?.opens : plan === "aescape" ? site.aescape?.opens : undefined;
}

/** Env var names for this site's staff login, most specific first. */
export function launchStaffEnv(site: LaunchSite): { userEnv: string; passEnv: string }[] {
  return [
    { userEnv: `MINDBODY_STAFF_USER_${site.siteId}`, passEnv: `MINDBODY_STAFF_PASS_${site.siteId}` },
    { userEnv: "MINDBODY_STAFF_USER2", passEnv: "MINDBODY_STAFF_PASS2" },
  ];
}

/** yyyy-mm-dd today in the spa's own time zone. */
export function launchToday(site: LaunchSite, at = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: site.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
