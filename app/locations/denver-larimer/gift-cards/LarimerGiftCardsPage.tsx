"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import GoogleReviews, { ReviewBadge } from "../../../components/GoogleReviews";
import AwardLine from "@/app/components/AwardLine";
import { SwayCurve } from "../../../components/SwayCurve";
import { trackGiftCardIntent } from "../../../lib/track";
import GiftCardsTop, { type GiftTile } from "@/app/components/gift/GiftCardsTop";
import GiftFaq from "@/app/components/gift/GiftFaq";
import { giftFaqs } from "@/lib/giftCards/faq";

export default function LarimerGiftCardsPage({ checkoutUrl, holidayOn = false }: { checkoutUrl?: string; holidayOn?: boolean }) {
  const giftCardUrl =
    "https://clients.mindbodyonline.com/classic/ws?studioid=5739770&stype=42";
  // The site's own gift checkout (page.tsx), or Mindbody's store when GIFT_CHECKOUT_BUTTONS=mindbody
  const buyHref = checkoutUrl ?? giftCardUrl;
  const external = !checkoutUrl;

  const disclaimer = `*Your Sway\u00AE Gift Card cannot be redeemed for cash unless required by law AND THEN ONLY TO THE EXTENT REQUIRED BY LAW. Gift card purchases are non-refundable. Gift cards are valid only at Sway\u00AE or Spavia branded spas in the United States. Gift Cards cannot be purchased and redeemed on the same day due to a 24-hour hold on all gift card activations. During this time, we will verify the transaction made with the credit card provided. The gift card will be activated once the transaction is successfully verified. Failure to verify the transaction within this period may result in the cancellation of the gift card purchase. The value of this Gift Card will not be replaced if this card is damaged, lost or stolen. This Gift Card has no dormancy fee and does not expire. Treat this Gift Card like cash. Acceptance of this Gift Card constitutes acceptance of these terms.`;

  // Breadcrumb schema
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://swaywellnessspa.com/" },
          { "@type": "ListItem", position: 2, name: "Locations", item: "https://swaywellnessspa.com/locations/" },
          { "@type": "ListItem", position: 3, name: "Denver Larimer", item: "https://swaywellnessspa.com/locations/denver-larimer/" },
          { "@type": "ListItem", position: 4, name: "Gift Cards", item: "https://swaywellnessspa.com/locations/denver-larimer/gift-cards/" },
        ],
      },
      {
        "@type": "Product",
        name: "Sway Larimer Spa Gift Card",
        description: "Give the gift of wellness in Denver's Larimer Square. Redeemable for facials, massages, and Remedy Room experiences.",
        image: "/assets/OG/og-gift-cards.jpg",
        brand: { "@type": "Brand", name: "Sway Wellness Spa" },
      },
    ],
  };

  // What the card buys at Larimer, in photos
  const tiles: GiftTile[] = [
    { title: "Massage", line: "50, 70 or 90 minutes", img: "/assets/founding-massage-stone.jpg", alt: "A massage therapist working on a guest's back by lamplight", href: "/locations/denver-larimer/massage", w: 1066, h: 1600 },
    { title: "Facials", line: "With a licensed esthetician", img: "/assets/facial.jpg", alt: "An esthetician brushing a mask onto a guest's face", href: "/locations/denver-larimer/facials", w: 1920, h: 1477 },
    { title: "Aescape robot massage", line: "15, 30, 45 or 60 minutes", img: "/assets/aescape-treatment.jpg", alt: "The Aescape robot massage table at Sway Larimer", href: "/aescape", w: 638, h: 704 },
    { title: "Sauna", line: "In the Remedy Room", img: "/assets/sauna.jpg", alt: "The inside of a wood-lined sauna", href: "/locations/denver-larimer/sauna", w: 1080, h: 1080 },
    { title: "Cold plunge", line: "The reset after the heat", img: "/assets/cold_plunge.jpg", alt: "Cold plunge water with ice", href: "/locations/denver-larimer/cold-plunge", w: 1920, h: 1920 },
  ];

  return (
    <div className="min-h-screen font-vance bg-[#F7F4E9] text-[#113D33]">
      {/* JSON-LD schema */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />

      {/* The offer, real card designs, the facts and what the card buys (shared with the club pages) */}
      <GiftCardsTop
        where="larimer"
        slug="denver-larimer"
        spaName="Sway Larimer"
        cityState="Denver, CO"
        title="Give the Gift of Wellness"
        blurb="Massage, facials, robot massage, sauna and cold plunge on Larimer Square. They choose what to book."
        badges={
          <>
            <ReviewBadge />
            <span className="hidden opacity-30 sm:block">|</span>
            {/* TZR 2027 #1 in ClassPass's place (John 12/17) */}
            <AwardLine where="gift-larimer" short />
          </>
        }
        srOnly={
          <>
            Sway Wellness Spa Larimer gift cards: available in any dollar amount
            with instant digital delivery via email. Redeemable for all services
            including 13 massage types, 11 facial treatments across 3 tiers, Remedy Room recovery
            circuit (sauna, cold plunge, compression therapy, LED light
            therapy), Aescape AI-powered robot massage, boost add-ons, and retail
            products. Gift cards never expire and have no dormancy fees. Valid at
            any Sway or Spavia branded spa in the United States. Physical gift
            cards available in-spa at 1428 Larimer St. on Larimer Square in
            Denver, CO 80202. Voted #4 Best Day Spa in America by USA Today
            10Best. Call (303) 476-6150 for questions.
          </>
        }
        buyHref={buyHref}
        external={external}
        holidayOn={holidayOn}
        tiles={tiles}
      />

      {/* QUESTIONS (lib/giftCards/faq.ts): the checkout's own rules, in plain words */}
      {!external && <GiftFaq where="larimer" className="pb-16" items={giftFaqs({ slug: "denver-larimer", spaName: "Sway Larimer", holidayOn })} />}

      {/* REVIEWS */}
      <section className="bg-[#EBE4D1] px-6 py-16 md:py-20 text-[#113D33]">
        <GoogleReviews />
      </section>

      {/* IMAGE BAND */}
      <section className="relative h-[45vh] min-h-[320px]">
        <Image
          src="/assets/membership_background_logo.jpg"
          alt="Sway Wellness Spa"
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
            onClick={() => trackGiftCardIntent("larimer_gc_bottom_cta")}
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
          Questions? Call us at{" "}
          <a href="tel:13034766150" className="underline text-[#113D33] font-semibold">
            (303) 476-6150
          </a>
        </p>
        <div className="flex flex-wrap justify-center gap-4 mb-10">
          <Link
            href="/locations/denver-larimer"
            className="text-sm underline underline-offset-4 text-[#113D33]/70 hover:text-[#113D33] transition"
          >
            View Location
          </Link>
          <Link
            href="/locations/denver-larimer/book"
            className="text-sm underline underline-offset-4 text-[#113D33]/70 hover:text-[#113D33] transition"
          >
            Book Now
          </Link>
          <Link
            href="/locations/denver-larimer/offers"
            className="text-sm underline underline-offset-4 text-[#113D33]/70 hover:text-[#113D33] transition"
          >
            View Offers
          </Link>
        </div>

        <p className="text-[9px] text-[#113D33]/75 leading-relaxed max-w-xl mx-auto">
          {disclaimer}
        </p>
      </section>
    </div>
  );
}
