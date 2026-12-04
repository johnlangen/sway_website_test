"use client";

import Link from "next/link";
import { useFlowTrack, useBookingDetail, trackStep } from "@/lib/ops/client";
import EmailSuggestion, { useEmailSuggestion } from "@/app/components/EmailSuggestion";
import { useWeekAvailability, weekIsoDays, toDayAvailability } from "@/lib/useWeekAvailability";
import { weekMonthLabel, monthAbbr, fullDayLabel } from "@/lib/weekLabel";
import { trackCrossSell } from "@/lib/trackCrossSell";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SwayCurve } from "./SwayCurve";
import { groupByPartOfDay, PartOfDayHeading } from "./sessionGroups";
import { StickyFlowCTA } from "./StickyFlowCTA";
import { HideFloatingWidgets } from "./HideFloatingWidgets";
import {
  getClubLocation,
  type ClubLocationKey,
  type SaunaKey,
} from "@/lib/clubLocations";
import { parseWall, peakOverlap, type ApptInterval } from "@/lib/clubOccupancy";
import { myAccountUrl } from "@/lib/myAccount";
import { readGclid } from "@/lib/gclid";
import { fireClubAdsConversion } from "@/lib/clubAds";
import { CLUB_PAGES } from "@/lib/clubLocationPages";

/* ---------------------------------------------
   Sway Wellness Club — Remedy Lounge booking flow
   (RiNo + Central Park). Modeled on the Larimer
   Remedy Room flow, adapted for the 75-min Lounge
   with optional 25-min sauna sub-sessions (max 2)
   that run DURING the 75. Every Mindbody call is
   scoped to the club's own SiteId.
--------------------------------------------- */

/* ── DATE HELPERS ── */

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
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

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

/**
 * Mindbody sometimes returns datetimes WITHOUT a timezone offset. Force local
 * parsing when no offset/Z is present (same approach as the Larimer flow).
 */
function parseMindbodyDateTime(raw: string) {
  const hasTZ =
    raw.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(raw) || /[+-]\d{4}$/.test(raw);
  if (hasTZ) return new Date(raw);
  const [datePart, timePart = "00:00:00"] = raw.split("T");
  const [y, m, d] = datePart.split("-").map((n) => Number(n));
  const [hh = 0, mm = 0, ss = 0] = timePart.split(":").map((n) => Number(n));
  return new Date(y, (m || 1) - 1, d || 1, hh, mm, ss, 0);
}

/**
 * Build rolling entry start times from availability windows (degraded fallback
 * when the server couldn't gate by occupancy): starts every stepMin (25),
 * anchored at each window's start, mirroring generateWaveStarts on the server.
 * bookableEnd IS the last valid start: the windows come from a token-free
 * bookableitems call, where Mindbody already subtracts the service length (see
 * lib/clubOccupancy.ts — do not subtract the service block again).
 */
function generateTimesFromWindows(
  windows: { start: string; bookableEnd: string }[],
  stepMin: number
) {
  const results: Date[] = [];
  windows.forEach((w) => {
    const cursor = parseMindbodyDateTime(w.start);
    const lastStart = parseMindbodyDateTime(w.bookableEnd);
    while (cursor <= lastStart) {
      results.push(new Date(cursor));
      cursor.setMinutes(cursor.getMinutes() + stepMin);
    }
  });

  results.sort((a, b) => a.getTime() - b.getTime());
  const unique: Date[] = [];
  const seen = new Set<number>();
  for (const t of results) {
    const key = t.getTime();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(t);
    }
  }
  return unique;
}

/* ── EMAIL + CARD HELPERS ── */

