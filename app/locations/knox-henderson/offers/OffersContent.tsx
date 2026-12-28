"use client";

import { motion } from "framer-motion";
import { LAUNCH_SITES } from "@/lib/launchSites";

// Founding memberships on sale (lib/launchSites.ts, since 12/28/2026): they are this spa's offer
// until it opens, as at Union Market.
const FOUNDING = LAUNCH_SITES["knox-henderson"].founding;
const ON_SALE = FOUNDING.salesOpen;

export default function OffersContent() {
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://swaywellnessspa.com/" },
          { "@type": "ListItem", position: 2, name: "Locations", item: "https://swaywellnessspa.com/locations/" },
          { "@type": "ListItem", position: 3, name: "Dallas", item: "https://swaywellnessspa.com/locations/knox-henderson/" },
          { "@type": "ListItem", position: 4, name: "Offers", item: "https://swaywellnessspa.com/locations/knox-henderson/offers/" },
        ],
      },
      {
        "@type": "OfferCatalog",
        name: ON_SALE ? "Dallas Spa Offers - Founding Memberships" : "Dallas Spa Offers - Coming Soon",
        url: "https://swaywellnessspa.com/locations/knox-henderson/offers/",
        description: ON_SALE
          ? `Founding memberships at Sway Knox/Henderson are open now for the first ${FOUNDING.cap} members, from $${FOUNDING.tiers.essential.price} a month. Launch specials will be shared here prior to opening.`
          : "Founding Member offers and launch specials will be shared here prior to opening.",
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "When will Sway Knox/Henderson open?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Sway Knox/Henderson is preparing to open soon. Founding Member offers and launch specials will be announced prior to the grand opening.",
            },
          },
          {
            "@type": "Question",
            name: "Will there be Founding Member offers in Dallas?",
            acceptedAnswer: {
              "@type": "Answer",
              text: ON_SALE
                ? `Yes. Founding memberships are open now for the first ${FOUNDING.cap} members, from $${FOUNDING.tiers.essential.price} a month, at swaywellnessspa.com/locations/knox-henderson/founding-membership. Opening offers will be shared on this page.`
                : "Yes! Our Dallas location will feature exclusive Founding Member perks and opening offers. Details will be shared on this page.",
            },
          },
          {
            "@type": "Question",
            name: "How can I stay updated about Sway Knox/Henderson offers?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Check back here regularly and follow Sway Wellness Spa on social media for updates about Dallas offers and opening events.",
            },
          },
        ],
      },
    ],
  };

  return (
    <div className="sway-page-hero bg-[#F8F5F3] min-h-screen flex flex-col items-center px-4 pt-32 md:pt-40 pb-20 text-black">
      {/* JSON-LD */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />

      {/* Page Title */}
      <motion.h1
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="text-3xl md:text-5xl font-vance font-bold text-center mb-8"
      >
        {ON_SALE ? "FOUNDING MEMBERSHIPS · NOW OPEN" : "OFFERS · COMING SOON"}
      </motion.h1>

      {/* Coming Soon Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, delay: 0.15 }}
        className="bg-white rounded-2xl shadow-md p-8 md:p-12 max-w-xl w-full text-center"
      >
        <h2 className="text-lg md:text-xl font-vance font-bold mb-3 text-[#113D33]">
          {ON_SALE ? "Become a Founding Member" : "Founding Member Offers Coming Soon"}
        </h2>
        {ON_SALE ? (
          <p className="text-sm md:text-base font-vance text-gray-800 mb-6">
            Our <strong>Dallas, TX</strong> location is preparing to open.{" "}
            <strong>Founding memberships are open now</strong> for the first {FOUNDING.cap} members,
            from ${FOUNDING.tiers.essential.price} a month. Launch specials will be shared here as we
            get closer to welcoming our first guests.
          </p>
        ) : (
          <p className="text-sm md:text-base font-vance text-gray-800 mb-6">
            Our <strong>Dallas, TX</strong> location is preparing to open. Exclusive{" "}
            <strong>Founding Member perks</strong> and launch specials will be shared
            here as we get closer to welcoming our first guests.
          </p>
        )}

        {ON_SALE && (
          <a
            href="/locations/knox-henderson/founding-membership/"
            data-track="kh-offers-founding"
            className="inline-block bg-[#113D33] hover:opacity-90 text-white text-sm md:text-base px-6 py-3 rounded-full font-vance font-semibold transition mr-0 mb-3 md:mb-0 md:mr-3"
          >
            See Founding Memberships
          </a>
        )}

        <a
          href="/treatments"
          className="inline-block bg-[#4A776D] hover:bg-[#3a5f56] text-white text-sm md:text-base px-6 py-3 rounded-full font-vance font-semibold transition"
        >
          Explore Treatments
        </a>
      </motion.div>
    </div>
  );
}
