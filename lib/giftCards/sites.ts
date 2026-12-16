/**
 * The Sway locations that sell gift cards on the site (native checkout, ported from the Spavia site's
 * gift checkout 10/28: "implement gift card purchase pages like spavia does").
 *
 * Each location is its own Mindbody site; a gift card is issued by, and recorded at, the site it's
 * bought from. All three sell the same Mindbody gift cards (verified 10/28 via /sale/giftcards):
 * 100030 "Gift Card (Custom Amount)" (any amount, the one every button sells) plus fixed $100 /
 * $150 / $200 / $300 cards. Sold at the location itself (LocationId 1), never the Online Store
 * (98): at 98 Mindbody leaves the new card's barcode out of its answer (Spavia 10/26).
 *
 * Union Market (12/7/2026; Emily: "Should for sure make gift card available for Union Market!",
 * John: "ok go ahead"): a spa that is not open yet, on its own Mindbody site, with the same five
 * gift cards for sale online (read 12/7 via /sale/giftcards, location 1). It has no phone line
 * before opening (`phone` is empty: every place that names a phone uses giftHelp / giftReach) and
 * carries `opening`, the line shown wherever the card is sold or delivered. No holiday bonus there
 * (lib/holidayBonus.ts lists its locations): the free treatment is used Jan to Apr at the selling
 * location, which isn't open.
 */
import { CLUB_LOCATIONS } from "@/lib/clubLocations";
import { LAUNCH_SITES } from "@/lib/launchSites";

export type GiftSite = {
  slug: "denver-larimer" | "denver-rino" | "denver-central-park" | "union-market";
  /** "Sway Larimer" */
  name: string;
  siteId: string;
  locationId: number;
  /** Empty for a spa with no phone line yet (use giftHelp / giftReach, never this directly, in new copy) */
  phone: string;
  /** One line, for emails and the printable card */
  address: string;
  /** Reply-to on gift emails, and who guests write to */
  contactEmail: string;
  timezone: string;
  /** How the 9 a.m. send time is named to guests: "Mountain", "Eastern" */
  zone: string;
  /** Not open yet: the one line said wherever this location's card is sold or delivered */
  opening?: string;
  /** Mindbody's own gift card store for this site (the fallback, and where a paused checkout sends guests) */
  mindbodyUrl: string;
};

const store = (siteId: string) => `https://clients.mindbodyonline.com/classic/ws?studioid=${siteId}&stype=42`;

export function giftSites(): GiftSite[] {
  const larimer = process.env.MINDBODY_SITE_ID || "5739770";
  const rino = CLUB_LOCATIONS["denver-rino"];
  const cp = CLUB_LOCATIONS["denver-central-park"];
  const um = LAUNCH_SITES["union-market"];
  return [
    {
      slug: "denver-larimer",
      name: "Sway Larimer",
      siteId: larimer,
      locationId: 1,
      phone: "(303) 476-6150",
      address: "1428 Larimer St., Denver, CO 80202",
      contactEmail: "contact@swaywellnessspa.com",
      timezone: "America/Denver",
      zone: "Mountain",
      mindbodyUrl: store(larimer),
    },
    {
      slug: "denver-rino",
      name: "Sway RiNo",
      siteId: rino.siteId,
      locationId: rino.locationId,
      phone: rino.phone,
      address: "3636 Blake St., Denver, CO 80205",
      contactEmail: rino.contactEmail,
      timezone: "America/Denver",
      zone: "Mountain",
      mindbodyUrl: store(rino.siteId),
    },
    {
      slug: "denver-central-park",
      name: "Sway Central Park",
      siteId: cp.siteId,
      locationId: cp.locationId,
      phone: cp.phone,
      address: "2271 Clinton St., Aurora, CO 80010",
      contactEmail: cp.contactEmail,
      timezone: "America/Denver",
      zone: "Mountain",
      mindbodyUrl: store(cp.siteId),
    },
    {
      slug: "union-market",
      name: um.shortName,
      siteId: um.siteId,
      locationId: um.locationId,
      phone: "",
      // The street address is announced closer to opening (the location page says so)
      address: "Union Market, Washington, DC",
      // The owner's inbox: sale notes, guest replies and the address printed on the page and emails
      // (Emily 12/7/2026: "Anything Union Market can go to Rebecca's right now")
      contactEmail: "rebecca@swayunionmarket.com",
      timezone: um.timezone,
      zone: "Eastern",
      opening: "Sway Union Market is coming soon to Washington, DC. Until it opens, the gift card can be used at any open Sway or Spavia spa in the United States.",
      mindbodyUrl: store(um.siteId),
    },
  ];
}

export function giftSite(slug: unknown): GiftSite | null {
  return giftSites().find((s) => s.slug === slug) ?? null;
}

/** "call Sway Larimer at (303) …", or "email Sway Union Market at …" where there is no phone line yet */
export const giftHelp = (site: Pick<GiftSite, "name" | "phone" | "contactEmail">) =>
  site.phone ? `call ${site.name} at ${site.phone}` : `email ${site.name} at ${site.contactEmail}`;
/** The phone number, or the email address where there is no phone line yet */
export const giftReach = (site: Pick<GiftSite, "phone" | "contactEmail">) => site.phone || site.contactEmail;

export { WEBSITE_SUPPORT } from "./support";

export const giftCheckoutPath = (slug: string) => `/locations/${slug}/gift-cards/checkout/`;
export const giftPagePath = (slug: string) => `/locations/${slug}/gift-cards/`;
export const bookPath = (slug: string) => `/locations/${slug}/book/`;

/** Where gift emails link to. The live site, except a preview build that sets PUBLIC_SITE_ORIGIN. */
export function publicOrigin(): string {
  const o = process.env.PUBLIC_SITE_ORIGIN;
  return o && /^https:\/\/[a-z0-9.-]+$/i.test(o) ? o : "https://swaywellnessspa.com";
}

/**
 * The native checkout is on unless GIFT_CHECKOUT=off in Vercel (kill switch: no new purchases, the
 * page points to the location's Mindbody store; gift links keep working).
 */
export const giftCheckoutOn = () => process.env.GIFT_CHECKOUT !== "off";
