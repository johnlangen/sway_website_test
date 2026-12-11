"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Menu, X, MapPin } from "lucide-react";
import SwayEasterEgg from "./SwayEasterEgg";
import { myAccountHrefForPath } from "@/lib/myAccount";
import { locationDisplayName, LOCATION_NAMES } from "@/lib/locationNames";
import { CLUB_LOCATIONS, type ClubLocationKey } from "@/lib/clubLocations";
import { holidayBonusOn } from "@/lib/holidayBonus";

const NavBar = () => {
  // Through Dec 25 "Gift Cards" is gold so it stands out in the menu (John 12/11/2026: "focusing on
  // gift card"). By date in the browser: plain again on Dec 26 with no deploy.
  const [giftSeason, setGiftSeason] = useState(false);
  useEffect(() => setGiftSeason(holidayBonusOn()), []);
  const [treatmentsOpen, setTreatmentsOpen] = useState(false);
  const [swayWayOpen, setSwayWayOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [savedLocation, setSavedLocation] = useState<any>(null);
  const [eggOpen, setEggOpen] = useState(false);
  const pathname = usePathname();
  const treatmentsBtnRef = useRef<HTMLButtonElement>(null);
  const swayWayBtnRef = useRef<HTMLButtonElement>(null);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  // Location-aware "Book Now": on the new (MT-bridge) location pages, route to
  // that location's in-site /book page; everywhere else keep the global /book.
  const bookHref = pathname?.startsWith("/locations/denver-rino")
    ? "/locations/denver-rino/book"
    : pathname?.startsWith("/locations/denver-central-park")
    ? "/locations/denver-central-park/book"
    : "/book";

  // Location-aware "My Account". Each Sway is its own Mindbody site with its
  // own logins, so on a location page we go straight to that studio's portal
  // and everywhere else we hand off to the /my-account picker. Deliberately
  // resolved from the pathname only, never from savedLocation — a stale
  // localStorage value would silently sign a guest in at the wrong Sway.
  const myAccountHref = myAccountHrefForPath(pathname);

  // Treatments menu follows the chosen location (John 11/18). The default menu is Larimer's pages
  // (Remedy Room, Aescape and /massages + /facials are Larimer); a club gets its own booking links
  // and the Remedy Lounge instead, so a RiNo guest never lands on Larimer-only treatments.
  const clubForMenu = savedLocation?.slug ? CLUB_LOCATIONS[savedLocation.slug as ClubLocationKey] : undefined;
  const treatmentLinks: [string, string][] = clubForMenu
    ? [
        ...(clubForMenu.servicesLive
          ? ([
              ["Massages", `/locations/${clubForMenu.key}/book?category=massage`],
              ["Facials", `/locations/${clubForMenu.key}/book?category=facial`],
            ] as [string, string][])
          : []),
        ["Remedy Lounge", `/locations/${clubForMenu.key}/book-remedy-lounge`],
      ]
    : [
        ["All Treatments", "/treatments"],
        ["Facials", "/facials"],
        ["Massages", "/massages"],
        ["Remedy Room", "/remedy-tech"],
        ["Aescape Robot", "/aescape"],
      ];

  // Load saved location. On a /locations/<slug>/ page the URL wins and is remembered, so a guest who
  // lands straight on a booking link (e.g. RiNo's massage link from an email) sees that location in
  // the header instead of a stale or default one (John 11/18). Same keys ClubLocationPage writes.
  useEffect(() => {
    try {
      const slug = pathname?.match(/^\/locations\/([^/]+)/)?.[1];
      if (slug && LOCATION_NAMES[slug]) {
        const stored = localStorage.getItem("sway_selected_location");
        const prev = stored ? JSON.parse(stored) : null;
        const loc = prev?.slug === slug ? prev : { slug, name: LOCATION_NAMES[slug] };
        if (prev?.slug !== slug) {
          localStorage.setItem("sway_selected_location", JSON.stringify(loc));
          document.cookie = `sway_loc=${slug}; path=/; max-age=31536000`;
        }
        setSavedLocation(loc);
        return;
      }
      const stored = localStorage.getItem("sway_selected_location");
      if (stored) setSavedLocation(JSON.parse(stored));
    } catch (e) {
      console.error("Error reading saved location", e);
    }
  }, [pathname]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const treatmentsEl = document.querySelector(".treatments-dropdown");
      const swayWayEl = document.querySelector(".swayway-dropdown");

      if (
        treatmentsOpen &&
        treatmentsEl &&
        !treatmentsEl.contains(event.target as Node)
      ) {
        setTreatmentsOpen(false);
      }

      if (
        swayWayOpen &&
        swayWayEl &&
        !swayWayEl.contains(event.target as Node)
      ) {
        setSwayWayOpen(false);
      }
    };

    // Escape closes any open dropdown and returns focus to its trigger
    // button (keyboard accessibility — WCAG 2.1.2 / menu pattern)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (treatmentsOpen) treatmentsBtnRef.current?.focus();
        if (swayWayOpen) swayWayBtnRef.current?.focus();
        setTreatmentsOpen(false);
        setSwayWayOpen(false);
      }
    };

    if (treatmentsOpen || swayWayOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
      document.addEventListener("keydown", handleKeyDown);
    }

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [treatmentsOpen, swayWayOpen]);

  const closeAll = () => {
    setTreatmentsOpen(false);
    setSwayWayOpen(false);
  };

  // Focus management for the mobile menu (WCAG keyboard nav):
  // move focus into the panel on open, trap Tab within it, close on
  // Escape, and restore focus to the hamburger button on close.
  useEffect(() => {
    if (!mobileMenuOpen) return;

    const panel = mobileMenuRef.current;
    if (!panel) return;

    const getFocusable = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);

    // Move focus to the first link in the panel.
    getFocusable()[0]?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setMobileMenuOpen(false);
        return;
      }
      if (e.key !== "Tab") return;

      const focusable = getFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeEl = document.activeElement;

      if (e.shiftKey) {
        if (activeEl === first || !panel.contains(activeEl)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (activeEl === last || !panel.contains(activeEl)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [mobileMenuOpen]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1280px)");
    const closeOnDesktop = () => { if (desktop.matches) setMobileMenuOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  // Restore focus to the hamburger button whenever the menu closes.
  const prevMobileOpenRef = useRef(false);
  useEffect(() => {
    if (prevMobileOpenRef.current && !mobileMenuOpen) {
      mobileToggleRef.current?.focus();
    }
    prevMobileOpenRef.current = mobileMenuOpen;
  }, [mobileMenuOpen]);

  return (
    <header className="sway-header fixed top-0 left-0 w-full z-50 bg-[#113D33] pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <nav aria-label="Main" className="h-[56px] px-4 md:px-12">
        <div className="h-full max-w-[1300px] mx-auto grid grid-cols-[auto_1fr_auto] items-center gap-4">
          {/* Logo — on the homepage, intercept the click to trigger an
              easter egg instead of navigating (we're already on /). */}
          <Link
            href="/"
            className="block"
            onClick={(e) => {
              if (pathname === "/") {
                e.preventDefault();
                setEggOpen(true);
              }
            }}
          >
            <img
              src="/assets/swaylogo.png"
              alt="Sway Logo"
              className="w-[42px] md:w-[50px]"
            />
          </Link>

          {/* Desktop nav */}
          <div className="desktop-links hidden xl:flex items-center justify-center gap-3 lg:gap-6 xl:gap-8 text-sm lg:text-base">
            {/* Treatments */}
            <div className="relative treatments-dropdown">
              <button
                ref={treatmentsBtnRef}
                onClick={() => {
                  setTreatmentsOpen((v) => !v);
                  setSwayWayOpen(false);
                }}
                aria-expanded={treatmentsOpen}
                aria-controls="treatments-menu"
                className="text-white hover:text-gray-300 font-vance"
              >
                Treatments <span aria-hidden="true">▾</span>
              </button>

              {treatmentsOpen && (
                <div
                  id="treatments-menu"
                  aria-label="Treatments"
                  className="absolute left-0 mt-2 w-52 bg-black border border-gray-700 rounded-md shadow-lg"
                >
                  {treatmentLinks.map(([label, href]) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={closeAll}
                      className="block px-4 py-3 text-white hover:bg-gray-800 focus:bg-gray-800 focus:outline-none"
                    >
                      {label}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <Link href="/membership" className="text-white hover:text-gray-300 font-vance">
              Join the Club
            </Link>

            <Link
              href="/gift-cards"
              data-track={giftSeason ? "nav-gift-cards-holiday" : "nav-gift-cards"}
              className={`${giftSeason ? "text-[#E2C58F] hover:text-[#f0dcb3]" : "text-white hover:text-gray-300"} font-vance`}
            >
              Gift Cards
            </Link>

            {/* The Sway Way */}
            <div className="relative swayway-dropdown">
              <button
                ref={swayWayBtnRef}
                onClick={() => {
                  setSwayWayOpen((v) => !v);
                  setTreatmentsOpen(false);
                }}
                aria-expanded={swayWayOpen}
                aria-controls="swayway-menu"
                className="text-white hover:text-gray-300 font-vance"
              >
                The Sway Way <span aria-hidden="true">▾</span>
              </button>

              {swayWayOpen && (
                <div
                  id="swayway-menu"
                  aria-label="The Sway Way"
                  className="absolute left-0 mt-2 w-52 bg-black border border-gray-700 rounded-md shadow-lg"
                >
                  <Link
                    href="/swayway"
                    onClick={closeAll}
                    className="block px-4 py-3 text-white hover:bg-gray-800 focus:bg-gray-800 focus:outline-none"
                  >
                    Our Philosophy
                  </Link>
                  <Link
                    href="/press"
                    onClick={closeAll}
                    className="block px-4 py-3 text-white hover:bg-gray-800 focus:bg-gray-800 focus:outline-none"
                  >
                    Press
                  </Link>
                  <Link
                    href="/blog"
                    onClick={closeAll}
                    className="block px-4 py-3 text-white hover:bg-gray-800 focus:bg-gray-800 focus:outline-none"
                  >
                    Blog
                  </Link>
                  <Link
                    href="/own"
                    onClick={closeAll}
                    className="block px-4 py-3 text-white hover:bg-gray-800 focus:bg-gray-800 focus:outline-none"
                  >
                    Own a Sway
                  </Link>
                </div>
              )}
            </div>

            <Link
              href="/offers"
              className="hidden lg:inline-flex text-white hover:text-gray-300 font-vance"
            >
              Offers
            </Link>
          </div>

          {/* Right side */}
          <div className="flex items-center gap-3 justify-end">
            {savedLocation ? (
              <div className="hidden lg:flex items-center gap-2 text-white font-vance text-sm max-w-[160px] lg:max-w-[200px]">
                <Link href={`/locations/${savedLocation.slug}`} className="truncate">
                  {/* Resolve from slug, not the cached name — a guest who
                      saved this location before a rebrand would otherwise
                      keep seeing the old name forever. */}
                  {locationDisplayName(savedLocation.slug, savedLocation.name)}
                </Link>
                <Link href="/locations" className="underline text-xs opacity-80 shrink-0">
                  Change
                </Link>
              </div>
            ) : (
              <Link href="/locations" className="hidden lg:inline-block text-white text-sm font-vance whitespace-nowrap">
                Select Location
              </Link>
            )}

            <a
              href={myAccountHref}
              className="hidden lg:inline-block text-white/85 hover:text-white text-sm font-vance whitespace-nowrap"
            >
              My Account
            </a>

            <a
              href={bookHref}
              className="nav-book bg-white text-[#113D33] px-4 lg:px-5 py-2 rounded-full font-vance hover:bg-gray-200 text-sm whitespace-nowrap"
            >
              Book Now
            </a>

            <button
              ref={mobileToggleRef}
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-menu"
              className="mobile-toggle xl:hidden text-white text-2xl"
            >
              <Menu size={22} aria-hidden="true" />
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile menu */}
      {mobileMenuOpen && (
        <div ref={mobileMenuRef} id="mobile-menu" role="dialog" aria-modal="true" aria-label="Mobile navigation" className="sway-mobile-menu xl:hidden flex flex-col space-y-2">
          <button onClick={() => setMobileMenuOpen(false)} className="text-white self-end min-h-11 px-2 inline-flex items-center gap-2" aria-label="Close navigation"><span>Close</span><X size={16} aria-hidden="true" /></button>
          {/* Location selector */}
          {savedLocation ? (
            <div className="flex items-center gap-2 text-white text-sm">
              <Link
                href={`/locations/${savedLocation.slug}`}
                onClick={() => setMobileMenuOpen(false)}
                className="font-semibold"
              >
                <MapPin size={14} className="inline-block mr-1 align-middle" aria-hidden="true" />{locationDisplayName(savedLocation.slug, savedLocation.name)}
              </Link>
              <Link
                href="/locations"
                onClick={() => setMobileMenuOpen(false)}
                className="underline text-xs opacity-80"
              >
                Change
              </Link>
            </div>
          ) : (
            <Link
              href="/locations"
              onClick={() => setMobileMenuOpen(false)}
              className="text-white text-sm font-semibold"
            >
              <MapPin size={14} className="inline-block mr-1 align-middle" aria-hidden="true" />Select Location
            </Link>
          )}

          <div className="w-12 border-t border-white/20" />

          {[
            // A club's treatments live on its booking page (Remedy Lounge + massage/facial), not Larimer's /treatments.
            ["Treatments", clubForMenu ? `/locations/${clubForMenu.key}/book` : "/treatments"],
            ["Join the Club", "/membership"],
            ["Gift Cards", "/gift-cards"],
            ["Offers", "/offers"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              onClick={() => setMobileMenuOpen(false)}
              data-track={href === "/gift-cards" && giftSeason ? "nav-gift-cards-holiday" : undefined}
              className={`${href === "/gift-cards" && giftSeason ? "text-[#E2C58F]" : "text-white"} text-lg`}
            >
              {label}
            </Link>
          ))}

          <div className="w-12 border-t border-white/20" />

          {[
            ["The Sway Way", "/swayway"],
            ["Press", "/press"],
            ["Blog", "/blog"],
            ["Own a Sway", "/own"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              onClick={() => setMobileMenuOpen(false)}
              className="text-white/70 text-sm"
            >
              {label}
            </Link>
          ))}

          <div className="w-12 border-t border-white/20" />

          <a
            href={myAccountHref}
            onClick={() => setMobileMenuOpen(false)}
            className="text-white text-lg"
          >
            My Account
          </a>

          <a
            href={bookHref}
            className="bg-white text-[#113D33] px-6 py-2.5 rounded-full font-vance font-semibold"
          >
            Book Now
          </a>
        </div>
      )}

      {/* Logo-click easter egg overlay (homepage only) */}
      <SwayEasterEgg open={eggOpen} onClose={() => setEggOpen(false)} />
    </header>
  );
};

export default NavBar;
