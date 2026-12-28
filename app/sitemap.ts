import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://swaywellnessspa.com";

  /* ------------------------------------------------------------------
     Core pages
     ------------------------------------------------------------------ */
  const corePages = [
    { url: `${base}/`, changeFrequency: "weekly" as const, priority: 1.0 },
    { url: `${base}/locations/`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/membership/`, lastModified: new Date("2026-11-23"), changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/offers/`, changeFrequency: "weekly" as const, priority: 0.8 },
    { url: `${base}/gift-cards/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/holiday-gift-cards/`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/press/`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/own/`, changeFrequency: "monthly" as const, priority: 0.5 },
    { url: `${base}/date-night/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/couples-spa/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/group-events/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/careers/`, changeFrequency: "monthly" as const, priority: 0.4 },
    { url: `${base}/terms-and-conditions/`, changeFrequency: "yearly" as const, priority: 0.3 },
    { url: `${base}/accessibility/`, changeFrequency: "yearly" as const, priority: 0.3 },
    { url: `${base}/themavenhotel/`, lastModified: new Date("2026-12-17"), changeFrequency: "monthly" as const, priority: 0.6 },
  ];

  /* ------------------------------------------------------------------
     Service / treatment pages
     ------------------------------------------------------------------ */
  const servicePages = [
    { url: `${base}/treatments/`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/massages/`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/facials/`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/aescape/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/aescape/brady-protocol/`, lastModified: new Date("2026-10-15"), changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/remedy-tech/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/sauna/`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/cold-plunge/`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/infrared-sauna/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/led-light-therapy/`, changeFrequency: "monthly" as const, priority: 0.5 },
    { url: `${base}/compression-therapy/`, changeFrequency: "monthly" as const, priority: 0.5 },
  ];

  /* ------------------------------------------------------------------
     The Sway Way + FAQ
     ------------------------------------------------------------------ */
  const infoPages = [
    { url: `${base}/swayway/`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/faq/`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/faq/larimer/`, changeFrequency: "monthly" as const, priority: 0.6 },
  ];

  /* ------------------------------------------------------------------
     Denver Larimer location
     ------------------------------------------------------------------ */
  const larimerPages = [
    { url: `${base}/locations/denver-larimer/`, changeFrequency: "weekly" as const, priority: 0.9 },
    { url: `${base}/locations/denver-larimer/book/`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/locations/denver-larimer/book-aescape/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-larimer/book-remedy-room/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-larimer/membership/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-larimer/offers/`, changeFrequency: "weekly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-larimer/events/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-larimer/gift-cards/`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/locations/denver-larimer/massage/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-larimer/facials/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-larimer/sauna/`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/locations/denver-larimer/cold-plunge/`, changeFrequency: "monthly" as const, priority: 0.6 },
  ];

  /* ------------------------------------------------------------------
     Denver RiNo location (open — Sway Remedy Lounge)
     ------------------------------------------------------------------ */
  const rinoPages = [
    { url: `${base}/locations/denver-rino/`, lastModified: new Date("2026-11-18"), changeFrequency: "weekly" as const, priority: 0.9 },
    { url: `${base}/locations/denver-rino/book/`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/locations/denver-rino/membership/`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/locations/denver-rino/founding-membership/`, changeFrequency: "weekly" as const, priority: 0.8 },
    { url: `${base}/locations/denver-rino/events/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-rino/offers/`, changeFrequency: "weekly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-rino/gift-cards/`, changeFrequency: "monthly" as const, priority: 0.6 },
  ];

  /* ------------------------------------------------------------------
     Denver Central Park location (open — Sway Remedy Lounge)
     ------------------------------------------------------------------ */
  const centralParkPages = [
    { url: `${base}/locations/denver-central-park/`, lastModified: new Date("2026-12-10"), changeFrequency: "weekly" as const, priority: 0.9 },
    { url: `${base}/locations/denver-central-park/book/`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/locations/denver-central-park/membership/`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${base}/locations/denver-central-park/founding-membership/`, changeFrequency: "weekly" as const, priority: 0.8 },
    { url: `${base}/locations/denver-central-park/events/`, changeFrequency: "monthly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-central-park/offers/`, changeFrequency: "weekly" as const, priority: 0.7 },
    { url: `${base}/locations/denver-central-park/gift-cards/`, changeFrequency: "monthly" as const, priority: 0.6 },
  ];

  /* ------------------------------------------------------------------
     Union Market location
     ------------------------------------------------------------------ */
  const georgetownPages = [
    { url: `${base}/locations/union-market/`, lastModified: new Date("2026-11-23"), changeFrequency: "weekly" as const, priority: 0.7 },
    { url: `${base}/locations/union-market/membership/`, lastModified: new Date("2026-11-23"), changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/locations/union-market/founding-membership/`, lastModified: new Date("2026-11-23"), changeFrequency: "weekly" as const, priority: 0.8 },
    { url: `${base}/locations/union-market/gift-cards/`, lastModified: new Date("2026-12-07"), changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/locations/union-market/enter-to-win/`, changeFrequency: "weekly" as const, priority: 0.8 },
    { url: `${base}/locations/union-market/win-a-massage-or-facial/`, changeFrequency: "weekly" as const, priority: 0.7 },
  ];

  /* ------------------------------------------------------------------
     Dallas location
     ------------------------------------------------------------------ */
  const dallasPages = [
    { url: `${base}/locations/knox-henderson/`, lastModified: new Date("2026-12-28"), changeFrequency: "weekly" as const, priority: 0.7 },
    { url: `${base}/locations/knox-henderson/membership/`, lastModified: new Date("2026-12-28"), changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${base}/locations/knox-henderson/founding-membership/`, lastModified: new Date("2026-12-28"), changeFrequency: "weekly" as const, priority: 0.8 },
    { url: `${base}/locations/knox-henderson/enter-to-win/`, changeFrequency: "weekly" as const, priority: 0.8 },
  ];

  /* ------------------------------------------------------------------
     Blog posts
     ------------------------------------------------------------------ */
  const blogSlugs = [
    "voted-best-day-spa-in-the-us",
    "how-sway-gift-cards-work",
    "cold-plunge-denver-guide",
    "recovery-denver",
    "sway-membership-tiers",
    "best-date-night-ideas-denver",
    "maven-hotel-denver-spa",
    "salt-stone-vs-hot-stone-massage",
    "things-to-do-in-denver-at-night",
    "best-day-spa-in-america",
    "spring-reset",
    "glow-up-before-you-show-up",
    "himalayan-salt-stone-massage",
    "bachelorette-spa-day",
    "vitamin-c-facial",
    "infrared-pemf-mat",
    "holiday-wellness-guide",
    "allergy-season-skincare",
    "bridal-skincare",
    "post-summer-skin-recovery",
    "summer-prep-guide",
    "sun-protection-post-sun-care",
    "mothers-day-gift-guide",
    "fathers-day-gift-guide",
    "sway-shop-finds",
    "aescape",
    "80-minute-massage",
    "tech-and-wellness",
    "valentines-day-wellness",
    "give-wellness-get-wellness",
    "science-of-relaxation",
  ];

  // Posts touched in the Sept 2026 freshness pass carry lastModified so
  // crawlers see the update; matches each post's JSON-LD dateModified.
  const blogLastModified: Record<string, string> = {
    "how-sway-gift-cards-work": "2026-11-24",
    "valentines-day-wellness": "2026-12-07",
    "cold-plunge-denver-guide": "2026-09-24",
    "infrared-pemf-mat": "2026-09-24",
    "bachelorette-spa-day": "2026-10-01",
    "80-minute-massage": "2026-10-01",
    "best-date-night-ideas-denver": "2026-09-01",
    "sun-protection-post-sun-care": "2026-09-01",
    "recovery-denver": "2026-09-01",
    "maven-hotel-denver-spa": "2026-12-15",
  };

  const blogPages = [
    { url: `${base}/blog/`, changeFrequency: "weekly" as const, priority: 0.7 },
    ...blogSlugs.map((slug) => ({
      url: `${base}/blog/${slug}/`,
      changeFrequency: "monthly" as const,
      priority: 0.5,
      ...(blogLastModified[slug]
        ? { lastModified: blogLastModified[slug] }
        : {}),
    })),
  ];

  return [
    ...corePages,
    ...servicePages,
    ...infoPages,
    ...larimerPages,
    ...rinoPages,
    ...centralParkPages,
    ...georgetownPages,
    ...dallasPages,
    ...blogPages,
  ];
}
