"use client";

import { useRating } from "../../../components/GoogleReviews";
import { getAttribution } from "../../../../lib/attribution";
import {
  WAITLIST_CONSENT_VERSION,
  waitlistConsentText,
} from "../../../../lib/waitlistConsent";
import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, useInView } from "framer-motion";
import Image from "next/image";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Star,
  Clock,
  Sparkles,
  ArrowDown,
  ArrowUp,
  Trophy,
} from "lucide-react";
import GiveawayBanner from "@/app/components/GiveawayBanner";
import InstagramCallout from "@/app/components/InstagramCallout";
import FoundingLiveTiers, { type LiveFoundingPlan } from "@/app/components/FoundingLiveTiers";
import { RemedyRoomSection, type RemedyRoomLive } from "@/app/components/LaunchRemedyOffer";
import { AescapeSection, type AescapeLive } from "@/app/components/LaunchAescapeOffer";
import LaunchMembershipPicker, { LaunchMembershipSwitcher, SITE_HEADER_PX, launchMembershipPicks } from "@/app/components/LaunchMembershipPicker";
import { LAUNCH_SITES, LAUNCH_TIER_KEYS } from "@/lib/launchSites";

// Founding memberships are sold on the site once this is true (lib/launchSites.ts) AND the live
// check below says the checkout is ready. Until then this page takes interest only, as before.
const LAUNCH = LAUNCH_SITES["knox-henderson"];
const SALES_OPEN = LAUNCH.founding.salesOpen;
const FALLBACK_PLANS: LiveFoundingPlan[] = LAUNCH_TIER_KEYS.map((tier) => ({
  tier,
  price: LAUNCH.founding.tiers[tier].price,
  available: true,
  startLabel: null,
  fixedStart: false,
  nextChargeLabel: null,
}));
// What the founding rate is worth, in one line: a single visit vs the founding month.
// The Remedy Room membership sold before opening (not founding): its own section below the tiers.
const REMEDY = LAUNCH.remedyRoom ?? null;
// The Aescape membership sold before opening (since 12/15/2026): its own section under the Remedy Room one.
const AESCAPE = LAUNCH.aescape ?? null;
// The "Choose your membership" cards under the hero (buttons here: the chosen one shows below them).
const PICKS = launchMembershipPicks(LAUNCH);
type Family = "spa" | "aescape" | "remedy";
/** Bring an element's top to just under the site header. Older Safari rejects "instant": it then scrolls the default way. */
function scrollToEl(el: Element | null, behavior: ScrollBehavior) {
  if (!el) return;
  try {
    el.scrollIntoView({ behavior, block: "start" });
  } catch {
    el.scrollIntoView();
  }
}
// Links that open the page on one membership (the location page's cards, the checkout's back link, /aescape/)
const HASH_FAMILY: Record<string, Family | undefined> = {
  "#founding-rates": "spa",
  "#aescape": AESCAPE ? "aescape" : undefined,
  "#remedy-room": REMEDY ? "remedy" : undefined,
};
// The chosen membership fades out for this long before the next one fades in
const SWAP_MS = 220;
const LEAD = LAUNCH.founding.tiers.essential;
const LEAD_SAVING = LEAD.visit !== undefined ? LEAD.visit - LEAD.price : null;

/* ------------------------------------------------------------------
   ANIMATED COUNTER HOOK
------------------------------------------------------------------ */

function useAnimatedCounter(target: number, duration = 2000) {
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-20px" });

  useEffect(() => {
    if (!inView) return;
    const startTime = Date.now();

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.round(eased * target));
      if (progress < 1) requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  }, [inView, target, duration]);

  return { count, ref };
}

/* ------------------------------------------------------------------
   DATA
------------------------------------------------------------------ */

const memberships = [
  {
    key: "remedy" as const,
    title: "Remedy Room",
    regularPrice: "",
    foundingPrice: "",
    visits: "4 monthly visits",
    tagline: "Recovery circuit",
    description:
      "Sauna, cold plunge, LED light therapy, and lymphatic drainage compression boots in one 40-minute session.",
    benefits: [
      "4 monthly Remedy Room visits",
      "Additional visits just $25 each",
      "Member-priced facials & massages",
      "50% off all boosts",
    ],
    foundingPerks: [
      "Exclusive founding member rate",
      "Priority booking before launch",
      "Founding member events",
    ],
  },
  {
    key: "spa" as const,
    title: "Spa Membership",
    regularPrice: "",
    foundingPrice: "",
    visits: "1 facial or massage / month",
    tagline: "Essential, Premier, or Ultimate",
    description:
      "Choose from three tiers: Essential, Premier, or Ultimate. One facial or massage every month at a founding member rate, plus member pricing on additional treatments and the member lounge.",
    mostPopular: true,
    benefits: [
      "1 facial or massage included",
      "Unlimited treatments at member pricing",
      "50% off Remedy Room",
      "50% off all boosts",
      "Member lounge access",
      "Bring a friend at member pricing (once/month)",
      "10% off retail products",
      "Unused credits roll over",
    ],
    foundingPerks: [
      "Exclusive founding member rate",
      "Priority booking before launch",
      "Founding member events",
      "Complimentary guest pass monthly",
    ],
  },
];

const pressLogos = [
  {
    src: "/assets/usa_today.png",
    alt: "USA Today 10Best",
    href: "https://10best.usatoday.com/awards/sway-denver-colorado/",
  },
  {
    src: "/assets/tzr.png",
    alt: "The Zoe Report",
    href: "https://www.thezoereport.com/living/readers-choice-awards-best-us-day-spa",
  },
  {
    src: "/assets/salontoday.png",
    alt: "Salon Today",
    href: "https://www.bluetoad.com/publication/?i=854210&p=8&view=issueViewer",
  },
  {
    src: "/assets/post.png",
    alt: "The Denver Post",
    href: "https://www.denverpost.com/2025/03/08/wellness-club-sway-larimer-square-ai-robot-massage/",
  },
  {
    src: "/assets/athletech2.jpg",
    alt: "Athletech",
    href: "https://athletechnews.com/built-by-gen-z-for-gen-z-sway-redefines-the-wellness-club/",
  },
  {
    src: "/assets/5280.jpg",
    alt: "5280 Magazine",
    href: "https://www.5280.com/i-tried-colorados-first-robot-massage/",
  },
  {
    src: "/assets/dbj.jpg",
    alt: "Denver Business Journal",
    href: "https://www.bizjournals.com/denver/news/2024/11/20/wellness-club-opening-in-denvers-larimer-square.html",
  },
  {
    src: "/assets/yoga.jpg",
    alt: "Yoga + Life",
    href: "https://yogalifelive.com/this-new-denver-wellness-club-is-using-robots-to-rethink-self-care/",
  },
];

