"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { SwayCurve } from "@/app/components/SwayCurve";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import { LarimerParkingNote } from "@/app/components/LarimerParkingNote";
import EmailSuggestion, { useEmailSuggestion } from "@/app/components/EmailSuggestion";
import { trackStep } from "@/lib/ops/client";
import { privateApi } from "./PrivateInviteCard";

/**
 * The friend's accept page for a Private Remedy Room booking (link: #t=<invite token>, from the
 * host's email invite or a texted link). Shows who invited them and when; takes first + last name,
 * email and mobile (the fields a new Sway account is made with, no card), and the same promotions
 * opt-in the booking flow shows a new account. noindex.
 *
 * Tracked (remedy_room flow, no names or addresses): invite-opened (variant = what the page showed:
 * open / accepted / used / expired / invalid), invite-accepted (variant ok, or again when the
 * same person accepts a second time), invite-failed (variant accept, with the message shown).
 * The server records the confirmed outcome (lead ledger item rr-private-guest, extra.booked = the
 * friend's own guest appointment went into Mindbody). 12/30/2026 polish: photo header, what's
 * included, good to know; on "You're in", invite-calendar (Add to calendar) and invite-directions.
 */

type View = {
  state: "open" | "accepted" | "used" | "expired" | "invalid";
  hostFirstName?: string;
  date?: string;
  time?: string;
  minutes?: number;
  friendFirstName?: string;
  firstName?: string;
  start?: string;
};

/** The session itself; the Mindbody booking is 50 minutes because it includes the room's turnover */
const SESSION_MINUTES = 40;
const INCLUDED = [
  { name: "Sauna", what: "Heat to relax muscles and warm up" },
  { name: "Cold plunge", what: "A cold reset for recovery" },
  { name: "Compression therapy", what: "Lymphatic compression for your legs" },
  { name: "LED light therapy", what: "Red light to support recovery" },
];
const DIRECTIONS_URL =
  "https://www.google.com/maps/search/?api=1&query=Sway+Wellness+Spa+Larimer&query_place_id=ChIJtRQkUu55bIcR91jycB7Jcns";

const Dot = () => <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#4A776D]" />;

