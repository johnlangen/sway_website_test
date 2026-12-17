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
import ArrowMark from "@/app/components/ArrowMark";
import { groupByPartOfDay, PartOfDayHeading } from "@/app/components/sessionGroups";
import { readGclid } from "@/lib/gclid";
import { readPartner, partnerParam } from "@/lib/partner";
import PrivateInviteCard from "@/app/components/remedyPrivate/PrivateInviteCard";

/* ---------------------------------------------
   REMEDY ROOM SESSION OPTIONS
--------------------------------------------- */

const REMEDY_OPTIONS = [
  {
    id: 96,
    label: "The Remedy Room Experience",
    price: "$49",
    image: "/assets/remedy-room3.jpg",
    minutes: 40,
    bestFor: "Cold plunge • Sauna • Recovery lounge",
  },
  // Private (John 12/16/2026): Mindbody session type 97, same staff (100000014) and the same
  // availability + book routes as 96. Mindbody only offers 97 when the room is empty, and a 97
  // booking blocks 96 around it. $99 for the guest and up to two friends; members pay their member
  // price + $50.
  {
    id: 97,
    label: "The Remedy Room Private Experience",
    price: "$99",
    image: "/assets/remedy-room3.jpg",
    minutes: 40,
    bestFor: "Private room for you and up to two friends",
  },
] as const;

type RemedyOption = (typeof REMEDY_OPTIONS)[number];

const PRIVATE_SESSION_ID = 97;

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

/**
 * ✅ TIME PARSING FIX (the tricky part)
 * Mindbody sometimes returns datetimes WITHOUT a timezone offset.
 * JS Date("YYYY-MM-DDTHH:mm:ss") can be interpreted unexpectedly.
 * This forces local parsing when no offset/Z is present.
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

/* ---------------------------------------------
   GROUP TIMES
--------------------------------------------- */

/* ---------------------------------------------
   GENERATE TIMES (from windows)
--------------------------------------------- */

