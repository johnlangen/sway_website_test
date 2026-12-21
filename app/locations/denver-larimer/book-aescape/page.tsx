"use client";

import Link from "next/link";
import { useFlowTrack, useBookingDetail, trackStep } from "@/lib/ops/client";
import EmailSuggestion, { useEmailSuggestion } from "@/app/components/EmailSuggestion";
import { useWeekAvailability, weekIsoDays, toDayAvailability } from "@/lib/useWeekAvailability";
import { weekMonthLabel, monthAbbr, fullDayLabel } from "@/lib/weekLabel";
import { trackCrossSell } from "@/lib/trackCrossSell";
import { SwayCurve } from "../../../components/SwayCurve";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import NextAvailableBanner from "../NextAvailableBanner";
import { ReviewBadge } from "@/app/components/GoogleReviews";
import AwardLine from "@/app/components/AwardLine";
import { StickyFlowCTA } from "@/app/components/StickyFlowCTA";
import { LarimerParkingNote } from "@/app/components/LarimerParkingNote";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import { groupByPartOfDay, PartOfDayHeading } from "@/app/components/sessionGroups";
import { readGclid } from "@/lib/gclid";
import { readPartner, partnerParam } from "@/lib/partner";

/* ---------------------------------------------
   AESCAPE SESSION OPTIONS
--------------------------------------------- */

const AESCAPE_OPTIONS = [
  {
    // The Brady Protocol (Mindbody session type 2951, $69), launched
    // 2026-10-15. Copy is Aescape's approved wording; don't paraphrase it
    // (partner Terms). Deep-tissue by design, unlike our Signature massage.
    id: 2951,
    label: "The Brady Protocol",
    price: "$69",
    image: "/assets/brady-protocol-hero.jpg",
    minutes: 30,
    bestFor: "A new 30-minute session co-developed by Tom Brady and Aescape",
  },
  {
    id: 95,
    label: "15 Minute Express",
    price: "$49",
    image: "/assets/aescapeblog6.jpg",
    minutes: 15,
    bestFor: "Quick reset ",
  },
  {
    id: 92,
    label: "30 Minute Full Body",
    price: "$69",
    image: "/assets/aescapeblog2.jpg",
    minutes: 30,
    bestFor: "Full-body refresh",
  },
  {
    id: 94,
    label: "45 Minute Full Body",
    price: "$99",
    image: "/assets/aescapeblog3.jpg",
    minutes: 45,
    bestFor: "Deep recovery",
  },
  {
    id: 93,
    label: "60 Minute Full Body",
    price: "$139",
    image: "/assets/aescapeblog7.jpg",
    minutes: 60,
    bestFor: "Maximum results",
  },
] as const;

const MOST_POPULAR_ID: (typeof AESCAPE_OPTIONS)[number]["id"] = 93;
const BRADY_SESSION_ID: (typeof AESCAPE_OPTIONS)[number]["id"] = 2951;
const EXPRESS_SESSION_ID: (typeof AESCAPE_OPTIONS)[number]["id"] = 95;

/* ---------------------------------------------
   DATE HELPERS
--------------------------------------------- */

function formatISO(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function formatDayLabel(date: Date) {
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatTime12h(date: Date) {
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Format "11:00 AM – 11:30 AM" from a start Date + duration in minutes */
function formatTimeRange(start: Date, minutes: number) {
  const end = new Date(start.getTime() + minutes * 60_000);
  return `${formatTime12h(start)} – ${formatTime12h(end)}`;
}

function formatLocalDateTime(date: Date) {
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
}

function isSameDayISO(isoA: string, isoB: string) {
  return isoA === isoB;
}

function isWeekend(date: Date) {
  const day = date.getDay();
  return day === 0 || day === 6;
}

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
  }
}

function parseMindbodyDateTime(raw: string) {
  const hasTZ =
    raw.endsWith("Z") ||
    /[+-]\d{2}:\d{2}$/.test(raw) ||
    /[+-]\d{4}$/.test(raw);

  if (hasTZ) return new Date(raw);

  const [datePart, timePart = "00:00:00"] = raw.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh = 0, mm = 0, ss = 0] = timePart.split(":").map(Number);

  return new Date(y, m - 1, d, hh, mm, ss);
}


/* ---------------------------------------------
   GROUP TIMES
--------------------------------------------- */


/* ---------------------------------------------
   GENERATE TIMES
--------------------------------------------- */

function generateTimesFromWindows(
  windows: { start: string; bookableEnd: string }[]
) {
  const results: Date[] = [];

  windows.forEach((w) => {
    let cursor = parseMindbodyDateTime(w.start);
    const lastStart = parseMindbodyDateTime(w.bookableEnd);

    // ✅ Snap UP to the next 10-minute boundary (never backwards)
    const minutes = cursor.getMinutes();
    const remainder = minutes % 10;

    if (remainder !== 0) {
      cursor.setMinutes(minutes + (10 - remainder), 0, 0);
    } else {
      cursor.setSeconds(0, 0);
    }

    while (cursor <= lastStart) {
      results.push(new Date(cursor));
      cursor.setMinutes(cursor.getMinutes() + 10);
    }
  });

  return results;
}


/* ---------------------------------------------
   TIME DISPLAY (UI ONLY)
--------------------------------------------- */

function minutesOf(d: Date) {
  return d.getMinutes();
}

function filterPreferredTimes(all: Date[]) {
  // Prefer clean times first: :00 and :30 (premium/curated feel)
  const primary = all.filter((t) => {
    const m = minutesOf(t);
    return m === 0 || m === 30;
  });

  // If we have enough, use them.
  if (primary.length >= 8) return primary;

  // Otherwise, add :15 and :45
  const secondary = all.filter((t) => {
    const m = minutesOf(t);
    return m === 15 || m === 45;
  });

  const combined = [...primary, ...secondary];

  // If still sparse, show everything (never “hide” availability)
  if (combined.length < 6) return all;

  // Sort to keep chronological order
  combined.sort((a, b) => a.getTime() - b.getTime());
  return combined;
}

function withSelectedTimeIncluded(
  displayTimes: Date[],
  selectedTime: Date | null
) {
  if (!selectedTime) return displayTimes;
  const exists = displayTimes.some((t) => t.getTime() === selectedTime.getTime());
  if (exists) return displayTimes;
  const merged = [...displayTimes, selectedTime];
  merged.sort((a, b) => a.getTime() - b.getTime());
  return merged;
}

/* ---------------------------------------------
   EMAIL HELPERS
--------------------------------------------- */

function normalizeEmail(raw: string) {
  return raw.trim().toLowerCase();
}

