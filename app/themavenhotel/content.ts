/**
 * The Maven Hotel guest page: what it offers and what it says, in one place, so the page
 * (page.tsx) and its metadata + JSON-LD (layout.tsx) can never disagree.
 *
 * Prices and lengths are the booking flows' own (checked against Mindbody's pricing options
 * 12/15/2026): Brady Protocol 2951 = 30 min $69, Premier Salt Stone 2822 = 50 min $169,
 * Ultimate Salt Stone 2832 = 70 min $199, Remedy Room 96 = 40 min $49. If a price changes in the
 * booking flow, change it here in the same commit.
 *
 * Copy is reused from the live site. Brady Protocol is APPROVED COPY ONLY (see
 * app/aescape/brady-protocol/page.tsx): do not reword it.
 */

export const PARTNER = "maven" as const;

export const MAVEN_FACTS = {
  distance: "0.6 miles",
  walk: "about a 10-minute walk",
  drive: "a 5-minute drive",
  street: "1428 Larimer St.",
  cityLine: "Denver, CO 80202",
  phone: "(303) 476-6150",
  phoneHref: "tel:+13034766150",
  mapUrl: "https://www.google.com/maps?q=1428+Larimer+St,+Denver,+CO+80202",
};

export type MavenOption = {
  /** data-track label of this Book button, and the offer key in first-party tracking */
  track: string;
  key: string;
  /** e.g. "Premier" (only shown when an offer has more than one option) */
  name?: string;
  minutes: number;
  price: number;
  /** Deep link into the existing booking flow, service preselected. `partner` (and a valid code) is added on the page. */
  href: string;
  button: string;
  /** Mindbody session type the link preselects */
  sessionTypeId: number;
  /** schema.org Offer name */
  schemaName: string;
};

export type MavenOffer = {
  key: "brady" | "saltstone" | "remedy";
  eyebrow: string;
  title: string;
  lines: string[];
  image: string;
  alt: string;
  /** Where the photo's subject sits, so the crop keeps it */
  imagePosition: string;
  options: MavenOption[];
  schemaDescription: string;
};

/**
 * ON HOLD (12/17/2026): The Maven asked to pause the Brady Protocol for a few weeks and focus on
 * Salt Stone Massage and the Remedy Room for winter. It is kept here, off the page. To bring it
 * back, put MAVEN_BRADY_OFFER first in MAVEN_OFFERS, and restore the Brady lines in MAVEN_FAQS,
 * page.tsx's "Before you come", layout.tsx's descriptions, and the Maven blog post.
 */
export const MAVEN_BRADY_OFFER: MavenOffer = {
    key: "brady",
    eyebrow: "Aescape x Tom Brady",
    title: "The Brady Protocol",
    // Approved wording, as on /aescape/brady-protocol/
    lines: [
      "For 23 seasons, Tom Brady made recovery part of the work, every day. Now that routine is yours.",
      "A new 30-minute session co-developed by Tom Brady and Aescape. Now available at Sway Larimer.",
    ],
    image: "/assets/brady-protocol-hero.jpg",
    alt: "Tom Brady seated on the Aescape table",
    imagePosition: "50% 30%",
    options: [
      {
        track: "maven-book-brady",
        key: "brady",
        minutes: 30,
        price: 69,
        href: "/locations/denver-larimer/book-aescape/?session=brady",
        button: "Book the Brady Protocol",
        sessionTypeId: 2951,
        schemaName: "The Brady Protocol, 30 minutes",
      },
    ],
    schemaDescription:
      "A new 30-minute session co-developed by Tom Brady and Aescape. Now available at Sway Larimer.",
};

export const MAVEN_OFFERS: MavenOffer[] = [
  {
    key: "saltstone",
    eyebrow: "With a licensed massage therapist",
    title: "Salt Stone Massage",
    // From the booking flow's and /massages' descriptions
    lines: ["Warm Himalayan salt stones melt tension and promote deep relaxation. Choose 50 or 70 minutes."],
    image: "/assets/founding-massage-stone.jpg",
    alt: "A massage therapist working with a warm salt stone",
    imagePosition: "50% 50%",
    options: [
      {
        track: "maven-book-saltstone-premier",
        key: "saltstone-premier",
        name: "Premier",
        minutes: 50,
        price: 169,
        href: "/locations/denver-larimer/book/?treatment=2822",
        button: "Book 50 min",
        sessionTypeId: 2822,
        schemaName: "Premier Salt Stone Massage, 50 minutes",
      },
      {
        track: "maven-book-saltstone-ultimate",
        key: "saltstone-ultimate",
        name: "Ultimate",
        minutes: 70,
        price: 199,
        href: "/locations/denver-larimer/book/?treatment=2832",
        button: "Book 70 min",
        sessionTypeId: 2832,
        schemaName: "Ultimate Salt Stone Massage, 70 minutes",
      },
    ],
    schemaDescription: "Warm Himalayan salt stones melt tension and promote deep relaxation. 50 or 70 minutes.",
  },
  {
    key: "remedy",
    eyebrow: "Sauna + cold plunge recovery",
    title: "Remedy Room",
    // From the Larimer page: "a guided 40-minute recovery circuit combining sauna, cold plunge, compression therapy, and LED light therapy"
    lines: ["A guided 40-minute recovery circuit: sauna, cold plunge, compression therapy, and LED light therapy."],
    image: "/assets/remedy-room.jpg",
    alt: "A guest in a robe under LED light therapy in the Remedy Room",
    imagePosition: "50% 40%",
    options: [
      {
        track: "maven-book-remedy",
        key: "remedy",
        minutes: 40,
        price: 49,
        href: "/locations/denver-larimer/book-remedy-room/",
        button: "Book the Remedy Room",
        sessionTypeId: 96,
        schemaName: "Remedy Room, 40 minutes",
      },
    ],
    schemaDescription:
      "A guided 40-minute recovery circuit: sauna, cold plunge, compression therapy, and LED light therapy.",
  },
];

export const MAVEN_HEADLINE = "Massage and recovery, a short walk from The Maven.";
export const MAVEN_INTRO =
  "Two experiences for Maven Hotel guests at Sway Wellness Spa on Larimer Square, 0.6 miles from the hotel. Pick one and book online.";

export const MAVEN_FAQS: { q: string; a: string }[] = [
  {
    q: "How far is Sway from The Maven Hotel?",
    a: "Sway Wellness Spa is 0.6 miles from The Maven Hotel at Dairy Block: about a 10-minute walk or a 5-minute drive. We're at 1428 Larimer St., Denver, CO 80202, on Larimer Square.",
  },
  {
    q: "How do I book?",
    a: "Tap Book on the experience you want. It opens Sway's online booking with that service already selected. Pick a time, add your details, and you'll get a confirmation email. You can also call (303) 476-6150.",
  },
  {
    q: "What do these cost?",
    a: "Salt Stone Massage is $169 for 50 minutes (Premier) or $199 for 70 minutes (Ultimate). The Remedy Room is 40 minutes for $49.",
  },
  {
    q: "What should I wear, and when should I arrive?",
    a: "Please arrive 15 minutes early. The Remedy Room is a shared space, so bring a swimsuit or athletic wear.",
  },
  {
    q: "Do I need to be a Maven Hotel guest to book?",
    a: "No. Sway is open to everyone. This page just makes it easy for Maven Hotel guests to find us and book.",
  },
];
