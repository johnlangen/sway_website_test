"use client";

/**
 * The Maven Hotel guest page: a pointer page. Three experiences, each with its own Book button
 * that opens Sway's existing booking flow with the service preselected (Emily + John, 12/15/2026).
 * The page's own embedded Aescape booking flow was removed the same day.
 *
 * What it says and costs lives in ./content.ts (shared with layout.tsx's metadata and JSON-LD).
 * Bookings that start here carry the partner tag "maven" (lib/partner.ts): it is added to the
 * ledger row and the dataLayer completion event, and to the appointment's notes for the desk.
 */

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import ArrowMark from "@/app/components/ArrowMark";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import { trackStep } from "@/lib/ops/client";
import { clearPartnerCode, matchPartnerCode, readPartner, savePartner } from "@/lib/partner";
import { MAVEN_FACTS, MAVEN_FAQS, MAVEN_HEADLINE, MAVEN_INTRO, MAVEN_OFFERS, PARTNER, type MavenOffer, type MavenOption } from "./content";

/* ------------------------------------------------------------------------------------------
   THE ONE SWITCH: the "Maven Hotel guest code" field.
   true  = guests can enter the code (MavenHotelGuest). It never changes a price: it adds a note
           to the appointment so the front desk verifies the guest's Maven Hotel confirmation.
   false = the field is gone and guests simply book at the regular price. Nothing else changes.
------------------------------------------------------------------------------------------ */
const SHOW_GUEST_CODE_FIELD = true;

const money = (n: number) => `$${n}`;

/** The booking link for one option, with the partner tag (and a valid code) on it. */
function bookHref(option: MavenOption, code: string | null) {
  const join = option.href.includes("?") ? "&" : "?";
  return `${option.href}${join}partner=${PARTNER}${code ? `&code=${encodeURIComponent(code)}` : ""}`;
}

function BookButton({ option, code, title }: { option: MavenOption; code: string | null; title: string }) {
  return (
    <Link
      href={bookHref(option, code)}
      data-track={option.track}
      onClick={() => {
        // Tag this tab's session so the tag survives the flow's steps and a refresh.
        savePartner(PARTNER, code);
        trackStep("maven", `click-${option.key}`);
        window.dataLayer?.push({ event: "partner_offer_click", partner: PARTNER, partner_offer: option.key });
      }}
      className="sway-button w-full whitespace-nowrap !gap-3"
    >
      {option.button}
      <span className="sr-only">
        {option.name ? `, ${title} ${option.name}` : ""}, {option.minutes} minutes, {money(option.price)}
      </span>
      <span aria-hidden="true"><ArrowMark /></span>
    </Link>
  );
}

