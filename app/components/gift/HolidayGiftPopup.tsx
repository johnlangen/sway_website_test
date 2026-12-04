"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { HideFloatingWidgets } from "@/app/components/HideFloatingWidgets";
import { getSelectedLocation } from "@/app/components/LocationAwareHref";
import { HOLIDAY_BONUS, HOLIDAY_BONUS_LOCATIONS, holidayBonusOn, holidayBonusOpen } from "@/lib/holidayBonus";
import { trackStep } from "@/lib/ops/client";

/**
 * The holiday gift card pop-up on a location's pages (John 12/3/2026: "see what spavia did with the
 * holiday popup and replicate"). Ported from the Spavia site's GiftCardPopup (their commit d27a797):
 * it opens a few seconds after the page loads with one offer and one button, and after it is closed
 * a tab stays on the right edge so the offer is one tap away. The button goes straight to that
 * location's gift card checkout.
 *
 * - On BY DATE with the holiday bonus (lib/holidayBonus.ts, through Dec 25, Denver time), read in
 *   the browser, so it is gone by itself on Dec 26 even on a cached page.
 * - Opens by itself once per visit. Once a guest closes it ("No thanks", the X, Escape or a click
 *   outside), it waits 3 days before opening by itself again, 1 day from Dec 20 (the last-minute
 *   week: gift cards are emailed right away). John 12/4/2026 on the Spavia site (their 3aefd77):
 *   someone who closes it on Dec 4 often isn't shopping yet and may be on Dec 18. The edge tab stays.
 * - Never on booking, checkout, membership or founding pages (OFF_PATHS): those pages sell something
 *   else and a second ask costs the first.
 * - While it runs, Larimer's Attentive sign-up pop-up is held on these pages (two pop-ups fight; in
 *   December a gift card is worth more than a sign-up, John's call on the Spavia site 12/3), EXCEPT
 *   for a guest who has said no to the gift card: from the next page they open, Attentive shows as
 *   normal (John 12/3, same change as the Spavia site: a no to the gift goes back into the sign-up
 *   flow). Not on the same page, so one pop-up never follows the other. That lasts as long as the
 *   wait does: when the gift pop-up is due again, the sign-up is held again, so the two take turns.
 *   Everyone else gets Attentive back by itself on Dec 26. Chat is left alone.
 * - On the homepage (no `slug`): Sway has three locations selling gift cards, so the pop-up carries
 *   three buttons, each straight to that location's checkout (John 12/3: "your call"). A guest who
 *   has already picked one of the three sees just that one.
 * - Preview before or after the dates: ?giftpopup=1.
 *
 * Tracked (flow gift): popup-shown (variant <location>-auto | <location>-again = opened by itself
 * after an earlier close | <location>-tab), popup-click, popup-reclick (a click on a re-shown one),
 * popup-closed, popup-released (a guest who said no got the sign-up pop-up back; once per visit). On the homepage the location reads `home`, and popup-click reads home-<location>. The checkout link carries ?from=popup.
 */

const OPEN_AFTER_MS = 4000;
// One note for all of these pages: this guest closed the gift pop-up
const DECLINED = "sway_gift_popup_declined";
// How long it stays closed after a guest closes it (same numbers as the Spavia site's gift-popup-snooze.ts)
const SNOOZE_MS = 3 * 86400000;
const RUSH_SNOOZE_MS = 86400000;
const RUSH_FROM = Date.parse("2026-12-20T00:00:00-07:00"); // Dec 20, Denver time
/** Still closed for this guest? `closedAt` is what a close writes (ms since 1970). A value that isn't a time counts as closed. */
function stillClosed(closedAt: string | null, now: number) {
  if (closedAt === null) return false;
  const t = Number(closedAt);
  if (!(t > 0)) return true;
  return now - t < (now >= RUSH_FROM ? RUSH_SNOOZE_MS : SNOOZE_MS);
}
const OFF_PATHS = /\/(book|book-[a-z-]+|checkout|join|membership|founding-membership|dashboard)(\/|$)/;
const key = (slug: string) => `sway_gift_popup:${slug}`;
// The look is the Spavia pop-up's (John 12/3: "i like spavias a lot more"): near-black and gold, so it
// stands apart from the green page behind it, with the holiday gifts photo and not a photo the page
// already shows. Type sizes are set inline because the site's page styles resize any h2 and p.
const PHOTO = "/assets/popupHoliday.jpg";
const INK = "#1d1813";
const SPAS = [
  { slug: "denver-larimer", short: "Larimer" },
  { slug: "denver-rino", short: "RiNo" },
  { slug: "denver-central-park", short: "Central Park" },
] as const;

