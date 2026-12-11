// Aescape robot massage at Sway Larimer: the facts the /aescape page and its FAQ structured data
// share (John 12/11/2026: build out the page the way the Spavia site built Fishers', "obviously
// modified language because we are open"). Prices match the booking flow
// (app/locations/denver-larimer/book-aescape/page.tsx AESCAPE_OPTIONS) and the Aescape membership
// (lib/membershipOffers.ts aescape30 / aescape60). Change them there and here together.

export const AESCAPE_BOOK = "/locations/denver-larimer/book-aescape/";
export const AESCAPE_PHONE = "(303) 476-6150";
export const AESCAPE_PHONE_HREF = "tel:3034766150";

/** One visit, not a member. `session` = the booking flow's ?session= deep link. */
export const AESCAPE_SESSIONS = [
  { minutes: 15, price: 49, name: "Express", line: "A quick reset between meetings.", session: "express" },
  { minutes: 30, price: 69, name: "Full Body", line: "A full reset on a short lunch.", session: "30" },
  { minutes: 45, price: 99, name: "Full Body", line: "Room to settle in and go deeper.", session: "45" },
  { minutes: 60, price: 139, name: "Full Body", line: "The full hour. The most time to unwind.", session: "60" },
] as const;

export const AESCAPE_MEMBERSHIP = {
  monthly: 99,
  /** Same price, the member picks one format */
  formats: [
    { plan: "aescape30", label: "Four 30-minute sessions", short: "4 × 30 min", count: 4, minutes: 30 },
    { plan: "aescape60", label: "Two 60-minute sessions", short: "2 × 60 min", count: 2, minutes: 60 },
  ],
} as const;

/** What two 60-minute visits cost without the membership ($278) */
export const AESCAPE_TWO_HOURS = 2 * 139;

/** Coverage of Aescape (the technology, not Sway) */
export const AESCAPE_PRESS = [
  { source: "Vogue", title: "I Got a Robot Massage and It Was Actually Kind of Great", url: "https://www.vogue.com/article/robot-massage" },
  { source: "Fast Company", title: "How Apple and Uber alums designed this high-tech massage machine to feel human-like", url: "https://www.fastcompany.com/91056222/how-apple-and-uber-alums-designed-this-new-high-tech-massage-machine-to-feel-undeniably-human-like" },
  { source: "Popular Science", title: "I fear robots, but love a good back rub.", url: "https://www.popsci.com/technology/robot-massage-aescape/" },
  { source: "Mashable", title: "OK, this luxury AI robot is kind of revolutionary.", url: "https://mashable.com/article/aescape-ai-robot-massage" },
] as const;

/** The page's questions, also its FAQPage structured data (plain text answers) */
export const AESCAPE_FAQS = [
  {
    question: "What is Aescape?",
    answer:
      "Aescape is an AI-powered robot massage. The table maps your body before the first touch, then two robotic arms deliver a massage shaped to that map while you control the pressure, focus and music from a touchscreen.",
  },
  {
    question: "How long are sessions, and how much?",
    answer:
      "Sessions are 15, 30, 45 or 60 minutes: $49, $69, $99 or $139. The Aescape membership is $99 a month for four 30-minute or two 60-minute sessions.",
  },
  {
    question: "What do I wear?",
    answer:
      "Compression apparel, provided in your size when you check in. It is fitted so the system can read your body accurately. You stay fully clothed, with no oils or lotions, and long hair is tied up off the neck. We have headbands if you need one.",
  },
  {
    question: "Can I control the massage?",
    answer:
      "Yes. From the touchscreen you choose your focus and music and adjust the pressure at any point. You can skip an area or pause with a touch, and your preferences are saved for your next visit.",
  },
  {
    question: "Is it safe?",
    answer:
      "You are in control the whole time. The table reads pressure in real time, the massage can be paused at any moment, and a stop button is within reach. Please review Aescape's list of contraindications before your first visit.",
  },
  {
    question: "How does the Aescape membership work?",
    answer:
      "$99 a month for four 30-minute or two 60-minute Aescape sessions, used here at Sway Larimer. Sessions are for that billing month and do not roll over. There is no enrollment fee, and you can pause up to 3 months a year.",
  },
  {
    question: "When should I arrive?",
    answer:
      "Please arrive 15 minutes early. That leaves time to change into your compression apparel and settle in, so your full session is yours.",
  },
  {
    question: "Does this replace my massage therapist?",
    answer:
      "No. Aescape complements the care of your licensed massage therapist. Many guests enjoy it between massages, or make both part of their Sway routine.",
  },
] as const;