function generateTimesFromWindows(
  windows: { start: string; bookableEnd: string }[]
) {
  const results: Date[] = [];

  windows.forEach((w) => {
    let cursor = parseMindbodyDateTime(w.start);
    const lastStart = parseMindbodyDateTime(w.bookableEnd);

    // Snap UP to the next 10-minute boundary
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

  // Ensure strict chronological order + uniqueness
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

/* ---------------------------------------------
   SLOT FILTERING (50-min clear window: 40 min session + 10 min buffer)
--------------------------------------------- */

const REMEDY_SESSION_MINUTES = 40;
const REMEDY_BUFFER_MINUTES = 10;
const REMEDY_BLOCK_MINUTES = REMEDY_SESSION_MINUTES + REMEDY_BUFFER_MINUTES; // 50

/**
 * Given all 10-min-interval candidate slots and a list of existing appointments,
 * return only slots where the full 50-minute block (40 session + 10 buffer) is
 * clear of other appointment blocks. Up to 3 people can share the same start time.
 */
function filterAvailableSlots(
  candidates: Date[],
  appointments: { start: Date; end: Date }[],
  maxCapacity: number
) {
  return candidates.filter((slot) => {
    const slotStart = slot.getTime();
    const slotEnd = slotStart + REMEDY_BLOCK_MINUTES * 60_000;

    // Find all appointments that overlap this slot's 50-min block
    let overlapping = 0;
    for (const appt of appointments) {
      const apptStart = appt.start.getTime();
      const apptEnd = appt.end.getTime();

      // Two ranges overlap if one starts before the other ends and vice versa
      if (apptStart < slotEnd && apptEnd > slotStart) {
        overlapping++;
      }
    }

    // Slot is available if fewer than maxCapacity overlapping appointments
    // BUT also: only show if someone starting here has the full block clear
    // of appointments that started at a DIFFERENT time
    const sameTimeAppts = appointments.filter(
      (a) => a.start.getTime() === slotStart
    ).length;
    const differentTimeOverlaps = overlapping - sameTimeAppts;

    // If any appointment from a different start time overlaps our block, skip this slot
    if (differentTimeOverlaps > 0) return false;

    // If same-time bookings are at capacity, slot is full
    if (sameTimeAppts >= maxCapacity) return false;

    return true;
  });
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
   SIMPLE CARD HELPERS (same as your page)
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

function detectCardType(cardNumberDigits: string) {
  const n = onlyDigits(cardNumberDigits);

  if (/^4/.test(n)) return "Visa";
  if (/^5[1-5]/.test(n) || /^2(2[2-9]|[3-6]\d|7[01]|720)/.test(n))
    return "MasterCard";
  if (/^3[47]/.test(n)) return "AmericanExpress";
  if (/^6(011|5)/.test(n) || /^64[4-9]/.test(n)) return "Discover";

  return "Visa";
}

/* ---------------------------------------------
   UI ICONS (same vibe)
--------------------------------------------- */

function IconLock(props: { className?: string }) {
  return (
    <svg className={props.className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
      <path d="M12 14v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconSpark(props: { className?: string }) {
  return (
    <svg className={props.className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8L12 2Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCalendar(props: { className?: string }) {
  return (
    <svg className={props.className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 3v3M17 3v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M4.5 7.5h15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M6.5 5.5h11A3 3 0 0 1 20.5 8.5v10A3 3 0 0 1 17.5 21.5h-11A3 3 0 0 1 3.5 18.5v-10A3 3 0 0 1 6.5 5.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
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

type Step = "select" | "email" | "name" | "card" | "confirm" | "booking" | "done";
type CardContext = "create_account" | "add_card" | null;

/* ─── PROGRESS BAR ─── */

function ProgressBar({ step, dark = false }: { step: Step; dark?: boolean }) {
  const displaySteps = ["Time", "Account", "Confirm"];

  const stepToIdx: Partial<Record<Step, number>> = {
    select: 0,
    email: 1,
    card: 1,
    confirm: 2,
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

function ImageCarousel({ images }: { images: string[] }) {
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
            alt="Remedy Room"
            fill
            priority={i === 0}
            className={`object-cover transition-opacity duration-1000 ${
              i === index ? "opacity-100" : "opacity-0"
            }`}
          />
        ))}
      </div>
    );
  }
  

function RemedySessionCard({ option }: { option: RemedyOption }) {
    return (
      <div className="mb-10 max-w-2xl mx-auto">
        <div className="relative overflow-hidden rounded-2xl border border-[#113D33]/15 bg-white/70">
          {/* Image */}

          <div className="relative h-44 w-full">
            <ImageCarousel
                images={[
                "/assets/remedy-room.jpg",
                "/assets/remedy-room2.jpg",
                "/assets/remedy-room3.jpg",
                ]}
            />

            {/* overlay */}
            <div className="absolute inset-0 bg-black/25 pointer-events-none" />

            {/* Selected badge */}
            <div className="absolute top-3 right-3 z-10">
                <span className="inline-flex items-center rounded-full bg-[#113D33] px-3 py-1 text-xs font-semibold text-white">
                Selected
                </span>
            </div>
            </div>

          {/* Content */}
          <div className="p-5 text-left">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-[#113D33]">
                  {option.label}
                </h3>
                <p className="text-sm text-[#113D33]/75 mt-1">
                  Cold plunge • Sauna • Recovery lounge
                </p>
              </div>
  
              <div className="text-right shrink-0">
                <div className="text-lg font-semibold text-[#113D33]">
                  {option.price}
                </div>
                <div className="text-xs text-[#113D33]/75">
                  Members $25
                </div>
              </div>
            </div>
  
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="px-3 py-1 rounded-full border border-[#113D33]/20 bg-white/60 text-xs text-[#113D33]/80">
                {option.minutes} minutes
              </span>
            </div>

          </div>
        </div>
      </div>
    );
  }

  
export default function BookRemedyRoomPage() {
  const router = useRouter();
  const today = useMemo(() => new Date(), []);

  // 96 = Shared (the default, unchanged), 97 = Private. Picked on the time step.
  const [sessionTypeId, setSessionTypeId] = useState<RemedyOption["id"]>(96);
  const isPrivate = sessionTypeId === PRIVATE_SESSION_ID;

  const [weekStart, setWeekStart] = useState(today);
  const [selectedDate, setSelectedDate] = useState(formatISO(today));
  const [times, setTimes] = useState<Date[]>([]);
  const [selectedTime, setSelectedTime] = useState<Date | null>(null);

  const [email, setEmail] = useState("");
  // "Did you mean ...@gmail.com?" under the email field
  const emailCheck = useEmailSuggestion(email, "remedy_room", "booking");
  const [step, setStep] = useState<Step>("select");

  // Deep link from the /book confirmation's "Recover after" card:
  // ?date=YYYY-MM-DD&at=HH:MM opens on that day with that time selected.
  // The time is applied only after that day's occupancy has loaded and the
  // slot still passes the capacity filter (see the preselect effect below).
  const pendingTimeRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const date = params.get("date");
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const [y, m, d] = date.split("-").map(Number);
    setSelectedDate(date);
    setWeekStart(new Date(y, m - 1, d));
    const at = params.get("at");
    if (at && /^\d{2}:\d{2}$/.test(at)) pendingTimeRef.current = `${date}T${at}`;
  }, []);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);


  const [cardContext, setCardContext] = useState<CardContext>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  // Private only: the appointment just booked, for the done screen's "Invite your friend" card
  // (lib/remedyPrivate). Set after Mindbody confirmed the booking; changes nothing before it.
  const [privateBooked, setPrivateBooked] = useState<{ appointmentId: string; clientId: string } | null>(null);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [mobilePhone, setMobilePhone] = useState("");
  const [cardSaving, setCardSaving] = useState(false);

  // Returning client lookup returned blank FirstName/LastName (likely a stub
  // record from ClassPass/ResortPass/etc). Force a name-collection step and
  // PATCH the Mindbody record before booking so the appointment isn't nameless.
  const [needsNameUpdate, setNeedsNameUpdate] = useState(false);
  const [needsPhoneUpdate, setNeedsPhoneUpdate] = useState(false);
  const [nameSaving, setNameSaving] = useState(false);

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
  const [hasRemedyMembership, setHasRemedyMembership] = useState(false);
  const [hasCardOnFile, setHasCardOnFile] = useState(false);
  const [homeLocation, setHomeLocation] = useState<string | null>(null);
  const [memberCheckDone, setMemberCheckDone] = useState(false);
  const [autoCheckDone, setAutoCheckDone] = useState(false);

  const saveEmail = (e: string) => { try { localStorage.setItem(SAVED_EMAIL_KEY, e); } catch {} };
  const clearSavedEmail = () => { try { localStorage.removeItem(SAVED_EMAIL_KEY); } catch {} };
  const handleSwitchAccount = () => {
    clearSavedEmail();
    setEmail(""); setClientId(null); setIsMember(false); setMemberTier(null);
    setMemberFirstName(null); setHasRemedyMembership(false); setHasCardOnFile(false);
    setHomeLocation(null); setMemberCheckDone(false);
    setCardContext(null);
    setStep("select");
  };

  // Member pricing: $25 for any spa member, $49 for non-members
  const memberPrice = isMember || hasRemedyMembership ? "$25" : "$49";
  // Private: $99 for the guest + up to two friends. Members pay their price + $50: a spa club member
  // $25 + $50 = $75; a Remedy Room member one session + $50 (John 12/16: show the real number).
  const privatePrice = hasRemedyMembership ? "$50" : isMember ? "$75" : "$99";
  const privatePriceNote = hasRemedyMembership ? "1 session + $50" : isMember ? "Member $25 + $50" : "For you and up to two friends";
  const privatePriceLabel = hasRemedyMembership ? "1 session + $50" : isMember ? "$75 (member $25 + $50)" : "$99 for you and up to two friends";
  // A remembered guest's member status loads after the first paint. Until it answers, prices show
  // a quiet placeholder instead of the drop-in price, so they never flash $49 then $25.
  const [pricePending, setPricePending] = useState(true);

  // Remedy room capacity + existing appointments for overlap filtering
  const REMEDY_MAX_CAPACITY = 3;
  // Private needs the room empty: no other booking may overlap its block at all.
  const slotCapacity = isPrivate ? 1 : REMEDY_MAX_CAPACITY;
  const [slotOccupancy, setSlotOccupancy] = useState<Record<string, number>>({});
  const [existingAppointments, setExistingAppointments] = useState<{ start: Date; end: Date }[]>([]);
  // Which day's occupancy is actually loaded (null while loading / on error).
  const [occupancyDate, setOccupancyDate] = useState<string | null>(null);

  const cardHolderRef = useRef<HTMLInputElement | null>(null);
  const cardNumberRef = useRef<HTMLInputElement | null>(null);
  const expMonthRef = useRef<HTMLSelectElement | null>(null);
  const expYearRef = useRef<HTMLSelectElement | null>(null);
  const postalCodeRef = useRef<HTMLInputElement | null>(null);
  // Billing address — required by Mindbody AVS Address verification
  const billingAddressRef = useRef<HTMLInputElement | null>(null);
  const billingCityRef = useRef<HTMLInputElement | null>(null);
  const billingStateRef = useRef<HTMLInputElement | null>(null);

  const selectRef = useRef<HTMLDivElement | null>(null);
  const emailRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const confirmRef = useRef<HTMLDivElement | null>(null);
  const bookingRef = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef<HTMLDivElement | null>(null);
  const didMountRef = useRef(false);

  const selectedOption = useMemo(
    () => REMEDY_OPTIONS.find((o) => o.id === sessionTypeId) ?? REMEDY_OPTIONS[0],
    [sessionTypeId]
  );

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  const displayedTimes = useMemo(() => {
    return filterAvailableSlots(times, existingAppointments, slotCapacity);
  }, [times, existingAppointments, slotCapacity]);

  // Week-strip availability dots: one ?days=7 request each for windows and
  // occupancy per shown week, run through the same capacity filter as the
  // time list so a "fully booked" day really is.
  const weekAvail = useWeekAvailability(
    step === "select" ? `${sessionTypeId}|${formatISO(weekStart)}` : null,
    async () => {
      const start = formatISO(weekStart);
      const [aRes, sRes] = await Promise.all([
        fetch(`/api/remedy-room/availability?sessionTypeId=${sessionTypeId}&date=${start}&days=7`),
        fetch(`/api/service/staff-schedule?staffId=100000014&date=${start}&days=7`),
      ]);
      if (!aRes.ok || !sRes.ok) return null;
      const [avail, sched] = await Promise.all([aRes.json(), sRes.json()]);
      if (!Array.isArray(avail.windows) || !Array.isArray(sched.appointments)) return null;
      const appts = sched.appointments.map((a: { start: string }) => {
        const st = parseMindbodyDateTime(a.start);
        return { start: st, end: new Date(st.getTime() + REMEDY_BLOCK_MINUTES * 60_000) };
      });
      const open = new Set(
        filterAvailableSlots(generateTimesFromWindows(avail.windows), appts, slotCapacity).map((t) => formatISO(t))
      );
      return toDayAvailability(weekIsoDays(weekStart), open, !!avail.partial || !!sched.partial);
    }
  );

  // Apply the deep-linked time once BOTH that day's times and its occupancy
  // are in, and only if the slot is still open after the capacity filter.
  useEffect(() => {
    const want = pendingTimeRef.current;
    if (!want || loading || occupancyDate !== want.slice(0, 10)) return;
    if (times.length === 0 || formatISO(times[0]) !== want.slice(0, 10)) return;
    pendingTimeRef.current = null;
    const match = displayedTimes.find(
      (t) => `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}` === want.slice(11)
    );
    if (match) setSelectedTime(match);
    selectRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [displayedTimes, times, loading, occupancyDate]);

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
    if (step === "select") return "Choose your time";
    if (step === "email") return "Enter your email";
    if (step === "name") return "Confirm your name";
    if (step === "card") {
      return cardContext === "create_account" ? "Create your account" : "Payment details";
    }
    if (step === "confirm") return "Review and confirm";
    if (step === "booking") return "Booking your appointment";
    return "";
  }, [step, cardContext]);

  /* Disable scroll snap (same as your page) */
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
    if (!saved || autoCheckDone) { setPricePending(false); return; }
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
        setHasRemedyMembership(data.hasRemedyMembership ?? false);
        setHasCardOnFile(data.hasCardOnFile ?? false);
        setHomeLocation(data.homeLocation ?? null);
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
      .finally(() => { setLoading(false); setPricePending(false); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
    const cardNumberRaw = cardNumberRef.current?.value || "";
    const cardNumber = onlyDigits(cardNumberRaw);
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
    const { cardHolder, cardNumber, expMonth, expYear, postalCode, address, city, state } =
      getCardPayloadFromRefs();

    if (!cardHolder) return "Please enter the name on the card.";
    if (!cardNumber || cardNumber.length < 12) return "Please enter a valid card number.";
    if (!luhnCheck(cardNumber)) return "Card number looks invalid. Please double-check.";
    if (!expMonth || Number(expMonth) < 1 || Number(expMonth) > 12)
      return "Please select a valid expiration month.";
    if (!expYear || expYear.length < 4)
      return "Please select an expiration year (e.g., 2028).";

    const now = new Date();
    const expY = Number(expYear);
    const expM = Number(expMonth);
    if (expY === now.getFullYear() && expM < now.getMonth() + 1) {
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

    // Ignore responses for a day the guest already moved off of.
    let stale = false;
    fetch(
      `/api/remedy-room/availability?sessionTypeId=${sessionTypeId}&date=${selectedDate}`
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

  // Fetch booked appointments for the remedy room to compute occupancy + overlap filtering
  useEffect(() => {
    setSlotOccupancy({});
    setExistingAppointments([]);
    // Occupancy is our only capacity check, so never apply another day's.
    let stale = false;
    setOccupancyDate(null);

    fetch(
      `/api/service/staff-schedule?staffId=100000014&date=${selectedDate}`
    )
      .then((res) => res.json())
      .then((data) => {
        if (stale) return;
        if (!Array.isArray(data.appointments)) return;

        // Count how many appointments at each start time (for X/3 display)
        const counts: Record<string, number> = {};
        // Build appointment ranges for overlap filtering
        const appts: { start: Date; end: Date }[] = [];

        for (const appt of data.appointments) {
          const start = appt.start as string; // e.g. "2026-02-18T11:00:00"
          const timeKey = start.split("T")[1]?.substring(0, 5); // "11:00"
          if (timeKey) {
            counts[timeKey] = (counts[timeKey] || 0) + 1;
          }

          // Each appointment blocks a full 50-min window (40 session + 10 buffer)
          const startDate = parseMindbodyDateTime(start);
          const endDate = new Date(startDate.getTime() + REMEDY_BLOCK_MINUTES * 60_000);
          appts.push({ start: startDate, end: endDate });
        }

        setSlotOccupancy(counts);
        setExistingAppointments(appts);
        setOccupancyDate(selectedDate);
      })
      .catch(() => {
        if (stale) return;
        setSlotOccupancy({});
        setExistingAppointments([]);
      });
    return () => {
      stale = true;
    };
  }, [selectedDate]);

  /* ---------------------------------------------
     LOOKUP + BRANCH
  --------------------------------------------- */

  async function lookupClientByEmail(emailToCheck: string) {
    const res = await fetch(
      `/api/membership/check?email=${encodeURIComponent(emailToCheck)}`
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "Client lookup failed.");
    // Populate membership state from response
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
    // Private (session 97): a desk line first so the room is never shared and the right price is
    // charged, then the usual "Booked:" line. Shared notes are unchanged.
    // Kept short so it reads in Mindbody's notes box (John 12/16): who pays what, nothing else.
    const privateDeskLine = `PRIVATE, up to 3 · ${hasRemedyMembership ? "1 session + $50" : isMember ? "$75 member" : "$99"}`;
    const noteParts: string[] = isPrivate
      ? [privateDeskLine, `Booked: ${bookerLabel} · ${bookedAt} MT`]
      : [
      `Booked: ${bookerLabel} · ${bookedAt} MT — Remedy Room`,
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
      throw new Error(bookData?.error || "Booking failed. Please try again or call us at (303) 476-6150.");
    }

    reportPurchaseConversion();
    const bookedId = bookData?.appointment?.Id;
    if (isPrivate && bookedId != null) setPrivateBooked({ appointmentId: String(bookedId), clientId: String(resolvedClientId) });
    setStep("done");
  }

  /* ---------------------------------------------
     CONVERSION TRACKING
  --------------------------------------------- */

  function reportPurchaseConversion() {
    if (typeof window === "undefined") return;

    // Use drop-in equivalent value ($49; Private $99) for consistent ad attribution
    const bookingValue = isPrivate ? 99 : 49;
    const txnTimestamp = Date.now();

    if (window.gtag) {
      // Main conversion (all bookings)
      window.gtag("event", "conversion", {
        send_to: "AW-17421817568/T3o8CK-LoukbEOCtr_NA",
        transaction_id: `remedy-${txnTimestamp}`,
        value: bookingValue,
        currency: "USD",
      });
      // Remedy Room-specific conversion
      window.gtag("event", "conversion", {
        send_to: "AW-17421817568/NB15CLC60P0bEOCtr_NA",
        transaction_id: `remedy-${txnTimestamp}-svc`,
        value: bookingValue,
        currency: "USD",
      });
    }

    // GTM / GA4 visibility
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: "remedy_room_booking_complete",
      service_name: "Remedy Room",
      price: isPrivate ? privatePriceLabel : memberPrice,
      is_member: isMember || hasRemedyMembership,
      value: bookingValue,
      currency: "USD",
      // Private only (additive; Shared pushes exactly what it always did). No GTM mapping yet.
      ...(isPrivate ? { booking_variant: "private" } : {}),
      ...partnerParam(),
    });
  }

  // First-party funnel (lib/ops): each step + errors shown + drop-in value at done.
  // Private steps carry variant 97 (the session type, so /ops shows "Remedy Room Private" and
  // matches the server-confirmed completion item 97); Shared stays variant-less as before.
  useFlowTrack("remedy_room", step, isPrivate ? PRIVATE_SESSION_ID : null, error, isPrivate ? 99 : 49);
  // Detail for the dashboard's Booking card (who they are, saved card or new, failed Book taps, going back). Watches state only.
  useBookingDetail("remedy_room", { step, cardContext, ...(isPrivate ? { variant: PRIVATE_SESSION_ID } : {}) });

  // Shared vs Private chooser (12/16/2026): "private-shown" once per page view when the chooser
  // is on screen; pick-private / pick-shared on each change (data-track labels the taps too).
  const privateShownRef = useRef(false);
  useEffect(() => {
    if (step !== "select" || privateShownRef.current) return;
    privateShownRef.current = true;
    trackStep("remedy_room", "private-shown");
  }, [step]);
  function chooseSessionType(id: RemedyOption["id"]) {
    if (id === sessionTypeId) return;
    setSessionTypeId(id);
    trackStep("remedy_room", id === PRIVATE_SESSION_ID ? "pick-private" : "pick-shared");
  }

  /* ---------------------------------------------
     FUNNEL TRACKING
  --------------------------------------------- */

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dataLayer = window.dataLayer || [];

    const eventMap: Record<string, string> = {
      select: "booking_start",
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
      booking_flow: "remedy_room",
    };
    // Private only (additive; Shared payloads are unchanged). No GTM mapping for this param yet.
    if (isPrivate) payload.booking_variant = "private";

    if (step === "email" && selectedTime) {
      payload.booking_date = selectedDate;
      payload.booking_time = selectedTime;
    }
    if (step === "card") {
      payload.client_type = cardContext === "create_account" ? "new" : "returning";
    }
    if (step === "done") {
      payload.service_name = "Remedy Room";
      payload.total_price = isPrivate
        ? ((isMember || hasRemedyMembership) ? 75 : 99)
        : (isMember || hasRemedyMembership) ? 25 : 49;
      payload.is_member = isMember || hasRemedyMembership;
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

      if (!lookup.found) {
        setCardContext("create_account");
        setClientId(null);
        setStep("card");
        return;
      }

      setClientId(String(lookup.client!.Id));

      // Returning client whose Mindbody record is missing first or last name
      // (stub from ClassPass/ResortPass/etc) — collect + PATCH name before booking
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
            cardType,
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
        if (!resolvedClientId) throw new Error("Account created, but client ID missing.");
      }

      if (cardContext === "add_card") {
        if (!clientId) throw new Error("Missing client ID for card update.");

        const res = await fetch("/api/mindbody/update-client-card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId,
            cardNumber,
            expMonth,
            expYear,
            postalCode,
            cardHolder,
            cardType,
            address,
            city,
            state,
            firstName: firstName.trim(),
            lastName: lastName.trim(),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || "Unable to save your card. Please try again.");
        }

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
    if (step === "email") setStep("select");
    else if (step === "name") {
      if (memberCheckDone && clientId) { setStep("select"); return; }
      setStep("email");
    } else if (step === "card") {
      if (memberCheckDone && clientId) { setStep("select"); return; }
      setStep("email");
    } else if (step === "confirm") {
      if (memberCheckDone && hasCardOnFile && clientId) { setStep("select"); return; }
      setStep("email");
    }
  }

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
      price: isPrivate ? privatePrice : memberPrice,
      minutes: selectedOption.minutes,
      bestFor: selectedOption.bestFor,
      image: selectedOption.image,
      dateLabel: formatDayLabel(new Date(selectedDate + "T00:00:00")),
      timeLabel: formatTimeRange(selectedTime, selectedOption.minutes),
    };
  }, [selectedOption, selectedDate, selectedTime, memberPrice, isPrivate, privatePrice]);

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
  const showHeaderBack = step === "select" || step === "email" || step === "name" || step === "card" || step === "confirm";

  // Page chrome is cream on every step, same as the club Remedy Lounge flow (John 11/4: not liking the
  // green). isDarkStep stays wired in case the dark chrome ever comes back.
  const isDarkStep = false;
  const isSelectStep = step === "select";

  return (
    <div className={`min-h-screen font-vance snap-none ${isDarkStep ? "bg-gradient-to-b from-[#0e2b24] via-[#113D33] to-[#0b1f1a]" : "bg-[#F7F4E9]"}`}>
      <HideFloatingWidgets />
      {showHeader && (
        <div
          data-booking-header="true"
          className={`sticky top-[56px] z-30 border-b backdrop-blur-md ${
            isDarkStep
              ? "border-white/10 bg-[#113D33]/90"
              : "border-[#113D33]/10 bg-[#F7F4E9]/95"
          }`}
        >
          <div className="max-w-3xl mx-auto px-4 py-3">
            <div className="flex items-center justify-between mb-2">
              {showHeaderBack ? (
                <button
                  type="button"
                  onClick={handleHeaderBack}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-all duration-150 focus:outline-none focus:ring-2 ${
                    isDarkStep
                      ? "text-white hover:bg-white/10 active:bg-white/15 focus:ring-white/25"
                      : "text-[#113D33] hover:bg-[#113D33]/5 active:bg-[#113D33]/10 focus:ring-[#113D33]/25"
                  }`}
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
              <div className={`text-sm font-semibold ${isDarkStep ? "text-white" : "text-[#113D33]"}`} aria-live="polite">
                {stepTitle}
              </div>
              <span className="w-16" />
            </div>
            <ProgressBar step={step} dark={isDarkStep} />
          </div>
        </div>
      )}

      {/* Extra bottom padding clears the sticky CTA bar on the select step. */}
      <div className={`px-4 pt-20 md:pt-24 ${isSelectStep ? "pb-36" : "pb-20"}`}>
        <div ref={stepContentRef} tabIndex={-1} className={`focus:outline-none mx-auto text-center ${isSelectStep ? "max-w-6xl" : "max-w-3xl"}`}>
          {/* Persistent identity banner — members + remembered guests */}
          {memberCheckDone && clientId && ["select", "email", "name", "card", "confirm"].includes(step) && (
            <div className={`mb-4 flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 ${
              isMember || hasRemedyMembership
                ? isDarkStep ? "bg-white/10 border border-white/15 text-white" : "bg-[#113D33] text-white"
                : isDarkStep ? "bg-white/5 border border-white/10 text-white" : "bg-white border border-[#113D33]/10 text-[#113D33]"
            }`}>
              {(isMember || hasRemedyMembership) && <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
              <p className="text-sm">
                <span className="font-bold">{memberFirstName ?? email}</span>
                {hasRemedyMembership && <> · <span className="font-semibold">Remedy Room Member</span></>}
                {isMember && !hasRemedyMembership && <> · <span className="capitalize font-semibold">{memberTier}</span> Member</>}
                {homeLocation && <span className={isDarkStep ? "text-white/70 ml-1" : isMember || hasRemedyMembership ? "text-white/80 ml-1" : "text-[#113D33]/75 ml-1"}>· {homeLocation}</span>}
              </p>
              <button onClick={handleSwitchAccount} className={`text-xs underline underline-offset-2 ml-2 ${isDarkStep ? "text-white/70 hover:text-white" : isMember || hasRemedyMembership ? "text-white/80 hover:text-white" : "text-[#113D33]/75 hover:text-[#113D33]"}`}>Switch</button>
            </div>
          )}

          {/* Select step: what you're booking on the left, the day and time on the right, so the
              times are on screen right away. On phones the left side stays short (heading, reviews,
              price line) so the picker is reachable without scrolling; the photo and extras are
              tablet and up. */}
          {step === "select" && (
            <div className="club-founding text-left text-[#113D33] lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-14">
              <div className="mb-6 lg:sticky lg:top-[172px] lg:mb-0">
                <p className="sway-eyebrow text-[#4A776D]">Sway Larimer · {selectedOption.minutes}-minute recovery circuit</p>
                <h1 className="mt-2 mb-2 md:mb-3">
                  The Remedy Room
                  {/* Private: "all yours" settles in beside the name (slow, no motion when reduced) */}
                  <span
                    aria-hidden={!isPrivate}
                    className={`rr-yours block text-[0.55em] italic leading-tight text-[#4A776D] transition-all duration-700 ease-out motion-reduce:transition-none ${
                      isPrivate ? "max-h-16 translate-y-0 opacity-100" : "max-h-0 -translate-y-1 opacity-0"
                    }`}
                  >
                    all yours
                  </span>
                </h1>
                {isPrivate ? (
                  <p className="mb-3 hidden text-base leading-normal text-[#113D33]/85 sm:block">
                    Science-backed recovery with the room to yourself, for you and up to two friends. Cold plunge, sauna, LED therapy, and lymphatic compression, all in one 40-minute session.
                  </p>
                ) : (
                <p className="mb-3 hidden text-base leading-normal text-[#113D33]/85 sm:block">
                  Science-backed recovery in a shared sanctuary. Cold plunge, sauna, LED therapy, and lymphatic compression, all in one 40-minute session.
                </p>
                )}
                <div className="mb-2 flex flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 md:mb-4">
                  <ReviewBadge />
                  {/* TZR 2027 #1 in ClassPass's place (John 12/17) */}
                  <AwardLine where="book-remedy-room" short />
                </div>
                {/* Private on phones: the same Reserved plaque, small, under the badges */}
                <div
                  aria-hidden={!isPrivate}
                  className={`overflow-hidden transition-all duration-700 ease-out motion-reduce:transition-none sm:hidden ${isPrivate ? "mb-2 max-h-12 opacity-100" : "max-h-0 opacity-0"}`}
                >
                  <span className="inline-flex items-center gap-2 rounded-[2px] bg-[#113D33] px-3 py-1.5 text-[#F7F4E9]">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#F7F4E9]/75">Reserved</span>
                    <span className="text-xs font-semibold">For you and up to two friends</span>
                  </span>
                </div>
                {/* Compact mobile price line (replaces the photo card below). */}
                {isPrivate ? (
                  <p className="text-sm text-[#113D33]/85 sm:hidden">
                    {selectedOption.minutes} min · Private session · <span className="font-semibold text-[#113D33]">{pricePending ? <span aria-label="Loading your price" className="inline-block h-[0.9em] w-10 animate-pulse rounded bg-current opacity-20 align-middle" /> : privatePriceLabel}</span>
                  </p>
                ) : (
                <p className="text-sm text-[#113D33]/85 sm:hidden">
                  {selectedOption.minutes} min · Shared session · <span className="font-semibold text-[#113D33]">{pricePending ? <span aria-label="Loading your price" className="inline-block h-[0.9em] w-10 animate-pulse rounded bg-current opacity-20 align-middle" /> : memberPrice}</span>
                  {!pricePending && !(isMember || hasRemedyMembership) && <span> · Members $25</span>}
                </p>
                )}

                {/* Session photos + pricing */}
                <div className="relative hidden aspect-[16/9] w-full overflow-hidden rounded-[2px] sm:block">
                  {/* Private: the lights come down and a Reserved plaque is set out (12/16/2026) */}
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(ellipse_at_center,rgba(17,61,51,0.05)_0%,rgba(17,61,51,0.55)_100%)] transition-opacity duration-1000 ease-out motion-reduce:transition-none ${isPrivate ? "opacity-100" : "opacity-0"}`}
                  />
                  <div
                    aria-hidden={!isPrivate}
                    className={`pointer-events-none absolute bottom-4 left-4 z-20 rounded-[2px] border border-[#F7F4E9]/60 bg-[#113D33]/85 px-4 py-2.5 text-[#F7F4E9] shadow-[0_8px_30px_rgba(0,0,0,0.25)] backdrop-blur-sm transition-all delay-300 duration-700 ease-out motion-reduce:transition-none ${
                      isPrivate ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
                    }`}
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#F7F4E9]/75">Reserved</div>
                    <div className="mt-0.5 text-sm font-semibold">For you and up to two friends</div>
                  </div>
                  <ImageCarousel
                    images={[
                      "/assets/remedy-room.jpg",
                      "/assets/remedy-room2.jpg",
                      "/assets/remedy-room3.jpg",
                    ]}
                  />
                </div>
                <div className="mt-3 hidden items-baseline justify-between gap-4 border-b border-[#113D33]/20 pb-3 sm:flex">
                  <div>
                    <div className="text-base font-semibold">{selectedOption.label}</div>
                    <div className="text-sm text-[#113D33]/80">{selectedOption.minutes} min · {isPrivate ? "Private session" : "Shared session"}</div>
                  </div>
                  {isPrivate ? (
                    <div className="shrink-0 text-right">
                      <div className="cf-num text-4xl">{pricePending ? <span aria-label="Loading your price" className="inline-block h-[0.9em] w-10 animate-pulse rounded bg-current opacity-20 align-middle" /> : privatePrice}</div>
                      <div className="mt-1 text-xs text-[#113D33]/80">{pricePending ? "\u00a0" : privatePriceNote}</div>
                    </div>
                  ) : (
                  <div className="shrink-0 text-right">
                    <div className="cf-num text-4xl">{pricePending ? <span aria-label="Loading your price" className="inline-block h-[0.9em] w-10 animate-pulse rounded bg-current opacity-20 align-middle" /> : memberPrice}</div>
                    {!pricePending && !(isMember || hasRemedyMembership) && (
                      <div className="mt-1 text-xs text-[#113D33]/80">Members $25</div>
                    )}
                    {!pricePending && (isMember || hasRemedyMembership) && (
                      <div className="mt-1 text-xs font-semibold text-[#2F5D50]">Member price</div>
                    )}
                  </div>
                  )}
                </div>

                {/* The circuit is a sequence, so it reads as one */}
                <ol className="mt-3 hidden flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] sm:flex">
                  {["Sauna", "Cold plunge", "Compression", "LED"].map((tag, i, all) => (
                    <li key={tag} className="flex items-center gap-1.5">
                      <span className="rounded-full border border-[#113D33]/30 px-2.5 py-0.5">{tag}</span>
                      {i < all.length - 1 && <span aria-hidden="true" className="scale-75 opacity-70"><ArrowMark /></span>}
                    </li>
                  ))}
                </ol>

                <p className="mt-3 hidden flex-wrap gap-x-4 gap-y-1 text-[13px] text-[#113D33]/85 sm:flex">
                  <Link href="/remedy-tech" className="underline underline-offset-4 hover:text-[#113D33]">
                    Learn more
                  </Link>
                  <Link href="/offers" className="underline underline-offset-4 hover:text-[#113D33]">
                    View offers
                  </Link>
                </p>
              </div>

              <div ref={selectRef} className="scroll-mt-40">
              {/* Shared or Private (12/16/2026). First thing in the picker column so phones see it
                  before the days; switching reloads the times for that session type. */}
              <section className="mb-6 md:mb-8" aria-labelledby="rr-mode-heading">
                <h2 id="rr-mode-heading" className="text-lg font-semibold text-[#113D33] mb-3">Shared or private</h2>
                <div role="radiogroup" aria-labelledby="rr-mode-heading" className="grid grid-cols-2 gap-2.5">
                  {([
                    {
                      id: 96 as const,
                      title: "Shared",
                      desc: "The circuit alongside other guests.",
                      price: memberPrice,
                    },
                    {
                      id: 97 as const,
                      title: "Private",
                      desc: "The room to yourself, for you and up to two friends.",
                      price: privatePrice,
                    },
                  ]).map((m) => {
                    const checked = sessionTypeId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        data-track={m.id === PRIVATE_SESSION_ID ? "remedy-mode-private" : "remedy-mode-shared"}
                        onClick={() => chooseSessionType(m.id)}
                        className={`flex flex-col rounded-2xl border p-3.5 text-left transition-all duration-500 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 ${
                          checked
                            ? `border-[#113D33] bg-[#113D33] text-white ${m.id === PRIVATE_SESSION_ID ? "shadow-[0_0_0_4px_rgba(215,229,221,0.9),0_18px_40px_-12px_rgba(17,61,51,0.55)]" : ""}`
                            : "border-[#113D33]/20 bg-white text-[#113D33] hover:border-[#113D33]"
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-base font-semibold">{m.title}</span>
                          {/* Radio mark: filled when chosen, so the state never rides on color alone */}
                          <span
                            aria-hidden="true"
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${checked ? "border-white" : "border-[#113D33]/40"}`}
                          >
                            {checked && <span className="h-2.5 w-2.5 rounded-full bg-white" />}
                          </span>
                        </span>
                        <span className={`mt-1 text-[13px] leading-snug ${checked ? "text-white/85" : "text-[#113D33]/80"}`}>{m.desc}</span>
                        <span className="mt-auto pt-2 text-sm font-semibold">
                          {pricePending ? <span aria-label="Loading your price" className="inline-block h-[0.9em] w-10 animate-pulse rounded bg-current opacity-20 align-middle" /> : m.price}
                          {!pricePending && m.id === PRIVATE_SESSION_ID && privatePrice !== "$99" && (
                            <span className={`ml-1.5 text-xs font-normal ${checked ? "text-white/75" : "text-[#113D33]/70"}`}>{privatePriceNote}</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Selection summary (mobile gets the same info in the sticky bar) */}
              <div className="mb-6 hidden border-b border-[#113D33]/20 pb-3 sm:block">
                <div className="sway-eyebrow text-[#4A776D]">Your selection</div>
                <div className="mt-1 font-semibold">
                  {summaryText ?? "Select a day and time to continue."}
                </div>
              </div>

              {/* Day picker */}
              <section className="mb-8 md:mb-10">
                <h2 className="text-lg font-semibold text-[#113D33] mb-1">Choose a Day</h2>
                <p aria-live="polite" className="text-sm text-[#113D33]/80 mb-3">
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

                  <div className="flex flex-1 gap-1.5 overflow-x-auto scrollbar-hide px-1">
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
                          className={`${avail === false && !selected && !isPast ? "opacity-40 " : ""}flex flex-1 flex-col items-center justify-center rounded-2xl border px-3 py-2 min-w-[52px] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 ${
                            selected
                              ? "border-[#113D33] bg-[#113D33] text-white"
                              : isPast
                                ? "border-transparent text-[#113D33] opacity-25 cursor-not-allowed"
                                : "border-[#113D33]/20 bg-white text-[#113D33] hover:border-[#113D33]"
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

              {/* Times */}
              <section className="mb-8 md:mb-10 text-left">
                <div className="mb-4">
                  <h2 className="text-lg font-semibold text-[#113D33]">
                    Choose a Time
                  </h2>
                </div>

                {loading && <p role="status" className="text-[#113D33]/80">Loading…</p>}
                {error && <p role="alert" className="text-red-700">{error}</p>}

                {!loading &&
                  !error &&
                  groupedTimes.map(
                    (g) => (
                        <div key={g.key} className="mb-6">
                          <PartOfDayHeading part={g} className="mb-2" />

                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                            {g.items.map((time) => {
                              const isSelected = selectedTime?.getTime() === time.getTime();
                              const timeKey = `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
                              const booked = slotOccupancy[timeKey] || 0;
                              const spotsLeft = REMEDY_MAX_CAPACITY - booked;

                              return (
                                <button
                                  key={time.toISOString()}
                                  aria-pressed={isSelected}
                                  aria-label={formatTime12h(time)}
                                  onClick={() => setSelectedTime(time)}
                                  className={`py-3 rounded-xl border transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30 ${
                                    isSelected
                                      ? "border-[#113D33] bg-[#113D33] text-white"
                                      : "border-[#113D33]/20 bg-white text-[#113D33] hover:border-[#113D33]"
                                  }`}
                                >
                                  <div className="font-semibold text-sm">
                                    {formatTime12h(time)}
                                  </div>
                                  {booked > 0 && !isPrivate && (
                                    <div
                                      className={`text-[10px] mt-0.5 ${
                                        isSelected
                                          ? "text-white/85"
                                          : "text-[#113D33]/75"
                                      }`}
                                    >
                                      {`${booked}/${REMEDY_MAX_CAPACITY} booked`}
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )
                  )}

                {!loading && !error && displayedTimes.length === 0 && (
                  <div className="text-center text-[#113D33]/85">
                    <p>No times available for this day.</p>
                    <NextAvailableBanner
                      type="remedy"
                      sessionTypeId={sessionTypeId}
                      currentDate={selectedDate}
                      onJumpToDate={(iso) => {
                        const [y, m, d] = iso.split("-").map(Number);
                        const target = new Date(y, m - 1, d);
                        setSelectedDate(iso);
                        setWeekStart(target);
                      }}
                    />

                    {/* Massage cross-sell — banner style */}
                    <Link
                      href="/locations/denver-larimer/book"
                      className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border border-[#113D33]/25 bg-white hover:border-[#113D33] px-4 py-3 text-sm font-semibold text-[#113D33] transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                    >
                      <span>Try Massage & Facials, with a licensed massage therapist or esthetician</span>
                      <span aria-hidden="true">&rarr;</span>
                    </Link>
                    <p className="mt-3 text-xs text-[#113D33]/80">
                      <Link href="/locations/denver-larimer/book-aescape" className="underline hover:text-[#113D33] transition">Try Aescape AI Massage</Link>, often same-day availability
                    </p>
                  </div>
                )}
              </section>

              <StickyFlowCTA
                show={!!selectedTime}
                hint={selectedTime ? `${formatDayLabel(new Date(selectedDate + "T00:00:00"))} · ${formatTime12h(selectedTime)}` : undefined}
              >
                <button
                  onClick={() => {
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
                  }}
                  className="w-full py-3.5 rounded-full bg-[#113D33] text-white font-semibold hover:bg-[#0c2a23] transition focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                >
                  Continue
                </button>
              </StickyFlowCTA>

              <div className="max-w-md mx-auto">
                <div className="text-center text-xs text-[#113D33]/80">
                  Prefer to book with staff?{" "}
                  <a className="underline underline-offset-4 hover:text-[#113D33] transition" href="tel:3034766150">
                    Call (303) 476-6150
                  </a>
                </div>
              </div>
              </div>
            </div>
          )}

          {/* EMAIL */}
          {step === "email" && (
            <div ref={emailRef} className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up">
                <h2 className="text-xl font-semibold mb-2 text-center">Enter your email to reserve</h2>
                <p className="text-sm text-[#113D33]/75 mb-4 text-center">
                  This helps us find (or create) your Mindbody account.
                </p>

                <div className="rounded-xl border border-[#113D33]/15 bg-white/70 p-4 mb-4">
                  <div className="flex items-start gap-3">
                    <IconLock className="w-5 h-5 text-[#113D33]/70 mt-0.5" />
                    <p className="text-sm text-[#113D33]/80 leading-relaxed">
                      We only use your email for booking confirmation and account lookup.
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

          {/* NAME (existing client with missing FirstName/LastName) */}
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

          {/* CARD */}
          {step === "card" && (
            <div ref={cardRef} className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up">
                <h2 className="text-xl font-semibold mb-2 text-center">
                  {cardContext === "create_account" ? "Create your account" : "Add a card to your account"}
                </h2>

                <div className="rounded-2xl border border-[#113D33]/15 bg-white/70 p-4 mb-5">
                  <div className="flex items-start gap-3">
                    <IconLock className="w-5 h-5 text-[#113D33]/70 mt-0.5" />
                    <div>
                      <p className="text-sm text-[#113D33]/80 leading-relaxed">
                        No charge today. Your card is only used to{" "}
                        <span className="font-semibold">hold the reservation</span> for late cancellation or no-show protection.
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

          {/* CONFIRM */}
          {step === "confirm" && (
            <div ref={confirmRef} className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in-up">
                <h2 className="text-xl font-semibold mb-2 text-center">Confirm your booking</h2>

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
                    <div className="text-sm uppercase tracking-wide opacity-80 mb-2">Summary</div>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="font-semibold text-[#113D33]">{confirmDetails?.session}</div>
                        <div className="text-sm text-[#113D33]/80 mt-1">
                          {confirmDetails?.dateLabel} • {confirmDetails?.timeLabel}
                        </div>
                        <div className="text-sm text-[#113D33]/70 mt-1">
                          {confirmDetails?.bestFor} • {confirmDetails?.minutes} min
                        </div>
                      </div>
                      {isPrivate ? (
                        <div className="text-right text-[#113D33]">
                          <div className="text-sm font-semibold">{confirmDetails?.price}</div>
                          <div className="text-xs opacity-80">{isMember || hasRemedyMembership ? "Private" : "For you and up to two friends"}</div>
                        </div>
                      ) : (
                      <div className="text-right text-[#113D33]">
                        <div className="text-sm font-semibold">{memberPrice}</div>
                        {(isMember || hasRemedyMembership) ? (
                          <div className="text-xs text-[#4A776D] font-semibold">Member price</div>
                        ) : (
                          <div className="text-xs opacity-80">Members $25</div>
                        )}
                        </div>
                      )}

                    </div>
                    {isPrivate && (
                      <p className="mt-3 rounded-xl border border-[#113D33]/15 bg-[#F7F4E9] px-3 py-2 text-sm text-[#113D33]">
                        <span className="font-semibold">Private Remedy Room.</span> No other guests join you. Bring up to two friends at no extra charge.
                      </p>
                    )}
                  </div>
                </div>

                <p className="text-sm text-[#113D33]/80 leading-relaxed mb-4">
                  We’ll reserve this appointment under{" "}
                  <span className="font-semibold">{emailNormalized}</span>. No charge today. Your
                  card is stored in Mindbody for no-show / late cancellation protection.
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
                  className="w-full py-3 bg-[#113D33] text-white rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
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

          {/* BOOKING */}
          {step === "booking" && (
            <div ref={bookingRef} className="min-h-[calc(100vh-320px)] flex items-start justify-center">
              <div className="w-full max-w-md mx-auto bg-white/70 border border-[#113D33]/15 rounded-2xl p-6 text-left animate-fade-in">
                <p className="text-lg font-semibold text-[#113D33]">Booking your appointment…</p>
                <p className="text-sm text-[#113D33]/70 mt-2">Please don’t close this page.</p>

                <div className="mt-5 h-2 w-full rounded-full bg-white/60 border border-[#113D33]/10 overflow-hidden">
                  <div className="h-full bg-[#113D33] animate-pulse" style={{ width: "60%" }} />
                </div>
              </div>
            </div>
          )}

          {/* DONE */}
          {step === "done" && (
            <div ref={doneRef} className="max-w-md mx-auto pt-10 pb-12">
              {/* Hero image with overlay */}
              <div className="relative rounded-2xl overflow-hidden mb-8 animate-fade-in">
                <div className="relative h-48 w-full">
                  <Image
                    src="/assets/remedy-room.jpg"
                    alt="Remedy Room"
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

              {isPrivate ? (
                <p className="text-[#113D33]/75 text-sm mt-4 mb-4 animate-fade-in-up" style={{ animationDelay: "200ms" }}>
                  Private Remedy Room: the room is yours, for you and up to two friends. Please all arrive 15 minutes early and bring a swimsuit or athleisure. Check your email for confirmation details.
                </p>
              ) : (
              <p className="text-[#113D33]/75 text-sm mt-4 mb-4 animate-fade-in-up" style={{ animationDelay: "200ms" }}>
                Please arrive 15 minutes early and bring a swimsuit or athleisure. Check your email for confirmation details.
              </p>
              )}

              {isPrivate && privateBooked && (
                <PrivateInviteCard variant="done" setup={privateBooked} className="mb-6 animate-fade-in-up" />
              )}

              <LarimerParkingNote className="mb-8 animate-fade-in-up" />

              {/* Cross-sell */}
              <div className="space-y-3 mb-8 animate-fade-in-up" style={{ animationDelay: "300ms" }}>
                <p className="text-xs uppercase tracking-[0.15em] font-semibold text-[#113D33]/75">
                  Complete your visit
                </p>
                <Link
                  href="/locations/denver-larimer/book"
                  onClick={() => trackCrossSell("remedy_room", "massage_facial")}
                  className="block w-full text-center rounded-full border-2 border-[#113D33] text-[#113D33] py-3 text-base font-semibold hover:bg-[#113D33] hover:text-white active:scale-[0.98] transition-all duration-200"
                >
                  Book a Massage or Facial
                </Link>
                <Link
                  href="/locations/denver-larimer/book-aescape/?session=brady"
                  onClick={() => trackCrossSell("remedy_room", "brady")}
                  className="block w-full text-center rounded-full border-2 border-[#113D33] text-[#113D33] py-3 text-base font-semibold hover:bg-[#113D33] hover:text-white active:scale-[0.98] transition-all duration-200"
                >
                  New: Book the Brady Protocol on Aescape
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