function isValidEmail(raw: string) {
  const e = normalizeEmail(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

/* ---------------------------------------------
   SIMPLE CARD HELPERS (UX-only, not "validation")
--------------------------------------------- */

function onlyDigits(s: string) {
  return (s || "").replace(/[^\d]/g, "");
}

function luhnCheck(cardNumber: string) {
  const digits = onlyDigits(cardNumber);
  if (digits.length < 12) return false;

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let d = parseInt(digits[i], 10);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Minimal card brand detection for Mindbody's CardType field.
 * (You can expand later; this is enough for Visa/MC/Amex/Discover.)
 */
function detectCardType(cardNumberDigits: string) {
  const n = onlyDigits(cardNumberDigits);

  if (/^4/.test(n)) return "Visa";
  if (/^5[1-5]/.test(n) || /^2(2[2-9]|[3-6]\d|7[01]|720)/.test(n))
    return "MasterCard";
  if (/^3[47]/.test(n)) return "AmericanExpress";
  if (/^6(011|5)/.test(n) || /^64[4-9]/.test(n)) return "Discover";

  // Safe fallback (Mindbody may still accept if number is valid)
  return "Visa";
}

/* ---------------------------------------------
   UI: SMALL ICONS (NO LIBS)
--------------------------------------------- */

function IconLock(props: { className?: string }) {
  return (
    <svg
      className={props.className}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M7 10V8a5 5 0 0 1 10 0v2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M6.5 10h11A2.5 2.5 0 0 1 20 12.5v6A2.5 2.5 0 0 1 17.5 21h-11A2.5 2.5 0 0 1 4 18.5v-6A2.5 2.5 0 0 1 6.5 10Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M12 14v3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconSpark(props: { className?: string }) {
  return (
    <svg
      className={props.className}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8L12 2Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M4 14l.9 2.9L8 18l-3.1 1.1L4 22l-.9-2.9L0 18l3.1-1.1L4 14Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CardBrandPills() {
  const pill =
    "px-2.5 py-1 rounded-full border border-[#113D33]/20 bg-white/60 text-xs text-[#113D33]/80";
  return (
    <div className="flex flex-wrap gap-2 items-center">
      <span className={pill}>Visa</span>
      <span className={pill}>Mastercard</span>
      <span className={pill}>AmEx</span>
      <span className={pill}>Discover</span>
    </div>
  );
}

/* ---------------------------------------------
   PAGE
--------------------------------------------- */

type Step = "select" | "time" | "email" | "name" | "card" | "confirm" | "booking" | "done";
type CardContext = "create_account" | "add_card" | null;

/* ─── PROGRESS BAR ─── */

function ProgressBar({ step }: { step: Step }) {
  const displaySteps = ["Session", "Time", "Account", "Confirm"];

  const stepToIdx: Partial<Record<Step, number>> = {
    select: 0,
    time: 1,
    email: 2,
    card: 2,
    confirm: 3,
  };

  if (step === "booking" || step === "done") return null;

  const displayIdx = stepToIdx[step] ?? 0;
  const pct = ((displayIdx + 1) / displaySteps.length) * 100;

  return (
    <div className="animate-fade-in">
      <div className="h-1 rounded-full bg-[#113D33]/8 overflow-hidden">
        <div
          className="h-full bg-[#113D33] rounded-full transition-all duration-500 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="hidden sm:flex justify-between mt-2">
        {displaySteps.map((label, i) => (
          <span
            key={label}
            className={`text-[10px] uppercase tracking-wider transition-colors duration-300 ${
              i <= displayIdx
                ? "text-[#113D33] font-semibold"
                : "text-[#113D33]/25"
            }`}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function BookAescapePage() {
  const router = useRouter();
  const today = useMemo(() => new Date(), []);

  const [sessionTypeId, setSessionTypeId] = useState<
    (typeof AESCAPE_OPTIONS)[number]["id"]
  >(92);

  // Deep link: /locations/denver-larimer/book-aescape?session=brady
  // pre-selects The Brady Protocol (used by the landing page, email, ads).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const want = new URLSearchParams(window.location.search).get("session");
    if (want === "brady") setSessionTypeId(BRADY_SESSION_ID);
  }, []);

  const [weekStart, setWeekStart] = useState(today);
  const [selectedDate, setSelectedDate] = useState(formatISO(today));
  const [times, setTimes] = useState<Date[]>([]);
  const [selectedTime, setSelectedTime] = useState<Date | null>(null);

  const [email, setEmail] = useState("");
  // "Did you mean ...@gmail.com?" under the email field
  const emailCheck = useEmailSuggestion(email, "aescape", "booking");
  const [step, setStep] = useState<Step>("select");
  const fromFallbackRef = useRef(false);

  // Deep links that preselect a session, day and time and open on the time step:
  //   ?session=express&date=YYYY-MM-DD&at=HH:MM   massage confirmation's warm-up card
  //   ?session=45|60&date=…&at=…&go=1             /book's fallback on a full or thin
  //                                               massage/facial day (go=1: continue
  //                                               on its own, like tapping Continue)
  // The time is applied once that day's availability loads (see the times effect).
  const pendingTimeRef = useRef<string | null>(null);
  const autoContinueRef = useRef(false);
  const hadSavedEmailRef = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const LINKED: Record<string, (typeof AESCAPE_OPTIONS)[number]["id"]> = { express: EXPRESS_SESSION_ID, "30": 92, "45": 94, "60": 93 };
    const linked = LINKED[params.get("session") || ""];
    if (!linked) return;
    // Sent here by the Aescape times card on a full massage/facial day (/book, 12/21/2026 tracking).
    if (params.get("from") === "fallback") {
      fromFallbackRef.current = true;
      trackStep("aescape", "from-fallback", linked);
    }
    setSessionTypeId(linked);
    const date = params.get("date");
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const [y, m, d] = date.split("-").map(Number);
    setSelectedDate(date);
    setWeekStart(new Date(y, m - 1, d));
    const at = params.get("at");
    if (at && /^\d{2}:\d{2}$/.test(at)) {
      pendingTimeRef.current = `${date}T${at}`;
      autoContinueRef.current = params.get("go") === "1";
      try {
        hadSavedEmailRef.current = !!localStorage.getItem("sway_booking_email");
      } catch {
        hadSavedEmailRef.current = false;
      }
    }
    setStep("time");
  }, []);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // UI only: “recommended times” toggle
  const [showAllTimes, setShowAllTimes] = useState(false);

  // Card/account context
  const [cardContext, setCardContext] = useState<CardContext>(null);
  const [clientId, setClientId] = useState<string | null>(null);

  // Basic identity (required for AddClient; optional for UpdateClient)
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [mobilePhone, setMobilePhone] = useState("");

  // Returning client lookup returned blank FirstName/LastName (likely a stub
  // record from ClassPass/ResortPass/etc). Force a name-collection step and
  // PATCH the Mindbody record before booking so the appointment isn't nameless.
  const [needsNameUpdate, setNeedsNameUpdate] = useState(false);
  const [needsPhoneUpdate, setNeedsPhoneUpdate] = useState(false);
  const [nameSaving, setNameSaving] = useState(false);

  // Card flow flag
  const [cardSaving, setCardSaving] = useState(false);

  // Booking lock to prevent double booking on rapid clicks
  const bookingLock = useRef(false);

  // "For someone else" state
  const [forSomeoneElse, setForSomeoneElse] = useState(false);
  const [guestFirstName, setGuestFirstName] = useState("");
  const [guestLastName, setGuestLastName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [isSurprise, setIsSurprise] = useState(false);

  // Notification preferences
  const [marketingOptIn, setMarketingOptIn] = useState(true);

  // Membership state
  const SAVED_EMAIL_KEY = "sway_booking_email";
  const [isMember, setIsMember] = useState(false);
  const [memberTier, setMemberTier] = useState<string | null>(null);
  const [memberFirstName, setMemberFirstName] = useState<string | null>(null);
  const [hasAescapeMembership, setHasAescapeMembership] = useState(false);
  const [hasCardOnFile, setHasCardOnFile] = useState(false);
  const [homeLocation, setHomeLocation] = useState<string | null>(null);
  const [memberCheckDone, setMemberCheckDone] = useState(false);
  const [autoCheckDone, setAutoCheckDone] = useState(false);

  const saveEmail = (e: string) => { try { localStorage.setItem(SAVED_EMAIL_KEY, e); } catch {} };
  const clearSavedEmail = () => { try { localStorage.removeItem(SAVED_EMAIL_KEY); } catch {} };
  const handleSwitchAccount = () => {
    clearSavedEmail();
    setEmail(""); setClientId(null); setIsMember(false); setMemberTier(null);
    setMemberFirstName(null); setHasAescapeMembership(false); setHasCardOnFile(false);
    setHomeLocation(null); setMemberCheckDone(false);
    setCardContext(null);
    setStep("select");
  };

  // Uncontrolled card input refs (so card data is never in React state)
  const cardHolderRef = useRef<HTMLInputElement | null>(null);
  const cardNumberRef = useRef<HTMLInputElement | null>(null);
  const expMonthRef = useRef<HTMLSelectElement | null>(null);
  const expYearRef = useRef<HTMLSelectElement | null>(null);
  const postalCodeRef = useRef<HTMLInputElement | null>(null);
  // Billing address — required by Mindbody AVS Address verification
  const billingAddressRef = useRef<HTMLInputElement | null>(null);
  const billingCityRef = useRef<HTMLInputElement | null>(null);
  const billingStateRef = useRef<HTMLInputElement | null>(null);

  // Step refs (for mobile scroll anchoring)
  const selectRef = useRef<HTMLDivElement | null>(null);
  const emailRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const confirmRef = useRef<HTMLDivElement | null>(null);
  const bookingRef = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef<HTMLDivElement | null>(null);
  const didMountRef = useRef(false);

  const selectedOption = useMemo(
    () =>
      AESCAPE_OPTIONS.find((o) => o.id === sessionTypeId) ??
      AESCAPE_OPTIONS.find((o) => o.id === 92)!,
    [sessionTypeId]
  );

  function reportPurchaseConversion() {
    if (typeof window === "undefined") return;

    // Parse the drop-in price ("$49" → 49) for ad attribution
    const bookingValue = parseInt(String(selectedOption.price).replace(/\D/g, ""), 10) || 0;
    const txnTimestamp = Date.now();

    if (window.gtag) {
      // Main conversion (all bookings)
      window.gtag("event", "conversion", {
        send_to: "AW-17421817568/T3o8CK-LoukbEOCtr_NA",
        transaction_id: `aescape-${txnTimestamp}`,
        value: bookingValue,
        currency: "USD",
      });
      // Aescape-specific conversion
      window.gtag("event", "conversion", {
        send_to: "AW-17421817568/ZY8ECK7B0P0bEOCtr_NA",
        transaction_id: `aescape-${txnTimestamp}-svc`,
        value: bookingValue,
        currency: "USD",
      });
    }

    // GTM / GA4 visibility
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: "aescape_booking_complete",
      session_type: selectedOption.label,
      session_minutes: selectedOption.minutes,
      price: selectedOption.price,
      value: bookingValue,
      currency: "USD",
      ...partnerParam(),
    });
  }

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  const displayedTimes = useMemo(() => {
    const base = showAllTimes ? times : filterPreferredTimes(times);
    return withSelectedTimeIncluded(base, selectedTime);
  }, [showAllTimes, times, selectedTime]);

  const groupedTimes = useMemo(
    () => groupByPartOfDay(displayedTimes, (d) => d.getHours()),
    [displayedTimes]
  );

  const mindbodyBookingUrl = useMemo(() => {
    const siteId = process.env.NEXT_PUBLIC_MINDBODY_SITE_ID;
    if (!siteId) return null;
    return `https://clients.mindbodyonline.com/classic/ws?studioid=${siteId}&stype=-9`;
  }, []);

  const stepTitle = useMemo(() => {
    if (step === "select") return "Choose your session";
    if (step === "time") return "Choose a time";
    if (step === "email") return "Enter your email";
    if (step === "name") return "Confirm your name";
    if (step === "card") {
      return cardContext === "create_account"
        ? "Create your account"
        : "Payment details";
    }
    if (step === "confirm") return "Review and confirm";
    if (step === "booking") return "Booking your appointment";
    return "";
  }, [step, cardContext]);

  /* ---------------------------------------------
     DISABLE GLOBAL SCROLL-SNAP ON THIS PAGE (mobile fix)
  --------------------------------------------- */

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;

    const prevHtmlSnap = html.style.scrollSnapType;
    const prevBodySnap = body.style.scrollSnapType;

    // Prevent “snapping” into footer/other sections if your site uses scroll-snap globally.
    html.style.scrollSnapType = "none";
    body.style.scrollSnapType = "none";

    return () => {
      html.style.scrollSnapType = prevHtmlSnap;
      body.style.scrollSnapType = prevBodySnap;
    };
  }, []);

  /* ---------------------------------------------
     AUTO-CHECK SAVED EMAIL ON MOUNT
  --------------------------------------------- */

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem(SAVED_EMAIL_KEY) : null;
    if (!saved || autoCheckDone) return;
    setAutoCheckDone(true);
    setEmail(saved);
    setLoading(true);
    const savedClientId = typeof window !== "undefined" ? localStorage.getItem("sway_booking_client_id") : null;
    const url = `/api/membership/check?email=${encodeURIComponent(saved)}${savedClientId ? `&clientId=${savedClientId}` : ""}`;
    fetch(url)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (data?.multipleClients || !data || !data.found) { clearSavedEmail(); setEmail(""); setLoading(false); return; }
        setClientId(data.clientId ?? null);
        setIsMember(data.isMember ?? false);
        setMemberTier(data.tier ?? null);
        setMemberFirstName(data.firstName ?? null);
        setHasAescapeMembership(data.hasAescapeMembership ?? false);
        setHomeLocation(data.homeLocation ?? null);
        setHasCardOnFile(data.hasCardOnFile ?? false);
        setMemberCheckDone(true);

        // Flag returning clients missing name on file (stub records from
        // ClassPass/etc.) so the time-step CTA routes through "name" before
        // booking — see handleConfirmBooking for the manual-entry path.
        const lookedUpFirst = (data.firstName ?? "").trim();
        const lookedUpLast = (data.lastName ?? "").trim();
        const missingName = !lookedUpFirst || !lookedUpLast;
        const missingPhone = !!data.clientId && data.hasPhone === false;
        if (missingName || missingPhone) {
          setFirstName(lookedUpFirst);
          setLastName(lookedUpLast);
          if (missingName) setNeedsNameUpdate(true);
          if (missingPhone) setNeedsPhoneUpdate(true);
        }
      })
      .catch(() => { clearSavedEmail(); setEmail(""); })
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------------------------------------------
     MOBILE STEP SCROLL (UI ONLY)
  --------------------------------------------- */

  const stepContentRef = useRef<HTMLDivElement>(null);

  /* Scroll to top when step changes (keeps UI centered like massage/facial flow) */
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    // Move keyboard/screen-reader focus to the new step's content —
    // otherwise focus is lost when the previous step's button unmounts
    // (WCAG 2.4.3 Focus Order).
    stepContentRef.current?.focus({ preventScroll: true });
  }, [step]);

  /* ---------------------------------------------
     CARD FIELD CLEARING (important for safety)
  --------------------------------------------- */

  function clearCardRefs() {
    if (cardHolderRef.current) cardHolderRef.current.value = "";
    if (cardNumberRef.current) cardNumberRef.current.value = "";
    if (expMonthRef.current) expMonthRef.current.value = "";
    if (expYearRef.current) expYearRef.current.value = "";
    if (postalCodeRef.current) postalCodeRef.current.value = "";
    if (billingAddressRef.current) billingAddressRef.current.value = "";
    if (billingCityRef.current) billingCityRef.current.value = "";
    if (billingStateRef.current) billingStateRef.current.value = "";
  }

  // Clear card inputs whenever you leave the card step (back/confirm/etc.)
  useEffect(() => {
    if (step !== "card") {
      clearCardRefs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  function getCardPayloadFromRefs() {
    const cardHolder = (cardHolderRef.current?.value || "").trim();
    const cardNumberRaw = cardNumberRef.current?.value || "";
    const cardNumber = onlyDigits(cardNumberRaw);
    const expMonthRaw = (expMonthRef.current?.value || "").trim();
    const expYearRaw = (expYearRef.current?.value || "").trim();
    const postalCode = (postalCodeRef.current?.value || "").trim();
    const address = (billingAddressRef.current?.value || "").trim();
    const city = (billingCityRef.current?.value || "").trim();
    const state = (billingStateRef.current?.value || "").trim();

    const expMonth = expMonthRaw.padStart(2, "0"); // Mindbody can be picky
    const expYear = expYearRaw.length === 2 ? `20${expYearRaw}` : expYearRaw;

    const cardType = detectCardType(cardNumber);

    return { cardHolder, cardNumber, expMonth, expYear, postalCode, cardType, address, city, state };
  }

  function validateCardFields() {
    const { cardHolder, cardNumber, expMonth, expYear, postalCode, address, city, state } =
      getCardPayloadFromRefs();

    if (!cardHolder) return "Please enter the name on the card.";
    if (!cardNumber || cardNumber.length < 12)
      return "Please enter a valid card number.";
    if (!luhnCheck(cardNumber))
      return "Card number looks invalid. Please double-check.";
    if (!expMonth || Number(expMonth) < 1 || Number(expMonth) > 12)
      return "Please select a valid expiration month.";
    // Force full year UX (e.g. 2028) via dropdown, but keep the same payload fields/format
    if (!expYear || expYear.length < 4)
      return "Please select an expiration year (e.g., 2028).";

      // Expired card check (month-level, year may still be current)
      const now = new Date();
      const expY = Number(expYear);
      const expM = Number(expMonth);

      if (
        expY === now.getFullYear() &&
        expM < now.getMonth() + 1
      ) {
        return "This card appears to be expired.";
      }

    if (!address) return "Please enter your billing street address.";
    if (!city) return "Please enter your billing city.";
    if (!state) return "Please enter your billing state.";
    if (!postalCode || postalCode.length < 3)
      return "Please enter a valid ZIP/postal code.";

    return null;
  }

  /* ---------------------------------------------
     FETCH AVAILABILITY
  --------------------------------------------- */

  useEffect(() => {
    setLoading(true);
    setSelectedTime(null);
    setError(null);
    setShowAllTimes(false); // UI-only: reset “recommended” view when day/session changes

    // Ignore responses for a day/session the guest already moved off of (a
    // slow earlier fetch could otherwise overwrite the current day's times).
    let stale = false;
    fetch(
      `/api/aescape/availability?sessionTypeId=${sessionTypeId}&date=${selectedDate}`
    )
      .then((res) => res.json())
      .then((data) => {
        if (stale) return;
        if (!Array.isArray(data.windows)) {
          setTimes([]);
          setError("No availability for this day.");
          return;
        }
        setTimes(generateTimesFromWindows(data.windows));
      })
      .catch(() => {
        if (stale) return;
        setTimes([]);
        setError("Unable to load availability.");
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [sessionTypeId, selectedDate]);

  // Week-strip availability dots: one ?days=7 request per shown week.
  const weekAvail = useWeekAvailability(
    step === "time" ? `${sessionTypeId}|${formatISO(weekStart)}` : null,
    async () => {
      const res = await fetch(`/api/aescape/availability?sessionTypeId=${sessionTypeId}&date=${formatISO(weekStart)}&days=7`);
      if (!res.ok) return null;
      const data = await res.json();
      if (!Array.isArray(data.windows)) return null;
      const open = new Set(generateTimesFromWindows(data.windows).map((t) => formatISO(t)));
      return toDayAvailability(weekIsoDays(weekStart), open, !!data.partial);
    }
  );

  // Apply the deep-linked warm-up time once the right day's times are in.
  useEffect(() => {
    const want = pendingTimeRef.current;
    if (!want || times.length === 0 || formatISO(times[0]) !== want.slice(0, 10)) return;
    pendingTimeRef.current = null;
    const match = times.find(
      (t) =>
        `${formatISO(t)}T${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}` === want
    );
    if (match) setSelectedTime(match);
  }, [times]);

  /* ---------------------------------------------
     LOOKUP + BRANCH
  --------------------------------------------- */

  async function lookupClientByEmail(emailToCheck: string) {
    const res = await fetch(
      `/api/membership/check?email=${encodeURIComponent(emailToCheck)}`
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || "Client lookup failed.");
    }
    // Populate membership state from response
    let missingName = false;
    let missingPhone = false;
    if (data.found) {
      setIsMember(data.isMember ?? false);
      setMemberTier(data.tier ?? null);
      setMemberFirstName(data.firstName ?? null);
      setHasAescapeMembership(data.hasAescapeMembership ?? false);
      setHasCardOnFile(data.hasCardOnFile ?? false);
      setHomeLocation(data.homeLocation ?? null);
      setMemberCheckDone(true);

      const lookedUpFirst = (data.firstName ?? "").trim();
      const lookedUpLast = (data.lastName ?? "").trim();
      missingName = !lookedUpFirst || !lookedUpLast;
      missingPhone = !!data.clientId && data.hasPhone === false;
      // Prefill name so the name/phone step can save even if only phone is missing
      setFirstName(lookedUpFirst);
      setLastName(lookedUpLast);
      setNeedsNameUpdate(missingName);
      setNeedsPhoneUpdate(missingPhone);
    }
    return {
      found: data.found ?? false,
      client: data.clientId ? { Id: data.clientId } : null,
      hasCardOnFile: data.hasCardOnFile ?? false,
      missingName,
      missingPhone,
    };
  }

  /* ---------------------------------------------
     BOOKING
  --------------------------------------------- */

  async function bookWithConfirmClientId(resolvedClientId: string) {
    if (!selectedTime) {
      setError("Please select a time first.");
      setStep("select");
      return;
    }

    setStep("booking");

    /* Build appointment notes */
    // Prepend booker + timestamp so front desk can recover the booker name
    // from notes if Mindbody ever loses it on the client record.
    const fn = firstName.trim();
    const ln = lastName.trim();
    const bookerLabel = fn && ln ? `${fn} ${ln}` : email.trim() || "(unknown)";
    const bookedAt = new Date().toLocaleString("en-US", {
      timeZone: "America/Denver",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    const noteParts: string[] = [
      `Booked: ${bookerLabel} · ${bookedAt} MT — Aescape${sessionTypeId === BRADY_SESSION_ID ? " · BRADY PROTOCOL" : ""}`,
    ];
    if (forSomeoneElse && guestFirstName.trim() && guestPhone.trim()) {
      const guestName = `${guestFirstName.trim()} ${guestLastName.trim()}`.trim();
      noteParts.push(`BOOKING FOR: ${guestName}`, `Phone: ${guestPhone.trim()}`);
      if (guestEmail.trim()) noteParts.push(`Email: ${guestEmail.trim()}`);
      if (isSurprise) noteParts.push("⚠️ SURPRISE — do not contact guest");
    }
    const bookingNotes = noteParts.join(" | ");

    const bookRes = await fetch("/api/mindbody/book-appointment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: resolvedClientId,
        sessionTypeId,
        startDateTime: formatLocalDateTime(selectedTime),
        notes: bookingNotes,
        gclid: readGclid(),
        // Partner tag (e.g. the Maven Hotel page): nothing is added without one. lib/partner.ts
        ...readPartner(),
      }),
    });

    const bookData = await bookRes.json();

    if (!bookRes.ok) {
      throw new Error(
        bookData?.error || "Booking failed. Please try again or call us at (303) 476-6150."
      );
    }

    reportPurchaseConversion();
    setStep("done");


  }

  /** The time step's Continue (button and the go=1 deep link use the same path). */
  const continueFromTime = () => {
    setError(null);
    // Returning user missing FirstName/LastName -> collect name
    // before booking (PATCH lands at handleSaveNameAndContinue)
    if (memberCheckDone && clientId && (needsNameUpdate || needsPhoneUpdate)) {
      if (!hasCardOnFile) setCardContext("add_card");
      setStep("name");
      return;
    }
    // If returning user with card on file, skip email+card
    if (memberCheckDone && hasCardOnFile && clientId) {
      setStep("confirm");
      return;
    }
    // If returning user without card, go to card step
    if (memberCheckDone && clientId && !hasCardOnFile) {
      setCardContext("add_card");
      setStep("card");
      return;
    }
    setStep("email");
  };

  // go=1 deep link: once the linked time is selected and a saved guest's lookup has finished
  // (or failed), continue exactly like tapping Continue. Once per page load.
  useEffect(() => {
    if (!autoContinueRef.current || step !== "time" || !selectedTime) return;
    if (hadSavedEmailRef.current && !memberCheckDone && email !== "") return; // lookup still running
    autoContinueRef.current = false;
    continueFromTime();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, selectedTime, memberCheckDone, email]);

  // Booked after arriving from the /book Aescape times card (pairs with "from-fallback").
  useEffect(() => {
    if (step === "done" && fromFallbackRef.current) {
      fromFallbackRef.current = false;
      trackStep("aescape", "fallback-booked", sessionTypeId);
    }
  }, [step, sessionTypeId]);

  // First-party funnel (lib/ops): each step + the session picked (2951 = Brady) + errors + value.
  useFlowTrack("aescape", step, sessionTypeId, error, parseInt(String(selectedOption.price).replace(/\D/g, ""), 10) || 0);
  // Detail for the dashboard's Booking card (who they are, saved card or new, failed Book taps, going back). Watches state only.
  useBookingDetail("aescape", { step, cardContext, variant: sessionTypeId });

  /* ---------------------------------------------
     FUNNEL TRACKING
  --------------------------------------------- */

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dataLayer = window.dataLayer || [];

    const eventMap: Record<string, string> = {
      select: "booking_start",
      time: "booking_session_selected",
      email: "booking_time_selected",
      card: "booking_email_entered",
      confirm: "booking_card_entered",
      booking: "booking_confirmed",
      done: "booking_complete",
    };

    const eventName = eventMap[step];
    if (!eventName) return;

    const payload: Record<string, unknown> = {
      event: eventName,
      booking_flow: "aescape",
    };

    if (step === "email" && selectedTime) {
      payload.booking_date = selectedDate;
      payload.session_type = selectedOption.label;
      payload.session_minutes = selectedOption.minutes;
    }
    if (step === "card") {
      payload.client_type = cardContext === "create_account" ? "new" : "returning";
    }
    if (step === "done") {
      payload.service_name = selectedOption.label;
      payload.total_price = selectedOption.price;
    }

    window.dataLayer.push(payload);
  }, [step]);

  /* ---------------------------------------------
     STEP HANDLERS
  --------------------------------------------- */

  async function handleConfirmBooking() {
    setError(null);

    if (!selectedTime) {
      setError("Please select a time first.");
      setStep("select");
      return;
    }

    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) {
      setError("Please enter a valid email address.");
      return;
    }

    saveEmail(normalized);

    try {
      const lookup = await lookupClientByEmail(normalized);

      // CASE A: no account -> addclient route
      if (!lookup.found) {
        setCardContext("create_account");
        setClientId(null);
        setStep("card");
        return;
      }

      setClientId(String(lookup.client!.Id));

      // CASE B': returning client whose Mindbody record is missing first or
      // last name (stub from ClassPass/ResortPass/etc) — collect + PATCH the
      // name before booking so the appointment isn't nameless.
      if (lookup.missingName || lookup.missingPhone) {
        if (!lookup.hasCardOnFile) setCardContext("add_card");
        setStep("name");
        return;
      }

      // CASE B: email exists but no card -> updateclient route
      if (!lookup.hasCardOnFile) {
        setCardContext("add_card");
        setStep("card");
        return;
      }

      // Already has account + card + name -> go to confirm
      setStep("confirm");
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
      setStep("email");
    }
  }

  async function handleSaveNameAndContinue() {
    setError(null);

    if (!clientId) {
      setError("Missing client ID. Please start again.");
      setStep("email");
      return;
    }

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedPhone = mobilePhone.trim();

    if (!trimmedFirst || !trimmedLast) {
      setError("Please enter your first and last name.");
      return;
    }
    if (needsPhoneUpdate && trimmedPhone.replace(/\D/g, "").length < 10) {
      setError("Please enter a valid mobile phone number.");
      return;
    }

    setNameSaving(true);
    try {
      const res = await fetch("/api/mindbody/update-client", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          firstName: trimmedFirst,
          lastName: trimmedLast,
          ...(needsPhoneUpdate ? { mobilePhone: trimmedPhone } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "We couldn't save your name. Please try again.");
      }

      setMemberFirstName(trimmedFirst);
      setNeedsNameUpdate(false);
      setNeedsPhoneUpdate(false);

      if (hasCardOnFile) {
        setStep("confirm");
      } else {
        setCardContext("add_card");
        setStep("card");
      }
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setNameSaving(false);
    }
  }

  async function handleSaveCardAndContinue() {
    setError(null);

    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) {
      setError("Please enter a valid email address.");
      setStep("email");
      return;
    }

    if (!cardContext) {
      setError("Missing setup context. Please start again.");
      setStep("email");
      return;
    }

    const cardError = validateCardFields();
    if (cardError) {
      setError(cardError);
      return;
    }

    // Read card values once (uncontrolled -> one-shot)
    const { cardHolder, cardNumber, expMonth, expYear, postalCode, cardType, address, city, state } =
      getCardPayloadFromRefs();

    setCardSaving(true);

    try {
      let resolvedClientId: string | null = null;

      if (cardContext === "create_account") {
        if (!firstName.trim() || !lastName.trim()) {
          throw new Error("Please enter your first and last name.");
        }
        if (!mobilePhone.trim()) {
          throw new Error("Please enter your mobile phone number.");
        }

        const res = await fetch("/api/mindbody/add-client-with-card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: normalized,
            mobilePhone: mobilePhone.trim(),
            cardNumber,
            expMonth,
            expYear,
            postalCode,
            cardHolder,
            cardType, // ✅ important for Mindbody reliability
            address,
            city,
            state,
            sendPromotionalEmails: marketingOptIn,
            sendPromotionalTexts: marketingOptIn,
          }),
        });

        const data = await res.json();

        if (!res.ok) {
          // MB created the client but silently dropped the card —
          // switch to "add_card" mode so retries don't hit duplicate-email.
          if (data?.cardSaveFailed && data?.clientId) {
            setClientId(String(data.clientId));
            setCardContext("add_card");
          }
          throw new Error(
            data?.error ||
              "Unable to create your account. Please double-check your details."
          );
        }

        resolvedClientId = data.clientId != null ? String(data.clientId) : null;
        if (!resolvedClientId) {
          throw new Error(
            "Account created, but client ID was missing. Please try again."
          );
        }
      }

      if (cardContext === "add_card") {
        if (!clientId) {
          throw new Error("Missing client ID for card update.");
        }

        const res = await fetch("/api/mindbody/update-client-card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId,
            cardNumber,
            expMonth,
            expYear,
            postalCode,
            address,
            city,
            state,
            cardHolder,
            cardType, // ✅ important for Mindbody reliability
            firstName: firstName.trim(),
            lastName: lastName.trim(),
          }),
        });

        const data = await res.json();

        if (!res.ok) {
          throw new Error(
            data?.error || "Unable to save your card. Please try again."
          );
        }

        resolvedClientId = String(clientId);
      }

      // Clear card fields immediately
      clearCardRefs();

      setClientId(resolvedClientId);
      setStep("confirm");
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setCardSaving(false);
    }
  }

  async function handleFinalConfirmAndBook() {
    setError(null);

    if (!clientId) {
      setError("Missing client information. Please start again.");
      setStep("email");
      return;
    }

    if (bookingLock.current) return;
    bookingLock.current = true;

    try {
      await bookWithConfirmClientId(clientId);

      // Non-blocking: ensure existing clients have email notifications enabled
      if (cardContext !== "create_account" && clientId) {
        fetch("/api/mindbody/update-client-notifications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId,
            sendScheduleEmails: true,
            sendAccountEmails: true,
          }),
        }).catch(() =>
          console.error("Failed to update notification preferences")
        );
      }
    } catch (err: any) {
      setError(err.message || "Booking failed. Please try again or call us at (303) 476-6150.");
      setStep("confirm");
    } finally {
      bookingLock.current = false;
    }
  }

  function handleHeaderBack() {
    setError(null);
    if (step === "select") {
      router.push("/locations/denver-larimer/book");
      return;
    }
    if (step === "time") {
      setStep("select");
    } else if (step === "email") {
      setStep("time");
    } else if (step === "name") {
      // Backed out of name step — return to time (memberCheckDone) or email
      if (memberCheckDone && clientId) { setStep("time"); return; }
      setStep("email");
    } else if (step === "card") {
      // If user had email auto-filled, go back to time instead of email
      if (memberCheckDone && clientId) { setStep("time"); return; }
      setStep("email");
    } else if (step === "confirm") {
      // If user skipped email+card (returning with card on file), go back to time
      if (memberCheckDone && hasCardOnFile && clientId) { setStep("time"); return; }
      setStep("email");
    }
  }

  /* ---------------------------------------------
     RENDER HELPERS
  --------------------------------------------- */

  const summaryText = useMemo(() => {
    if (!selectedTime) return null;
    return `${selectedOption.label} • ${formatDayLabel(
      new Date(selectedDate + "T00:00:00")
    )} • ${formatTimeRange(selectedTime, selectedOption.minutes)}`;
  }, [selectedOption.label, selectedOption.minutes, selectedDate, selectedTime]);

  const confirmDetails = useMemo(() => {
    if (!selectedTime) return null;
    return {
      session: selectedOption.label,
      price: selectedOption.price,
      minutes: selectedOption.minutes,
      bestFor: selectedOption.bestFor,
      image: selectedOption.image,
      dateLabel: formatDayLabel(new Date(selectedDate + "T00:00:00")),
      timeLabel: formatTimeRange(selectedTime, selectedOption.minutes),
    };
  }, [selectedOption, selectedDate, selectedTime]);

  const emailNormalized = useMemo(() => normalizeEmail(email), [email]);

  // Exp dropdown options (UI-only; does not change payload format)
  const expMonthOptions = useMemo(
    () => Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")),
    []
  );
  const expYearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    return Array.from({ length: 12 }, (_, i) => String(currentYear + i));
  }, []);

  /* ---------------------------------------------
     RENDER
  --------------------------------------------- */

  const showHeader = step !== "done";

  const showHeaderBack =
    step === "select" || step === "time" || step === "email" || step === "name" || step === "card" || step === "confirm";

  return (
    <div className="min-h-screen bg-[#F7F4E9] font-vance snap-none">
      <HideFloatingWidgets />
      {/* Sticky top flow header */}
      {showHeader && (
        <div
          data-booking-header="true"
          className="sticky top-[56px] z-30 border-b border-[#113D33]/10 bg-[#F7F4E9]/95 backdrop-blur-md"
        >
          <div className="max-w-3xl mx-auto px-4 py-3">
            <div className="flex items-center justify-between mb-2">
              {showHeaderBack ? (
                <button
                  type="button"
                  onClick={handleHeaderBack}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-[#113D33] hover:bg-[#113D33]/5 active:bg-[#113D33]/10 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#113D33]/25"
                  aria-label="Go back"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                  <span className="font-medium">Back</span>
                </button>
              ) : (
                <span className="w-16" />
              )}
              <div className="text-sm font-semibold text-[#113D33]" aria-live="polite">
                {stepTitle}
              </div>
              <span className="w-16" />
            </div>
            <ProgressBar step={step} />
          </div>
        </div>
      )}

      {/* Extra bottom padding clears the sticky CTA bar on select/time steps. */}
      <div className={`px-4 pt-24 md:pt-28 ${step === "select" || step === "time" ? "pb-36" : "pb-20"}`}>
        <div ref={stepContentRef} tabIndex={-1} className="focus:outline-none max-w-3xl mx-auto text-center">
          {/* Persistent identity banner — members + remembered guests */}
          {memberCheckDone && clientId && ["select", "time", "email", "name", "card", "confirm"].includes(step) && (
            <div className={`mb-4 flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 ${isMember || hasAescapeMembership ? "bg-[#113D33] text-white" : "bg-white border border-[#113D33]/10 text-[#113D33]"}`}>
              {(isMember || hasAescapeMembership) && <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
              <p className="text-sm">
                <span className="font-bold">{memberFirstName ?? email}</span>
                {hasAescapeMembership && <> · <span className="font-semibold">Aescape Member</span></>}
                {isMember && !hasAescapeMembership && <> · <span className="capitalize font-semibold">{memberTier}</span> Member</>}
                {homeLocation && <span className={isMember || hasAescapeMembership ? "text-white/60 ml-1" : "text-[#113D33]/75 ml-1"}>· {homeLocation}</span>}
              </p>
              <button onClick={handleSwitchAccount} className={`text-xs underline underline-offset-2 ml-2 ${isMember || hasAescapeMembership ? "text-white/70 hover:text-white" : "text-[#113D33]/75 hover:text-[#113D33]"}`}>Switch</button>
            </div>
          )}

          {/* Hero — only on select step */}
          {step === "select" && (
            <>
              {/* Hero. Kept intentionally short on mobile (eyebrow, heading,
                  reviews) so the session cards are reachable without
                  scrolling; the pills and secondary links are desktop-only. */}
              <div className="mb-6 md:mb-12">
                <p className="text-sm md:text-base uppercase tracking-[0.2em] text-[#4A776D] mb-3 md:mb-4 animate-fade-in">
                  Sway Wellness Spa
                </p>
                <SwayCurve
                  width={150}
                  strokeWidth={2.2}
                  animate
                  className="hidden sm:block text-[#4A776D]/85 mx-auto mb-5 animate-fade-in"
                />
                <h1 className="text-3xl md:text-5xl font-semibold tracking-tight text-[#113D33] mb-3 md:mb-4 leading-tight animate-fade-in-up">
                  Aescape Robot Massage
                </h1>
                <p className="hidden sm:block text-base md:text-lg text-[#113D33]/75 max-w-xl mx-auto mb-4 animate-fade-in-up" style={{ animationDelay: "50ms" }}>
                  AI-powered precision massage that adapts to your body in real time.
                  Choose your session and reserve in under a minute.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4 mb-3 md:mb-4 animate-fade-in-up" style={{ animationDelay: "75ms" }}>
                  <ReviewBadge />
                  <span className="hidden sm:block opacity-30">|</span>
                  {/* TZR 2027 #1 in ClassPass's place (John 12/17) */}
                  <AwardLine where="book-aescape" short />
                </div>

                <div className="hidden sm:flex items-center justify-center gap-2 flex-wrap mb-6 animate-fade-in-up" style={{ animationDelay: "100ms" }}>
                  {["AI-Guided", "Personalized Pressure", "Zero Wait", "No Tipping"].map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#113D33]/10 bg-white/80 backdrop-blur-sm px-3.5 py-1.5 text-xs text-[#113D33]/75"
                    >
                      <IconSpark className="w-3 h-3 text-[#4A776D]" />
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="hidden sm:flex items-center justify-center gap-4 text-sm animate-fade-in-up" style={{ animationDelay: "150ms" }}>
                  <Link
                    href="/aescape"
                    className="text-[#113D33]/75 underline underline-offset-4 hover:text-[#113D33] transition"
                  >
                    Learn about Aescape
                  </Link>
                  <Link
                    href="/blog/aescape"
                    className="text-[#113D33]/75 underline underline-offset-4 hover:text-[#113D33] transition"
                  >
                    Read the blog
                  </Link>
                </div>
              </div>
            </>
          )}

          {step === "select" && (
            <div ref={selectRef}>
              {/* SESSION SELECTION */}
              <section className="mb-10 md:mb-12">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {AESCAPE_OPTIONS.map((opt) => {
                    const selected = sessionTypeId === opt.id;
                    const isPopular = opt.id === MOST_POPULAR_ID;
                    const isBrady = opt.id === BRADY_SESSION_ID;

                    return (
                      <button
                        aria-pressed={selected}
                        key={opt.id}
                        onClick={() => setSessionTypeId(opt.id)}
                        className={`group relative overflow-hidden rounded-2xl border transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 ${isBrady ? "sm:col-span-2 " : ""}${
                          selected
                            ? "border-[#113D33] bg-white shadow-xl ring-1 ring-[#113D33]/20 scale-[1.02]"
                            : "border-[#113D33]/10 bg-white/70 hover:bg-white hover:shadow-lg hover:-translate-y-1"
                        }`}
                      >
                        <div className={`relative w-full overflow-hidden ${isBrady ? "h-52 sm:h-64" : "h-44"}`}>
                          <Image
                            src={opt.image}
                            alt={isBrady ? "Tom Brady seated on the Aescape table" : opt.label}
                            fill
                            className="object-cover transition-transform duration-500 group-hover:scale-105"
                            priority={opt.id === BRADY_SESSION_ID}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent" />

                          {isPopular && (
                            <div className="absolute top-3 left-3 bg-white/90 backdrop-blur-sm text-[#113D33] text-[10px] uppercase tracking-wider font-semibold px-3 py-1 rounded-full">
                              Most popular
                            </div>
                          )}

                          {isBrady && (
                            <div className="absolute top-3 left-3 bg-white/90 backdrop-blur-sm text-[#113D33] text-[10px] uppercase tracking-wider font-semibold px-3 py-1 rounded-full">
                              New
                            </div>
                          )}

                          {selected && (
                            <div className="absolute top-3 right-3 bg-[#113D33] text-white text-[10px] uppercase tracking-wider font-semibold px-3 py-1 rounded-full flex items-center gap-1">
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                              Selected
                            </div>
                          )}

                          {/* Price overlay on image */}
                          <div className="absolute bottom-3 right-3">
                            <div className="bg-white/90 backdrop-blur-sm rounded-lg px-3 py-1.5 text-right">
                              <div className="text-sm font-bold text-[#113D33]">{opt.price}</div>
                              <div className="text-[10px] text-[#113D33]/75">{opt.minutes} min</div>
                            </div>
                          </div>
                        </div>

                        <div className="p-4 text-left">
                          <div className="font-semibold text-[#113D33]">
                            {opt.label}
                          </div>
                          <div className="text-sm text-[#113D33]/75 mt-0.5">
                            {opt.bestFor}
                          </div>
                          {hasAescapeMembership && !isBrady && (
                            <div className="text-xs text-[#4A776D] font-semibold mt-1">
                              Included in your Aescape membership
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <StickyFlowCTA
                show
                hint={`${selectedOption.label} · ${selectedOption.minutes} min · ${selectedOption.price}`}
              >
                <button
                  onClick={() => {
                    setError(null);
                    setStep("time");
                  }}
                  className="w-full py-3.5 rounded-full bg-[#113D33] text-white font-semibold hover:bg-[#0e3029] active:scale-[0.98] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 shadow-lg"
                >
                  Continue
                </button>
              </StickyFlowCTA>
            </div>
          )}

          {step === "time" && (
            <div>
              {/* Selected session summary chip */}
              <div className="mb-8 max-w-lg mx-auto bg-white/80 backdrop-blur-sm border border-[#113D33]/10 rounded-2xl p-4 flex items-center gap-4 shadow-sm">
                <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0">
                  <Image src={selectedOption.image} alt={selectedOption.label} fill className="object-cover" />
                </div>
                <div className="text-left">
                  <div className="font-semibold text-[#113D33] text-sm">{selectedOption.label}</div>
                  <div className="text-xs text-[#113D33]/75">{selectedOption.minutes} min · {selectedOption.price}</div>
                </div>
              </div>

              {/* DAY PICKER */}
              <section className="mb-10 md:mb-12">
                <h2 className="text-lg font-semibold text-[#113D33]/80 mb-1">Choose a Day</h2>
                <p aria-live="polite" className="text-sm text-[#113D33]/75 mb-4">
                  {weekMonthLabel(weekStart)}
                </p>

                <div className="flex items-center justify-center gap-1">
                  <button
                    onClick={() => setWeekStart(addDays(weekStart, -7))}
                    disabled={weekStart <= today}
                    className="p-2 rounded-full hover:bg-[#113D33]/5 disabled:opacity-20 transition-all duration-150"
                    aria-label="Previous week"
                  >
                    <svg className="w-5 h-5 text-[#113D33]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>

                  <div className="flex gap-1.5 overflow-x-auto scrollbar-hide px-1">
                    {weekDays.map((day) => {
                      const iso = formatISO(day);
                      const isPast = day < today && iso !== formatISO(today);
                      const selected = iso === selectedDate;
                      const avail = weekAvail[iso];
                      const dayName = day.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
                      const dayNum = day.getDate();

                      return (
                        <button
                          key={iso}
                          disabled={isPast}
                          aria-pressed={selected}
                          aria-label={`${fullDayLabel(day)}${avail === true ? ", open times" : avail === false ? ", fully booked" : ""}`}
                          onClick={() => setSelectedDate(iso)}
                          className={`${avail === false && !selected && !isPast ? "opacity-40 " : ""}flex flex-col items-center justify-center rounded-2xl px-3 py-2 min-w-[52px] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 ${
                            selected
                              ? "bg-[#113D33] text-white shadow-lg shadow-[#113D33]/20"
                              : isPast
                                ? "opacity-25 cursor-not-allowed"
                                : "bg-white text-[#113D33] shadow-sm hover:shadow-md hover:-translate-y-0.5"
                          }`}
                        >
                          <span className="text-[10px] font-semibold tracking-wider">{dayName}</span>
                          <span className="text-lg font-bold leading-tight">{dayNum}</span>
                          <span className="text-[9px] font-semibold tracking-wider uppercase opacity-80">{monthAbbr(day)}</span>
                          <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full mt-0.5 ${avail === true && !isPast ? (selected ? "bg-white" : "bg-[#4A776D]") : "bg-transparent"}`} />
                        </button>
                      );
                    })}
                  </div>

                  <button
                    onClick={() => setWeekStart(addDays(weekStart, 7))}
                    className="p-2 rounded-full hover:bg-[#113D33]/5 transition-all duration-150"
                    aria-label="Next week"
                  >
                    <svg className="w-5 h-5 text-[#113D33]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
              </section>

              {/* TIMES */}
              <section className="mb-8 md:mb-10 text-left">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <h2 className="text-lg font-semibold text-[#113D33]/80 text-center flex-1">
                    Choose a Time
                  </h2>

                  {!loading && !error && times.length > 0 && (
                    <button
                      onClick={() => setShowAllTimes((v) => !v)}
                      className="text-xs px-3.5 py-1.5 rounded-full border border-[#113D33]/10 bg-white/70 hover:bg-white transition-all focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                    >
                      {showAllTimes ? "Recommended" : "Show all"}
                    </button>
                  )}
                </div>

                {loading && (
                  <div role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-[#113D33]/75 animate-pulse">
                    <div className="w-4 h-4 rounded-full border-2 border-[#113D33]/15 border-t-[#113D33]/40 animate-spin" aria-hidden="true" />
                    Loading availability…
                  </div>
                )}
                {error && <p role="alert" className="text-center text-red-700">{error}</p>}

                {!loading &&
                  !error &&
                  groupedTimes.map(
                    (g) => (
                        <div key={g.key} className="mb-6">
                          <PartOfDayHeading part={g} className="mb-2.5" />

                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                            {g.items.map((time) => {
                              const isSelected = selectedTime?.getTime() === time.getTime();
                              return (
                                <button
                                  key={time.toISOString()}
                                  aria-pressed={isSelected}
                                  aria-label={formatTime12h(time)}
                                  onClick={() => setSelectedTime(time)}
                                  className={`py-2.5 rounded-xl border transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 text-sm ${
                                    isSelected
                                      ? "bg-[#113D33] text-white border-[#113D33] shadow-md"
                                      : "border-[#113D33]/10 bg-white/70 hover:bg-white hover:shadow-sm hover:-translate-y-0.5 text-[#113D33]"
                                  }`}
                                >
                                  {formatTime12h(time)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )
                  )}

                {!loading && !error && times.length === 0 && (
                  <div className="text-center text-[#113D33]/75">
                    <p>No times available for this day.</p>
                    {sessionTypeId && (
                      <NextAvailableBanner
                        type="aescape"
                        sessionTypeId={sessionTypeId}
                        currentDate={selectedDate}
                        onJumpToDate={(iso) => {
                          const [y, m, d] = iso.split("-").map(Number);
                          const target = new Date(y, m - 1, d);
                          setSelectedDate(iso);
                          setWeekStart(target);
                        }}
                      />
                    )}

                    {/* Massage cross-sell — banner style, direct substitute */}
                    <Link
                      href="/locations/denver-larimer/book"
                      className="mt-4 w-full flex items-center justify-center gap-2 rounded-xl border border-[#4A776D]/30 bg-[#4A776D]/5 hover:bg-[#4A776D]/10 px-4 py-3 text-sm font-semibold text-[#113D33] transition focus:outline-none focus:ring-2 focus:ring-[#4A776D]/30"
                    >
                      <span>Try <span className="text-[#4A776D]">Massage & Facials</span>, with a licensed massage therapist or esthetician</span>
                      <span className="text-[#4A776D]">&rarr;</span>
                    </Link>
                    <p className="mt-3 text-xs text-[#113D33]/75">
                      <Link href="/locations/denver-larimer/book-remedy-room" className="underline hover:text-[#4A776D] transition">Explore The Remedy Room</Link>. Sauna, cold plunge & more
                    </p>
                  </div>
                )}
              </section>

              {/* Primary CTA */}
              <StickyFlowCTA
                show={!!selectedTime}
                hint={selectedTime ? `${selectedOption.label} · ${formatDayLabel(new Date(selectedDate + "T00:00:00"))} · ${formatTime12h(selectedTime)}` : undefined}
              >
                <button
                  onClick={continueFromTime}
                  className="w-full py-3.5 rounded-full bg-[#113D33] text-white font-semibold hover:bg-[#0e3029] active:scale-[0.98] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 shadow-lg"
                >
                  Continue
                </button>
              </StickyFlowCTA>

              <div className="max-w-md mx-auto">
                <div className="text-center text-xs text-[#113D33]/75">
                  Prefer to book with staff?{" "}
                  <a
                    className="underline underline-offset-4 hover:text-[#113D33]/60 transition"
                    href="tel:3034766150"
                  >
                    Call (303) 476-6150
                  </a>
                </div>
              </div>
            </div>
          )}

          {step === "email" && (
            <div
              ref={emailRef}
              className="min-h-[calc(100vh-320px)] flex items-start justify-center"
            >
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up">
                <h2 className="text-xl font-semibold mb-2 text-center">
                  Enter your email to reserve
                </h2>
                <p className="text-sm text-[#113D33]/75 mb-4 text-center">
                  This helps us find (or create) your Mindbody account.
                </p>

                <div className="rounded-xl border border-[#113D33]/15 bg-white/70 p-4 mb-4">
                  <div className="flex items-start gap-3">
                    <IconLock className="w-5 h-5 text-[#113D33]/70 mt-0.5" />
                    <p className="text-sm text-[#113D33]/80 leading-relaxed">
                      We only use your email for booking confirmation and account
                      lookup.
                    </p>
                  </div>
                </div>

                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  inputMode="email"
                  autoComplete="email"
                  aria-label="Email address"
                  name="email"
                  placeholder="you@email.com"
                  className="w-full px-4 py-3 border rounded-xl mb-3 bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                />
                <EmailSuggestion check={emailCheck} onUse={setEmail} className="-mt-1 mb-3" />

                {error && <p className="text-red-700 text-sm mb-3" role="alert">{error}</p>}

                <button
                  disabled={!selectedTime || !isValidEmail(email)}
                  onClick={() => { if (emailCheck.holdSubmit()) return; handleConfirmBooking(); }}
                  className="w-full py-3 bg-[#113D33] text-white rounded-xl font-semibold disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                >
                  Continue
                </button>

                <button
                  onClick={() => {
                    setError(null);
                    setStep("select");
                  }}
                  className="w-full mt-3 py-3 rounded-xl border border-[#113D33]/25 bg-white/60 hover:bg-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                >
                  Back
                </button>
              </div>
            </div>
          )}

          {step === "name" && (
            <div className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up space-y-4">
                <h2 className="text-xl font-semibold text-center">{needsNameUpdate ? "Confirm your name" : "One quick thing"}</h2>
                <p className="text-sm text-[#113D33]/70">
                  We found your account but we&apos;re missing {needsNameUpdate && needsPhoneUpdate ? "your name and phone number" : needsNameUpdate ? "your name" : "a phone number"}. Please add it so we can confirm your appointment.
                </p>
                {needsNameUpdate && (
                <div>
                  <label className="block text-sm font-medium text-[#113D33] mb-1">
                    First name
                  </label>
                  <input
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full rounded-xl border border-[#113D33]/20 bg-white px-4 py-3 text-[#113D33] placeholder:text-[#113D33]/70 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 text-base"
                    autoComplete="given-name"
                    aria-label="First name"
                    autoFocus
                  />
                </div>
                )}
                {needsNameUpdate && (
                <div>
                  <label className="block text-sm font-medium text-[#113D33] mb-1">
                    Last name
                  </label>
                  <input
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full rounded-xl border border-[#113D33]/20 bg-white px-4 py-3 text-[#113D33] placeholder:text-[#113D33]/70 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 text-base"
                    autoComplete="family-name"
                    aria-label="Last name"
                  />
                </div>
                )}
                {needsPhoneUpdate && (
                <div>
                  <label className="block text-sm font-medium text-[#113D33] mb-1">
                    Mobile phone
                  </label>
                  <input
                    value={mobilePhone}
                    onChange={(e) => setMobilePhone(e.target.value)}
                    className="w-full rounded-xl border border-[#113D33]/20 bg-white px-4 py-3 text-[#113D33] placeholder:text-[#113D33]/70 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 text-base"
                    autoComplete="tel"
                    type="tel"
                    inputMode="tel"
                    placeholder="(303) 555-1234"
                    aria-label="Mobile phone"
                    autoFocus={!needsNameUpdate}
                  />
                </div>
                )}
                {error && (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                    {error}
                  </div>
                )}
                <button
                  disabled={nameSaving || (needsNameUpdate && (!firstName.trim() || !lastName.trim())) || (needsPhoneUpdate && mobilePhone.replace(/\D/g, "").length < 10)}
                  onClick={handleSaveNameAndContinue}
                  className="w-full rounded-full bg-[#113D33] text-white py-4 text-lg font-semibold hover:bg-[#0e3029] active:scale-[0.98] transition-all duration-200 disabled:opacity-30 disabled:active:scale-100 shadow-lg"
                >
                  {nameSaving ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      Saving…
                    </span>
                  ) : (
                    "Continue"
                  )}
                </button>
              </div>
            </div>
          )}

          {step === "card" && (
            <div
              ref={cardRef}
              className="min-h-[calc(100vh-320px)] flex items-start justify-center"
            >
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up">
                <h2 className="text-xl font-semibold mb-2 text-center">
                  {cardContext === "create_account"
                    ? "Create your account"
                    : "Add a card to your account"}
                </h2>

                <div className="rounded-2xl border border-[#113D33]/15 bg-white/70 p-4 mb-5">
                  <div className="flex items-start gap-3">
                    <IconLock className="w-5 h-5 text-[#113D33]/70 mt-0.5" />
                    <div>
                      <p className="text-sm text-[#113D33]/80 leading-relaxed">
                        No charge today. Your card is only used to{" "}
                        <span className="font-semibold">
                          hold the appointment
                        </span>{" "}
                        for late cancellation or no-show protection.
                      </p>
                      <div className="mt-3">
                        <CardBrandPills />
                      </div>
                    </div>
                  </div>
                </div>

                {cardContext === "create_account" && (
                  <div className="grid grid-cols-1 gap-3 mb-4">
                    <input
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      autoComplete="given-name"
                      name="firstName"
                      placeholder="First name"
                      aria-label="First name"
                      className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                    />
                    <input
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      autoComplete="family-name"
                      name="lastName"
                      placeholder="Last name"
                      aria-label="Last name"
                      className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                    />
                    <input
                      value={mobilePhone}
                      onChange={(e) => setMobilePhone(e.target.value)}
                      inputMode="tel"
                      autoComplete="tel"
                      name="mobilePhone"
                      placeholder="Mobile phone"
                      aria-label="Mobile phone"
                      className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                    />
                  </div>
                )}

                {/* Card fields (uncontrolled) */}
                <div className="grid grid-cols-1 gap-3 mb-4">
                  <input
                    ref={cardHolderRef}
                    autoComplete="off"
                    name="cc-name"
                    data-lpignore="true"
                    data-1p-ignore
                    placeholder="Name on card"
                    aria-label="Name on card"
                    className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                  />

                  <input
                    ref={cardNumberRef}
                    autoComplete="off"
                    name="cc-number"
                    data-lpignore="true"
                    data-1p-ignore
                    inputMode="numeric"
                    placeholder="Card number"
                    aria-label="Card number"
                    className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                  />

                  <div className="grid grid-cols-2 gap-3">
                    {/* Month dropdown (UI-only; still read via ref) */}
                    <select
                      ref={expMonthRef}
                      name="cc-exp-month"
                      autoComplete="off"
                      data-lpignore="true"
                      className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                      defaultValue=""
                      aria-label="Expiration month"
                    >
                      <option value="" disabled>
                        MM
                      </option>
                      {expMonthOptions.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>

                    {/* Year dropdown (forces full year, e.g. 2028) */}
                    <select
                      ref={expYearRef}
                      name="cc-exp-year"
                      autoComplete="off"
                      data-lpignore="true"
                      className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                      defaultValue=""
                      aria-label="Expiration year"
                    >
                      <option value="" disabled>
                        YYYY
                      </option>
                      {expYearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  <input
                    ref={billingAddressRef}
                    autoComplete="billing street-address"
                    data-lpignore="true"
                    data-1p-ignore
                    placeholder="Billing street address"
                    aria-label="Billing street address"
                    className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                  />

                  <div className="grid grid-cols-3 gap-3">
                    <input
                      ref={billingCityRef}
                      autoComplete="billing address-level2"
                      data-lpignore="true"
                      data-1p-ignore
                      placeholder="City"
                      aria-label="Billing city"
                      className="col-span-2 w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                    />
                    <input
                      ref={billingStateRef}
                      autoComplete="billing address-level1"
                      data-lpignore="true"
                      data-1p-ignore
                      placeholder="State"
                      maxLength={2}
                      aria-label="Billing state"
                      className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                    />
                  </div>

                  <input
                    ref={postalCodeRef}
                    autoComplete="billing postal-code"
                    name="postalCode"
                    data-lpignore="true"
                    data-1p-ignore
                    placeholder="ZIP"
                    aria-label="Billing ZIP code"
                    className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                  />
                </div>

                {/* Trust microcopy (simplified) */}
                <div className="rounded-xl border border-[#113D33]/10 bg-white/60 p-4 mb-4">
                  <div className="flex items-start gap-3 text-sm text-[#113D33]/80">
                    <IconSpark className="w-5 h-5 text-[#113D33]/70 mt-0.5" />
                    <span>We don’t charge today. This only reserves your slot.</span>
                  </div>
                </div>

                {cardContext === "create_account" && (
                  <label className="flex items-center gap-2 cursor-pointer mb-3">
                    <input
                      type="checkbox"
                      checked={marketingOptIn}
                      onChange={(e) => setMarketingOptIn(e.target.checked)}
                      className="w-4 h-4 rounded border-[#113D33]/30 text-[#113D33] focus:ring-[#113D33]/30"
                    />
                    <span className="text-sm text-[#113D33]/70">
                      Keep me updated on promotions and specials
                    </span>
                  </label>
                )}

                {error && <p className="text-red-700 text-sm mb-3" role="alert">{error}</p>}

                <button
                  onClick={handleSaveCardAndContinue}
                  disabled={cardSaving}
                  className="w-full py-3 bg-[#113D33] text-white rounded-xl font-semibold disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                >
                  {cardSaving ? "Saving…" : "Save & continue"}
                </button>

                <button
                  onClick={() => {
                    setError(null);
                    clearCardRefs();
                    setStep("email");
                  }}
                  className="w-full mt-3 py-3 rounded-xl border border-[#113D33]/25 bg-white/60 hover:bg-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                >
                  Back
                </button>

                <a
                  href="tel:3034766150"
                  className="block w-full text-center mt-3 py-3 rounded-xl border-2 border-[#113D33] text-[#113D33] font-semibold hover:bg-[#113D33] hover:text-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                >
                  Call to book: (303) 476-6150
                </a>

                <p className="text-xs opacity-80 mt-4 text-center">
                  Using: <span className="font-semibold">{emailNormalized}</span>
                </p>
              </div>
            </div>
          )}

          {step === "confirm" && (
            <div
              ref={confirmRef}
              className="min-h-[calc(100vh-320px)] flex items-start justify-center"
            >
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up">
                <h2 className="text-xl font-semibold mb-2 text-center">
                  Confirm your booking
                </h2>

                {/* Visual summary */}
                <div className="rounded-2xl border border-[#113D33]/15 bg-white/70 overflow-hidden mb-4">
                  <div className="relative h-40 w-full">
                    <Image
                      src={confirmDetails?.image || selectedOption.image}
                      alt={confirmDetails?.session || selectedOption.label}
                      fill
                      className="object-cover"
                    />
                    <div className="absolute inset-0 bg-black/20" />
                    <div className="absolute bottom-3 left-3 right-3">
                      <div className="inline-flex items-center gap-2 rounded-full bg-white/90 border border-[#113D33]/15 px-3 py-1 text-xs text-[#113D33]">
                        <IconSpark className="w-4 h-4" />
                        You’re almost done
                      </div>
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="text-sm uppercase tracking-wide opacity-80 mb-2">
                      Summary
                    </div>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="font-semibold text-[#113D33]">
                          {confirmDetails?.session}
                        </div>
                        <div className="text-sm text-[#113D33]/80 mt-1">
                          {confirmDetails?.dateLabel} • {confirmDetails?.timeLabel}
                        </div>
                        <div className="text-sm text-[#113D33]/70 mt-1">
                          {confirmDetails?.bestFor} • {confirmDetails?.minutes} min
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm opacity-80">
                          {confirmDetails?.price}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-sm text-[#113D33]/80 leading-relaxed mb-4">
                  We’ll reserve this appointment under{" "}
                  <span className="font-semibold">{emailNormalized}</span>. No
                  charge today. Your card is stored in Mindbody for no-show /
                  late cancellation protection.
                </p>

                {/* ── For someone else ───────────── */}
                <div className="border-t border-[#113D33]/10 pt-4 mb-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={forSomeoneElse}
                      onChange={(e) => {
                        setForSomeoneElse(e.target.checked);
                        if (!e.target.checked) {
                          setGuestFirstName("");
                          setGuestLastName("");
                          setGuestEmail("");
                          setGuestPhone("");
                          setIsSurprise(false);
                        }
                      }}
                      className="w-4 h-4 rounded border-[#113D33]/30 text-[#113D33] focus:ring-[#113D33]/30"
                    />
                    <span className="text-sm text-[#113D33]/70">
                      This booking is for someone else
                    </span>
                  </label>

                  {forSomeoneElse && (
                    <div className="mt-3 space-y-2.5 animate-fade-in">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Guest first name *"
                          value={guestFirstName}
                          onChange={(e) => setGuestFirstName(e.target.value)}
                          aria-label="Guest first name"
                          className="rounded-xl border border-[#113D33]/20 bg-white px-3 py-2.5 text-sm text-[#113D33] placeholder:text-[#113D33]/70 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                        />
                        <input
                          type="text"
                          placeholder="Guest last name"
                          value={guestLastName}
                          onChange={(e) => setGuestLastName(e.target.value)}
                          aria-label="Guest last name"
                          className="rounded-xl border border-[#113D33]/20 bg-white px-3 py-2.5 text-sm text-[#113D33] placeholder:text-[#113D33]/70 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                        />
                      </div>
                      <input
                        type="tel"
                        placeholder="Guest phone *"
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        aria-label="Guest phone"
                        className="w-full rounded-xl border border-[#113D33]/20 bg-white px-3 py-2.5 text-sm text-[#113D33] placeholder:text-[#113D33]/70 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                      />
                      <input
                        type="email"
                        placeholder="Guest email (optional)"
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        aria-label="Guest email"
                        className="w-full rounded-xl border border-[#113D33]/20 bg-white px-3 py-2.5 text-sm text-[#113D33] placeholder:text-[#113D33]/70 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                      />
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSurprise}
                          onChange={(e) => setIsSurprise(e.target.checked)}
                          className="w-4 h-4 rounded border-[#113D33]/30 text-[#113D33] focus:ring-[#113D33]/30"
                        />
                        <span className="text-xs text-[#113D33]/75">
                          This is a surprise · don&apos;t contact the guest
                        </span>
                      </label>
                    </div>
                  )}
                </div>

                {error && <p className="text-red-700 text-sm mb-3" role="alert">{error}</p>}

                <button
                  onClick={handleFinalConfirmAndBook}
                  className="w-full py-3 bg-[#113D33] text-white rounded-xl font-semibold disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                  disabled={bookingLock.current || (forSomeoneElse && (!guestFirstName.trim() || !guestPhone.trim()))}
                >
                  Confirm & book
                </button>

                <button
                  onClick={() => {
                    setError(null);
                    setStep("email");
                  }}
                  className="w-full mt-3 py-3 rounded-xl border border-[#113D33]/25 bg-white/60 hover:bg-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                >
                  Back
                </button>

                {mindbodyBookingUrl && (
                  <a
                    href={mindbodyBookingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block w-full text-center mt-3 py-3 rounded-xl border border-[#113D33]/25 bg-white/60 hover:bg-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                  >
                    Manage or book in Mindbody <span className="sr-only">(opens in new tab)</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {step === "booking" && (
            <div
              ref={bookingRef}
              className="min-h-[calc(100vh-320px)] flex items-start justify-center"
            >
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in">
                <p className="text-lg font-semibold text-[#113D33]">
                  Booking your appointment…
                </p>
                <p className="text-sm text-[#113D33]/70 mt-2">
                  Please don’t close this page.
                </p>

                <div className="mt-5 h-2 w-full rounded-full bg-white/60 border border-[#113D33]/10 overflow-hidden">
                  <div
                    className="h-full bg-[#113D33] animate-pulse"
                    style={{ width: "60%" }}
                  />
                </div>
              </div>
            </div>
          )}

          {step === "done" && (
            <div ref={doneRef} className="max-w-md mx-auto pt-10 pb-12">
              {/* Hero image with overlay */}
              <div className="relative rounded-2xl overflow-hidden mb-8 animate-fade-in">
                <div className="relative h-48 w-full">
                  <Image
                    src={selectedOption.image}
                    alt="Aescape"
                    fill
                    className="object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#113D33] via-[#113D33]/40 to-transparent" />
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <div className="animate-check-pop mb-3">
                      <div className="w-14 h-14 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center border border-white/30">
                        <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    </div>
                    <h2 className="text-2xl md:text-3xl font-bold text-white animate-fade-in-up">
                      You&apos;re booked!
                    </h2>
                  </div>
                </div>
              </div>

              {selectedTime && (
                <p className="text-[#113D33] font-semibold text-lg mb-1 animate-fade-in-up" style={{ animationDelay: "100ms" }}>
                  {selectedOption.label}
                </p>
              )}

              {selectedTime && (
                <p className="text-[#113D33]/75 text-sm mb-1 animate-fade-in-up" style={{ animationDelay: "150ms" }}>
                  {formatDayLabel(new Date(selectedDate + "T00:00:00"))} · {formatTimeRange(selectedTime, selectedOption.minutes)}
                </p>
              )}

              <p className="text-[#113D33]/75 text-sm mt-4 mb-4 animate-fade-in-up" style={{ animationDelay: "200ms" }}>
                Please arrive 15 minutes early. Check your email for confirmation. We&apos;ll see you soon.
              </p>

              <LarimerParkingNote className="mb-8 animate-fade-in-up" />

              {/* Cross-sell */}
              <div className="space-y-3 mb-8 animate-fade-in-up" style={{ animationDelay: "300ms" }}>
                <p className="text-xs uppercase tracking-[0.15em] font-semibold text-[#113D33]/75">
                  Complete your visit
                </p>
                <Link
                  href="/locations/denver-larimer/book"
                  onClick={() => trackCrossSell("aescape", "massage_facial")}
                  className="block w-full text-center rounded-full border-2 border-[#113D33] text-[#113D33] py-3 text-base font-semibold hover:bg-[#113D33] hover:text-white active:scale-[0.98] transition-all duration-200"
                >
                  Book a Massage or Facial
                </Link>
                <Link
                  href="/locations/denver-larimer/book-remedy-room"
                  onClick={() => trackCrossSell("aescape", "remedy_room")}
                  className="block w-full text-center rounded-full border-2 border-[#113D33] text-[#113D33] py-3 text-base font-semibold hover:bg-[#113D33] hover:text-white active:scale-[0.98] transition-all duration-200"
                >
                  Book Remedy Room
                </Link>
              </div>

              <Link
                href="/locations/denver-larimer"
                className="text-sm text-[#113D33]/75 hover:text-[#113D33] underline underline-offset-4 transition-colors"
              >
                Done · back to Sway Larimer
              </Link>

              <div className="mt-6">
                <a
                  href="tel:3034766150"
                  className="text-sm text-[#113D33]/75 hover:text-[#113D33] underline underline-offset-4 transition-colors"
                >
                  Questions? (303) 476-6150
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