function normalizeEmail(raw: string) {
  return raw.trim().toLowerCase();
}
function isValidEmail(raw: string) {
  const e = normalizeEmail(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}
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
function detectCardType(cardNumberDigits: string) {
  const n = onlyDigits(cardNumberDigits);
  if (/^4/.test(n)) return "Visa";
  if (/^5[1-5]/.test(n) || /^2(2[2-9]|[3-6]\d|7[01]|720)/.test(n)) return "MasterCard";
  if (/^3[47]/.test(n)) return "AmericanExpress";
  if (/^6(011|5)/.test(n) || /^64[4-9]/.test(n)) return "Discover";
  return "Visa";
}

/* ── ICONS ── */

function IconLock(props: { className?: string }) {
  return (
    <svg className={props.className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 10V8a5 5 0 0 1 10 0v2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6.5 10h11A2.5 2.5 0 0 1 20 12.5v6A2.5 2.5 0 0 1 17.5 21h-11A2.5 2.5 0 0 1 4 18.5v-6A2.5 2.5 0 0 1 6.5 10Z" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 14v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function IconSpark(props: { className?: string }) {
  return (
    <svg className={props.className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8L12 2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
function CardBrandPills() {
  const pill = "px-2.5 py-1 rounded-full border border-[#113D33]/20 bg-white/60 text-xs text-[#113D33]/80";
  return (
    <div className="flex flex-wrap gap-2 items-center">
      <span className={pill}>Visa</span>
      <span className={pill}>Mastercard</span>
      <span className={pill}>AmEx</span>
      <span className={pill}>Discover</span>
    </div>
  );
}

// Passive modalities included with every 75-min Remedy Lounge session (shown as
// a value band on the sauna step). The saunas are NOT here — they're the one
// thing the guest actively reserves.
const REMEDY_INCLUDED = [
  {
    label: "Cold Plunge",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3s-6 6.4-6 10.4a6 6 0 0012 0C18 9.4 12 3 12 3z" />
      </svg>
    ),
  },
  {
    label: "Compression Therapy",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 12h4l2.5-7 4 14 2.5-7H21" />
      </svg>
    ),
  },
  {
    label: "PEMF Recovery",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M13 3L5 13h6l-1 8 8-11h-6l1-7z" />
      </svg>
    ),
  },
];

function ImageCarousel({ images, alt }: { images: string[]; alt: string }) {
  const [index, setIndex] = useState(0);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    timeoutRef.current = setTimeout(() => {
      setIndex((i) => (i + 1) % images.length);
    }, 3000);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [index, images.length]);
  return (
    <div className="relative h-full w-full overflow-hidden">
      {images.map((src, i) => (
        <Image
          key={src}
          src={src}
          alt={alt}
          fill
          priority={i === 0}
          className={`object-cover transition-opacity duration-1000 ${i === index ? "opacity-100" : "opacity-0"}`}
        />
      ))}
    </div>
  );
}

type Step = "select" | "sauna" | "email" | "name" | "card" | "confirm" | "booking" | "done";
type CardContext = "create_account" | "add_card" | null;

function ProgressBar({ step, dark = false }: { step: Step; dark?: boolean }) {
  const displaySteps = ["Session", "Sauna", "Account", "Confirm"];
  const stepToIdx: Partial<Record<Step, number>> = {
    select: 0,
    sauna: 1,
    email: 2,
    card: 2,
    name: 2,
    confirm: 3,
  };
  if (step === "booking" || step === "done") return null;
  const displayIdx = stepToIdx[step] ?? 0;
  const pct = ((displayIdx + 1) / displaySteps.length) * 100;
  return (
    <div className="animate-fade-in">
      <div className={`h-1 rounded-full overflow-hidden ${dark ? "bg-white/10" : "bg-[#113D33]/8"}`}>
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out ${dark ? "bg-white" : "bg-[#113D33]"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="hidden sm:flex justify-between mt-2">
        {displaySteps.map((label, i) => (
          <span
            key={label}
            className={`text-[10px] uppercase tracking-wider transition-colors duration-300 ${
              dark
                ? i <= displayIdx ? "text-white font-semibold" : "text-white/25"
                : i <= displayIdx ? "text-[#113D33] font-semibold" : "text-[#113D33]/25"
            }`}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function ClubRemedyLoungeFlow({ clubKey }: { clubKey: ClubLocationKey }) {
  const router = useRouter();
  const club = getClubLocation(clubKey);

  // Config should always resolve for a valid club key; guard anyway.
  if (!club) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F4E9] text-[#113D33]">
        <p>This location is not available for online booking yet.</p>
      </div>
    );
  }

  const SITE_ID = club.siteId;
  const LOUNGE_ST = club.remedyLounge.sessionTypeId;
  const SERVICE_MIN = club.remedyLounge.serviceMinutes; // 75
  const SUB_SLOT_MIN = 25;
  const SUB_SLOTS = Math.floor(SERVICE_MIN / SUB_SLOT_MIN); // 3
  const basePath = `/locations/${club.key}`;
  // Display only: RiNo's Lounge has no PEMF mats since 12/3/2026 (lib/clubLocationPages.ts hasPemf)
  const hasPemf = CLUB_PAGES[club.key].hasPemf;
  const contactEmail = club.contactEmail;

  const today = useMemo(() => new Date(), []);
  // Booking floor is today (the clubs are fully on Mindbody as of July 1, 2026).
  const bookFloor = today;

  const [weekStart, setWeekStart] = useState(bookFloor);
  const [selectedDate, setSelectedDate] = useState(formatISO(bookFloor));
  const [times, setTimes] = useState<Date[]>([]);
  const [selectedTime, setSelectedTime] = useState<Date | null>(null);

  // Lounge occupancy for display ("N left"), keyed by slot epoch ms.
  const [slotMeta, setSlotMeta] = useState<
    Record<number, { booked: number; capacity: number }>
  >({});
  // Per-sauna booked windows + seat capacity, for gating the 25-min add-ons.
  const [saunaData, setSaunaData] = useState<
    Record<
      number,
      {
        capacity: number;
        appointments: ApptInterval[];
        cabins?: Record<string, ApptInterval[]>;
      }
    >
  >({});
  // False when the availability route couldn't read live occupancy (degraded to
  // ungated times). Drives a soft, non-blocking notice on the time picker.
  const [occupancyKnown, setOccupancyKnown] = useState(true);
  // Bumped to force an availability re-fetch (e.g. after a slot fills mid-booking).
  const [availabilityNonce, setAvailabilityNonce] = useState(0);

  // Per sub-slot sauna choice: null | sauna key. Length === SUB_SLOTS.
  const [saunaChoices, setSaunaChoices] = useState<(SaunaKey | null)[]>(
    () => Array.from({ length: SUB_SLOTS }, () => null)
  );
  // Per sub-slot preferred infrared cabin label (e.g. "Glow 2"), or null. Only
  // meaningful where the window's choice is "infrared". Length === SUB_SLOTS.
  // Soft preference: capacity is still gated by the pooled infrared count; this
  // just rides along to the booking notes for the front desk / whiteboard.
  const [saunaCabins, setSaunaCabins] = useState<(string | null)[]>(
    () => Array.from({ length: SUB_SLOTS }, () => null)
  );

  // Sauna add-on labels the booking route reported as failed (Lounge still booked).
  // Used to avoid claiming a sauna landed when it didn't.
  const [failedSaunaLabels, setFailedSaunaLabels] = useState<string[]>([]);

  const [email, setEmail] = useState("");
  // "Did you mean ...@gmail.com?" under the email field
  const emailCheck = useEmailSuggestion(email, "remedy_lounge", "booking");
  const [step, setStep] = useState<Step>("select");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cardContext, setCardContext] = useState<CardContext>(null);
  const [clientId, setClientId] = useState<string | null>(null);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [mobilePhone, setMobilePhone] = useState("");
  const [cardSaving, setCardSaving] = useState(false);

  const [needsNameUpdate, setNeedsNameUpdate] = useState(false);
  const [needsPhoneUpdate, setNeedsPhoneUpdate] = useState(false);
  const [nameSaving, setNameSaving] = useState(false);

  const bookingLock = useRef(false);

  const [forSomeoneElse, setForSomeoneElse] = useState(false);
  const [guestFirstName, setGuestFirstName] = useState("");
  const [guestLastName, setGuestLastName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [isSurprise, setIsSurprise] = useState(false);

  const [marketingOptIn, setMarketingOptIn] = useState(true);

  // MUST match the keys ClubServiceFlow (the /book hub) writes, so the
  // member picked at the hub carries into this flow. (They previously differed,
  // which let a stale saved email silently override the hub's selection.)
  const SAVED_EMAIL_KEY = `sway_club_booking_email_${club.key}`;
  const SAVED_CLIENT_KEY = `sway_club_booking_client_id_${club.key}`;
  const [isMember, setIsMember] = useState(false);
  const [memberTier, setMemberTier] = useState<string | null>(null);
  const [memberFirstName, setMemberFirstName] = useState<string | null>(null);
  const [hasRemedyMembership, setHasRemedyMembership] = useState(false);
  const [hasCardOnFile, setHasCardOnFile] = useState(false);
  const [homeLocation, setHomeLocation] = useState<string | null>(null);
  const [memberCheckDone, setMemberCheckDone] = useState(false);
  const [autoCheckDone, setAutoCheckDone] = useState(false);
  // When an email matches >1 Mindbody client on this site, the membership check
  // returns the list so we can ask "which one are you?" instead of crashing.
  const [multipleClients, setMultipleClients] = useState<
    { firstName: string; lastName: string; clientId: string }[] | null
  >(null);

  const saveEmail = (e: string) => { try { localStorage.setItem(SAVED_EMAIL_KEY, e); } catch {} };
  const saveClientId = (id: string) => { try { localStorage.setItem(SAVED_CLIENT_KEY, id); } catch {} };
  const clearSavedEmail = () => { try { localStorage.removeItem(SAVED_EMAIL_KEY); localStorage.removeItem(SAVED_CLIENT_KEY); } catch {} };
  const handleSwitchAccount = () => {
    clearSavedEmail();
    setEmail(""); setClientId(null); setIsMember(false); setMemberTier(null);
    setMemberFirstName(null); setHasRemedyMembership(false); setHasCardOnFile(false);
    setHomeLocation(null); setMemberCheckDone(false); setCardContext(null);
    setMultipleClients(null);
    setStep("select");
  };

  // Pricing: club Unlimited members (Remedy membership on this site) have the
  // Lounge included; spa-tier members (e.g. Larimer) pay the member rate;
  // everyone else pays the drop-in rate.
  const includedWithMembership = hasRemedyMembership;
  const displayPrice = includedWithMembership
    ? "Included"
    : isMember
    ? club.remedyLounge.memberPrice
    : club.remedyLounge.price;
  const bookingValue = includedWithMembership ? 0 : isMember ? 25 : 49;

  const cardHolderRef = useRef<HTMLInputElement | null>(null);
  const cardNumberRef = useRef<HTMLInputElement | null>(null);
  const expMonthRef = useRef<HTMLSelectElement | null>(null);
  const expYearRef = useRef<HTMLSelectElement | null>(null);
  const postalCodeRef = useRef<HTMLInputElement | null>(null);
  const billingAddressRef = useRef<HTMLInputElement | null>(null);
  const billingCityRef = useRef<HTMLInputElement | null>(null);
  const billingStateRef = useRef<HTMLInputElement | null>(null);
  const didMountRef = useRef(false);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );


  const mindbodyBookingUrl = useMemo(
    () => `https://clients.mindbodyonline.com/classic/ws?studioid=${SITE_ID}&stype=-9`,
    [SITE_ID]
  );

  const selectedSaunaCount = useMemo(
    () => saunaChoices.filter((c) => c !== null).length,
    [saunaChoices]
  );

  // Infrared cabin labels (e.g. Glow 1-3 at RiNo, Cabin 1-4 at CP). Empty if the
  // site has no per-cabin labels configured (then the cabin picker is hidden).
  const infraredCabins = useMemo(
    () => club!.saunas.find((s) => s.key === "infrared")?.cabins ?? [],
    [club]
  );
  const infraredSessionTypeId = useMemo(
    () => club!.saunas.find((s) => s.key === "infrared")?.sessionTypeId ?? null,
    [club]
  );

  // Set a window's sauna modality, clearing any cabin preference for that window
  // (a cabin only makes sense for the infrared modality, and a fresh pick should
  // not inherit a stale cabin from a previous choice).
  function setWindowModality(i: number, key: SaunaKey | null) {
    setSaunaChoices((prev) => prev.map((c, j) => (j === i ? key : c)));
    setSaunaCabins((prev) => prev.map((c, j) => (j === i ? null : c)));
  }
  // Toggle the preferred cabin for a window (tap again to clear).
  function setWindowCabin(i: number, cabin: string) {
    setSaunaCabins((prev) =>
      prev.map((c, j) => (j === i ? (c === cabin ? null : cabin) : c))
    );
  }

  /* Sauna rotation windows for the selected session: +0 / +25 / +50 from the
     Lounge start. Entry times are laid on a 25-min grid (same cadence as the
     sub-slots), so every guest's windows land on one shared lattice: windows
     from different sessions either coincide exactly or are disjoint. That
     alignment matters: Mindbody rejects a sauna appointment whose window
     CROSSES the start of an existing one, but stacks same-start appointments
     fine (verified live 2026-06-10, appts 38/42/43). */
  const saunaWindows = useMemo(() => {
    if (!selectedTime) return [] as Date[];
    return Array.from(
      { length: SUB_SLOTS },
      (_, i) => new Date(selectedTime.getTime() + i * SUB_SLOT_MIN * 60_000)
    );
  }, [selectedTime, SUB_SLOTS, SUB_SLOT_MIN]);

  /* Window times shift whenever the lounge time changes; stale picks must not
     carry over to different wall-clock windows. */
  useEffect(() => {
    setSaunaChoices(Array.from({ length: SUB_SLOTS }, () => null));
    setSaunaCabins(Array.from({ length: SUB_SLOTS }, () => null));
  }, [selectedTime, SUB_SLOTS]);

  const stepTitle = useMemo(() => {
    if (step === "select") return "Choose your time";
    if (step === "sauna") return "Reserve a sauna";
    if (step === "email") return "Enter your email";
    if (step === "name") return "Confirm your name";
    if (step === "card") return cardContext === "create_account" ? "Create your account" : "Payment details";
    if (step === "confirm") return "Review and confirm";
    if (step === "booking") return "Booking your appointment";
    return "";
  }, [step, cardContext]);

  /* Disable scroll snap */
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlSnap = html.style.scrollSnapType;
    const prevBodySnap = body.style.scrollSnapType;
    html.style.scrollSnapType = "none";
    body.style.scrollSnapType = "none";
    return () => {
      html.style.scrollSnapType = prevHtmlSnap;
      body.style.scrollSnapType = prevBodySnap;
    };
  }, []);

  /* Auto-check saved email on mount */
  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem(SAVED_EMAIL_KEY) : null;
    if (!saved || autoCheckDone) return;
    const savedClientId = typeof window !== "undefined" ? localStorage.getItem(SAVED_CLIENT_KEY) : null;
    setAutoCheckDone(true);
    setEmail(saved);
    setLoading(true);
    const url = `/api/membership/check?email=${encodeURIComponent(saved)}&siteId=${SITE_ID}${savedClientId ? `&clientId=${encodeURIComponent(savedClientId)}` : ""}`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.multipleClients || !data || !data.found) { clearSavedEmail(); setEmail(""); setLoading(false); return; }
        setClientId(data.clientId ?? null);
        if (data.clientId) saveClientId(String(data.clientId));
        setIsMember(data.isMember ?? false);
        setMemberTier(data.tier ?? null);
        setMemberFirstName(data.firstName ?? null);
        setHasRemedyMembership(data.hasRemedyMembership ?? false);
        setHasCardOnFile(data.hasCardOnFile ?? false);
        setHomeLocation(data.homeLocation ?? null);
        setMemberCheckDone(true);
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

  const stepContentRef = useRef<HTMLDivElement>(null);

  /* Scroll to top when step changes */
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    // Move keyboard/screen-reader focus to the new step's content —
    // otherwise focus is lost when the previous step's button unmounts
    // (WCAG 2.4.3 Focus Order). preventScroll keeps the smooth
    // scroll-to-top above as the only scroller.
    stepContentRef.current?.focus({ preventScroll: true });
  }, [step]);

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

  useEffect(() => {
    if (step !== "card") clearCardRefs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  function getCardPayloadFromRefs() {
    const cardHolder = (cardHolderRef.current?.value || "").trim();
    const cardNumber = onlyDigits(cardNumberRef.current?.value || "");
    const expMonthRaw = (expMonthRef.current?.value || "").trim();
    const expYearRaw = (expYearRef.current?.value || "").trim();
    const postalCode = (postalCodeRef.current?.value || "").trim();
    const address = (billingAddressRef.current?.value || "").trim();
    const city = (billingCityRef.current?.value || "").trim();
    const state = (billingStateRef.current?.value || "").trim();
    const expMonth = expMonthRaw.padStart(2, "0");
    const expYear = expYearRaw.length === 2 ? `20${expYearRaw}` : expYearRaw;
    const cardType = detectCardType(cardNumber);
    return { cardHolder, cardNumber, expMonth, expYear, postalCode, cardType, address, city, state };
  }

  function validateCardFields() {
    const { cardHolder, cardNumber, expMonth, expYear, postalCode, address, city, state } = getCardPayloadFromRefs();
    if (!cardHolder) return "Please enter the name on the card.";
    if (!cardNumber || cardNumber.length < 12) return "Please enter a valid card number.";
    if (!luhnCheck(cardNumber)) return "Card number looks invalid. Please double-check.";
    if (!expMonth || Number(expMonth) < 1 || Number(expMonth) > 12) return "Please select a valid expiration month.";
    if (!expYear || expYear.length < 4) return "Please select an expiration year (e.g., 2028).";
    const now = new Date();
    if (Number(expYear) === now.getFullYear() && Number(expMonth) < now.getMonth() + 1) {
      return "This card appears to be expired.";
    }
    if (!address) return "Please enter your billing street address.";
    if (!city) return "Please enter your billing city.";
    if (!state) return "Please enter your billing state.";
    if (!postalCode || postalCode.length < 3) return "Please enter a valid ZIP/postal code.";
    return null;
  }

  /* ── FETCH AVAILABILITY (Lounge) ── */
  useEffect(() => {
    setLoading(true);
    setSelectedTime(null);
    setSaunaChoices(Array.from({ length: SUB_SLOTS }, () => null));
    setSaunaCabins(Array.from({ length: SUB_SLOTS }, () => null));
    setSlotMeta({});
    setSaunaData({});
    setOccupancyKnown(true);
    setError(null);
    fetch(`/api/club/availability?siteId=${SITE_ID}&sessionTypeId=${LOUNGE_ST}&date=${selectedDate}`)
      .then((res) => res.json())
      .then((data) => {
        // Preferred path: occupancy-gated entry times. Keep full slots in the
        // list (rendered disabled) so the day's session times stay visible.
        if (Array.isArray(data.slots)) {
          setOccupancyKnown(data.occupancyKnown !== false);
          const meta: Record<number, { booked: number; capacity: number }> = {};
          const waves: Date[] = [];
          data.slots.forEach(
            (s: { start: string; booked: number; capacity: number; available: boolean }) => {
              const d = parseMindbodyDateTime(s.start);
              meta[d.getTime()] = { booked: s.booked, capacity: s.capacity };
              waves.push(d);
            }
          );
          setSlotMeta(meta);
          setTimes(waves);
          // saunas: { [sessionTypeId]: { capacity, appointments, cabins? } }
          const sd: Record<
            number,
            {
              capacity: number;
              appointments: ApptInterval[];
              cabins?: Record<string, ApptInterval[]>;
            }
          > = {};
          if (data.saunas && typeof data.saunas === "object") {
            for (const [k, v] of Object.entries(data.saunas)) {
              sd[Number(k)] = v as (typeof sd)[number];
            }
          }
          setSaunaData(sd);
          return;
        }
        // Fallback: ungated windows (degraded — book route still guards capacity).
        // Same 25-min entry grid as the server (must match SUB_SLOT_MIN so
        // sauna windows stay lattice-aligned across guests).
        if (Array.isArray(data.windows)) {
          setOccupancyKnown(false);
          setTimes(generateTimesFromWindows(data.windows, SUB_SLOT_MIN));
          return;
        }
        setTimes([]);
        setError("No availability for this day.");
      })
      .catch(() => {
        setTimes([]);
        setError("Unable to load availability.");
      })
      .finally(() => setLoading(false));
  }, [SITE_ID, LOUNGE_ST, SUB_SLOTS, selectedDate, availabilityNonce]);

  // Week-strip availability dots: one ?days=7 request per shown week; the
  // route applies the same room-cap gating as the day view.
  const weekAvail = useWeekAvailability(
    step === "select" ? `${SITE_ID}|${formatISO(weekStart)}` : null,
    async () => {
      const res = await fetch(`/api/club/availability?siteId=${SITE_ID}&sessionTypeId=${LOUNGE_ST}&date=${formatISO(weekStart)}&days=7`);
      if (!res.ok) return null;
      const data = await res.json();
      if (!Array.isArray(data.openDays)) return null;
      return toDayAvailability(weekIsoDays(weekStart), new Set<string>(data.openDays), !!data.partial);
    }
  );

  /* ── LOOKUP ── */
  // Returns either { multiple: [...] } when an email maps to several clients on
  // this site (and no specific one was requested), or the resolved lookup shape.
  async function lookupClientByEmail(
    emailToCheck: string,
    specificClientId?: string
  ): Promise<
    | { multiple: { firstName: string; lastName: string; clientId: string }[] }
    | {
        found: boolean;
        client: { Id: string } | null;
        hasCardOnFile: boolean;
        missingName: boolean;
        missingPhone: boolean;
      }
  > {
    const qs = specificClientId
      ? `&clientId=${encodeURIComponent(specificClientId)}`
      : "";
    const res = await fetch(
      `/api/membership/check?email=${encodeURIComponent(emailToCheck)}&siteId=${SITE_ID}${qs}`
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "Client lookup failed.");
    if (!specificClientId && data?.multipleClients?.length > 1) {
      return { multiple: data.multipleClients as { firstName: string; lastName: string; clientId: string }[] };
    }
    let missingName = false;
    let missingPhone = false;
    if (data.found) {
      setIsMember(data.isMember ?? false);
      setMemberTier(data.tier ?? null);
      setMemberFirstName(data.firstName ?? null);
      setHasRemedyMembership(data.hasRemedyMembership ?? false);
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

  /* ── SAUNA OCCUPANCY (per 25-min window) ── */
  // Capacity comes from config (always available); booked count from the live
  // appointments returned by the availability route. No data => treat as open.
  function saunaBookedAt(sessionTypeId: number, windowStart: Date): number {
    const appts = saunaData[sessionTypeId]?.appointments;
    if (!appts || appts.length === 0) return 0;
    const s = parseWall(formatLocalDateTime(windowStart));
    return peakOverlap(appts, s, s + SUB_SLOT_MIN * 60_000);
  }

  // Is a SPECIFIC infrared cabin already booked in this 25-min window? (cap 1
  // per cabin). No per-cabin data (degraded) => treat as open.
  function cabinTakenAt(cabinLabel: string, windowStart: Date): boolean {
    const appts =
      infraredSessionTypeId != null
        ? saunaData[infraredSessionTypeId]?.cabins?.[cabinLabel]
        : undefined;
    if (!appts || appts.length === 0) return false;
    const s = parseWall(formatLocalDateTime(windowStart));
    return peakOverlap(appts, s, s + SUB_SLOT_MIN * 60_000) >= 1;
  }

  /* ── BOOKING ── */
  function buildSaunaPayload() {
    if (!selectedTime) return [];
    const out: { sessionTypeId: number; startDateTime: string; cabin?: string }[] = [];
    saunaWindows.forEach((slotStart, i) => {
      const choice = saunaChoices[i];
      if (!choice) return;
      const sauna = club!.saunas.find((s) => s.key === choice);
      if (!sauna) return;
      const cabin = choice === "infrared" ? saunaCabins[i] : null;
      out.push({
        sessionTypeId: sauna.sessionTypeId,
        startDateTime: formatLocalDateTime(slotStart),
        ...(cabin ? { cabin } : {}),
      });
    });
    return out;
  }

  async function bookWithConfirmClientId(resolvedClientId: string) {
    if (!selectedTime) {
      setError("Please select a time first.");
      setStep("select");
      return;
    }
    setStep("booking");

    const fn = firstName.trim();
    const ln = lastName.trim();
    const bookerLabel = fn && ln ? `${fn} ${ln}` : email.trim() || "(unknown)";
    const bookedAt = new Date().toLocaleString("en-US", {
      timeZone: "America/Denver",
      month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
    });
    const saunaLabels = saunaWindows
      .map((w, i) => {
        const choice = saunaChoices[i];
        if (!choice) return null;
        const label = club!.saunas.find((s) => s.key === choice)?.label;
        const cabin = choice === "infrared" ? saunaCabins[i] : null;
        return `${label}${cabin ? ` · ${cabin}` : ""} (${formatTime12h(w)})`;
      })
      .filter(Boolean)
      .join(", ");
    const noteParts: string[] = [
      `Booked: ${bookerLabel} · ${bookedAt} MT — Remedy Lounge (${club!.label})`,
    ];
    if (saunaLabels) noteParts.push(`Sauna: ${saunaLabels}`);
    if (forSomeoneElse && guestFirstName.trim() && guestPhone.trim()) {
      const guestName = `${guestFirstName.trim()} ${guestLastName.trim()}`.trim();
      noteParts.push(`BOOKING FOR: ${guestName}`, `Phone: ${guestPhone.trim()}`);
      if (guestEmail.trim()) noteParts.push(`Email: ${guestEmail.trim()}`);
      if (isSurprise) noteParts.push("⚠️ SURPRISE — do not contact guest");
    }
    const bookingNotes = noteParts.join(" | ");

    const bookRes = await fetch("/api/club/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        siteId: SITE_ID,
        clientId: resolvedClientId,
        startDateTime: formatLocalDateTime(selectedTime),
        saunas: buildSaunaPayload(),
        notes: bookingNotes,
        gclid: readGclid(), // ad click id, attribution only
        // Reporting only (the /ops ledger): who booked. Never used to price or allow the booking.
        guest: includedWithMembership ? "member" : isMember ? "member-rate" : "guest",
      }),
    });

    const bookData = await bookRes.json();
    if (!bookRes.ok) {
      // The Lounge window filled between loading availability and booking. Send
      // the guest back to time selection and refresh so the full slot drops out,
      // rather than stranding them on the confirm step.
      if (bookRes.status === 409 && bookData?.loungeFull) {
        setSelectedTime(null);
        setError(bookData?.error || "That time just filled up. Please pick another time.");
        setAvailabilityNonce((n) => n + 1);
        setStep("select");
        return false;
      }
      // They already hold a Lounge visit that overlaps this one; the server says which and what to do.
      if (bookRes.status === 409 && bookData?.alreadyBooked) trackStep("remedy_lounge", "already-booked");
      throw new Error(bookData?.error || `Booking failed. Please try again or email us at ${club!.contactEmail}.`);
    }
    if (bookData?.partial && Array.isArray(bookData.failedSaunas) && bookData.failedSaunas.length) {
      // Lounge is booked; a sauna add-on didn't take. Don't block the booking,
      // but record the failures so the success screen doesn't claim they landed.
      console.warn("[club-book] sauna add-on(s) failed:", bookData.failedSaunas);
      // Counted when the guest is shown the "couldn't confirm your sauna" line (variant = which sauna).
      for (const s of bookData.failedSaunas) trackStep("remedy_lounge", "sauna-failed", String(s));
      setFailedSaunaLabels(bookData.failedSaunas.map((s: unknown) => String(s)));
    } else {
      setFailedSaunaLabels([]);
    }

    reportPurchaseConversion(resolvedClientId);
    setStep("done");
    return true;
  }

  function reportPurchaseConversion(bookedClientId?: string | number | null) {
    if (typeof window === "undefined") return;
    const w = window as any;
    // Google Ads: the club's OWN lounge conversion, and only for guests who aren't members (a
    // member's visit isn't an acquisition). Nothing fires where the club has no label set.
    const adsConversionSent =
      !isMember && !hasRemedyMembership
        ? fireClubAdsConversion(club, "lounge", {
            value: bookingValue,
            transactionId: `${bookedClientId ?? "guest"}-${Date.now()}`,
          })
        : false;
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({
      event: "remedy_lounge_booking_complete",
      service_name: "Remedy Lounge",
      booking_location: club!.label,
      price: bookingValue,
      is_member: isMember || hasRemedyMembership,
      value: bookingValue,
      currency: "USD",
      ads_conversion_sent: adsConversionSent,
    });
  }

  // First-party funnel (lib/ops): each step + errors shown + value at done.
  useFlowTrack("remedy_lounge", step, null, error, bookingValue);
  // The "closer to closing? call us" line under the times: counted once when first shown
  const lateCallShown = useRef(false);
  useEffect(() => {
    if (lateCallShown.current || step !== "select" || loading || error || times.length === 0) return;
    lateCallShown.current = true;
    trackStep("remedy_lounge", "late-call-shown", clubKey);
  }, [step, loading, error, times.length, clubKey]);
  // Detail for the dashboard's Booking card (who they are, saved card or new, failed Book taps, going back). Watches state only.
  useBookingDetail("remedy_lounge", { step, cardContext, lookup: multipleClients && multipleClients.length > 1 ? "multiple" : null });

  /* ── FUNNEL TRACKING ── */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = window as any;
    w.dataLayer = w.dataLayer || [];
    const eventMap: Record<string, string> = {
      select: "booking_start",
      // Arriving at a step means the previous step's action just completed.
      // time_selected fires on sauna arrival because EVERY path passes through
      // it; recognized members skip the email/card steps entirely, so hanging
      // time_selected on email arrival undercounted the member path.
      sauna: "booking_time_selected",
      email: "booking_addons_selected",
      card: "booking_email_entered",
      confirm: "booking_card_entered",
      booking: "booking_confirmed",
      done: "booking_complete",
    };
    const eventName = eventMap[step];
    if (!eventName) return;
    const payload: Record<string, unknown> = {
      event: eventName,
      booking_flow: "remedy_lounge",
      booking_location: club!.label,
    };
    if (step === "done") {
      payload.service_name = "Remedy Lounge";
      payload.total_price = bookingValue;
      payload.is_member = isMember || hasRemedyMembership;
    }
    w.dataLayer.push(payload);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── STEP HANDLERS ── */
  function advanceFromSauna() {
    setError(null);
    if (memberCheckDone && clientId && (needsNameUpdate || needsPhoneUpdate)) {
      if (!hasCardOnFile) setCardContext("add_card");
      setStep("name");
      return;
    }
    if (memberCheckDone && hasCardOnFile && clientId) { setStep("confirm"); return; }
    if (memberCheckDone && clientId && !hasCardOnFile) {
      setCardContext("add_card");
      setStep("card");
      return;
    }
    setStep("email");
  }

  // Branch to the right next step once we have a single resolved lookup.
  function proceedAfterLookup(lookup: {
    found: boolean;
    client: { Id: string } | null;
    hasCardOnFile: boolean;
    missingName: boolean;
    missingPhone: boolean;
  }) {
    if (!lookup.found || !lookup.client) {
      setCardContext("create_account");
      setClientId(null);
      setStep("card");
      return;
    }
    setClientId(String(lookup.client.Id));
    saveClientId(String(lookup.client.Id));
    if (lookup.missingName || lookup.missingPhone) {
      if (!lookup.hasCardOnFile) setCardContext("add_card");
      setStep("name");
      return;
    }
    if (!lookup.hasCardOnFile) {
      setCardContext("add_card");
      setStep("card");
      return;
    }
    setStep("confirm");
  }

  async function handleConfirmEmail() {
    setError(null);
    setMultipleClients(null);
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
      if ("multiple" in lookup) {
        // Email maps to several accounts on this site — ask which one.
        setMultipleClients(lookup.multiple);
        return;
      }
      proceedAfterLookup(lookup);
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
      setStep("email");
    }
  }

  // Guest picked which account is theirs from the multi-match list.
  async function handleSelectClient(selectedClientId: string) {
    setError(null);
    setLoading(true);
    try {
      const lookup = await lookupClientByEmail(normalizeEmail(email), selectedClientId);
      setMultipleClients(null);
      if ("multiple" in lookup) {
        setCardContext("create_account");
        setClientId(null);
        setStep("card");
        return;
      }
      proceedAfterLookup(lookup);
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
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
        body: JSON.stringify({ clientId, firstName: trimmedFirst, lastName: trimmedLast, siteId: SITE_ID, ...(needsPhoneUpdate ? { mobilePhone: trimmedPhone } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "We couldn't save your name. Please try again.");
      setMemberFirstName(trimmedFirst);
      setNeedsNameUpdate(false);
      setNeedsPhoneUpdate(false);
      if (hasCardOnFile) setStep("confirm");
      else { setCardContext("add_card"); setStep("card"); }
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
    const { cardHolder, cardNumber, expMonth, expYear, postalCode, cardType, address, city, state } = getCardPayloadFromRefs();
    setCardSaving(true);
    try {
      let resolvedClientId: string | null = null;
      if (cardContext === "create_account") {
        if (!firstName.trim() || !lastName.trim()) throw new Error("Please enter your first and last name.");
        if (!mobilePhone.trim()) throw new Error("Please enter your mobile phone number.");
        const res = await fetch("/api/mindbody/add-client-with-card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: normalized,
            mobilePhone: mobilePhone.trim(),
            cardNumber, expMonth, expYear, postalCode, cardHolder, cardType, address, city, state,
            sendPromotionalEmails: marketingOptIn,
            sendPromotionalTexts: marketingOptIn,
            siteId: SITE_ID,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data?.cardSaveFailed && data?.clientId) {
            setClientId(String(data.clientId));
            setCardContext("add_card");
          }
          throw new Error(data?.error || "Unable to create your account. Please double-check your details.");
        }
        resolvedClientId = data.clientId != null ? String(data.clientId) : null;
        if (!resolvedClientId) throw new Error("Account created, but client ID missing.");
      }
      if (cardContext === "add_card") {
        if (!clientId) throw new Error("Missing client ID for card update.");
        const res = await fetch("/api/mindbody/update-client-card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId, cardNumber, expMonth, expYear, postalCode, cardHolder, cardType, address, city, state,
            firstName: firstName.trim(), lastName: lastName.trim(), siteId: SITE_ID,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Unable to save your card. Please try again.");
        resolvedClientId = String(clientId);
      }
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
      const booked = await bookWithConfirmClientId(clientId);
      if (booked && cardContext !== "create_account" && clientId) {
        fetch("/api/mindbody/update-client-notifications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientId, sendScheduleEmails: true, sendAccountEmails: true, siteId: SITE_ID }),
        }).catch(() => console.error("Failed to update notification preferences"));
      }
    } catch (err: any) {
      setError(err.message || `Booking failed. Please try again or email us at ${club!.contactEmail}.`);
      setStep("confirm");
    } finally {
      bookingLock.current = false;
    }
  }

  function handleHeaderBack() {
    setError(null);
    if (step === "select") { router.push(`${basePath}/book?view=services`); return; }
    if (step === "sauna") { setStep("select"); return; }
    if (step === "email") { setStep("sauna"); return; }
    if (step === "name") { setStep(memberCheckDone && clientId ? "sauna" : "email"); return; }
    if (step === "card") { setStep(memberCheckDone && clientId ? "sauna" : "email"); return; }
    if (step === "confirm") { setStep(memberCheckDone && hasCardOnFile && clientId ? "sauna" : "email"); return; }
  }

  // "Book another session" from the done screen: reset the selection back to the
  // time picker (refreshing availability) but keep the guest's resolved account
  // so they don't re-enter their email/card.
  function handleBookAnother() {
    setError(null);
    setSelectedTime(null);
    setSaunaChoices(Array.from({ length: SUB_SLOTS }, () => null));
    setSaunaCabins(Array.from({ length: SUB_SLOTS }, () => null));
    setFailedSaunaLabels([]);
    setForSomeoneElse(false);
    setGuestFirstName(""); setGuestLastName(""); setGuestEmail(""); setGuestPhone("");
    setIsSurprise(false);
    bookingLock.current = false;
    setAvailabilityNonce((n) => n + 1);
    setStep("select");
  }

  const summaryText = useMemo(() => {
    if (!selectedTime) return null;
    const saunaBit = selectedSaunaCount ? ` • ${selectedSaunaCount} sauna add-on${selectedSaunaCount > 1 ? "s" : ""}` : "";
    return `Remedy Lounge • ${formatDayLabel(new Date(selectedDate + "T00:00:00"))} • ${formatTimeRange(selectedTime, SERVICE_MIN)}${saunaBit}`;
  }, [selectedDate, selectedTime, SERVICE_MIN, selectedSaunaCount]);

  const emailNormalized = useMemo(() => normalizeEmail(email), [email]);

  const expMonthOptions = useMemo(
    () => Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")),
    []
  );
  const expYearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    return Array.from({ length: 12 }, (_, i) => String(currentYear + i));
  }, []);

  const showHeader = step !== "done";
  const showHeaderBack = ["select", "sauna", "email", "name", "card", "confirm"].includes(step);
  // Two-tone redesign (2026-07-01): the page chrome is cream on every step and
  // the dark green lives only in the select-step hero panel, so the functional
  // pickers read on high contrast. isDarkStep stays wired (set to a step check
  // to bring the immersive dark chrome back) but is now always false.
  const isDarkStep = false;
  const hasStickyCta = step === "select" || step === "sauna";

  return (
    <div className={`min-h-screen font-vance snap-none ${isDarkStep ? "bg-gradient-to-b from-[#0e2b24] via-[#113D33] to-[#0b1f1a]" : "bg-[#F7F4E9]"}`}>
      <HideFloatingWidgets />
      {showHeader && (
        <div
          data-booking-header="true"
          className={`sticky top-[56px] z-30 border-b backdrop-blur-md ${isDarkStep ? "border-white/10 bg-[#113D33]/90" : "border-[#113D33]/10 bg-[#F7F4E9]/95"}`}
        >
          <div className="max-w-3xl mx-auto px-4 py-3">
            <div className="flex items-center justify-between mb-2">
              {showHeaderBack ? (
                <button
                  type="button"
                  onClick={handleHeaderBack}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-all duration-150 focus:outline-none focus:ring-2 ${isDarkStep ? "text-white hover:bg-white/10 active:bg-white/15 focus:ring-white/25" : "text-[#113D33] hover:bg-[#113D33]/5 active:bg-[#113D33]/10 focus:ring-[#113D33]/25"}`}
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
              <div className={`text-sm font-semibold ${isDarkStep ? "text-white" : "text-[#113D33]"}`} aria-live="polite">{stepTitle}</div>
              <span className="w-16" />
            </div>
            <ProgressBar step={step} dark={isDarkStep} />
          </div>
        </div>
      )}

      {/* Extra bottom padding clears the sticky CTA bar on select/sauna steps. */}
      <div className={`px-4 pt-24 md:pt-28 ${hasStickyCta ? "pb-36" : "pb-20"}`}>
        <div ref={stepContentRef} tabIndex={-1} className="focus:outline-none max-w-3xl mx-auto text-center">
          {/* Identity banner */}
          {memberCheckDone && clientId && ["select", "sauna", "email", "name", "card", "confirm"].includes(step) && (
            <div className={`mb-4 flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 ${
              isMember || hasRemedyMembership
                ? isDarkStep ? "bg-white/10 border border-white/15 text-white" : "bg-[#113D33] text-white"
                : isDarkStep ? "bg-white/5 border border-white/10 text-white" : "bg-white border border-[#113D33]/10 text-[#113D33]"
            }`}>
              {(isMember || hasRemedyMembership) && <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
              <p className="text-sm">
                <span className="font-bold">{memberFirstName ?? email}</span>
                {hasRemedyMembership && <> · <span className="font-semibold">Remedy Lounge Member</span></>}
                {isMember && !hasRemedyMembership && <> · <span className="capitalize font-semibold">{memberTier}</span> Member</>}
                {homeLocation && <span className={isDarkStep ? "text-white/70 ml-1" : isMember ? "text-white/60 ml-1" : "text-[#113D33]/75 ml-1"}>· {homeLocation}</span>}
              </p>
              <button onClick={handleSwitchAccount} className={`text-xs underline underline-offset-2 ml-2 ${isDarkStep ? "text-white/70 hover:text-white" : isMember ? "text-white/70 hover:text-white" : "text-[#113D33]/75 hover:text-[#113D33]"}`}>Switch</button>
            </div>
          )}

          {/* SELECT */}
          {step === "select" && (
            <>
              {/* Hero. Dark green panel — the brand moment on the cream page
                  (two-tone redesign 2026-07-01). On mobile this stays
                  intentionally short (eyebrow, heading, price line) so the
                  day/session picker is reachable without scrolling; the
                  amenity pills, photo card, and private-session note are
                  desktop-only. */}
              <div className="mb-8 md:mb-12 rounded-3xl bg-gradient-to-b from-[#0e2b24] via-[#113D33] to-[#0b1f1a] shadow-xl px-5 py-7 md:px-10 md:py-10">
                <p className="text-sm md:text-base uppercase tracking-[0.2em] text-[#9ABFB3] mb-3 md:mb-4">
                  Sway Wellness Club · {club.label}
                </p>
                <SwayCurve width={150} strokeWidth={2.2} animate className="hidden sm:block text-[#A9D2C5] mx-auto mb-5" />
                <h1 className="text-3xl md:text-5xl font-semibold tracking-tight text-white mb-3 md:mb-4 leading-tight">
                  The Remedy Lounge
                </h1>
                <p className="hidden sm:block text-base md:text-lg text-gray-300 max-w-xl mx-auto mb-4">
                  Your 75-minute Remedy Circuit. {hasPemf ? "Cold plunge, lymphatic compression, and PEMF recovery" : "Cold plunge and lymphatic compression"} in one shared wellness lounge. Add a traditional or infrared sauna session if you&apos;d like.
                </p>
                {/* Mobile: compact duration · price meta line to cut clutter. */}
                <div className="sm:hidden flex items-center justify-center flex-wrap gap-x-2 gap-y-0.5 text-sm text-white/70 mb-1">
                  <span>{SERVICE_MIN} min</span>
                  <span className="text-white/30">·</span>
                  <span className="font-semibold text-white">{displayPrice}</span>
                </div>
                <div className="hidden sm:flex items-center justify-center gap-2 flex-wrap mb-6 mt-2">
                  {["Cold Plunge", "Traditional Sauna", "Infrared Sauna", "Compression Therapy"].map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 backdrop-blur-sm px-3.5 py-1.5 text-xs text-white/80">
                      <IconSpark className="w-3 h-3 text-[#9ABFB3]" />
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="hidden sm:block max-w-lg mx-auto rounded-2xl overflow-hidden border border-white/10 bg-white/5 backdrop-blur-sm">
                  <div className="relative h-48 w-full">
                    <ImageCarousel images={club.loungeImages} alt={`Remedy Lounge ${club.label}`} />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between">
                      <div className="text-left">
                        <div className="text-white font-semibold text-lg">Remedy Lounge</div>
                        <div className="text-white/70 text-sm">{SERVICE_MIN} min • Shared session</div>
                      </div>
                      <div className="text-right">
                        <div className="text-white font-bold text-lg">{displayPrice}</div>
                        {includedWithMembership ? (
                          <div className="text-[#9ABFB3] text-xs font-semibold">With your membership</div>
                        ) : isMember ? (
                          <div className="text-[#9ABFB3] text-xs font-semibold">Member price</div>
                        ) : (
                          <div className="text-white/60 text-xs">Included with membership</div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <p className="hidden sm:block mt-3 text-xs text-white/70">
                  Planning a birthday or corporate event?{" "}
                  <a href={`mailto:${contactEmail}`} className="underline underline-offset-4 hover:text-white/60 transition">
                    Email {contactEmail}
                  </a>{" "}
                  to ask about private buyouts.
                </p>

                <div className="hidden sm:block mt-8 max-w-lg mx-auto rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm p-4">
                  <div className="text-xs uppercase tracking-wider text-[#9ABFB3] mb-1">Your selection</div>
                  <div className="font-semibold text-white">{summaryText ?? "Select a day and time to continue."}</div>
                </div>
              </div>

              {/* Day picker */}
              <section className="mb-10 md:mb-12">
                <h2 className="text-lg font-semibold text-[#113D33] mb-1">Choose a Day</h2>
                <p aria-live="polite" className="text-sm text-[#113D33]/75 mb-4">
                  {weekMonthLabel(weekStart)}
                </p>
                <div className="flex items-center justify-center gap-1">
                  <button onClick={() => setWeekStart(addDays(weekStart, -7))} disabled={weekStart <= bookFloor} className="p-2 rounded-full hover:bg-[#113D33]/5 disabled:opacity-20 transition-all duration-150" aria-label="Previous week">
                    <svg className="w-5 h-5 text-[#113D33]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
                  </button>
                  <div className="flex gap-1.5 overflow-x-auto scrollbar-hide px-1">
                    {weekDays.map((day) => {
                      const iso = formatISO(day);
                      const isPast = day < bookFloor && iso !== formatISO(bookFloor);
                      const selected = iso === selectedDate;
                      const avail = weekAvail[iso];
                      const dayName = day.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
                      return (
                        <button
                          aria-pressed={selected}
                          aria-label={`${fullDayLabel(day)}${avail === true ? ", open times" : avail === false ? ", fully booked" : ""}`}
                          key={iso}
                          disabled={isPast}
                          onClick={() => setSelectedDate(iso)}
                          className={`${avail === false && !selected && !isPast ? "opacity-40 " : ""}flex flex-col items-center justify-center rounded-2xl px-3 py-2 min-w-[52px] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/25 ${selected ? "bg-[#113D33] text-white shadow-lg" : isPast ? "opacity-25 cursor-not-allowed text-[#113D33]" : "bg-white text-[#113D33] border border-[#113D33]/10 shadow-sm hover:shadow-md hover:-translate-y-0.5"}`}
                        >
                          <span className="text-[10px] font-semibold tracking-wider">{dayName}</span>
                          <span className="text-lg font-bold leading-tight">{day.getDate()}</span>
                          <span className="text-[9px] font-semibold tracking-wider uppercase opacity-80">{monthAbbr(day)}</span>
                          <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full mt-0.5 ${avail === true && !isPast ? (selected ? "bg-white" : "bg-[#4A776D]") : "bg-transparent"}`} />
                        </button>
                      );
                    })}
                  </div>
                  <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="p-2 rounded-full hover:bg-[#113D33]/5 transition-all duration-150" aria-label="Next week">
                    <svg className="w-5 h-5 text-[#113D33]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
                  </button>
                </div>
              </section>

              {/* Session waves */}
              <section className="mb-8 md:mb-10 text-left">
                <div className="mb-1">
                  <h2 className="text-lg font-semibold text-[#113D33] text-center">Choose a Session</h2>
                </div>
                <p className="text-sm text-[#113D33]/75 text-center mb-5">
                  Sessions run in {SERVICE_MIN}-minute blocks. Arrive at your start time.
                </p>
                {!loading && !error && !occupancyKnown && times.length > 0 && (
                  <p className="mb-4 text-center text-[11px] text-amber-700">
                    Live availability is updating. These sessions may fill up. We&apos;ll confirm your spot at booking.
                  </p>
                )}
                {loading && <p role="status" className="text-center text-[#113D33]/75">Loading…</p>}
                {error && <p role="alert" className="text-center text-red-600">{error}</p>}
                {!loading && !error && times.length > 0 && (() => {
                  // Group the session waves by part of day so the list is
                  // scannable and the clubs' split (morning / afternoon) hours
                  // read as intentional rather than a gap.
                  const groups = groupByPartOfDay(times, (t) => t.getHours());
                  return (
                    // Mobile keeps the stacked list; desktop lays each group as
                    // a 2/3-col grid so the 25-min entry times fit one screen.
                    <div className="max-w-md sm:max-w-xl lg:max-w-3xl mx-auto text-left">
                      {groups.map((g) => (
                        <div key={g.key} className="mb-6 last:mb-0">
                          <PartOfDayHeading part={g} className="mb-2.5" />
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {g.items.map((time) => {
                              const isSelected = selectedTime?.getTime() === time.getTime();
                              const meta = slotMeta[time.getTime()];
                              const left = meta ? meta.capacity - meta.booked : null;
                              const full = left != null && left <= 0;
                              return (
                                <button
                                  aria-pressed={isSelected}
                                  key={time.toISOString()}
                                  disabled={full}
                                  onClick={() => setSelectedTime(time)}
                                  className={`w-full px-4 py-3.5 rounded-2xl border text-left transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/25 ${
                                    isSelected
                                      ? "bg-[#113D33] text-white border-[#113D33] shadow-lg"
                                      : full
                                      ? "border-[#113D33]/10 bg-white/50 text-[#113D33]/35 cursor-not-allowed"
                                      : "border-[#113D33]/10 bg-white text-[#113D33] shadow-sm hover:shadow-md hover:-translate-y-0.5"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="font-semibold text-[15px] whitespace-nowrap">{formatTimeRange(time, SERVICE_MIN)}</span>
                                    {full ? (
                                      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider">Full</span>
                                    ) : isSelected ? (
                                      <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                      </svg>
                                    ) : left != null && left <= 5 ? (
                                      <span className="shrink-0 text-[11px] font-semibold text-amber-700">{left} left</span>
                                    ) : left != null ? (
                                      <span className="shrink-0 text-[11px] text-[#113D33]/75">{left} open</span>
                                    ) : null}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
                {/* The last online start is one full session before closing (Mindbody needs the
                    visit to end by close), so later times just aren't listed. Say so, and send
                    late arrivals to the desk, who can fit them in by hand (Central Park closing
                    notes, 11/25/2026). Counted: late-call-shown / late-call-tap. */}
                {!loading && !error && times.length > 0 && (
                  <p className="mx-auto mt-6 max-w-md text-center text-sm text-[#113D33]/75">
                    Want to come in closer to closing? Call us at{" "}
                    <a
                      href={`tel:${club.phone.replace(/[^\d+]/g, "")}`}
                      data-track="lounge-late-call"
                      onClick={() => trackStep("remedy_lounge", "late-call-tap", clubKey)}
                      className="whitespace-nowrap font-semibold underline underline-offset-4 hover:text-[#113D33]"
                    >
                      {club.phone}
                    </a>{" "}
                    and we&apos;ll fit you in if we can.
                  </p>
                )}
                {!loading && !error && times.length === 0 && (
                  <div role="status" className="text-center text-[#113D33]/75">
                    <p>No sessions available for this day.</p>
                    <p className="mt-3 text-xs text-[#113D33]/75">Try another day, or <a href={`mailto:${contactEmail}`} className="underline hover:text-[#113D33]/70 transition">email {contactEmail}</a>.</p>
                  </div>
                )}
              </section>

              <div className="max-w-md mx-auto text-center text-xs text-[#113D33]/75">
                Prefer to book with staff?{" "}
                <a className="underline underline-offset-4 hover:text-[#113D33]/80 transition" href={`mailto:${contactEmail}`}>Email {contactEmail}</a>
              </div>

              <StickyFlowCTA show={!!selectedTime} hint={summaryText}>
                <button
                  onClick={() => { setError(null); setStep("sauna"); }}
                  className="w-full py-3.5 rounded-full bg-[#113D33] text-white font-semibold hover:bg-[#0e332b] transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 shadow-lg"
                >
                  Continue
                </button>
              </StickyFlowCTA>
            </>
          )}

          {/* SAUNA (optional add-ons during the 75) */}
          {step === "sauna" && (
            <div className="max-w-lg mx-auto text-left">
              <div className="text-center mb-6">
                <h2 className="text-2xl font-semibold text-[#113D33] mb-2">Your 75 minutes, your way</h2>
                <p className="text-sm text-[#113D33]/75">
                  Everything below is yours for the whole session. If you&apos;d like to use the sauna, reserve your time and sauna type below.
                </p>
                {selectedTime && (
                  <p className="text-xs font-semibold text-[#113D33]/70 mt-2">
                    Your session: {formatTimeRange(selectedTime, SERVICE_MIN)}
                  </p>
                )}
              </div>

              {/* What's included — passive modalities, no action. Sets the value
                  of the circuit before the one interactive choice (sauna). */}
              <div className="mb-2 px-1 text-[11px] uppercase tracking-[0.14em] text-[#113D33]/75">
                Included with your session
              </div>
              <div className="space-y-2 mb-8">
                {REMEDY_INCLUDED.filter((item) => hasPemf || item.label !== "PEMF Recovery").map((item) => (
                  <div key={item.label} className="flex items-center gap-3 rounded-2xl border border-[#113D33]/10 bg-white shadow-sm px-3 py-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#113D33]/5 flex items-center justify-center shrink-0 text-[#113D33]/70">
                      {item.icon}
                    </div>
                    <div className="flex-1 text-sm font-medium text-[#113D33]">{item.label}</div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#113D33]/70 bg-[#113D33]/8 rounded-full px-2.5 py-1">
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      Included
                    </span>
                  </div>
                ))}
              </div>

              {/* The one interactive choice: reserve a sauna window. */}
              <div className="mb-2 px-1 text-[11px] uppercase tracking-[0.14em] text-[#113D33]/75">
                Reserve a sauna
              </div>
              <div className="space-y-3 mb-8">
                {saunaWindows.map((slotStart, i) => {
                  const choice = saunaChoices[i];
                  return (
                    <div key={i} className="rounded-2xl border border-[#113D33]/10 bg-white shadow-sm p-4">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-sm font-semibold text-[#113D33]">
                          Window {i + 1}
                          {slotStart && (
                            <span className="text-[#113D33]/75 font-normal ml-2">
                              {formatTimeRange(slotStart, SUB_SLOT_MIN)}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          aria-pressed={choice === null}
                          onClick={() => setWindowModality(i, null)}
                          className={`py-2.5 rounded-xl text-sm font-medium border transition ${choice === null ? "bg-[#113D33] text-white border-[#113D33]" : "border-[#113D33]/15 bg-white text-[#113D33] hover:bg-[#113D33]/5"}`}
                        >
                          None
                        </button>
                        {club.saunas.map((s) => {
                          const booked = slotStart ? saunaBookedAt(s.sessionTypeId, slotStart) : 0;
                          const isChosen = choice === s.key;
                          const full = booked >= s.capacity;
                          // Cap at 2 sauna sessions per visit (locked Lounge model).
                          // Windows that already have a choice stay swappable.
                          const capReached = selectedSaunaCount >= 2 && choice === null;
                          const seatsLeft = Math.max(0, s.capacity - booked);
                          const blocked = (full || capReached) && !isChosen;
                          return (
                            <button
                              aria-pressed={isChosen}
                              key={s.key}
                              disabled={blocked}
                              onClick={() => setWindowModality(i, s.key)}
                              className={`py-2.5 rounded-xl text-sm font-medium border transition ${isChosen ? "bg-[#113D33] text-white border-[#113D33]" : blocked ? "border-[#113D33]/10 bg-[#113D33]/5 text-[#113D33]/35 cursor-not-allowed" : "border-[#113D33]/15 bg-white text-[#113D33] hover:bg-[#113D33]/5"}`}
                            >
                              <div>{s.key === "traditional" ? "Traditional" : "Infrared"}</div>
                              <div className="text-[10px] font-normal mt-0.5 opacity-80">
                                {full ? "Full" : capReached && !isChosen ? "Max 2 per visit" : `${seatsLeft} left`}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Preferred infrared cabin (soft pick). Capacity is already
                          gated above by the pooled infrared count; this just lets
                          the guest claim "their" cabin, which rides to the booking
                          notes / front-desk whiteboard. Hidden for Traditional
                          (one shared room) and where no cabins are configured. */}
                      {choice === "infrared" && infraredCabins.length > 0 && (
                        <div className="mt-3 rounded-xl border border-[#113D33]/10 bg-[#113D33]/[0.03] p-3 animate-fade-in">
                          <div className="text-[11px] uppercase tracking-wider text-[#113D33]/75 mb-2">
                            Preferred cabin
                            <span className="text-[#113D33]/75 normal-case tracking-normal"> · confirmed at check-in</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {infraredCabins.map((cab) => {
                              const cabinSelected = saunaCabins[i] === cab.label;
                              const taken =
                                !!slotStart && cabinTakenAt(cab.label, slotStart);
                              return (
                                <button
                                  key={cab.label}
                                  aria-pressed={cabinSelected}
                                  disabled={taken && !cabinSelected}
                                  onClick={() => setWindowCabin(i, cab.label)}
                                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/25 ${
                                    cabinSelected
                                      ? "bg-[#113D33] text-white border-[#113D33]"
                                      : taken
                                      ? "border-[#113D33]/10 bg-[#113D33]/5 text-[#113D33]/35 line-through cursor-not-allowed"
                                      : "border-[#113D33]/15 bg-white text-[#113D33] hover:bg-[#113D33]/5"
                                  }`}
                                >
                                  {cab.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className="text-center text-xs text-[#113D33]/75">
                Sauna availability is confirmed at booking. If a window is full, we&apos;ll keep your Lounge session and let you know.
              </p>

              <StickyFlowCTA show>
                <button
                  onClick={advanceFromSauna}
                  className="w-full py-3.5 rounded-full bg-[#113D33] text-white font-semibold hover:bg-[#0e332b] transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 shadow-lg"
                >
                  {selectedSaunaCount > 0 ? `Continue with ${selectedSaunaCount} sauna${selectedSaunaCount > 1 ? "s" : ""}` : "Skip, no sauna"}
                </button>
              </StickyFlowCTA>
            </div>
          )}

          {/* EMAIL */}
          {step === "email" && (
            <div className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up">
                <h2 className="text-xl font-semibold mb-2 text-center">Enter your email to reserve</h2>
                <p className="text-sm text-[#113D33]/75 mb-4 text-center">This helps us find (or create) your account.</p>
                <div className="rounded-xl border border-[#113D33]/15 bg-white/70 p-4 mb-3">
                  <div className="flex items-start gap-3">
                    <IconLock className="w-5 h-5 text-[#113D33]/70 mt-0.5" />
                    <p className="text-sm text-[#113D33]/80 leading-relaxed">We only use your email for booking confirmation and account lookup.</p>
                  </div>
                </div>
                <p className="text-xs text-[#113D33]/75 mb-4">
                  Spavia and Sway members: if this is your first visit to this location, continue as a guest. Your membership benefits will be applied at check-in.
                </p>
                <input value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" autoComplete="email" aria-label="Email address" name="email" placeholder="you@email.com" className="w-full px-4 py-3 border rounded-xl mb-3 bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                <EmailSuggestion check={emailCheck} onUse={setEmail} className="-mt-1 mb-3" />
                {multipleClients && (
                  <div className="mb-3 animate-fade-in">
                    <p className="text-sm font-semibold text-[#113D33] mb-2">We found multiple accounts. Which one are you?</p>
                    <div className="space-y-2">
                      {multipleClients.map((c) => (
                        <button
                          key={c.clientId}
                          onClick={() => handleSelectClient(c.clientId)}
                          disabled={loading}
                          className="w-full text-left px-4 py-3 rounded-xl border border-[#113D33]/20 bg-white/80 hover:bg-white transition disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                        >
                          <span className="font-semibold text-[#113D33]">{`${c.firstName} ${c.lastName}`.trim() || "Guest"}</span>
                        </button>
                      ))}
                    </div>
                    <button onClick={() => { setMultipleClients(null); setError(null); }} className="w-full mt-2 text-xs text-[#113D33]/75 underline underline-offset-2 hover:text-[#113D33]">Use a different email</button>
                  </div>
                )}
                {error && <p className="text-red-700 text-sm mb-3" role="alert">{error}</p>}
                {!multipleClients && (
                  <button disabled={!selectedTime || !isValidEmail(email)} onClick={() => { if (emailCheck.holdSubmit()) return; handleConfirmEmail(); }} className="w-full py-3 bg-[#113D33] text-white rounded-xl font-semibold disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#113D33]/30">Continue</button>
                )}
                <button onClick={() => { setError(null); setStep("sauna"); }} className="w-full mt-3 py-3 rounded-xl border border-[#113D33]/25 bg-white/60 hover:bg-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30">Back</button>
              </div>
            </div>
          )}

          {/* NAME */}
          {step === "name" && (
            <div className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up space-y-4">
                <h2 className="text-xl font-semibold text-center">{needsNameUpdate ? "Confirm your name" : "One quick thing"}</h2>
                <p className="text-sm text-[#113D33]/70">We found your account but we&apos;re missing {needsNameUpdate && needsPhoneUpdate ? "your name and phone number" : needsNameUpdate ? "your name" : "a phone number"}. Please add it so we can confirm your appointment.</p>
                {needsNameUpdate && (
                <div>
                  <label className="block text-sm font-medium text-[#113D33] mb-1">First name</label>
                  <input value={firstName} onChange={(e) => setFirstName(e.target.value)} className="w-full rounded-xl border border-[#113D33]/20 bg-white px-4 py-3 text-[#113D33] focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 text-base" autoComplete="given-name" aria-label="First name" autoFocus />
                </div>
                )}
                {needsNameUpdate && (
                <div>
                  <label className="block text-sm font-medium text-[#113D33] mb-1">Last name</label>
                  <input value={lastName} onChange={(e) => setLastName(e.target.value)} className="w-full rounded-xl border border-[#113D33]/20 bg-white px-4 py-3 text-[#113D33] focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 text-base" autoComplete="family-name" aria-label="Last name" />
                </div>
                )}
                {needsPhoneUpdate && (
                <div>
                  <label className="block text-sm font-medium text-[#113D33] mb-1">Mobile phone</label>
                  <input value={mobilePhone} onChange={(e) => setMobilePhone(e.target.value)} className="w-full rounded-xl border border-[#113D33]/20 bg-white px-4 py-3 text-[#113D33] focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 text-base" autoComplete="tel" type="tel" inputMode="tel" placeholder="(303) 555-1234" aria-label="Mobile phone" autoFocus={!needsNameUpdate} />
                </div>
                )}
                {error && <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>}
                <button disabled={nameSaving || (needsNameUpdate && (!firstName.trim() || !lastName.trim())) || (needsPhoneUpdate && mobilePhone.replace(/\D/g, "").length < 10)} onClick={handleSaveNameAndContinue} className="w-full rounded-full bg-[#113D33] text-white py-4 text-lg font-semibold hover:bg-[#0e3029] active:scale-[0.98] transition-all duration-200 disabled:opacity-30 disabled:active:scale-100 shadow-lg">
                  {nameSaving ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      Saving…
                    </span>
                  ) : "Continue"}
                </button>
              </div>
            </div>
          )}

          {/* CARD */}
          {step === "card" && (
            <div className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up">
                <h2 className="text-xl font-semibold mb-2 text-center">{cardContext === "create_account" ? "Create your account" : "Add a card to your account"}</h2>
                <div className="rounded-2xl border border-[#113D33]/15 bg-white/70 p-4 mb-5">
                  <div className="flex items-start gap-3">
                    <IconLock className="w-5 h-5 text-[#113D33]/70 mt-0.5" />
                    <div>
                      <p className="text-sm text-[#113D33]/80 leading-relaxed">No charge today. Your card is only used to <span className="font-semibold">hold the reservation</span> for late cancellation or no-show protection.</p>
                      <div className="mt-3"><CardBrandPills /></div>
                    </div>
                  </div>
                </div>
                {cardContext === "create_account" && (
                  <div className="grid grid-cols-1 gap-3 mb-4">
                    <input value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" name="firstName" placeholder="First name" aria-label="First name" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                    <input value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" name="lastName" placeholder="Last name" aria-label="Last name" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                    <input value={mobilePhone} onChange={(e) => setMobilePhone(e.target.value)} inputMode="tel" autoComplete="tel" name="mobilePhone" placeholder="Mobile phone" aria-label="Mobile phone" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 mb-4">
                  <input ref={cardHolderRef} autoComplete="off" name="cc-name" data-lpignore="true" data-1p-ignore placeholder="Name on card" aria-label="Name on card" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                  <input ref={cardNumberRef} autoComplete="off" name="cc-number" data-lpignore="true" data-1p-ignore inputMode="numeric" placeholder="Card number" aria-label="Card number" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                  <div className="grid grid-cols-2 gap-3">
                    <select ref={expMonthRef} name="cc-exp-month" autoComplete="off" data-lpignore="true" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" defaultValue="" aria-label="Expiration month">
                      <option value="" disabled>MM</option>
                      {expMonthOptions.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                    <select ref={expYearRef} name="cc-exp-year" autoComplete="off" data-lpignore="true" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" defaultValue="" aria-label="Expiration year">
                      <option value="" disabled>YYYY</option>
                      {expYearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                  <input ref={billingAddressRef} autoComplete="billing street-address" data-lpignore="true" data-1p-ignore placeholder="Billing street address" aria-label="Billing street address" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                  <div className="grid grid-cols-3 gap-3">
                    <input ref={billingCityRef} autoComplete="billing address-level2" data-lpignore="true" data-1p-ignore placeholder="City" aria-label="Billing city" className="col-span-2 w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                    <input ref={billingStateRef} autoComplete="billing address-level1" data-lpignore="true" data-1p-ignore placeholder="State" maxLength={2} aria-label="Billing state" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                  </div>
                  <input ref={postalCodeRef} autoComplete="billing postal-code" name="postalCode" data-lpignore="true" data-1p-ignore placeholder="ZIP" aria-label="Billing ZIP code" className="w-full px-4 py-3 border rounded-xl bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                </div>
                <div className="rounded-xl border border-[#113D33]/10 bg-white/60 p-4 mb-4">
                  <div className="flex items-start gap-3 text-sm text-[#113D33]/80">
                    <IconSpark className="w-5 h-5 text-[#113D33]/70 mt-0.5" />
                    <span>We don&apos;t charge today. This only reserves your slot.</span>
                  </div>
                </div>
                {cardContext === "create_account" && (
                  <label className="flex items-center gap-2 cursor-pointer mb-3">
                    <input type="checkbox" checked={marketingOptIn} onChange={(e) => setMarketingOptIn(e.target.checked)} className="w-4 h-4 rounded border-[#113D33]/30 text-[#113D33] focus:ring-[#113D33]/30" />
                    <span className="text-sm text-[#113D33]/70">Keep me updated on promotions and specials</span>
                  </label>
                )}
                {error && <p className="text-red-700 text-sm mb-3" role="alert">{error}</p>}
                <button onClick={handleSaveCardAndContinue} disabled={cardSaving} className="w-full py-3 bg-[#113D33] text-white rounded-xl font-semibold disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#113D33]/30">{cardSaving ? "Saving…" : "Save & continue"}</button>
                <button onClick={() => { setError(null); clearCardRefs(); setStep(memberCheckDone && clientId ? "sauna" : "email"); }} className="w-full mt-3 py-3 rounded-xl border border-[#113D33]/25 bg-white/60 hover:bg-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30">Back</button>
                <a href={`mailto:${contactEmail}`} className="block w-full text-center mt-3 py-3 rounded-xl border-2 border-[#113D33] text-[#113D33] font-semibold hover:bg-[#113D33] hover:text-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30">Need help? Email {contactEmail}</a>
                <p className="text-xs opacity-80 mt-4 text-center">Using: <span className="font-semibold">{emailNormalized}</span></p>
              </div>
            </div>
          )}

          {/* CONFIRM */}
          {step === "confirm" && (
            <div className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up">
                <h2 className="text-xl font-semibold mb-2 text-center">Confirm your booking</h2>
                <div className="rounded-2xl border border-[#113D33]/15 bg-white/70 overflow-hidden mb-4">
                  <div className="relative h-40 w-full">
                    <Image src={club.loungeImages[0]} alt={`Remedy Lounge ${club.label}`} fill className="object-cover" />
                    <div className="absolute inset-0 bg-black/20" />
                    <div className="absolute bottom-3 left-3 right-3">
                      <div className="inline-flex items-center gap-2 rounded-full bg-white/90 border border-[#113D33]/15 px-3 py-1 text-xs text-[#113D33]">
                        <IconSpark className="w-4 h-4" />
                        You&apos;re almost done
                      </div>
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="text-sm uppercase tracking-wide opacity-80 mb-2">Summary</div>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="font-semibold text-[#113D33]">Remedy Lounge · {club.label}</div>
                        {selectedTime && (
                          <div className="text-sm text-[#113D33]/80 mt-1">
                            {formatDayLabel(new Date(selectedDate + "T00:00:00"))} • {formatTimeRange(selectedTime, SERVICE_MIN)}
                          </div>
                        )}
                        <div className="text-sm text-[#113D33]/70 mt-1">{SERVICE_MIN} min</div>
                        {selectedSaunaCount > 0 && (
                          <ul className="mt-2 space-y-0.5">
                            {saunaWindows.map((slotStart, i) => saunaChoices[i] ? (
                              <li key={i} className="text-xs text-[#4A776D] font-medium">
                                + {club.saunas.find((s) => s.key === saunaChoices[i])?.label}
                                {saunaChoices[i] === "infrared" && saunaCabins[i] ? ` · ${saunaCabins[i]}` : ""}
                                {` · ${formatTime12h(slotStart)}`}
                              </li>
                            ) : null)}
                          </ul>
                        )}
                      </div>
                      <div className="text-right text-[#113D33]">
                        <div className="text-sm font-semibold">{displayPrice}</div>
                        {includedWithMembership ? (
                          <div className="text-xs text-[#4A776D] font-semibold">With your membership</div>
                        ) : isMember ? (
                          <div className="text-xs text-[#4A776D] font-semibold">Member price</div>
                        ) : (
                          <div className="text-xs opacity-80">Included with membership</div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-sm text-[#113D33]/80 leading-relaxed mb-4">
                  We&apos;ll reserve this appointment under <span className="font-semibold">{emailNormalized}</span>. No charge today. Your card is stored for no-show / late cancellation protection.
                </p>

                <div className="border-t border-[#113D33]/10 pt-4 mb-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={forSomeoneElse} onChange={(e) => { setForSomeoneElse(e.target.checked); if (!e.target.checked) { setGuestFirstName(""); setGuestLastName(""); setGuestEmail(""); setGuestPhone(""); setIsSurprise(false); } }} className="w-4 h-4 rounded border-[#113D33]/30 text-[#113D33] focus:ring-[#113D33]/30" />
                    <span className="text-sm text-[#113D33]/70">This booking is for someone else</span>
                  </label>
                  {forSomeoneElse && (
                    <div className="mt-3 space-y-2.5 animate-fade-in">
                      <div className="grid grid-cols-2 gap-2">
                        <input type="text" placeholder="Guest first name *" value={guestFirstName} onChange={(e) => setGuestFirstName(e.target.value)} className="rounded-xl border border-[#113D33]/20 bg-white px-3 py-2.5 text-sm text-[#113D33] focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                        <input type="text" placeholder="Guest last name" value={guestLastName} onChange={(e) => setGuestLastName(e.target.value)} className="rounded-xl border border-[#113D33]/20 bg-white px-3 py-2.5 text-sm text-[#113D33] focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                      </div>
                      <input type="tel" placeholder="Guest phone *" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} className="w-full rounded-xl border border-[#113D33]/20 bg-white px-3 py-2.5 text-sm text-[#113D33] focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                      <input type="email" placeholder="Guest email (optional)" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} className="w-full rounded-xl border border-[#113D33]/20 bg-white px-3 py-2.5 text-sm text-[#113D33] focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" />
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={isSurprise} onChange={(e) => setIsSurprise(e.target.checked)} className="w-4 h-4 rounded border-[#113D33]/30 text-[#113D33] focus:ring-[#113D33]/30" />
                        <span className="text-xs text-[#113D33]/75">This is a surprise · don&apos;t contact the guest</span>
                      </label>
                    </div>
                  )}
                </div>

                {error && <p className="text-red-700 text-sm mb-3" role="alert">{error}</p>}
                <button onClick={handleFinalConfirmAndBook} className="w-full py-3 bg-[#113D33] text-white rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-[#113D33]/30" disabled={bookingLock.current || (forSomeoneElse && (!guestFirstName.trim() || !guestPhone.trim()))}>Confirm & book</button>
                <button onClick={() => { setError(null); setStep(memberCheckDone && hasCardOnFile && clientId ? "sauna" : "email"); }} className="w-full mt-3 py-3 rounded-xl border border-[#113D33]/25 bg-white/60 hover:bg-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30">Back</button>
                <a href={mindbodyBookingUrl} target="_blank" rel="noopener noreferrer" className="block w-full text-center mt-3 py-3 rounded-xl border border-[#113D33]/25 bg-white/60 hover:bg-white transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30">Manage or book in Mindbody <span className="sr-only">(opens in new tab)</span></a>
              </div>
            </div>
          )}

          {/* BOOKING */}
          {step === "booking" && (
            <div className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in">
                <p className="text-lg font-semibold text-[#113D33]">Booking your appointment…</p>
                <p className="text-sm text-[#113D33]/70 mt-2">Please don&apos;t close this page.</p>
                <div className="mt-5 h-2 w-full rounded-full bg-white/60 border border-[#113D33]/10 overflow-hidden">
                  <div className="h-full bg-[#113D33] animate-pulse" style={{ width: "60%" }} />
                </div>
              </div>
            </div>
          )}

          {/* DONE */}
          {step === "done" && (
            <div className="max-w-md mx-auto pt-10 pb-12">
              <div className="relative rounded-2xl overflow-hidden mb-8 animate-fade-in">
                <div className="relative h-48 w-full">
                  <Image src={club.loungeImages[0]} alt={`Remedy Lounge ${club.label}`} fill className="object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#113D33] via-[#113D33]/40 to-transparent" />
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <div className="animate-check-pop mb-3">
                      <div className="w-14 h-14 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center border border-white/30">
                        <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                      </div>
                    </div>
                    <h2 className="text-2xl md:text-3xl font-bold text-white animate-fade-in-up">You&apos;re booked!</h2>
                  </div>
                </div>
              </div>
              {selectedTime && (
                <>
                  <p className="text-[#113D33] font-semibold text-lg mb-1 animate-fade-in-up" style={{ animationDelay: "100ms" }}>Remedy Lounge · {club.label}</p>
                  <p className="text-[#113D33]/75 text-sm mb-1 animate-fade-in-up" style={{ animationDelay: "150ms" }}>{formatDayLabel(new Date(selectedDate + "T00:00:00"))} · {formatTimeRange(selectedTime, SERVICE_MIN)}</p>
                  {selectedSaunaCount > 0 && (() => {
                    // Selected sauna labels in order. Remove any the route reported as
                    // failed (one removal per failure, to preserve multiplicity when the
                    // same sauna is picked for two slots), so we never claim a sauna
                    // landed when it didn't.
                    const selectedLabels = saunaChoices
                      .filter(Boolean)
                      .map((c) => club.saunas.find((s) => s.key === c)?.label)
                      .filter((l): l is string => Boolean(l));
                    const remaining = [...failedSaunaLabels];
                    const confirmedLabels = selectedLabels.filter((label) => {
                      const i = remaining.indexOf(label);
                      if (i !== -1) { remaining.splice(i, 1); return false; }
                      return true;
                    });
                    return (
                      <>
                        {confirmedLabels.length > 0 && (
                          <p className="text-[#4A776D] text-sm mb-1 animate-fade-in-up" style={{ animationDelay: "175ms" }}>
                            {confirmedLabels.join(" + ")}
                          </p>
                        )}
                        {failedSaunaLabels.length > 0 && (
                          <p className="text-[#B4541B] text-sm mb-1 animate-fade-in-up" style={{ animationDelay: "175ms" }}>
                            We couldn&apos;t confirm your {failedSaunaLabels.join(" + ")} add-on. Your Remedy Lounge is booked. Let the front desk know when you arrive and we&apos;ll find you a sauna time, or email us at {contactEmail}.
                          </p>
                        )}
                      </>
                    );
                  })()}
                </>
              )}
              <p className="text-[#113D33]/75 text-sm mt-4 mb-8 animate-fade-in-up" style={{ animationDelay: "200ms" }}>Please bring a swimsuit or athleisure. Check your email for confirmation details.</p>

              {/* Cross-sell: keep the visit going. */}
              <div className="space-y-3 mb-8 animate-fade-in-up" style={{ animationDelay: "300ms" }}>
                <p className="text-xs uppercase tracking-[0.15em] font-semibold text-[#113D33]/75">
                  Complete your visit
                </p>
                <button
                  onClick={() => {
                    trackCrossSell("remedy_lounge", "another_session");
                    handleBookAnother();
                  }}
                  className="block w-full text-center rounded-full border-2 border-[#113D33] text-[#113D33] py-3 text-base font-semibold hover:bg-[#113D33] hover:text-white active:scale-[0.98] transition-all duration-200"
                >
                  Book another session
                </button>
                {!hasRemedyMembership && (
                  <Link
                    href="/membership"
                    onClick={() => trackCrossSell("remedy_lounge", "membership")}
                    className="block w-full text-center rounded-full border-2 border-[#113D33] text-[#113D33] py-3 text-base font-semibold hover:bg-[#113D33] hover:text-white active:scale-[0.98] transition-all duration-200"
                  >
                    Join the Club · Lounge included
                  </Link>
                )}
              </div>

              {/* Manage-your-booking exit. The sauna caveat is not optional:
                  a Lounge booking with saunas is up to THREE separate Mindbody
                  appointments (Lounge + each sauna window), and cancelling the
                  Lounge does NOT cancel the saunas. A guest who cancels one row
                  in My Schedule and walks away leaves ghost sauna holds that
                  block seats — the same cleanup the front desk is trained to do
                  manually (docs/upswell-conversion/front-desk-lounge-script.md).
                  Only shown when they actually booked a sauna. */}
              <div className="mb-6 mx-auto max-w-md rounded-xl bg-[#113D33]/[0.04] border border-[#113D33]/10 p-4 text-left animate-fade-in-up" style={{ animationDelay: "350ms" }}>
                <p className="text-sm text-[#113D33]/75 leading-relaxed">
                  Need to change your time?{" "}
                  <a
                    href={myAccountUrl(club.siteId)}
                    className="text-[#4A776D] underline underline-offset-2 font-semibold"
                  >
                    Manage your reservation
                  </a>{" "}
                  in your Sway {club.label} account.
                </p>
                {saunaChoices.some(Boolean) && (
                  <p className="mt-2 text-sm text-[#113D33]/75 leading-relaxed">
                    Heads up: your sauna time is booked as its own separate
                    reservation, so please change or cancel both. If that gets
                    fiddly, email us at{" "}
                    <a href={`mailto:${contactEmail}`} className="underline underline-offset-2">
                      {contactEmail}
                    </a>{" "}
                    and we&apos;ll sort it out.
                  </p>
                )}
              </div>

              <Link href={basePath} className="text-sm text-[#113D33]/75 hover:text-[#113D33] underline underline-offset-4 transition-colors">Done. Back to Sway {club.label}</Link>
              <div className="mt-6">
                <a href={`mailto:${contactEmail}`} className="text-sm text-[#113D33]/75 hover:text-[#113D33] underline underline-offset-4 transition-colors">Questions? {contactEmail}</a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