function OfferCard({ offer, code, priority }: { offer: MavenOffer; code: string | null; priority: boolean }) {
  const single = offer.options.length === 1 ? offer.options[0] : null;
  return (
    <article id={offer.key} data-offer={offer.key} className="flex scroll-mt-24 flex-col">
      <div className="relative aspect-[16/9] overflow-hidden rounded-[2px] bg-[#D8DFC9] md:aspect-[4/3]">
        <Image
          src={offer.image}
          alt={offer.alt}
          fill
          priority={priority}
          sizes="(min-width: 768px) 380px, 100vw"
          className="object-cover"
          style={{ objectPosition: offer.imagePosition }}
        />
      </div>
      <p className="sway-eyebrow mt-4 text-[#2F5D50]">{offer.eyebrow}</p>
      <h2 className="mt-1 text-[30px] leading-[1.1] md:text-[34px]">{offer.title}</h2>
      {offer.lines.map((line) => (
        <p key={line} className="mt-2 text-[15px] leading-normal text-[#113D33]/85 md:text-base">
          {line}
        </p>
      ))}

      <div className="mt-auto pt-4">
        {single ? (
          <>
            <dl className="flex items-baseline justify-between gap-4 border-t border-[#113D33]/20 pt-3">
              <div>
                <dt className="sr-only">Length</dt>
                <dd className="text-[15px]">{single.minutes} minutes</dd>
              </div>
              <div>
                <dt className="sr-only">Price</dt>
                <dd className="maven-price text-[26px] leading-none">{money(single.price)}</dd>
              </div>
            </dl>
            <div className="mt-3">
              <BookButton option={single} code={code} title={offer.title} />
            </div>
          </>
        ) : (
          <ul className="border-t border-[#113D33]/20">
            {offer.options.map((option) => (
              <li key={option.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,176px)] items-center gap-3 border-b border-[#113D33]/20 py-3 last:border-b-0 last:pb-0">
                <div>
                  <p className="maven-price text-[26px] leading-none">{money(option.price)}</p>
                  <p className="mt-1.5 text-[15px] leading-tight">
                    <span className="whitespace-nowrap">{option.minutes} min</span> <span className="whitespace-nowrap text-[#113D33]/70">· {option.name}</span>
                  </p>
                </div>
                <BookButton option={option} code={code} title={offer.title} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}

/** Optional guest code. Never a barrier: every Book button works without it. */
function GuestCode({ code, onCode }: { code: string | null; onCode: (code: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);

  const apply = () => {
    const match = matchPartnerCode(PARTNER, typed);
    if (match) {
      setWrong(false);
      onCode(match);
      savePartner(PARTNER, match);
      trackStep("maven", "code-ok");
    } else {
      setWrong(true);
      onCode(null);
      clearPartnerCode(PARTNER);
      trackStep("maven", "code-wrong");
    }
  };

  if (code) {
    return (
      <p role="status" className="mt-4 max-w-md border-l-2 border-[#2F5D50] pl-3 text-sm !leading-snug text-[#113D33]">
        Guest code added. We&apos;ll note it on your booking, and our front desk will check your Maven Hotel confirmation when you arrive.{" "}
        <button
          type="button"
          data-track="maven-code-remove"
          onClick={() => {
            onCode(null);
            clearPartnerCode(PARTNER);
            setTyped("");
          }}
          className="-my-3 inline-flex min-h-11 items-center underline underline-offset-4"
        >
          Remove
        </button>
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        data-track="maven-code-open"
        aria-expanded="false"
        onClick={() => {
          setOpen(true);
          trackStep("maven", "code-open");
        }}
        className="mt-2 inline-flex min-h-11 items-center text-sm text-[#113D33]/85 underline underline-offset-4"
      >
        Have a Maven Hotel guest code?
      </button>
    );
  }

  return (
    <form
      className="mt-4 max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      <label htmlFor="maven-guest-code" className="block text-sm text-[#113D33]/85">
        Maven Hotel guest code <span className="text-[#113D33]/65">(optional)</span>
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="maven-guest-code"
          type="text"
          inputMode="text"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          maxLength={40}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setWrong(false);
          }}
          aria-invalid={wrong}
          aria-describedby={wrong ? "maven-guest-code-msg" : undefined}
          className="h-12 min-w-0 flex-1 rounded-[2px] border border-[#113D33]/40 bg-white px-3 text-base text-[#113D33] outline-none focus:border-[#113D33] focus:ring-2 focus:ring-[#113D33]/25"
        />
        <button
          type="submit"
          data-track="maven-code-apply"
          className="h-12 shrink-0 rounded-[2px] border border-[#113D33] px-5 text-sm text-[#113D33] transition-colors hover:bg-[#113D33]/5"
        >
          Add
        </button>
      </div>
      {wrong && (
        <p id="maven-guest-code-msg" role="alert" className="mt-2 text-sm !leading-snug text-[#113D33]">
          That code doesn&apos;t match. Check the spelling, or book without it: every Book button below works either way.
        </p>
      )}
    </form>
  );
}

export default function MavenHotelPage() {
  const [code, setCode] = useState<string | null>(null);
  const offersRef = useRef<HTMLDivElement>(null);

  // First-party tracking (lib/ops, flow "maven"): the page, then each offer as it is seen.
  useEffect(() => {
    // A code added earlier in this tab (before a refresh, or coming back from the booking flow)
    if (SHOW_GUEST_CODE_FIELD) {
      const saved = readPartner();
      if (saved.partner === PARTNER && saved.partnerCode) setCode(saved.partnerCode);
    }
    trackStep("maven", "page");
    const root = offersRef.current;
    if (!root || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          const key = entry.target.getAttribute("data-offer");
          if (key) trackStep("maven", `shown-${key}`);
        }
      },
      { threshold: 0.35 }
    );
    root.querySelectorAll("[data-offer]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="maven-page w-full bg-[#F7F4E9] text-[#113D33]">
      {/* The Larimer first-visit pop-up is a locals-only offer: not for a hotel guest page. */}
      <HideFloatingWidgets attentiveOnly />
      <style>{`.maven-page .maven-price{font-family:"Vance Light","Vance Regular",sans-serif;font-weight:300;letter-spacing:-0.03em;font-variant-numeric:tabular-nums}`}</style>

      {/* ================================ HERO ================================ */}
      {/* The Maven itself (John 12/15: "i did like the maven picture though in the header before"):
          a short band on a phone so the first offer still starts on the first screen, and the
          right-hand column on desktop, with the jump list as one row underneath. */}
      <section className="sway-page-hero bg-[#E9EDDF] pb-5 pt-[72px] md:pb-12 md:pt-32">
        <div className="mx-auto grid max-w-6xl gap-x-16 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:items-center md:px-6">
          <div className="relative h-[clamp(160px,27svh,260px)] overflow-hidden md:order-2 md:aspect-[3/2] md:h-auto md:rounded-[2px]">
            <Image
              src="/assets/maven-hotel.jpg"
              alt="The Maven Hotel at Dairy Block, Denver"
              fill
              priority
              sizes="(min-width: 1152px) 440px, (min-width: 768px) 38vw, 100vw"
              className="object-cover object-[50%_42%]"
            />
          </div>
          <div className="px-6 pt-4 md:order-1 md:px-0 md:pt-0">
            <p className="sway-eyebrow text-[#2F5D50]">The Maven Hotel × Sway Larimer</p>
            <h1 className="mt-2 !text-[34px] !leading-[1.08] md:mt-4 md:!text-[60px] md:!leading-[1.04]">{MAVEN_HEADLINE}</h1>
            <p className="mt-3 max-w-xl text-[15px] !leading-normal text-[#113D33]/85 md:mt-5 md:text-lg md:!leading-relaxed">{MAVEN_INTRO}</p>
            {SHOW_GUEST_CODE_FIELD && <GuestCode code={code} onCode={setCode} />}
          </div>

          {/* The three, as a menu (desktop: the cards are the next thing on a phone) */}
          <nav aria-label="On this page" className="hidden md:order-3 md:col-span-2 md:mt-10 md:block">
            <ul className="grid grid-cols-3 gap-x-10 border-y border-[#113D33]/25">
              {MAVEN_OFFERS.map((offer) => (
                <li key={offer.key}>
                  <a href={`#${offer.key}`} data-track={`maven-jump-${offer.key}`} className="group flex min-h-14 items-center justify-between gap-4 py-3">
                    <span>
                      <span className="block text-lg">{offer.title}</span>
                      <span className="block text-sm text-[#113D33]/80">{offer.options.map((o) => `${o.minutes} min ${money(o.price)}`).join(" · ")}</span>
                    </span>
                    <span aria-hidden="true" className="transition-transform duration-300 group-hover:translate-y-0.5"><ArrowMark direction="down" /></span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>

      {/* ============================== THE THREE ============================== */}
      <section aria-label="Experiences for Maven Hotel guests" className="pb-12 pt-6 md:pb-24 md:pt-16">
        <div ref={offersRef} className="mx-auto grid max-w-6xl gap-x-10 gap-y-12 px-6 md:grid-cols-3">
          {MAVEN_OFFERS.map((offer, i) => (
            <OfferCard key={offer.key} offer={offer} code={code} priority={i === 0} />
          ))}
        </div>
        <div className="mx-auto mt-10 max-w-6xl px-6 md:mt-16">
          <p className="border-t border-[#113D33]/20 pt-4 text-[15px] md:text-base">
            Looking for something else?{" "}
            <Link href="/locations/denver-larimer/" data-track="maven-see-all" className="inline-flex min-h-11 items-center underline underline-offset-4">
              See everything at Sway Larimer
            </Link>
          </p>
        </div>
      </section>

      {/* ============================ GOOD TO KNOW ============================ */}
      <section className="bg-[#113D33] py-12 text-white md:py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-[30px] leading-[1.1] md:text-5xl">Good to know</h2>
          <div className="mt-6 grid gap-x-10 gap-y-6 md:mt-10 md:grid-cols-3">
            <div className="border-t border-white/25 pt-4">
              <h3 className="sway-eyebrow text-[#D7E5DD]">Getting here</h3>
              <p className="mt-2 text-[15px] leading-normal text-white/90 md:text-base">
                {MAVEN_FACTS.distance} from The Maven Hotel: {MAVEN_FACTS.walk} or {MAVEN_FACTS.drive}.
              </p>
              <a
                href={MAVEN_FACTS.mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-track="maven-directions"
                className="mt-1 inline-flex min-h-11 items-center text-[15px] underline underline-offset-4 md:text-base"
              >
                {MAVEN_FACTS.street}, {MAVEN_FACTS.cityLine} <span className="sr-only">(opens in new tab)</span>
              </a>
            </div>
            <div className="border-t border-white/25 pt-4">
              <h3 className="sway-eyebrow text-[#D7E5DD]">Before you come</h3>
              <p className="mt-2 text-[15px] leading-normal text-white/90 md:text-base">
                Please arrive 15 minutes early. For the Brady Protocol, compression apparel is provided at check-in. For the Remedy Room, bring a swimsuit or athletic wear.
              </p>
            </div>
            <div className="border-t border-white/25 pt-4">
              <h3 className="sway-eyebrow text-[#D7E5DD]">Booking</h3>
              <p className="mt-2 text-[15px] leading-normal text-white/90 md:text-base">
                Each Book button opens our online booking with that service selected. Prefer to call?
              </p>
              <a href={MAVEN_FACTS.phoneHref} data-track="maven-call" className="mt-1 inline-flex min-h-11 items-center text-[15px] underline underline-offset-4 md:text-base">
                {MAVEN_FACTS.phone}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ================================ FAQ ================================ */}
      <section className="bg-[#EBE4D1] py-12 md:py-24">
        <div className="mx-auto grid max-w-6xl gap-5 px-6 md:gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <h2 className="text-[30px] leading-[1.1] md:text-5xl">Questions</h2>
          <div>
            {MAVEN_FAQS.map((item) => (
              <details key={item.q} className="group border-t border-[#113D33]/25 py-1 last:border-b">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 text-base md:min-h-14 md:py-3 md:text-lg [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span aria-hidden="true" className="text-2xl leading-none transition-transform duration-300 group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-2xl pb-4 text-[15px] leading-normal text-[#113D33]/85 md:pb-5 md:text-base md:leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