const testimonials = [
  {
    quote:
      "Sway is where it's at. It's like a cooler, truly wellness based spa. The membership is 100% worth it. I can't wait to keep coming here.",
    name: "Maddie B.",
    location: "Denver Member",
  },
  {
    quote:
      "I'm obsessed with this spa! Everyone is so kind and welcoming, and the whole place feels clean, calming, and luxurious without being pretentious.",
    name: "Destiny A.",
    location: "Denver",
  },
  {
    quote:
      "This was my first time getting a massage and it couldn't have been a better experience. The ambience was perfect and every detail was spot on!",
    name: "Bradford R.",
    location: "Denver",
  },
];

const treatments = [
  {
    image: "/assets/massage3.jpg",
    title: "Massage",
    tagline: "Deeply Effective",
    items: [
      { name: "Deep Tissue", time: "50 min" },
      { name: "Sports Massage", time: "50 min" },
      { name: "Lymphatic Drainage", time: "50 min" },
      { name: "Himalayan Salt Stone", time: "50 min" },
    ],
  },
  {
    image: "/assets/facial5.jpg",
    title: "Facials",
    tagline: "Targeted Results",
    items: [
      { name: "Forever Young Anti-Aging", time: "50 min" },
      { name: "Pore Perfection", time: "50 min" },
      { name: "Dr. Dennis Gross Vitamin C", time: "50 min" },
      { name: "Glow Getter Hydration", time: "50 min" },
    ],
  },
  {
    image: "/assets/cold_plunge.jpg",
    title: "Remedy Room",
    tagline: "40-Min Recovery Circuit",
    items: [
      { name: "Sauna", time: "20 min" },
      { name: "Cold Plunge", time: "5 min" },
      { name: "Compression Therapy", time: "15 min" },
      { name: "LED Light Therapy", time: "during compression" },
    ],
  },
];

// Aescape is coming to this spa (lib/launchSites.ts `aescape`): a fourth card in "The Full Sway Experience".
const aescapeTreatment = {
  image: "/assets/aescapeblog6.jpg",
  title: "Aescape",
  tagline: "Robot Massage",
  items: [
    { name: "Body mapping", time: "before the first touch" },
    { name: "Two robotic arms", time: "AI-guided" },
    { name: "Pressure, focus and music", time: "you choose" },
    { name: "Member sessions", time: "60 min" },
  ],
};

const faqs = [
  {
    question: "When does Sway Knox/Henderson open?",
    answer:
      "We're opening at 2323 Henderson Ave in the Knox/Henderson neighborhood. Founding members will be the first to know the exact date and will get priority access to book before we open to the public.",
  },
  {
    question: "Do I get charged before you open?",
    answer:
      "No. Your membership doesn't start billing until we open. You pay nothing until doors open.",
  },
  {
    question: "Will there be founding member pricing?",
    answer:
      "Yes. Founding members will receive exclusive pricing that will be announced before we open. Join the waitlist to be notified.",
  },
  {
    question: "What makes founding members different?",
    answer:
      "Founding members get exclusive pricing, priority booking, exclusive event invitations, and perks that won't be available after launch.",
  },
];

/* ------------------------------------------------------------------
   JSON-LD
------------------------------------------------------------------ */

const schema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: "https://swaywellnessspa.com/",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "Locations",
          item: "https://swaywellnessspa.com/locations/",
        },
        {
          "@type": "ListItem",
          position: 3,
          name: "Dallas",
          item: "https://swaywellnessspa.com/locations/knox-henderson/",
        },
        {
          "@type": "ListItem",
          position: 4,
          name: "Founding Membership",
          item: "https://swaywellnessspa.com/locations/knox-henderson/founding-membership/",
        },
      ],
    },
    {
      "@type": "Product",
      name: "Sway Knox/Henderson Founding Membership",
      description:
        "Founding member membership for Sway Knox/Henderson wellness spa in Dallas with exclusive pricing.",
      image: "/assets/OG/og-join-the-club.jpg",
      brand: { "@type": "Brand", name: "Sway Wellness Spa" },
      offers: SALES_OPEN
        ? {
            "@type": "AggregateOffer",
            url: "https://swaywellnessspa.com/locations/knox-henderson/founding-membership/",
            availability: "https://schema.org/PreOrder",
            priceCurrency: "USD",
            lowPrice: String(LAUNCH.founding.tiers.essential.price),
            highPrice: String(LAUNCH.founding.tiers.ultimate.price),
            offerCount: 3,
          }
        : {
            "@type": "Offer",
            url: "https://swaywellnessspa.com/locations/knox-henderson/founding-membership/",
            availability: "https://schema.org/PreOrder",
            priceCurrency: "USD",
            price: "0",
          },
    },
  ],
};

/* ------------------------------------------------------------------
   ANIMATION VARIANTS
------------------------------------------------------------------ */

const staggerContainer = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: [0, 0, 0.2, 1] as const },
  },
};

/* ------------------------------------------------------------------
   COMPONENT
------------------------------------------------------------------ */