/** An .ics for the visit, in the spa's own time zone (start = Mindbody's wall-clock time) */
function downloadIcs(start: string, host: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(start);
  if (!m) return;
  const at = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  const end = new Date(at.getTime() + SESSION_MINUTES * 60000);
  const f = (d: Date) => d.toISOString().slice(0, 16).replace(/[-:]/g, "") + "00";
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sway Wellness Spa//Private Remedy Room//EN",
    "BEGIN:VEVENT",
    `UID:rr-private-${f(at)}@swaywellnessspa.com`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;TZID=America/Denver:${f(at)}`,
    `DTEND;TZID=America/Denver:${f(end)}`,
    "SUMMARY:Private Remedy Room at Sway",
    "LOCATION:Sway Wellness Spa\\, 1428 Larimer St.\\, Denver\\, CO 80202",
    `DESCRIPTION:${host === "Your friend" ? "Private Remedy Room" : `${host}'s private Remedy Room`}. Please arrive 15 minutes early. Bring a swimsuit or athleisure.`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "sway-private-remedy-room.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const inputClass =
  "w-full rounded-xl border border-[#113D33]/20 bg-white px-4 py-3 text-base text-[#113D33] placeholder:text-[#113D33]/55 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30";
const card = "rounded-2xl bg-white p-6 text-left shadow-[0_10px_30px_-18px_rgba(17,61,51,0.18)]";

export default function PrivateJoinPage() {
  const [token, setToken] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [loadError, setLoadError] = useState(false);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const emailCheck = useEmailSuggestion(email, "remedy_room", "join");
  const [mobilePhone, setMobilePhone] = useState("");
  const [promotions, setPromotions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ firstName: string; date: string; time: string; start?: string; booked?: boolean } | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  // The Accept button in view on a phone (John 12/16: Emily had to scroll to find it): the form comes
  // first, and until its button is on screen a bar at the bottom takes them to it.
  const formRef = useRef<HTMLFormElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const [submitVisible, setSubmitVisible] = useState(true);
  useEffect(() => {
    const el = submitRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setSubmitVisible(e.isIntersecting), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [view?.state, done]);
  // 12/21: the bar shows on computers too (Marty's small laptop hid the form). variant = phone/computer.
  const device = () => (typeof window !== "undefined" && window.innerWidth < 640 ? "phone" : "computer");
  const barShownRef = useRef(false);
  useEffect(() => {
    if (submitVisible || done || view?.state !== "open" || barShownRef.current) return;
    barShownRef.current = true;
    if (token !== "preview") trackStep("remedy_room", "invite-bar-shown", device());
  }, [submitVisible, done, view?.state, token]);
  const goToForm = () => {
    trackStep("remedy_room", "invite-accept-bar", device());
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    const inputs = Array.from(formRef.current?.querySelectorAll<HTMLInputElement>("input:not([type=checkbox])") ?? []);
    (inputs.find((i) => !i.value) ?? inputs[0])?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const t = new URLSearchParams(window.location.hash.slice(1)).get("t");
    if (!t) {
      setView({ state: "invalid" });
      trackStep("remedy_room", "invite-opened", "invalid");
      return;
    }
    // Design preview (#t=preview, 12/30/2026): sample details, nothing sent, nothing tracked
    if (t === "preview") {
      setToken(t);
      setView({ state: "open", hostFirstName: "Emily", date: "Saturday, January 9", time: "11:00 AM", minutes: 50, start: "2027-01-09T11:00:00" });
      return;
    }
    setToken(t);
    privateApi<View>("view", { token: t })
      .then((v) => {
        setView(v);
        if (v.friendFirstName) setFirstName(v.friendFirstName);
        trackStep("remedy_room", "invite-opened", v.state);
      })
      .catch(() => setLoadError(true));
  }, []);

  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  async function accept(e: React.FormEvent) {
    e.preventDefault();
    if (!token || submitting) return;
    setError(null);
    if (!firstName.trim() || !lastName.trim()) return setError("Please enter your first and last name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError("Please enter a valid email address.");
    if (mobilePhone.replace(/\D/g, "").length < 10) return setError("Please enter your mobile number.");
    if (emailCheck.holdSubmit()) return;
    if (token === "preview") {
      setDone({ firstName: firstName.trim(), date: view?.date ?? "", time: view?.time ?? "", start: view?.start, booked: true });
      return;
    }
    setSubmitting(true);
    try {
      const r = await privateApi<{ firstName: string; date: string; time: string; already: boolean; booked?: boolean; start?: string }>("accept", {
        token,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        mobilePhone: mobilePhone.trim(),
        promotions,
      });
      setDone(r);
      trackStep("remedy_room", "invite-accepted", r.already ? "again" : "ok");
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      trackStep("remedy_room", "invite-failed", "accept", { error: msg });
    } finally {
      setSubmitting(false);
    }
  }

  const host = view?.hostFirstName || "Your friend";
  const hostPossessive = host === "Your friend" ? "your friend's" : `${host}'s`;

  const youreIn = (d: { firstName: string; date?: string; time?: string; start?: string; booked?: boolean }) => (
    <div ref={doneRef} tabIndex={-1} className="focus:outline-none">
      <div className={`${card} mt-6`} role="status">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#113D33] text-white">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Private Remedy Room</p>
            <h2 className="text-2xl font-semibold tracking-tight">You&apos;re in{d.firstName ? `, ${d.firstName}` : ""}.</h2>
          </div>
        </div>
        <div className="mt-5 rounded-xl bg-[#113D33] p-4 text-white">
          <p className="text-lg font-semibold">{d.date}</p>
          <p className="text-sm text-white/85">{d.time} · {SESSION_MINUTES} minutes · the room is yours</p>
        </div>
        <ul className="mt-4 space-y-2 text-sm leading-relaxed text-[#113D33]/85">
          <li className="flex gap-2">
            <Dot />
            {d.booked === false
              ? "The front desk has your name, so you're all set."
              : "Your spot is saved under your name. A confirmation from Sway is on its way to your email."}
          </li>
          <li className="flex gap-2">
            <Dot />
            Please arrive 15 minutes early. Bring a swimsuit or athleisure.
          </li>
          <li className="flex gap-2">
            <Dot />
            Sway Wellness Spa, 1428 Larimer St., Denver, CO 80202.
          </li>
        </ul>
        <div className="mt-5 grid grid-cols-2 gap-3">
          {d.start && (
            <button
              type="button"
              data-track="rr-join-calendar"
              onClick={() => {
                trackStep("remedy_room", "invite-calendar", device());
                downloadIcs(d.start!, host);
              }}
              className="rounded-full bg-[#113D33] py-3 text-sm font-semibold text-white transition active:scale-[0.98]"
            >
              Add to calendar
            </button>
          )}
          <a
            href={DIRECTIONS_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-track="rr-join-directions"
            onClick={() => trackStep("remedy_room", "invite-directions", device())}
            className={`rounded-full border-2 border-[#113D33] py-2.5 text-center text-sm font-semibold text-[#113D33] transition hover:bg-[#113D33] hover:text-white ${d.start ? "" : "col-span-2"}`}
          >
            Directions
          </a>
        </div>
      </div>
      <LarimerParkingNote className="mt-4" />
    </div>
  );

  return (
    <main className="min-h-screen bg-[#F7F4E9] px-4 pt-20 pb-28 font-vance text-[#113D33] sm:pt-28 sm:pb-20">
      <HideFloatingWidgets />
      <div className="mx-auto max-w-md text-center">
        <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Sway Larimer</p>
        <SwayCurve width={150} strokeWidth={2.2} animate className="mx-auto mt-2 mb-3 block text-[#4A776D]/85 sm:mt-3 sm:mb-5" />

        {!view && !loadError && <p className="text-sm text-[#113D33]/70" aria-busy="true">Loading your invite…</p>}

        {loadError && (
          <div className={card}>
            <h1 className="text-2xl font-semibold tracking-tight">We couldn&apos;t load your invite</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#113D33]/80">
              Please refresh the page, or call us at{" "}
              <a href="tel:3034766150" className="font-semibold underline underline-offset-4">(303) 476-6150</a>.
            </p>
          </div>
        )}

        {view && (view.state === "invalid" || view.state === "used" || view.state === "expired") && (
          <div className={card}>
            <h1 className="text-2xl font-semibold tracking-tight">
              {view.state === "expired" ? "This invite has expired" : view.state === "used" ? "This invite has been used" : "This invite link isn't valid"}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#113D33]/80">
              {view.state === "used"
                ? "Someone has already accepted this invite. If that wasn't you, please check with the friend who invited you, or call us at "
                : view.state === "expired"
                  ? "This booking has already started or passed. To book your own visit, call us at "
                  : "Please check the link you were sent, or call us at "}
              <a href="tel:3034766150" className="font-semibold underline underline-offset-4" data-track="rr-join-call">
                (303) 476-6150
              </a>
              .
            </p>
            <Link
              href="/locations/denver-larimer/book-remedy-room"
              className="mt-5 block w-full rounded-full border-2 border-[#113D33] py-3 text-center text-base font-semibold text-[#113D33] transition hover:bg-[#113D33] hover:text-white"
              data-track="rr-join-book-own"
            >
              Book the Remedy Room
            </Link>
          </div>
        )}

        {view?.state === "accepted" && !done && youreIn({ firstName: view.firstName || "", date: view.date, time: view.time, start: view.start })}

        {view?.state === "open" && (
          <>
            {done ? (
              <>
                <h1 className="sr-only">Invite accepted</h1>
                {youreIn(done)}
              </>
            ) : (
              <>
                <div className="relative overflow-hidden rounded-2xl text-left text-white shadow-[0_10px_30px_-18px_rgba(17,61,51,0.35)]">
                  <Image
                    src="/assets/remedy-room3.jpg"
                    alt="The Remedy Room at Sway Larimer"
                    fill
                    priority
                    sizes="(max-width: 640px) 100vw, 448px"
                    className="object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#113D33] via-[#113D33]/70 to-[#113D33]/10" />
                  <div className="relative px-5 pt-28 pb-5 sm:pt-36">
                    <p className="text-xs uppercase tracking-[0.3em] text-white/80">You&apos;re invited</p>
                    <h1 className="mt-1 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{host} invited you to a private Remedy Room</h1>
                    <div className="mt-4 border-t border-white/20 pt-4">
                      <p className="text-lg font-semibold">{view.date}</p>
                      <p className="text-sm text-white/85">
                        {view.time} · {SESSION_MINUTES} minutes · just your group, no other guests
                      </p>
                    </div>
                  </div>
                </div>

                <p className="mt-5 text-base leading-relaxed text-[#113D33]/85">
                  One step left: add your name and tap <span className="font-semibold">Accept invite</span>. It&apos;s free, no card needed.
                </p>

                <form ref={formRef} onSubmit={accept} noValidate className={`${card} mt-4 scroll-mt-24 space-y-3`}>
                  <h2 className="text-xl font-semibold">Accept your invite</h2>
                  <p className="text-sm leading-relaxed text-[#113D33]/80">
                    You&apos;re {hostPossessive} guest, at no extra charge. We&apos;ll save your spot on the schedule under your name and email you a confirmation.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="rr-join-first" className="mb-1 block text-sm font-semibold">First name</label>
                      <input id="rr-join-first" type="text" autoComplete="given-name" maxLength={40} required value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputClass} />
                    </div>
                    <div>
                      <label htmlFor="rr-join-last" className="mb-1 block text-sm font-semibold">Last name</label>
                      <input id="rr-join-last" type="text" autoComplete="family-name" maxLength={40} required value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputClass} />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="rr-join-email" className="mb-1 block text-sm font-semibold">Email</label>
                    <input
                      id="rr-join-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputClass}
                    />
                    <EmailSuggestion check={emailCheck} onUse={setEmail} />
                  </div>
                  <div>
                    <label htmlFor="rr-join-phone" className="mb-1 block text-sm font-semibold">Mobile phone</label>
                    <input id="rr-join-phone" type="tel" inputMode="tel" autoComplete="tel" required value={mobilePhone} onChange={(e) => setMobilePhone(e.target.value)} className={inputClass} />
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      checked={promotions}
                      onChange={(e) => setPromotions(e.target.checked)}
                      className="h-4 w-4 rounded border-[#113D33]/30 text-[#113D33] focus:ring-[#113D33]/30"
                    />
                    <span className="text-sm text-[#113D33]/70">Keep me updated on promotions and specials</span>
                  </label>
                  {error && (
                    <p role="alert" className="text-sm text-red-700">
                      {error}
                    </p>
                  )}
                  <button
                    ref={submitRef}
                    type="submit"
                    data-track="rr-join-accept"
                    disabled={submitting}
                    aria-busy={submitting}
                    className="w-full rounded-full bg-[#113D33] py-3.5 text-base font-semibold text-white transition active:scale-[0.98] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#113D33]/30"
                  >
                    {submitting ? "Accepting…" : "Accept invite"}
                  </button>
                </form>

                <div className={`${card} mt-4`}>
                  <h2 className="text-lg font-semibold">What&apos;s included</h2>
                  <p className="mt-1 text-sm leading-relaxed text-[#113D33]/80">
                    A {SESSION_MINUTES}-minute recovery circuit, with the room to yourselves.
                  </p>
                  <ul className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    {INCLUDED.map((item) => (
                      <li key={item.name} className="rounded-xl bg-[#F7F4E9] p-3">
                        <p className="font-semibold">{item.name}</p>
                        <p className="mt-0.5 text-xs leading-snug text-[#113D33]/70">{item.what}</p>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className={`${card} mt-4`}>
                  <h2 className="text-lg font-semibold">Good to know</h2>
                  <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#113D33]/85">
                    <li className="flex gap-2"><Dot />Arrive 15 minutes early to check in and change.</li>
                    <li className="flex gap-2"><Dot />Bring a swimsuit or athleisure.</li>
                    <li className="flex gap-2"><Dot />Sway Wellness Spa, 1428 Larimer St., Denver, CO 80202.</li>
                  </ul>
                  <LarimerParkingNote className="mt-4" />
                </div>

                {!submitVisible && (
                  <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#113D33]/10 bg-[#F7F4E9]/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
                    <div className="mx-auto max-w-md">
                    <button
                      type="button"
                      data-track="rr-join-accept-bar"
                      onClick={goToForm}
                      className="w-full rounded-full bg-[#113D33] py-3.5 text-base font-semibold text-white"
                    >
                      Add your name to accept
                    </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        <div className="mt-8 space-y-2 text-sm">
          <a href="tel:3034766150" className="block text-[#113D33]/75 underline underline-offset-4" data-track="rr-join-questions">
            Questions? (303) 476-6150
          </a>
          <Link href="/locations/denver-larimer" className="block text-[#113D33]/75 underline underline-offset-4">
            Sway Larimer
          </Link>
        </div>
      </div>
    </main>
  );
}
