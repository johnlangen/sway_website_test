"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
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
 * The server records the confirmed outcome (lead ledger item rr-private-guest).
 */

type View = {
  state: "open" | "accepted" | "used" | "expired" | "invalid";
  hostFirstName?: string;
  date?: string;
  time?: string;
  minutes?: number;
  friendFirstName?: string;
  firstName?: string;
};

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
  const [done, setDone] = useState<{ firstName: string; date: string; time: string } | null>(null);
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
    trackStep("remedy_room", "invite-bar-shown", device());
  }, [submitVisible, done, view?.state]);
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
    setSubmitting(true);
    try {
      const r = await privateApi<{ firstName: string; date: string; time: string; already: boolean }>("accept", {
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
  const when = view?.date ? `${view.date} at ${view.time}` : "";

  const youreIn = (d: { firstName: string; date?: string; time?: string }) => (
    <div ref={doneRef} tabIndex={-1} className="focus:outline-none">
      <div className={`${card} mt-6`} role="status">
        <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Private Remedy Room</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">You&apos;re in{d.firstName ? `, ${d.firstName}` : ""}.</h2>
        <p className="mt-2 text-base leading-relaxed text-[#113D33]/85">
          See you {d.date} at {d.time}. Please arrive 15 minutes early.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[#113D33]/80">
          Sway Wellness Spa, 1428 Larimer St., Denver, CO 80202. Bring a swimsuit or athleisure.
        </p>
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

        {view?.state === "accepted" && !done && youreIn({ firstName: view.firstName || "", date: view.date, time: view.time })}

        {view?.state === "open" && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{host} invited you to a private Remedy Room</h1>
            {!done && (
              <p className="mt-2 text-base leading-relaxed text-[#113D33]/85">
                One step left: add your name below and tap <span className="font-semibold">Accept invite</span> so the front desk knows you&apos;re coming.
              </p>
            )}
            {done ? (
              youreIn(done)
            ) : (
              <>
                <div className="mt-4 rounded-2xl bg-[#113D33] p-4 text-left text-white sm:p-5">
                  <p className="text-lg font-semibold">{when}</p>
                  <p className="mt-1 text-sm text-white/85">
                    {view.minutes ?? 40} min · Cold plunge and sauna recovery, no other guests
                  </p>
                  <p className="mt-2 text-sm text-white/85 sm:mt-3">1428 Larimer St., Denver · arrive 15 minutes early, bring a swimsuit or athleisure.</p>
                </div>

                <form ref={formRef} onSubmit={accept} noValidate className={`${card} mt-4 scroll-mt-24 space-y-3 sm:mt-5`}>
                  <h2 className="text-xl font-semibold">Add your name to accept</h2>
                  <p className="text-sm leading-relaxed text-[#113D33]/80">
                    You&apos;re {host === "Your friend" ? "their" : `${host}'s`} guest, at no extra charge. Your details go on the booking so the front desk knows you&apos;re coming. No card needed.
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