export default function DallasFoundingMembershipPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoReady, setVideoReady] = useState(false);

  // Autoplay detection — fade in video only if play() succeeds,
  // otherwise keep the poster image (Safari Low Power Mode, etc.)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => setVideoReady(true))
        .catch(() => {
          video.remove();
        });
    }
  }, []);

  const [expandedCard, setExpandedCard] = useState<string | null>(null);
  const [expandedTreatment, setExpandedTreatment] = useState<number | null>(
    null
  );
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  // Live founding plans (price, start date, whether the checkout can sell right now)
  // The offer renders at once from the page's own prices (FALLBACK_PLANS), then takes the live
  // answer. Only a live "not ready" closes it; the checkout page re-checks either way.
  const [livePlans, setLivePlans] = useState<LiveFoundingPlan[] | null>(null);
  const [liveClosed, setLiveClosed] = useState(false);
  const [liveRemedy, setLiveRemedy] = useState<RemedyRoomLive | null>(null);
  const [liveAescape, setLiveAescape] = useState<AescapeLive | null>(null);
  // "Choose your membership": the three photo cards, and under them one zone (#membership-panel)
  // that shows the chosen membership.
  //
  // Where a choice lands (John 12/15/2026: "when i click on a membership the view is horrible. it
  // is like cut in half. it doesnt scroll all the way down same with desktop"): the zone's top goes
  // exactly under the site header, every time. Its first row is the sticky pills (the same three
  // choices), then the membership's heading. The cards are fully above, never sliced.
  // What cut them in half before: the zone had an 80px scroll margin (96px on desktop) on top of the
  // site-wide 90px scroll padding (editorial.css), so the page stopped 170px (186px) short and the
  // cards' lower halves showed under the 72px header. The founding page now sets the scroll padding
  // to the header's height (editorial.css, html:has(#membership-panel)) and adds no margin of its own.
  //
  // `family` is the choice (cards and pills show it at once); `shown` is the panel on screen, which
  // follows after a short fade. All three panels stay mounted once the page has loaded, so their
  // photos are already there when chosen (no photo popping in half-loaded).
  const [family, setFamily] = useState<Family>("spa");
  const [shown, setShown] = useState<Family>("spa");
  const [fading, setFading] = useState(false);
  const [warm, setWarm] = useState(false);
  const [switcherOn, setSwitcherOn] = useState(false);
  const shownRef = useRef<Family>("spa");
  const fadingRef = useRef(false);
  const swapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const landOnPanel = (behavior: ScrollBehavior) => scrollToEl(document.getElementById("membership-panel"), behavior);
  /**
   * Show a membership and land on it. "tap": a card or pill. "arrive": a link with #aescape,
   * #remedy-room or #founding-rates (no animation: the page opens already there).
   */
  const showFamily = (k: Family, how: "tap" | "arrive") => {
    setFamily(k);
    if (swapTimer.current) clearTimeout(swapTimer.current);
    const swap = () => {
      shownRef.current = k;
      fadingRef.current = false;
      setShown(k);
      setFading(false);
    };
    const panel = document.getElementById("membership-panel");
    if (!panel) return swap();
    if (how === "arrive" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      swap();
      // After the swap has rendered, so the page is measured with the right panel in it
      requestAnimationFrame(() => landOnPanel("instant"));
      return;
    }
    // Below the landing spot (a card was tapped): glide down to it while the panels change.
    // Already past it (a pill was tapped mid-panel): change panels first, and jump back to the top
    // of the zone while nothing is showing, so the page never scrolls through a panel that is leaving.
    const past = panel.getBoundingClientRect().top < SITE_HEADER_PX - 2;
    if (!past) landOnPanel("smooth");
    if (k === shownRef.current && !fadingRef.current) {
      if (past) landOnPanel("smooth");
      return;
    }
    fadingRef.current = true;
    setFading(true);
    swapTimer.current = setTimeout(() => {
      if (past) landOnPanel("instant");
      swap();
      // A scroll that was still gliding when the pill was tapped can finish after the jump and
      // leave the zone a pixel or two off (measured in WebKit): put it back once the swap has painted.
      if (past)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const top = document.getElementById("membership-panel")?.getBoundingClientRect().top;
            if (top !== undefined && Math.abs(top - SITE_HEADER_PX) > 0.5 && Math.abs(top - SITE_HEADER_PX) < 40) landOnPanel("instant");
          }),
        );
    }, SWAP_MS);
  };
  useEffect(() => () => void (swapTimer.current && clearTimeout(swapTimer.current)), []);
  // Arriving by link, or the hash changing on the page
  useEffect(() => {
    const apply = () => {
      const k = HASH_FAMILY[window.location.hash];
      if (!k) return false;
      showFamily(k, "arrive");
      return true;
    };
    window.addEventListener("hashchange", apply);
    if (apply()) {
      // The page above the zone can still settle after the first paint (web fonts, the hero).
      // Land again once it has, unless the guest has already started scrolling.
      let touched = false;
      const touch = () => (touched = true);
      const again = () => {
        if (!touched) landOnPanel("instant");
      };
      for (const ev of ["wheel", "touchstart", "keydown"] as const) window.addEventListener(ev, touch, { passive: true, once: true });
      document.fonts?.ready.then(again).catch(() => {});
      if (document.readyState !== "complete") window.addEventListener("load", again, { once: true });
    }
    return () => window.removeEventListener("hashchange", apply);
    // showFamily only touches refs and state setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Mount the other two panels once the page has loaded, so their photos are fetched in the
  // background and not in front of the first screen.
  useEffect(() => {
    if (document.readyState === "complete") return setWarm(true);
    const on = () => setWarm(true);
    window.addEventListener("load", on, { once: true });
    const t = setTimeout(on, 4000);
    return () => {
      window.removeEventListener("load", on);
      clearTimeout(t);
    };
  }, []);
  // The pills show once the photo cards have gone up under the header
  useEffect(() => {
    const el = cardsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setSwitcherOn(!e.isIntersecting && e.boundingClientRect.bottom <= SITE_HEADER_PX + 1), {
      rootMargin: `-${SITE_HEADER_PX}px 0px 0px 0px`,
    });
    io.observe(el);
    return () => io.disconnect();
    // (re-attach when the live check opens or closes the zone)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveClosed]);
  useEffect(() => {
    if (!SALES_OPEN) return;
    fetch("/api/membership/founding/?location=knox-henderson")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        // The Remedy Room membership: sold only while its own contract checks out and the checkout can sell it.
        if (d.remedy) setLiveRemedy({ ...d.remedy, available: Boolean(d.remedy.available && d.remedyReady) });
        // The Aescape membership, on the same rule.
        if (d.aescape) setLiveAescape({ ...d.aescape, available: Boolean(d.aescape.available && d.aescapeReady) });
        if (d.salesOpen && d.checkoutReady && Array.isArray(d.plans)) setLivePlans(d.plans);
        else setLiveClosed(true);
      })
      .catch(() => {});
  }, []);
  const selling = SALES_OPEN && !liveClosed;
  const firstPlan = livePlans?.find((pl) => pl.available && pl.startLabel) ?? null;
  const shownMemberships = selling ? memberships.filter((m) => m.key !== "spa") : memberships;
  const t = LAUNCH.founding.tiers;
  const shownFaqs = !SALES_OPEN
    ? faqs
    : faqs.map((f) =>
        f.question === "Do I get charged before you open?"
          ? {
              question: f.question,
              answer: firstPlan?.fixedStart
                ? `Yes, one month. Your first month is charged when you join, to lock in your founding rate. Your membership starts ${firstPlan.startLabel}, and your card isn't charged again until ${firstPlan.nextChargeLabel}.`
                : "Yes, one month. Your first month is charged when you join, to lock in your founding rate. Your card isn't charged again until your second month of membership.",
            }
          : f.question === "Will there be founding member pricing?"
          ? {
              question: "What is the founding member rate?",
              answer: `Founding memberships are $${t.essential.price} a month for Essential, $${t.premier.price} for Premier and $${t.ultimate.price} for Ultimate. Each includes one massage or facial a month${LEAD_SAVING !== null ? `, and each is $${LEAD_SAVING} less than a single visit at that tier` : ""}.`,
            }
          : f
      );
  // The Aescape membership (not a founding spot, sold on the same page): its own question while on sale.
  const faqList =
    SALES_OPEN && AESCAPE
      ? [
          ...shownFaqs,
          {
            question: "Is there an Aescape membership?",
            answer: `Yes. Aescape, the AI-powered robot massage, is coming to ${LAUNCH.shortName}, and its membership is open now at the founding price: ${AESCAPE.sessions === 2 ? "two" : AESCAPE.sessions} ${AESCAPE.sessionMinutes}-minute sessions a month for $${AESCAPE.price}${AESCAPE.visit ? ` (a single session is $${AESCAPE.visit})` : ""}. Your first month is charged when you join. Sessions are for the month they are issued and do not roll over. It is separate from the Essential, Premier and Ultimate founding memberships.`,
          },
        ]
      : shownFaqs;
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    membership: "",
  });
  const [formStatus, setFormStatus] = useState<
    "idle" | "submitting" | "success" | "error"
  >("idle");
  const [formError, setFormError] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close custom dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const membershipOptions = [
    { value: "spa-club", label: "Spa Membership", desc: "Essential, Premier, or Ultimate" },
    { value: "remedy-room", label: "Remedy Room", desc: "Recovery circuit" },
    { value: "not-sure", label: "Not sure yet", desc: "Tell me more" },
  ];

  const rankCounter = useAnimatedCounter(4, 1200);
  const spotsCounter = useAnimatedCounter(150);
  const googleRating = useRating();
  const liveReviewTotal = googleRating?.totalReviews ?? 188;
  const liveReviewAvg = (googleRating?.rating ?? 4.9).toFixed(1);
  const reviewCounter = useAnimatedCounter(liveReviewTotal);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormStatus("submitting");
    setFormError("");

    try {
      const res = await fetch("/api/founding-member", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...getAttribution(),
          ...formData,
          location: "knox-henderson",
          source: "founding-membership",
          consentVersion: WAITLIST_CONSENT_VERSION,
          consentText: waitlistConsentText("knox-henderson"),
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Something went wrong");
      }

      setFormStatus("success");
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Something went wrong"
      );
      setFormStatus("error");
    }
  };

  const scrollToReserve = () => {
    document
      .getElementById("reserve")
      ?.scrollIntoView({ behavior: "smooth" });
  };
  // On sale: the page's main buttons go to the "Choose your membership" cards (the interest form
  // if they haven't loaded).
  const pickFamily = (k: string) => showFamily(k as Family, "tap");
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const backToPicker = () => scrollToEl(document.getElementById("memberships"), reducedMotion() ? "instant" : "smooth");
  const scrollToRates = () => {
    // "Founding rates" are the massage and facial tiers: show them, whatever was chosen before
    if (swapTimer.current) clearTimeout(swapTimer.current);
    shownRef.current = "spa";
    fadingRef.current = false;
    setFamily("spa");
    setShown("spa");
    setFading(false);
    scrollToEl(document.getElementById("memberships") ?? document.getElementById("founding-rates") ?? document.getElementById("reserve"), reducedMotion() ? "instant" : "smooth");
  };

  return (
    <div className="min-h-screen font-vance bg-[#F7F4E9]">
      {/* JSON-LD */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />

      {/* ====== ENTER TO WIN BANNER (sticky-feel above hero) ====== */}
      {/* One slim line, as at Union Market (John 12/15/2026: "yes knox henderson"). Clicked = giveaway-strip. */}
      <GiveawayBanner location="knox-henderson" compact />

      {/* ========================================================
          SECTION 1 — HERO
      ======================================================== */}
      {/* The giveaway banner above already clears the fixed nav, so the hero fills what is left
          of the screen and centers in it (it used to be a full screen pushed down by the banner).
          On sale the strip is 44px under the 72px header, and the hero stops a little short of the
          screen's end so the "Choose your membership" cards show there is more below. */}
      <section className={`relative flex items-center justify-center overflow-hidden ${SALES_OPEN ? "min-h-[calc(100svh-7.25rem-4.5rem)]" : "min-h-[calc(100svh-7.25rem)]"}`}>
        {/* Poster image for instant LCP */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/background.jpg"
          alt=""
          fetchPriority="high"
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Video background — invisible until autoplay confirmed, removed if blocked */}
        <video
          ref={videoRef}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
            videoReady ? "opacity-100" : "opacity-0"
          }`}
          autoPlay
          loop
          muted
          playsInline
          poster="/assets/background.jpg"
        >
          <source src="/assets/background2.mp4" type="video/mp4" />
        </video>

        {/* Dark overlay */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/60 to-black/80" />

        {/* Content */}
        <div className="relative z-10 px-6 py-14 md:py-16 text-center max-w-4xl mx-auto">
          <motion.span
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full border border-white/25 bg-white/10 text-white/90 text-xs uppercase tracking-[0.25em] backdrop-blur-md mb-8"
          >
            {SALES_OPEN ? `Now Open · First ${LAUNCH.founding.cap} Members` : "Founding Member · Limited Spots"}
          </motion.span>

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="text-sm md:text-base uppercase tracking-[0.2em] text-white/70 mb-5"
          >
            Knox/Henderson · Dallas, TX
          </motion.p>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.15 }}
            className="text-4xl sm:text-5xl md:text-7xl font-bold mb-6 leading-[1.05] text-white"
          >
            Dallas, Meet Sway.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3 }}
            className="text-base md:text-xl text-white/80 max-w-2xl mx-auto mb-8 leading-relaxed"
          >
            {SALES_OPEN && LEAD_SAVING !== null ? (
              <>
                Become a Founding Member and enjoy{" "}
                <strong className="text-white">${LEAD_SAVING} off your monthly massage or facial</strong>{" "}
                every month. This exclusive pricing is limited to our first {LAUNCH.founding.cap} members.
              </>
            ) : SALES_OPEN ? (
              <>
                Become a Founding Member and enjoy exclusive pricing on your monthly massage or facial.
                This pricing is limited to our first {LAUNCH.founding.cap} members.
              </>
            ) : (
              <>
                Founding members get{" "}
                <strong className="text-white">exclusive pricing</strong>, with
                priority booking, VIP events, and perks that disappear after launch.
              </>
            )}
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.4 }}
            className="flex flex-col items-center gap-4"
          >
            <button
              onClick={SALES_OPEN ? scrollToRates : scrollToReserve}
              data-track={SALES_OPEN ? "founding-hero-join" : "founding-hero-reserve"}
              className="group inline-flex items-center gap-2 px-8 py-4 bg-white text-[#113D33] font-bold rounded-full uppercase hover:bg-[#F7F4E9] transition-all text-base md:text-lg shadow-2xl shadow-black/20"
            >
              {SALES_OPEN ? "Become a Founding Member" : "Reserve Your Founding Spot"}
              <ArrowDown className="w-4 h-4 group-hover:translate-y-0.5 transition-transform" />
            </button>
            {!SALES_OPEN && <span className="text-xs text-white/70">No charge until we open</span>}
          </motion.div>
        </div>

        {!selling && <div className="absolute -bottom-px left-0 right-0 h-1 bg-[#F7F4E9] z-10" />}
      </section>

      {/* ========================================================
          FOUNDING RATES — straight under the hero while memberships are on sale
      ======================================================== */}
      {selling && PICKS.length > 1 && (
        <section id="memberships" className="bg-[#113D33] px-4 pb-3 pt-9 sm:px-6 md:pb-5 md:pt-12">
          <div ref={cardsRef}>
            <LaunchMembershipPicker items={PICKS} track="kh-pick" active={family} onSelect={pickFamily} dark />
          </div>
        </section>
      )}
      {selling && PICKS.length < 2 && (
        <FoundingLiveTiers
          base="/locations/knox-henderson"
          shortName={LAUNCH.shortName}
          cap={LAUNCH.founding.cap}
          plans={livePlans ?? FALLBACK_PLANS}
          anchors={LAUNCH.founding.tiers}
          onReserve={scrollToReserve}
        />
      )}
      {/* The chosen membership. One dark green zone for all three, built the same way (heading on
          the green, cream cards under it). It is at least a screen tall, so there is always room to
          land on it. Changing membership is a short fade out and a slower fade in: opacity and a
          few pixels of rise on one wrapper, nothing else animates. */}
      {selling && PICKS.length > 1 && (
        <div id="membership-panel" className="min-h-[calc(100svh-72px)] bg-[#113D33]">
          <LaunchMembershipSwitcher items={PICKS} track="kh-switch" active={family} onSelect={pickFamily} visible={switcherOn} onBack={backToPicker} backTrack="kh-pick-back" />
          <div
            aria-busy={fading}
            className={`transition-[opacity,transform] ease-out motion-reduce:transition-none ${fading ? "translate-y-1 opacity-0 duration-200" : "translate-y-0 opacity-100 duration-500"}`}
          >
            {(shown === "spa" || warm) && (
              <div hidden={shown !== "spa"}>
                <FoundingLiveTiers
                  base="/locations/knox-henderson"
                  shortName={LAUNCH.shortName}
                  cap={LAUNCH.founding.cap}
                  plans={livePlans ?? FALLBACK_PLANS}
                  anchors={LAUNCH.founding.tiers}
                  onReserve={scrollToReserve}
                  compactTop
                />
              </div>
            )}
            {AESCAPE && (shown === "aescape" || warm) && (
              <div hidden={shown !== "aescape"}>
                <AescapeSection base="/locations/knox-henderson" shortName={LAUNCH.shortName} offer={AESCAPE} live={liveAescape} onReserve={scrollToReserve} />
              </div>
            )}
            {REMEDY && (shown === "remedy" || warm) && (
              <div hidden={shown !== "remedy"}>
                <RemedyRoomSection base="/locations/knox-henderson" shortName={LAUNCH.shortName} offer={REMEDY} live={liveRemedy} onReserve={scrollToReserve} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          SECTION 2 — STATS ROW
      ======================================================== */}
      <section className="bg-[#F7F4E9] py-16 md:py-20 px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="max-w-5xl mx-auto"
        >
          <p className="text-sm uppercase tracking-[0.2em] text-[#4A776D] mb-10 text-center">
            The Sway Community
          </p>

          <div className="grid grid-cols-3 gap-4 md:gap-8">
            {/* #4 Day Spa */}
            <a
              href="https://10best.usatoday.com/awards/sway-denver-colorado/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-center group"
            >
              <div className="flex items-baseline justify-center gap-0.5">
                <span className="text-2xl sm:text-3xl md:text-5xl font-bold text-[#113D33]">
                  #
                </span>
                <span
                  ref={rankCounter.ref}
                  className="text-4xl sm:text-5xl md:text-7xl font-bold text-[#113D33] tabular-nums"
                >
                  {rankCounter.count}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-gray-500 mt-1 group-hover:text-[#113D33] transition-colors">
                Best Day Spa in the U.S.
              </p>
              <p className="text-[10px] sm:text-xs text-gray-600 mt-0.5">
                USA Today 10Best
              </p>
              <span className="sr-only">(opens in new tab)</span>
            </a>

            {/* Founding spots */}
            <div className="text-center border-x border-[#113D33]/10">
              <div className="flex items-baseline justify-center gap-1">
                <span
                  ref={spotsCounter.ref}
                  className="text-4xl sm:text-5xl md:text-7xl font-bold text-[#113D33] tabular-nums"
                >
                  {spotsCounter.count}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-gray-500 mt-1">
                Founding Spots
              </p>
            </div>

            {/* Five-star reviews */}
            <div className="text-center">
              <div className="flex items-baseline justify-center gap-1">
                <span
                  ref={reviewCounter.ref}
                  className="text-4xl sm:text-5xl md:text-7xl font-bold text-[#113D33] tabular-nums"
                >
                  {reviewCounter.count}
                </span>
              </div>
              <div className="flex items-center justify-center gap-0.5 mt-1">
                {[...Array(5)].map((_, i) => (
                  <Star
                    key={i}
                    className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-amber-400 text-amber-400"
                  />
                ))}
              </div>
              <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                5-Star Average
              </p>
            </div>
          </div>

          <p className="text-gray-500 text-sm text-center mt-8 max-w-md mx-auto">
            Be among the first to bring Sway to Dallas.
          </p>
        </motion.div>
      </section>

      {/* ========================================================
          SECTION 3 — MEMBERSHIP CARDS
          While memberships are on sale this is the Remedy Room membership's own section (a regular
          membership, not founding). Otherwise the old "choose your membership" interest cards.
      ======================================================== */}
      {selling ? null : (
      <section className="bg-[#F7F4E9] px-4 sm:px-6 pb-24">
        <div className="max-w-5xl mx-auto text-center mb-14">
          <motion.h2
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="text-3xl md:text-5xl font-bold text-[#113D33] mb-4"
          >
            {selling ? "Remedy Room Membership" : "Choose Your Membership"}
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: 0.1 }}
            className="text-[#4A776D] text-sm uppercase tracking-[0.15em]"
          >
            {selling ? "Pricing announced closer to opening" : "Founding Member Pricing · Limited Availability"}
          </motion.p>
        </div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true }}
          className={`mx-auto grid grid-cols-1 gap-5 md:gap-6 items-stretch ${selling ? "max-w-md" : "max-w-4xl md:grid-cols-2"}`}
        >
          {shownMemberships.map((m) => {
            const isExpanded = expandedCard === m.key;

            return (
              <motion.div
                key={m.key}
                variants={fadeUp}
                className="relative bg-white rounded-2xl p-6 md:p-7 shadow-lg flex flex-col text-center border border-[#113D33]/8"
              >
                {m.mostPopular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 text-xs bg-[#113D33] text-white px-4 py-1 rounded-full font-semibold tracking-wide whitespace-nowrap">
                    MOST POPULAR
                  </span>
                )}

                {/* Header */}
                <div className="mb-5">
                  <p className="text-xs uppercase tracking-[0.15em] text-[#4A776D] mb-1">
                    {m.tagline}
                  </p>
                  <h3 className="text-xl md:text-2xl font-bold text-[#113D33] uppercase tracking-wide">
                    {m.title}
                  </h3>
                  <p className="text-sm text-gray-500 mt-1">{m.visits}</p>
                </div>

                {/* Price */}
                <div className="mb-5">
                  {m.foundingPrice ? (
                    <>
                      <div className="flex items-baseline justify-center gap-2">
                        {m.regularPrice && (
                          <span className="text-lg line-through text-gray-600">
                            {m.regularPrice}
                          </span>
                        )}
                        <span className="text-5xl font-bold text-[#113D33]">
                          {m.foundingPrice}
                        </span>
                        <span className="text-sm text-gray-500">/ mo</span>
                      </div>
                      <p className="text-xs text-[#4A776D] font-semibold mt-1.5">
                        Founding member rate
                      </p>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center">
                      <span className="text-2xl font-bold text-[#113D33]">
                        Pricing Coming Soon
                      </span>
                      <p className="text-xs text-[#4A776D] font-semibold mt-1.5">
                        Founding member rate
                      </p>
                    </div>
                  )}
                </div>

                {/* Description */}
                <p className="text-sm text-gray-600 mb-6 leading-relaxed flex-grow">
                  {m.description}
                </p>

                {/* CTA */}
                <button
                  onClick={scrollToReserve}
                  className="block w-full rounded-full font-semibold py-3 px-6 transition mb-4 bg-[#113D33] hover:bg-[#0a2b23] text-white"
                >
                  Reserve This Plan
                </button>

                {/* Expandable details */}
                <button
                  onClick={() =>
                    setExpandedCard(isExpanded ? null : m.key)
                  }
                  className="text-sm text-[#4A776D] hover:text-[#113D33] transition-colors flex items-center justify-center gap-1"
                >
                  <span>
                    {isExpanded ? "Hide details" : "View all benefits"}
                  </span>
                  <motion.span
                    animate={{ rotate: isExpanded ? 180 : 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <ChevronDown className="w-4 h-4" />
                  </motion.span>
                </button>

                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.3, ease: "easeInOut" }}
                      className="overflow-hidden"
                    >
                      <div className="pt-4 border-t border-gray-100 mt-4 text-left">
                        {/* Benefits */}
                        <p className="text-xs uppercase tracking-[0.1em] text-gray-600 mb-2">
                          Included
                        </p>
                        <ul className="space-y-1.5 mb-4">
                          {m.benefits.map((b, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2 text-sm text-gray-600"
                            >
                              <Check className="w-4 h-4 text-[#4A776D] shrink-0 mt-0.5" />
                              {b}
                            </li>
                          ))}
                        </ul>

                        {/* Founding perks */}
                        <p className="text-xs uppercase tracking-[0.1em] text-[#4A776D] mb-2">
                          Founding Member Only
                        </p>
                        <ul className="space-y-1.5">
                          {m.foundingPerks.map((p, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2 text-sm text-[#113D33] font-medium"
                            >
                              <Sparkles className="w-4 h-4 text-[#4A776D] shrink-0 mt-0.5" />
                              {p}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </motion.div>
      </section>
      )}

      {/* ========================================================
          SECTION 4 — SOCIAL PROOF
      ======================================================== */}
      <section className="bg-white py-20 px-6">
        {/* Press logos */}
        <div className="max-w-5xl mx-auto text-center">
          <motion.p
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            className="text-sm uppercase tracking-[0.2em] text-gray-600 mb-10"
          >
            As Seen In
          </motion.p>
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true }}
            className="flex flex-wrap items-center justify-center gap-10 md:gap-14"
          >
            {pressLogos.map((logo) => (
              <motion.a
                key={logo.alt}
                variants={fadeUp}
                href={logo.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 min-w-11 items-center justify-center"
              >
                <Image
                  src={logo.src}
                  alt={logo.alt}
                  width={140}
                  height={56}
                  className="h-10 md:h-14 w-auto grayscale opacity-60 hover:grayscale-0 hover:opacity-100 transition-all duration-300"
                />
                <span className="sr-only">(opens in new tab)</span>
              </motion.a>
            ))}
          </motion.div>
        </div>

        {/* Stars + rating */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="max-w-4xl mx-auto mt-16 text-center"
        >
          <div className="flex items-center justify-center gap-1 mb-3">
            {[...Array(5)].map((_, i) => (
              <Star
                key={i}
                className="w-5 h-5 fill-amber-400 text-amber-400"
              />
            ))}
          </div>
          <p className="text-2xl md:text-3xl font-bold text-[#113D33] mb-1">
            {liveReviewTotal} Reviews &middot; {liveReviewAvg} Average
          </p>
          <p className="text-gray-600 text-sm">from our Denver location</p>
        </motion.div>

        {/* Testimonials */}
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true }}
          className="max-w-5xl mx-auto mt-12 grid grid-cols-1 md:grid-cols-3 gap-6"
        >
          {testimonials.map((t, i) => (
            <motion.div
              key={i}
              variants={fadeUp}
              className="bg-[#F7F4E9] rounded-2xl p-6 text-left"
            >
              <div className="flex gap-0.5 mb-3">
                {[...Array(5)].map((_, j) => (
                  <Star
                    key={j}
                    className="w-3.5 h-3.5 fill-amber-400 text-amber-400"
                  />
                ))}
              </div>
              <p className="text-sm text-gray-700 mb-4 leading-relaxed">
                &ldquo;{t.quote}&rdquo;
              </p>
              <div>
                <p className="text-sm font-semibold text-[#113D33]">
                  {t.name}
                </p>
                <p className="text-xs text-gray-500">{t.location}</p>
              </div>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* ========================================================
          SECTION 5 — WHAT'S COMING TO DALLAS (TREATMENTS)
      ======================================================== */}
      <section className="bg-[#113D33] py-20 px-6">
        <div className="max-w-5xl mx-auto text-center mb-14">
          <motion.p
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            className="text-sm uppercase tracking-[0.2em] text-white/70 mb-4"
          >
            Coming to Knox/Henderson
          </motion.p>
          <motion.h2
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="text-3xl md:text-5xl font-bold text-white mb-4"
          >
            The Full Sway Experience
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: 0.1 }}
            className="text-white/60 max-w-2xl mx-auto"
          >
            Everything we&apos;ve perfected in Denver, every treatment,
            every detail.
          </motion.p>
        </div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true }}
          className={`mx-auto grid grid-cols-1 sm:grid-cols-2 gap-5 ${AESCAPE ? "max-w-6xl lg:grid-cols-4" : "max-w-5xl md:grid-cols-3"}`}
        >
          {(AESCAPE ? [...treatments, aescapeTreatment] : treatments).map((t, i) => {
            const isOpen = expandedTreatment === i;

            return (
              <motion.div
                key={t.title}
                variants={fadeUp}
                className="rounded-2xl overflow-hidden group cursor-pointer"
                onClick={() =>
                  setExpandedTreatment(isOpen ? null : i)
                }
              >
                <div className="relative h-56 md:h-64">
                  <Image
                    src={t.image}
                    alt={t.title}
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

                  <div className="absolute bottom-0 left-0 right-0 p-5 z-10">
                    <p className="text-xs uppercase tracking-[0.15em] text-white/60 mb-1">
                      {t.tagline}
                    </p>
                    <div className="flex items-center justify-between">
                      <h3 className="text-xl font-bold text-white">
                        {t.title}
                      </h3>
                      <motion.div
                        animate={{ rotate: isOpen ? 45 : 0 }}
                        transition={{ duration: 0.25 }}
                        className="w-8 h-8 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center"
                      >
                        <ChevronRight className="w-4 h-4 text-white" />
                      </motion.div>
                    </div>
                  </div>
                </div>

                <AnimatePresence>
                  {isOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.3, ease: "easeInOut" }}
                      className="overflow-hidden"
                    >
                      <div className="bg-[#0b2e25] px-5 py-5 space-y-1">
                        {t.items.map((item, idx) => (
                          <motion.div
                            key={idx}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.25, delay: idx * 0.05 }}
                            className="flex items-center justify-between py-2.5 px-3 rounded-lg hover:bg-white/5 transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-1.5 h-1.5 rounded-full bg-[#9ABFB3]" />
                              <span className="text-white/90 text-sm font-medium">
                                {item.name}
                              </span>
                            </div>
                            <span className="text-[#9ABFB3] text-xs font-medium tracking-wide">
                              {item.time}
                            </span>
                          </motion.div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </motion.div>
      </section>

      {/* ========================================================
          SECTION 6 — RESERVE FORM
      ======================================================== */}
      <section id="reserve" className="bg-[#F7F4E9] py-20 px-6">
        <div className="max-w-2xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="text-center"
          >
            <h2 className="text-3xl md:text-5xl font-bold text-[#113D33] mb-4">
              {SALES_OPEN ? "Not Ready Yet?" : "Join the Waitlist"}
            </h2>
            <p className="text-gray-600 mb-2 max-w-lg mx-auto leading-relaxed">
              {SALES_OPEN
                ? "Founding memberships are open now. If you'd rather wait, leave your name and we'll keep you posted on opening news."
                : "Be the first to know when founding memberships go live. Pricing and perks shown above are not yet final."}
            </p>
            <p className="text-sm text-[#4A776D] mb-10">
              {SALES_OPEN ? "No commitment." : "No commitment. We'll notify you when we're ready"}
            </p>
          </motion.div>

          {formStatus === "success" ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, ease: "easeOut" }}
              className="bg-white border border-[#113D33]/10 rounded-2xl p-8 md:p-10 text-center shadow-lg max-w-md mx-auto"
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{
                  type: "spring",
                  stiffness: 200,
                  delay: 0.15,
                }}
                className="w-16 h-16 bg-[#113D33] rounded-full flex items-center justify-center mx-auto mb-5"
              >
                <Check className="w-8 h-8 text-white" />
              </motion.div>
              <h3 className="text-2xl font-bold text-[#113D33] mb-2">
                You&apos;re on the list!
              </h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                {SALES_OPEN
                  ? "We'll keep you posted on opening news. Welcome to the Sway community."
                  : "We'll reach out with exclusive founding member details before anyone else. Welcome to the Sway community."}
              </p>
            </motion.div>
          ) : (
            <motion.form
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.1 }}
              onSubmit={handleSubmit}
              className="max-w-md mx-auto space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="First name"
                  value={formData.firstName}
                  onChange={(e) =>
                    setFormData({ ...formData, firstName: e.target.value })
                  }
                  required
                  className="w-full px-5 py-3.5 rounded-xl bg-white border border-[#113D33]/15 text-[#113D33] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#4A776D] focus:border-transparent transition shadow-sm"
                />
                <input
                  type="text"
                  placeholder="Last name"
                  value={formData.lastName}
                  onChange={(e) =>
                    setFormData({ ...formData, lastName: e.target.value })
                  }
                  className="w-full px-5 py-3.5 rounded-xl bg-white border border-[#113D33]/15 text-[#113D33] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#4A776D] focus:border-transparent transition shadow-sm"
                />
              </div>

              <input
                type="email"
                placeholder="Email address"
                value={formData.email}
                onChange={(e) =>
                  setFormData({ ...formData, email: e.target.value })
                }
                required
                className="w-full px-5 py-3.5 rounded-xl bg-white border border-[#113D33]/15 text-[#113D33] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#4A776D] focus:border-transparent transition shadow-sm"
              />

              <input
                type="tel"
                placeholder="Phone (optional)"
                value={formData.phone}
                onChange={(e) =>
                  setFormData({ ...formData, phone: e.target.value })
                }
                className="w-full px-5 py-3.5 rounded-xl bg-white border border-[#113D33]/15 text-[#113D33] placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#4A776D] focus:border-transparent transition shadow-sm"
              />

              {/* Custom styled dropdown */}
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  className={`w-full px-5 py-3.5 rounded-xl bg-white border text-left flex items-center justify-between transition shadow-sm ${
                    dropdownOpen
                      ? "border-[#4A776D] ring-2 ring-[#4A776D]"
                      : "border-[#113D33]/15"
                  }`}
                >
                  <span
                    className={
                      formData.membership
                        ? "text-[#113D33]"
                        : "text-gray-400"
                    }
                  >
                    {formData.membership
                      ? membershipOptions.find(
                          (o) => o.value === formData.membership
                        )?.label
                      : "Which membership interests you?"}
                  </span>
                  <motion.div
                    animate={{ rotate: dropdownOpen ? 180 : 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <ChevronDown className="w-4 h-4 text-gray-400" />
                  </motion.div>
                </button>

                {/* Hidden native select for form validation */}
                <select
                  value={formData.membership}
                  onChange={() => {}}
                  tabIndex={-1}
                  className="absolute inset-0 opacity-0 pointer-events-none"
                  aria-hidden="true"
                >
                  <option value="" />
                  {membershipOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>

                <AnimatePresence>
                  {dropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      className="absolute left-0 right-0 top-full mt-2 bg-white rounded-xl border border-[#113D33]/10 shadow-xl overflow-hidden z-30"
                    >
                      {membershipOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            setFormData({
                              ...formData,
                              membership: option.value,
                            });
                            setDropdownOpen(false);
                          }}
                          className={`w-full text-left px-5 py-3.5 flex items-center justify-between transition-colors ${
                            formData.membership === option.value
                              ? "bg-[#113D33]/5"
                              : "hover:bg-[#F7F4E9]"
                          }`}
                        >
                          <div>
                            <p
                              className={`text-sm font-medium ${
                                formData.membership === option.value
                                  ? "text-[#113D33]"
                                  : "text-gray-700"
                              }`}
                            >
                              {option.label}
                            </p>
                            <p className="text-xs text-gray-600 mt-0.5">
                              {option.desc}
                            </p>
                          </div>
                          {formData.membership === option.value && (
                            <Check className="w-4 h-4 text-[#4A776D] shrink-0" />
                          )}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {formStatus === "error" && formError && (
                <p className="text-red-500 text-sm">{formError}</p>
              )}

              <button
                type="submit"
                disabled={formStatus === "submitting"}
                className="w-full py-4 bg-[#113D33] text-white font-bold rounded-full uppercase hover:bg-[#0a2b23] transition text-base md:text-lg disabled:opacity-50 shadow-lg"
              >
                {formStatus === "submitting"
                  ? "Joining..."
                  : "Join the Waitlist"}
              </button>

              {/* Consent disclosure — must match the text stored on the lead */}
              <p className="text-[11px] text-gray-400 leading-relaxed text-center">
                {waitlistConsentText("knox-henderson")}{" "}
                {SALES_OPEN ? "Perks are not yet final." : "Membership pricing and perks are not yet final."}
              </p>
            </motion.form>
          )}

          {/* Trust signals */}
          <div className="mt-10 flex flex-wrap items-center justify-center gap-6 text-xs text-gray-600">
            <span className="flex items-center gap-1.5">
              <Clock className="w-4 h-4" /> No commitment required
            </span>
            <span className="flex items-center gap-1.5">
              <Trophy className="w-4 h-4" /> #4 Day Spa in the U.S.
            </span>
          </div>
        </div>
      </section>

      {/* ========================================================
          SECTION 7 — FAQ
      ======================================================== */}
      <section className="bg-white py-16 px-6">
        <div className="max-w-3xl mx-auto">
          <motion.h2
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="text-2xl md:text-3xl font-bold text-[#113D33] text-center mb-10"
          >
            Questions? We&apos;ve got answers.
          </motion.h2>

          <div className="space-y-2">
            {faqList.map((faq, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 8 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.3, delay: i * 0.04 }}
                className="border-b border-gray-100"
              >
                <button
                  aria-expanded={openFaq === i}
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="w-full text-left py-5 flex items-center justify-between gap-4"
                >
                  <span className="font-semibold text-[#113D33] text-sm md:text-base">
                    {faq.question}
                  </span>
                  <motion.span
                    animate={{ rotate: openFaq === i ? 180 : 0 }}
                    transition={{ duration: 0.2 }}
                    className="shrink-0"
                  >
                    <ChevronDown className="w-5 h-5 text-gray-400" />
                  </motion.span>
                </button>

                <AnimatePresence>
                  {openFaq === i && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25 }}
                      className="overflow-hidden"
                    >
                      <div className="pb-5 text-sm text-gray-500 leading-relaxed">
                        {faq.answer}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ========================================================
          INSTAGRAM CALLOUT
      ======================================================== */}
      <InstagramCallout
        title="Stay in the know."
        subtitle="Follow @swaywellnessclub on Instagram for Sway Knox/Henderson opening news, build updates, and founding member moments."
      />

      {/* ========================================================
          FINAL CTA BANNER
      ======================================================== */}
      <section className="bg-[#113D33] py-16 px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="max-w-3xl mx-auto text-center"
        >
          <h2 className="text-2xl md:text-4xl font-bold text-white mb-4">
            Don&apos;t miss the founding rate.
          </h2>
          <p className="text-white/60 mb-8">
            Limited to the first 150 members. Once they&apos;re gone,
            they&apos;re gone.
          </p>
          <button
            onClick={SALES_OPEN ? scrollToRates : scrollToReserve}
            data-track={SALES_OPEN ? "founding-bottom-join" : "founding-bottom-reserve"}
            className="group inline-flex items-center gap-2 px-8 py-4 bg-white text-[#113D33] font-bold rounded-full uppercase hover:bg-[#F7F4E9] transition-all text-base md:text-lg"
          >
            {SALES_OPEN ? "See Founding Rates" : "Reserve Your Spot"}
            {SALES_OPEN ? (
              <ArrowUp className="w-4 h-4 group-hover:-translate-y-0.5 transition-transform" />
            ) : (
              <ArrowDown className="w-4 h-4 group-hover:translate-y-0.5 transition-transform" />
            )}
          </button>
        </motion.div>
      </section>
    </div>
  );
}
