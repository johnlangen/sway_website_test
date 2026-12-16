/**
 * A launch site's Aescape membership, sold before the spa opens (lib/launchSites.ts `aescape`;
 * Union Market since 12/15/2026, after the owner signed for an Aescape robot).
 *
 * What it is: the spa's regular Aescape contract (two 60-minute robot massage sessions a month,
 * $99), with its start set to the founding contracts' start date until opening. John 12/15/2026:
 * "its regular price but we frame it as founding price. i know its our normal but its just such a
 * good deal i dont thinkn we do better." So the page calls $99 the founding price and sells on what
 * is true: two sessions cost less than one booked on its own. It never says the price is locked or
 * will go up, and it claims no scarcity (it is not one of the capped founding spots). Sessions are
 * for the month they are issued and do not roll over (the contract's pricing option and agreement).
 *   - AescapeBox: the small box under the founding card on the location page.
 *   - AescapeSection: the founding page's Aescape card, shown when "Aescape" is chosen in the
 *     "Choose your membership" cards. A cream card on the same dark green as the founding tiers
 *     (John 12/15: "massage has green background while others are creme").
 * Both link to the website checkout, /locations/<slug>/founding-membership/join/?tier=aescape,
 * which re-reads the price, start date and agreement from Mindbody.
 *
 * Tracking: shown = the page view (both are always on the page while memberships are on sale);
 * clicked = aescape-box-join / aescape-section-join (aescape-section-reserve when Mindbody says the
 * contract is off sale and the button falls back to the interest form), aescape-section-learn (the
 * link to /aescape/). The checkout records its screens in flow "membership" under variant
 * "aescape", and which page sent the guest in flow "checkout" (from-location / from-membership /
 * from-founding). The server records the sale with item "aescape" (extra.founding = false,
 * extra.plan = "aescape").
 * Read: node scripts/ops.mjs --funnel membership --loc <slug>  ·  --clicks /locations/<slug>/
 */

import Image from "next/image";
import Link from "next/link";
import ArrowMark from "./ArrowMark";
import { SwayCurve } from "./SwayCurve";

export type AescapeOffer = { price: number; sessions: number; sessionMinutes: number; visit?: number };
/** The live answer from /api/membership/founding/ (`aescape`), when it has loaded. */
export type AescapeLive = { available: boolean; price: number; startLabel: string | null; fixedStart: boolean; nextChargeLabel: string | null };

/** Aescape's own photography (also on /aescape/ and the Aescape blog posts): no Sway room in frame. */
export const AESCAPE_PHOTO = {
  src: "/assets/aescapeblog7.jpg",
  alt: "A guest in compression apparel on the Aescape table, seen from above, with both robotic arms working on their back",
  w: 1920,
  h: 1267,
};
const ARM_PHOTO = { src: "/assets/aescapeblog4.jpg", alt: "" };
const joinHref = (base: string, from: string) => `${base}/founding-membership/join/?tier=aescape&from=${from}`;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six"];
const word = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What a session is, in three short facts (the same ones /aescape/ makes). */
const SESSION_FACTS = [
  { k: "Mapped to you", v: "The table maps your body before the first touch." },
  { k: "Your pressure", v: "Adjust it from the touchscreen at any point." },
  { k: "Nothing to bring", v: "Compression apparel is provided at check-in." },
];

/** The small box under the founding card on the location page. */
export function AescapeBox({ base, offer }: { base: string; offer: AescapeOffer }) {
  const separately = offer.visit !== undefined ? offer.visit * offer.sessions : null;
  return (
    <div className="mt-4 rounded-2xl border border-[#D8CDB0] bg-[#F7F4E9] p-6 text-[#113D33] md:p-7">
      <p className="text-xs uppercase tracking-widest text-[#4A776D]">Aescape robot massage · Founding price</p>
      <Link
        href={joinHref(base, "location")}
        data-track="aescape-box-join"
        className="mt-3 flex items-center justify-between gap-4 transition hover:opacity-80"
      >
        <span className="flex min-w-0 items-center gap-3.5">
          <span className="relative hidden h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-black min-[380px]:block" aria-hidden="true">
            <Image src={ARM_PHOTO.src} alt="" fill sizes="56px" className="object-cover" style={{ objectPosition: "70% 50%" }} />
          </span>
          <span className="min-w-0">
            <span className="block text-lg font-bold md:text-xl">Aescape</span>
            <span className="block text-xs opacity-80">
              {cap(word(offer.sessions))} {offer.sessionMinutes}-minute robot massage sessions, every month
            </span>
          </span>
        </span>
        <span className="flex items-center gap-3 whitespace-nowrap text-right">
          <span>
            <span className="text-xl font-bold">${offer.price}</span>
            <span className="text-xs opacity-80"> a month</span>
            {separately !== null && (
              <span className="block text-xs opacity-80">
                <s>${separately}</s> for {offer.sessions} single sessions
              </span>
            )}
          </span>
          <span aria-hidden="true">&rarr;</span>
        </span>
      </Link>
      <p className="mt-3 text-xs opacity-80">
        {offer.visit !== undefined && offer.price < offer.visit
          ? `Both sessions for less than one booked on its own ($${offer.visit}). `
          : ""}
        Your first month is charged when you join.
      </p>
    </div>
  );
}