export default function HolidayGiftPopup({
  slug,
  spaName,
}: {
  /** Leave out on the homepage: the pop-up then offers all three locations */
  slug?: "denver-larimer" | "denver-rino" | "denver-central-park";
  /** "Sway Larimer". Leave out on the homepage. */
  spaName?: string;
}) {
  const where = slug ?? "home";
  const pathname = usePathname() ?? "";
  const allowed = !OFF_PATHS.test(pathname);
  const [live, setLive] = useState(false);
  const [open, setOpen] = useState(false);
  // Read once when the page loads: null = not read yet, true = this guest said no and the wait isn't over
  const [declined, setDeclined] = useState<boolean | null>(null);
  // This guest closed it on an earlier visit (so an automatic open now is a second look)
  const closedBefore = useRef(false);
  const openedAs = useRef<"auto" | "again" | "tab">("auto");
  // Homepage only: the location the guest already picked, when it is one of the three
  const [picked, setPicked] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  const show = useCallback(
    (how: "auto" | "again" | "tab") => {
      lastFocus.current = document.activeElement as HTMLElement | null;
      openedAs.current = how;
      setOpen(true);
      trackStep("gift", "popup-shown", `${where}-${how}`);
    },
    [where],
  );

  const close = useCallback(() => {
    setOpen(false);
    trackStep("gift", "popup-closed", where);
    try {
      localStorage.setItem(DECLINED, String(Date.now()));
    } catch {
      /* private mode: it just may open again next visit */
    }
    lastFocus.current?.focus?.();
  }, [where]);

  // On by date, read in the browser
  useEffect(() => {
    const preview = new URLSearchParams(window.location.search).has("giftpopup");
    const chosen = slug ? null : getSelectedLocation()?.slug;
    // Homepage: a guest who picked a location that isn't in the offer (Union Market, Knox-Henderson) sees nothing
    if (chosen && !HOLIDAY_BONUS_LOCATIONS.has(chosen)) return;
    setLive(preview || (slug ? holidayBonusOpen(slug, "America/Denver") : holidayBonusOn()));
    setPicked(chosen && HOLIDAY_BONUS_LOCATIONS.has(chosen) ? chosen : null);
    let no = false;
    try {
      // key(where) = a close from before 12/3 evening, when the note was kept per page
      const closedAt = localStorage.getItem(DECLINED) ?? localStorage.getItem(key(where));
      closedBefore.current = closedAt !== null;
      no = stillClosed(closedAt, Date.now());
    } catch {
      /* storage off: behave like a first visit */
    }
    setDeclined(no);
  }, [slug, where]);

  // A guest who said no gets the sign-up pop-up back: counted once per visit
  useEffect(() => {
    // Only where the sign-up pop-up exists: the homepage and Larimer's pages (the club layouts keep it off)
    if (!live || !allowed || !declined || (where !== "home" && where !== "denver-larimer")) return;
    try {
      if (sessionStorage.getItem(`${DECLINED}:counted`)) return;
      sessionStorage.setItem(`${DECLINED}:counted`, "1");
    } catch {
      /* fine */
    }
    trackStep("gift", "popup-released", where);
  }, [live, allowed, declined, where]);

  // Opens by itself once per visit, and not again until the wait after a close is over
  useEffect(() => {
    if (!live || !allowed || declined !== false) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(key(where)) === "1";
    } catch {
      /* storage off: behave like a first visit */
    }
    if (seen) return;
    const t = window.setTimeout(() => {
      try {
        sessionStorage.setItem(key(where), "1");
      } catch {
        /* fine */
      }
      show(closedBefore.current ? "again" : "auto");
    }, OPEN_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [live, allowed, declined, where, show]);

  // Escape closes; Tab stays inside the dialog (aria-modal)
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = dialogRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!live || !allowed) return null;

  const buy = "flex min-h-12 items-center justify-center bg-[#d6b26e] px-5 text-sm font-semibold !text-[#1d1813] no-underline transition-colors hover:bg-[#e6c98d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6c98d]";
  const one = slug ?? picked;
  const clicked = (variant: string) => {
    trackStep("gift", "popup-click", variant);
    // Counted apart, to see whether the second look sells
    if (openedAs.current === "again") trackStep("gift", "popup-reclick", variant);
  };

  return (
    <>
      {/* Attentive stays off unless this guest had said no, and is still inside the wait, when the page loaded */}
      {!declined && <HideFloatingWidgets attentiveOnly />}
      {!open && (
        <button
          type="button"
          onClick={() => show("tab")}
          data-track="gift-popup-tab"
          className="fixed right-0 top-1/2 z-40 -translate-y-1/2 bg-[#d6b26e] px-2 py-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1d1813] shadow-lg [writing-mode:vertical-rl] hover:bg-[#e6c98d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d1813]"
        >
          Holiday gift offer
        </button>
      )}
      {open && (
        <div className="fixed inset-0 z-[2147483000] flex items-center justify-center bg-black/60 p-4" onClick={close}>
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="gift-popup-title"
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[680px] overflow-hidden text-[#f5efe6] shadow-2xl sm:flex"
            style={{ backgroundColor: INK }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(214,178,110,0.28),transparent_45%),radial-gradient(circle_at_10%_100%,rgba(179,138,95,0.22),transparent_50%)]"
            />
            <div className="relative h-44 shrink-0 sm:h-auto sm:min-h-[400px] sm:w-[40%]">
              <Image src={PHOTO} alt="Hands stacking gifts wrapped in brown paper with pine sprigs" fill sizes="(min-width: 640px) 272px, 100vw" className="object-cover object-[50%_30%]" />
            </div>
            <div className="relative flex-1 px-6 pb-6 pt-5 sm:px-8 sm:py-8">
              <p className="font-semibold uppercase tracking-[0.22em]" style={{ color: "#e2c58f", fontSize: 11, lineHeight: 1.4, margin: 0 }}>Holiday offer · through Dec 25</p>
              <h2 id="gift-popup-title" style={{ fontSize: "clamp(22px, 2.4vw, 28px)", lineHeight: 1.2, letterSpacing: "-0.01em", margin: "12px 0 0", color: "#f5efe6" }}>
                Purchase a ${HOLIDAY_BONUS.minValue}+ gift card, receive a free 30&#8209;minute express facial or massage
              </h2>
              <p style={{ fontSize: 14, lineHeight: 1.55, margin: "12px 0 0", color: "#e9dfd0" }}>
                Emailed right after purchase, or scheduled for the day you choose. The free treatment is at {spaName ?? "the location you purchase from"}, to enjoy {HOLIDAY_BONUS.windowLabel}.
              </p>
              {one ? (
                <a
                  href={`/locations/${one}/gift-cards/checkout/?from=popup`}
                  data-track="gift-popup-buy"
                  onClick={() => clicked(slug ? slug : `home-${one}`)}
                  className={`mt-6 w-full ${buy}`}
                >
                  Purchase a gift card<span aria-hidden="true">&nbsp;→</span>
                </a>
              ) : (
                <>
                  <p className="font-semibold uppercase tracking-[0.22em]" style={{ color: "#e2c58f", fontSize: 11, lineHeight: 1.4, margin: "20px 0 0" }}>Purchase at</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {SPAS.map((spa) => (
                      <a
                        key={spa.slug}
                        href={`/locations/${spa.slug}/gift-cards/checkout/?from=popup`}
                        data-track={`gift-popup-buy-${spa.slug}`}
                        onClick={() => clicked(`home-${spa.slug}`)}
                        className={`${buy} px-2 text-center leading-tight`}
                      >
                        {spa.short}
                      </a>
                    ))}
                  </div>
                </>
              )}
              <button type="button" onClick={close} data-track="gift-popup-no" className="mt-3 min-h-11 w-full border-0 bg-transparent text-sm underline underline-offset-4"
                style={{ color: "#e9dfd0" }}>
                No thanks
              </button>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={close}
              aria-label="Close"
              className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full border-0 bg-black/45 text-2xl leading-none text-white hover:bg-black/65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
