"use client";

import Link from "next/link";
import GiftCardsTop, { type GiftTile } from "@/app/components/gift/GiftCardsTop";
import GiftFaq from "@/app/components/gift/GiftFaq";
import { giftFaqJsonLd, giftFaqs } from "@/lib/giftCards/faq";
import { GIFT_CARD_TERMS } from "@/lib/giftCards/terms";

/**
 * The gift cards page of a Sway that is not open yet and sells gift cards on the site before
 * opening: Union Market (12/7/2026; Emily: "Should for sure make gift card available for Union
 * Market!"). Same top as the Larimer and club pages (GiftCardsTop) and the same questions, plus the
 * one thing a buyer must know first: the spa isn't open, and where the card works until it is
 * (`opening`, from lib/giftCards/sites.ts, passed in by the server page).
 *
 * No holiday bonus here (the free treatment is used at the selling location, Jan to Apr), so no
 * holiday notice, strip or pop-up.
 *
 * Tracked: buy buttons `<slug>-gc-buy-hero` / `-mid` / `-bottom`, tiles `<slug>-gc-tile-<name>`,
 * questions `gift-faq-<slug>-<n>`; the checkout itself is flow `gift` with this location.
 */
export default function LaunchGiftCardsPage({
  slug,
  spaName,
  place,
  cityState,
  opening,
  zone,
  contactEmail,
  buyHref,
  external,
}: {
  slug: string;
  /** "Sway Union Market" */
  spaName: string;
  /** "Union Market" */
  place: string;
  cityState: string;
  opening: string;
  /** "Eastern" */
  zone: string;
  contactEmail: string;
  buyHref: string;
  /** Buttons go to Mindbody's store (GIFT_CHECKOUT_BUTTONS=mindbody), in a new tab */
  external: boolean;
}) {
  const home = `/locations/${slug}/`;
  const faqs = giftFaqs({ slug, spaName, zone, opening });
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://swaywellnessspa.com/" },
          { "@type": "ListItem", position: 2, name: "Locations", item: "https://swaywellnessspa.com/locations/" },
          { "@type": "ListItem", position: 3, name: place, item: `https://swaywellnessspa.com/locations/${slug}/` },
          { "@type": "ListItem", position: 4, name: "Gift Cards", item: `https://swaywellnessspa.com/locations/${slug}/gift-cards/` },
        ],
      },
      {
        "@type": "Product",
        name: `${spaName} Gift Card`,
        description: `A ${spaName} gift card, emailed in minutes, for massage, facials and the Remedy Room. ${opening}`,
        image: "/assets/OG/og-gift-cards.jpg",
        brand: { "@type": "Brand", name: "Sway Wellness Spa" },
      },
    ],
  };

  // What the card buys here once the doors open (the same three photos as the location page)
  const tiles: GiftTile[] = [
    { title: "Massage", line: "With a licensed massage therapist", img: "/assets/founding-massage-lamp.jpg", alt: "A massage therapist working on a guest's back by lamplight", href: home, w: 2200, h: 1466 },
    { title: "Facials", line: "With a licensed esthetician", img: "/assets/facialExperiences.jpg", alt: "Close-up of a guest's skin with a dab of hydrating treatment", href: home, w: 2400, h: 1593 },
    { title: "The Remedy Room", line: "Sauna, cold plunge, LED light and compression", img: "/assets/remedy-room2.jpg", alt: "A wood sauna cabin with a glass door, lit from inside", href: home, w: 1920, h: 1280 },
  ];

  return (
    <div className="min-h-screen bg-[#F7F4E9] font-vance text-[#113D33]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      {!external && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(giftFaqJsonLd(faqs)) }} />}

      <GiftCardsTop
        where={slug}
        slug={slug}
        spaName={spaName}
        cityState={cityState}
        title="Give the Gift of Wellness"
        blurb={`Massage, facials and the Remedy Room at ${spaName}. They choose what to book.`}
        note={opening}
        srOnly={
          <>
            {spaName} gift cards: available in any dollar amount with digital delivery by email. {opening} Gift cards never
            expire and have no dormancy fees. Valid at any Sway or Spavia branded spa in the United States. Purchase online at
            swaywellnessspa.com.
          </>
        }
        buyHref={buyHref}
        external={external}
        holidayOn={false}
        tiles={tiles}
      />

      {/* QUESTIONS (lib/giftCards/faq.ts): the checkout's own rules, in plain words */}
      {!external && <GiftFaq where={slug} className="pb-16" items={faqs} />}

      <section className="px-6 pb-16 text-center">
        <a
          href={buyHref}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          data-track={`${slug}-gc-buy-bottom`}
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#113D33] px-8 text-base font-bold text-white transition hover:bg-[#0c2a23]"
        >
          Purchase a Gift Card<span aria-hidden="true">&nbsp;&rarr;</span>
          {external && <span className="sr-only"> (opens in new tab)</span>}
        </a>
        <p className="mt-8 text-[#113D33]/75">
          Questions? Email us at{" "}
          <a href={`mailto:${contactEmail}`} className="font-semibold text-[#113D33] underline">
            {contactEmail}
          </a>
        </p>
        <div className="mb-10 mt-6 flex flex-wrap justify-center gap-4">
          <Link href={home} className="text-sm text-[#113D33]/75 underline underline-offset-4 transition hover:text-[#113D33]">
            About {spaName}
          </Link>
          <Link href={`${home}founding-membership/`} className="text-sm text-[#113D33]/75 underline underline-offset-4 transition hover:text-[#113D33]">
            Founding Membership
          </Link>
        </div>
        <p className="mx-auto max-w-xl text-[9px] leading-relaxed text-[#113D33]/75">*{GIFT_CARD_TERMS}</p>
      </section>
    </div>
  );
}