/** The section under the Remedy Room one on the founding page. */
export function AescapeSection({
  base,
  shortName,
  offer,
  live,
  onReserve,
  dark = false,
}: {
  base: string;
  shortName: string;
  offer: AescapeOffer;
  live: AescapeLive | null;
  onReserve: () => void;
  /** On the dark green band the founding tiers use (the founding page's "Choose your membership" zone). */
  dark?: boolean;
}) {
  const price = live?.available ? live.price : offer.price;
  const separately = offer.visit !== undefined ? offer.visit * offer.sessions : null;
  // Sold unless Mindbody has said the contract no longer matches (the checkout re-checks either way).
  const available = live ? live.available : true;
  const lessThanOne = offer.visit !== undefined && price < offer.visit;
  // "Two hours" only when the sessions add up to whole hours.
  const hours = (offer.sessions * offer.sessionMinutes) % 60 === 0 ? (offer.sessions * offer.sessionMinutes) / 60 : null;
  return (
    <section id="aescape" className={`club-founding scroll-mt-20 px-5 pb-20 pt-4 text-[#113D33] md:px-6 md:pb-28 ${dark ? "bg-[#113D33]" : "bg-[#F7F4E9]"}`} aria-labelledby="aescape-title">
      <div className="mx-auto max-w-6xl">
        <article className="overflow-hidden rounded-[4px] border border-[#D8CDB0] bg-[#FBF8EE] text-[#113D33] md:grid md:grid-cols-[1fr_1.05fr]">
          <div className="relative order-first aspect-[16/11] md:order-2 md:aspect-auto md:min-h-[560px]">
            <Image
              src={AESCAPE_PHOTO.src}
              alt={AESCAPE_PHOTO.alt}
              fill
              sizes="(min-width: 768px) 600px, 100vw"
              className="object-cover"
              style={{ objectPosition: "64% 50%" }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B2A23]/90 via-[#0B2A23]/10 to-transparent" aria-hidden="true" />
            <p className="absolute left-5 top-5 rounded-full bg-[#F7F4E9] px-3 py-1 text-xs font-semibold text-[#113D33]">Coming to {shortName}</p>
            <p className="absolute inset-x-6 bottom-5 text-[#F7F4E9]">
              <span className="flex items-baseline gap-2">
                <span className="cf-num text-6xl md:text-7xl">{offer.sessions}</span>
                <span className="text-sm">sessions a month, {offer.sessionMinutes} minutes each</span>
              </span>
            </p>
          </div>

          <div className="flex flex-col p-6 md:order-1 md:p-10">
            <p className="sway-eyebrow text-[#4A776D]">Aescape robot massage · {shortName}</p>
            <SwayCurve width={100} strokeWidth={2} className="my-4 block text-[#D8CDB0]" />
            <h2 id="aescape-title" className="cf-title text-[34px] leading-[1.04] md:text-5xl">
              {hours !== null ? `${cap(word(hours))} hour${hours === 1 ? "" : "s"} of robot massage, every month.` : `${cap(word(offer.sessions))} robot massage sessions, every month.`}
            </h2>
            <p className="mt-4 text-[15px] leading-snug text-[#113D33]/90 md:text-base">
              Aescape is the AI-powered massage: two robotic arms that follow a map of your body, at the pressure you choose. Members get {word(offer.sessions)}{" "}
              {offer.sessionMinutes}-minute sessions a month{lessThanOne ? ", for less than the price of one booked on its own." : "."}
            </p>

            {/* What the same two sessions cost one at a time */}
            <dl className="mt-6 space-y-1.5 border-y border-[#113D33]/15 py-4 text-sm">
              {separately !== null && (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[#113D33]/80">
                    {cap(word(offer.sessions))} single {offer.sessionMinutes}-minute sessions, ${offer.visit} each
                  </dt>
                  <dd className="text-[#113D33]/80 line-through decoration-[#113D33]/50">${separately}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3 pt-1">
                <dt className="font-semibold">Aescape membership, founding price</dt>
                <dd className="whitespace-nowrap">
                  <span className="cf-num text-5xl">${price}</span>
                  <span className="text-xs text-[#113D33]/80"> a month</span>
                </dd>
              </div>
            </dl>

            <ul className="mt-5 grid gap-3 text-sm leading-snug sm:grid-cols-3 sm:gap-4">
              {SESSION_FACTS.map((f) => (
                <li key={f.k} className="border-l border-[#D8CDB0] pl-3">
                  <span className="block text-[11px] uppercase tracking-[0.14em] text-[#4A776D]">{f.k}</span>
                  <span className="mt-1 block text-[#113D33]/90">{f.v}</span>
                </li>
              ))}
            </ul>

            <div className="mt-7 flex flex-col gap-3 md:flex-row md:items-center md:gap-5">
              {available ? (
                <Link href={joinHref(base, "founding")} data-track="aescape-section-join" className="sway-button w-full md:w-auto">
                  Start my Aescape membership <span aria-hidden="true"><ArrowMark /></span>
                </Link>
              ) : (
                <button type="button" onClick={onReserve} data-track="aescape-section-reserve" className="sway-button w-full md:w-auto">
                  Reserve this membership <span aria-hidden="true"><ArrowMark direction="down" /></span>
                </button>
              )}
              <Link href="/aescape/" data-track="aescape-section-learn" className="inline-flex min-h-11 items-center justify-center text-sm text-[#113D33] underline underline-offset-4 hover:opacity-80">
                How Aescape works
              </Link>
            </div>

            <p className="mt-5 text-xs leading-relaxed text-[#113D33]/80">
              {live?.available && live.fixedStart && live.startLabel
                ? `Your first month is charged when you join. Your membership starts ${live.startLabel}, and your next charge is ${live.nextChargeLabel}.`
                : "Your first month is charged when you join."}{" "}
              Sessions are for the month they are issued and do not roll over. Three-month minimum. Separate from the massage and facial founding memberships.
            </p>
          </div>
        </article>
      </div>
    </section>
  );
}
