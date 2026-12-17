"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SwayCurve } from "@/app/components/SwayCurve";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import PrivateInviteCard, { privateApi, type HostBooking } from "./PrivateInviteCard";

/**
 * The host's invite page, from the "Invite your friend" email (link: #t=<host token>). Shows the
 * booking and the same invite card as the done screen; once the friend accepts, who is coming.
 * noindex. Tracked by the card (invite-shown / invite-sent with variant hostpage).
 */
export default function PrivateHostPage() {
  const [token, setToken] = useState<string | null>(null);
  const [booking, setBooking] = useState<HostBooking | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "invalid">("loading");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const t = new URLSearchParams(window.location.hash.slice(1)).get("t");
    if (!t) {
      setState("invalid");
      return;
    }
    setToken(t);
    privateApi<{ booking: HostBooking }>("host", { hostToken: t })
      .then((r) => {
        setBooking(r.booking);
        setState("ready");
      })
      .catch((e: Error) => {
        setMessage(e.message);
        setState("invalid");
      });
  }, []);

  return (
    <main className="min-h-screen bg-[#F7F4E9] px-4 pt-28 pb-20 font-vance text-[#113D33]">
      <HideFloatingWidgets />
      <div className="mx-auto max-w-md text-center">
        <p className="text-xs uppercase tracking-[0.3em] text-[#4A776D]">Sway Larimer</p>
        <SwayCurve width={150} strokeWidth={2.2} animate className="mx-auto mt-3 mb-5 block text-[#4A776D]/85" />
        <h1 className="text-3xl font-semibold tracking-tight">Your private Remedy Room</h1>

        {state === "loading" && <p className="mt-6 text-sm text-[#113D33]/70" aria-busy="true">Loading your booking…</p>}

        {state === "invalid" && (
          <div className="mt-6 rounded-2xl bg-white p-6 text-left shadow-[0_10px_30px_-18px_rgba(17,61,51,0.18)]">
            <p className="text-sm leading-relaxed text-[#113D33]/80">
              {message || "This link isn't valid. Please use the link in your email."} You can also call us at{" "}
              <a href="tel:3034766150" className="font-semibold underline underline-offset-4">
                (303) 476-6150
              </a>{" "}
              and we&apos;ll add your friend.
            </p>
          </div>
        )}

        {state === "ready" && booking && token && (
          <>
            <div className="mt-6 rounded-2xl bg-[#113D33] p-5 text-left text-white">
              <p className="text-xs uppercase tracking-[0.3em] text-[#A9D2C5]">{booking.cancelled ? "Cancelled" : "Booked"}</p>
              <p className="mt-2 text-lg font-semibold">
                {booking.date} at {booking.time}
              </p>
              <p className="mt-1 text-sm text-white/85">
                {booking.minutes} min · Private session for you and up to two friends
              </p>
              <p className="mt-3 text-sm text-white/85">1428 Larimer St., Denver, CO 80202</p>
              <p className="mt-1 text-sm text-white/85">Please arrive 15 minutes early and bring a swimsuit or athleisure.</p>
            </div>
            <PrivateInviteCard variant="hostpage" hostToken={token} booking={booking} className="mt-5" />
          </>
        )}

        <div className="mt-8 space-y-2 text-sm">
          <a href="tel:3034766150" className="block text-[#113D33]/75 underline underline-offset-4" data-track="rr-host-call">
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
