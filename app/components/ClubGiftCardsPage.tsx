"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { SwayCurve } from "./SwayCurve";
import { trackGiftCardIntent } from "../lib/track";
import type { ClubGiftCardsConfig } from "./clubGiftCardsConfig";
import GiftCardsTop, { type GiftTile } from "@/app/components/gift/GiftCardsTop";
import GiftFaq from "@/app/components/gift/GiftFaq";
import { giftFaqs } from "@/lib/giftCards/faq";

/* Shared gift-cards page for the Sway Wellness Club locations (RiNo +
   Central Park). Mirrors the Larimer gift-cards page visually, but the
   copy sticks to what the clubs offer today: Remedy Lounge sessions,
   saunas, and cold plunge. No Larimer review badges here — the clubs
   have their own Google listings. Config lives in clubGiftCardsConfig.ts
   so server pages can import it. */

export default function ClubGiftCardsPage({ club, checkoutUrl, holidayOn = false }: { club: ClubGiftCardsConfig; checkoutUrl?: string; holidayOn?: boolean }) {
  const giftCardUrl = `https://clients.mindbodyonline.com/classic/ws?studioid=${club.studioId}&stype=42`;
  // The site's own gift checkout (page.tsx), or Mindbody's store when GIFT_CHECKOUT_BUTTONS=mindbody
  const buyHref = checkoutUrl ?? giftCardUrl;
  const external = !checkoutUrl;

  const disclaimer = `*Your Sway® Gift Card cannot be redeemed for cash unless required by law AND THEN ONLY TO THE EXTENT REQUIRED BY LAW. Gift card purchases are non-refundable. Gift cards are valid only at Sway® or Spavia branded spas in the United States. Gift Cards cannot be purchased and redeemed on the same day due to a 24-hour hold on all gift card activations. During this time, we will verify the transaction made with the credit card provided. The gift card will be activated once the transaction is successfully verified. Failure to verify the transaction within this period may result in the cancellation of the gift card purchase. The value of this Gift Card will not be replaced if this card is damaged, lost or stolen. This Gift Card has no dormancy fee and does not expire. Treat this Gift Card like cash. Acceptance of this Gift Card constitutes acceptance of these terms.`;

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://swaywellnessspa.com/" },
          { "@type": "ListItem", position: 2, name: "Locations", item: "https://swaywellnessspa.com/locations/" },
          { "@type": "ListItem", position: 3, name: club.breadcrumbName, item: `https://swaywellnessspa.com/locations/${club.slug}/` },
          { "@type": "ListItem", position: 4, name: "Gift Cards", item: `https://swaywellnessspa.com/locations/${club.slug}/gift-cards/` },
        ],
      },
      {
        "@type": "Product",
        name: `${club.name} Gift Card`,
        description: club.productDescription,
        image: "/assets/OG/og-gift-cards.jpg",
        brand: { "@type": "Brand", name: "Sway Wellness Club" },
      },
    ],
  };

  // What the card buys at this club, in photos of this club (a club that sells massage and facials leads with them)
  const home = `/locations/${club.slug}/`;
  const lounge: Record<ClubGiftCardsConfig["key"], GiftTile[]> = {
    rino: [
      { title: "Saunas", line: "Private infrared cabins and a traditional sauna", img: "/assets/rino2.jpeg", alt: "The wood-lined sauna at Sway RiNo", href: home, w: 1093, h: 1438 },
      { title: "Cold plunge", line: "Contrast therapy that resets everything", img: "/assets/rino1.jpeg", alt: "The cold plunge pool at Sway RiNo", href: home, w: 959, h: 1640 },
    ],
    "central-park": [
      { title: "Saunas", line: "Infrared and traditional, your choice", img: "/assets/centralpark2.jpg", alt: "The barrel sauna beside the plunges at Sway Central Park", href: home, w: 1086, h: 1448 },
      { title: "Cold plunge and warm soak", line: "Contrast therapy that resets everything", img: "/assets/centralpark1.jpg", alt: "The cold plunges at Sway Central Park", href: home, w: 1086, h: 1448 },
    ],
  };
  const tiles: GiftTile[] = club.services
    ? [
        { title: "Massage", line: "With a licensed massage therapist", img: "/assets/founding-massage-stone.jpg", alt: "A massage therapist working on a guest's back by lamplight", href: `${home}book/?category=massage`, w: 1066, h: 1600 },
        { title: "Facials", line: "With a licensed esthetician", img: "/assets/facial.jpg", alt: "An esthetician brushing a mask onto a guest's face", href: `${home}book/?category=facial`, w: 1920, h: 1477 },
        ...lounge[club.key],
      ]
    : lounge[club.key];

  return (
    <div className="min-h-screen font-vance bg-[#F7F4E9] text-[#113D33]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />

      {/* The offer, real card designs, the facts and what the card buys (shared with the Larimer page) */}
      <GiftCardsTop
        where={club.key}
        slug={club.slug}
        spaName={club.name}
        cityState={club.cityState}
        title="Give the Gift of Recovery"
        blurb={club.heroBlurb}
        srOnly={
          <>
            {club.name} gift cards: available in any dollar amount with instant
            digital delivery via email. Redeemable for {club.services ? "massages, facials, " : ""}Remedy Lounge recovery
            sessions and memberships at {club.name}. Gift cards never expire and
            have no dormancy fees. Valid at any Sway or Spavia branded spa in the
            United States. Purchase online at swaywellnessspa.com.
          </>
        }
        buyHref={buyHref}
        external={external}
        holidayOn={holidayOn}
        tiles={tiles}
      />

      {/* QUESTIONS (lib/giftCards/faq.ts): the checkout's own rules, in plain words */}
      {!external && <GiftFaq where={club.key} className="pb-16" items={giftFaqs({ slug: club.slug, spaName: club.name, holidayOn })} />}

      {/* IMAGE BAND */}
      <section className="relative h-[45vh] min-h-[320px]">
        <Image
          src="/assets/membership_background_logo.jpg"
          alt="Sway Wellness Club"
          fill
          className="object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="relative h-full flex flex-col items-center justify-center text-center px-6">
          <motion.h2
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="text-2xl md:text-4xl font-bold mb-3 text-white"
          >
            The Perfect Gift
          </motion.h2>
          <SwayCurve
            width={150}
            strokeWidth={2.2}
            animate
            className="text-white/85 mx-auto block mb-5"
          />
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: 0.15 }}
            className="max-w-2xl text-base md:text-lg text-gray-200 mb-6"
          >
            Whether it&apos;s a birthday, anniversary, or just because. Give them
            something they&apos;ll actually use.
          </motion.p>
          <motion.a
            href={buyHref}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            onClick={() => trackGiftCardIntent(`${club.key}_gc_bottom_cta`)}
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: 0.3 }}
            className="group relative px-8 py-4 bg-[#D7E5DD] text-[#113D33] font-bold rounded-full uppercase hover:bg-white transition"
          >
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 sway-cta-flourish pointer-events-none">
              <SwayCurve width={40} strokeWidth={1.4} className="text-[#113D33]" />
            </span>
            Buy a Gift Card {external && <span className="sr-only">(opens in new tab)</span>}
          </motion.a>
        </div>
      </section>

      {/* BOTTOM CTA */}
      <section className="py-16 px-6 text-center">
        <p className="text-[#113D33]/70 mb-6">
          Questions? Email us at{" "}
          <a href={`mailto:${club.email}`} className="underline text-[#113D33] font-semibold">
            {club.email}
          </a>
        </p>
        <div className="flex flex-wrap justify-center gap-4 mb-10">
          <Link
            href={`/locations/${club.slug}`}
            className="text-sm underline underline-offset-4 text-[#113D33]/70 hover:text-[#113D33] transition"
          >
            View Location
          </Link>
          <Link
            href={`/locations/${club.slug}/book`}
            className="text-sm underline underline-offset-4 text-[#113D33]/70 hover:text-[#113D33] transition"
          >
            Book Now
          </Link>
          <Link
            href={`/locations/${club.slug}/membership`}
            className="text-sm underline underline-offset-4 text-[#113D33]/70 hover:text-[#113D33] transition"
          >
            View Membership
          </Link>
        </div>

        <p className="text-[9px] text-[#113D33]/75 leading-relaxed max-w-xl mx-auto">
          {disclaimer}
        </p>
      </section>
    </div>
  );
}
