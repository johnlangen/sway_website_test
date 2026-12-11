import Image from "next/image";
import Link from "next/link";
import BackgroundFilm from "./BackgroundFilm";
import ExperienceNav from "./aescape/ExperienceNav";
import TouchExperience from "./aescape/TouchExperience";
import VisitRitual from "./aescape/VisitRitual";
import HolidayGiftStrip from "./gift/HolidayGiftStrip";
import { BRADY_LANDING_HREF } from "./BradyProtocolBanner";
import { AESCAPE_BOOK, AESCAPE_FAQS, AESCAPE_MEMBERSHIP, AESCAPE_PHONE, AESCAPE_PHONE_HREF, AESCAPE_PRESS, AESCAPE_SESSIONS, AESCAPE_TWO_HOURS } from "@/lib/aescape";
import { CHECKOUT_MODE, joinHref } from "@/lib/membershipOffers";

/**
 * /aescape: Aescape robot massage at Sway Larimer. Rebuilt 12/11/2026 on the Spavia site's Fishers
 * Aescape page (Claude's build of 12/10, then Codex's passes: compact product scenes, the guided
 * Map / Move / Feel drawing, the visit in four moments, the membership as a ritual), in Sway's look
 * and for a spa that is open: every section can book. John: "build it out into our aescape page
 * (obviously modified language because we are open)".
 *
 * Styles: app/aescape/aescape.css (scoped to .aescape-page). Facts and FAQ: lib/aescape.ts.
 *
 * Tracked (flow aescape; step names all start page- so the booking funnel's steps never move):
 *   page-how, page-visit, page-sessions, page-membership, page-questions = that chapter scrolled into
 *   view (ExperienceNav, once a visit each). page-scene (variant map / move / feel), page-pressure,
 *   page-replay (TouchExperience). page-moment (variant arrive / choose / unwind / return, VisitRitual).
 *   Every button and link has data-track="aescape-...": `node scripts/ops.mjs --clicks /aescape/`
 *   lists what was tapped. Bookings that start here show in the aescape funnel as usual.
 */

const memberHref = (plan: string, from: string) =>
  CHECKOUT_MODE["denver-larimer"] === "page" ? joinHref("denver-larimer", plan, { from }) : "/locations/denver-larimer/membership/#aescape";

export default function AescapeContent() {
  const m = AESCAPE_MEMBERSHIP;
  return (
    <div className="aescape-page">
      {/* ── The film ─────────────────────────────────────────── */}
      <section className="ae-hero">
        <BackgroundFilm src="/assets/aescape.mp4" poster="/assets/OG/og-aescape.jpg" />
        <div aria-hidden="true" className="ae-hero-shade" />
        <div className="ae-wrap ae-hero-content">
          <div className="ae-hero-copy">
            {/* The page's heading keeps the words people search ("Aescape robot massage in Denver");
                the big "Meet your Aescape." under it is display type. */}
            <h1 className="ae-eyebrow ae-hero-h1 ae-fade" style={{ animationDelay: "100ms" }}>
              Aescape robot massage in Denver · Now booking at Sway Larimer
            </h1>
            <p className="ae-hero-title">
              <span className="ae-rise" style={{ animationDelay: "100ms" }}>
                Meet your
              </span>
              <span className="ae-rise" style={{ animationDelay: "200ms" }}>
                <em>Aescape.</em>
              </span>
            </p>
            <p className="ae-hero-lede ae-fade" style={{ animationDelay: "250ms" }}>
              Intelligent touch. Entirely your pace.
              <br />
              AI-powered robot massage in downtown Denver, from ${AESCAPE_SESSIONS[0].price}.
            </p>
            <div className="ae-hero-actions ae-fade" style={{ animationDelay: "300ms" }}>
              <Link href={AESCAPE_BOOK} className="sway-button sway-button-light" data-track="aescape-hero-book">
                Book Aescape <span aria-hidden="true">→</span>
              </Link>
              <a href="#how" className="ae-ghost" data-track="aescape-hero-how">
                See how it works
              </a>
            </div>
            <p className="ae-hero-note">15, 30, 45 or 60 minutes · Compression apparel provided · 1428 Larimer St.</p>
          </div>
        </div>
      </section>

      {/* Holiday gift card band through Dec 25, by date (John 12/11: focus the site on gift cards) */}
      <HolidayGiftStrip where="aescape" slug="denver-larimer" />

      <ExperienceNav />

      {/* ── 01 Map, Move, Feel ───────────────────────────────── */}
      <section id="how" className="ae-section ae-dark">
        <div className="ae-wrap">
          <TouchExperience />
        </div>
      </section>

      {/* ── 02 Your visit ────────────────────────────────────── */}
      <section id="visit" className="ae-section ae-light">
        <div className="ae-wrap">
          <VisitRitual />
        </div>
      </section>

      {/* ── A statement ──────────────────────────────────────── */}
      <section className="ae-interlude" aria-label="More in tune">
        <Image src="/assets/aescapeblog7.jpg" alt="Two Aescape arms working together across a guest's back" fill sizes="100vw" className="object-cover" />
        <div className="ae-interlude-shade" />
        <div className="ae-wrap ae-interlude-inner">
          <p className="ae-eyebrow">Precision meets presence</p>
          <p className="ae-statement">
            <span>More in tune.</span>
            <br />
            <em>More you.</em>
          </p>
          <div className="ae-interlude-foot">
            <p>
              Aescape complements the care of your licensed massage therapist.
              <br className="hidden sm:block" /> Another way to make Sway part of your week.
            </p>
            <Link href="/locations/denver-larimer/" data-track="aescape-interlude-larimer">
              EXPLORE SWAY LARIMER ↗
            </Link>
          </div>
        </div>
      </section>

      {/* ── 03 Sessions ──────────────────────────────────────── */}
      <section id="sessions" className="ae-section ae-paper">
        <div className="ae-wrap">
          <div className="ae-sessions-head">
            <div>
              <p className="ae-eyebrow">03 / Sessions</p>
              <h2>
                Fifteen minutes.
                <br />
                <em>Or the full hour.</em>
              </h2>
            </div>
            <p className="ae-sessions-intro">Pick the time you have. Every length is a full Aescape session with your own pressure, focus and music, and your settings are saved for next time.</p>
          </div>
          <ul className="ae-session-list">
            {AESCAPE_SESSIONS.map((s) => (
              <li key={s.session}>
                <Link href={`${AESCAPE_BOOK}?session=${s.session}`} className="ae-session" data-track={`aescape-session-${s.session}`}>
                  <span className="ae-session-minutes">
                    {s.minutes}
                    <span>min</span>
                  </span>
                  <span className="ae-session-name">
                    {s.name}
                    <span>{s.line}</span>
                  </span>
                  <span className="ae-session-price">${s.price}</span>
                  <span className="ae-session-go" aria-hidden="true">
                    Book ↗
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="ae-sessions-foot">
            Also on the menu: <Link href={BRADY_LANDING_HREF} data-track="aescape-sessions-brady">the Brady Protocol</Link>, a 30-minute session co-developed by Tom Brady and Aescape.
          </p>
        </div>
      </section>

      {/* ── 04 The membership ────────────────────────────────── */}
      <section id="membership" className="ae-section ae-membership ae-light">
        <div className="ae-wrap ae-membership-layout">
          <div>
            <p className="ae-eyebrow">04 / The Aescape membership</p>
            <h2>
              Once feels good.
              <br />
              <em>Make it a ritual.</em>
            </h2>
            <p className="ae-membership-intro">One price, your format. Four short resets or two full hours, every month.</p>
            <div className="ae-month-visual" aria-label="Four 30-minute sessions, or two 60-minute sessions, each month">
              <div>
                <span className="ae-minute">
                  4<span>× 30 min</span>
                </span>
                <p>A reset every week</p>
              </div>
              <span className="ae-month-plus" aria-hidden="true">
                or
              </span>
              <div>
                <span className="ae-minute">
                  2<span>× 60 min</span>
                </span>
                <p>Two full hours</p>
              </div>
            </div>
          </div>
          <div className="ae-membership-offer">
            <p className="ae-eyebrow">Aescape at Sway Larimer</p>
            <p className="ae-membership-price">
              ${m.monthly}
              <span>/ month</span>
            </p>
            <p className="ae-membership-value">
              Two 60-minute sessions are ${AESCAPE_TWO_HOURS} one at a time.
              <br />
              Members pay ${m.monthly}, and every member perk comes with it.
            </p>
            <div className="ae-membership-actions">
              {m.formats.map((f, i) => (
                <Link key={f.plan} href={memberHref(f.plan, "aescape-page")} className={i === 0 ? "sway-button" : "ae-outline"} data-track={`aescape-join-${f.plan}`}>
                  Join · {f.short} {i === 0 && <span aria-hidden="true">→</span>}
                </Link>
              ))}
            </div>
            <details className="ae-membership-details">
              <summary>
                Membership details <span aria-hidden="true">+</span>
              </summary>
              <div>
                <p>Charged monthly. Each month&apos;s sessions are for that month and do not roll over.</p>
                <p>No enrollment fee. Pause up to 3 months a year. Member perks include 50% off boosts.</p>
                <p>
                  Not ready? Book a single session from ${AESCAPE_SESSIONS[0].price}, or see{" "}
                  <Link href="/locations/denver-larimer/membership/#aescape" data-track="aescape-membership-page">
                    every Sway membership
                  </Link>
                  .
                </p>
              </div>
            </details>
          </div>
        </div>
      </section>

      {/* ── Press ────────────────────────────────────────────── */}
      <div className="ae-press" aria-label="Coverage of Aescape technology">
        <div className="ae-wrap">
          <p>Aescape, as featured in</p>
          <div>
            {AESCAPE_PRESS.map((p) => (
              <a key={p.source} href={p.url} target="_blank" rel="noopener noreferrer" title={p.title} data-track={`aescape-press-${p.source.toLowerCase().replace(/\s+/g, "-")}`}>
                {p.source}
                <span className="sr-only"> (opens in new tab)</span>
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* ── 05 Questions ─────────────────────────────────────── */}
      <section id="questions" className="ae-section ae-faq">
        <div className="ae-wrap ae-faq-layout">
          <div>
            <p className="ae-eyebrow">05 / Questions</p>
            <h2>Before your first session.</h2>
            <p className="ae-faq-aside">
              Something else? Call Sway Larimer at{" "}
              <a href={AESCAPE_PHONE_HREF} data-track="aescape-faq-call">
                {AESCAPE_PHONE}
              </a>
              .
            </p>
          </div>
          <div className="ae-faq-list">
            {AESCAPE_FAQS.map((f) => (
              <details key={f.question}>
                <summary data-track={`aescape-faq-${f.question.toLowerCase().replace(/[^a-z]+/g, "-").slice(0, 30)}`}>
                  <h3>{f.question}</h3>
                  <span aria-hidden="true">+</span>
                </summary>
                <p>
                  {f.answer}
                  {f.question === "Is it safe?" && (
                    <>
                      {" "}
                      <a href="https://www.aescape.com/contraindications" target="_blank" rel="noopener noreferrer">
                        Read the list on aescape.com<span className="sr-only"> (opens in new tab)</span>
                      </a>
                      .
                    </>
                  )}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── Book ─────────────────────────────────────────────── */}
      <section className="ae-section ae-dark ae-final">
        <div aria-hidden="true" className="ae-final-photo">
          <Image src="/assets/aescapeblog4.jpg" alt="" fill sizes="50vw" className="object-cover" />
        </div>
        <div className="ae-wrap ae-final-inner">
          <p className="ae-eyebrow">Your next reset starts here</p>
          <h2>
            Your first session
            <br />
            <em>is waiting.</em>
          </h2>
          <p className="ae-final-lede">Book online in a minute. Please arrive 15 minutes early to change and settle in.</p>
          <div className="ae-hero-actions">
            <Link href={AESCAPE_BOOK} className="sway-button sway-button-light" data-track="aescape-final-book">
              Book Aescape <span aria-hidden="true">→</span>
            </Link>
            <Link href="/locations/denver-larimer/gift-cards/" className="ae-ghost" data-track="aescape-final-gift">
              Give Aescape as a gift
            </Link>
          </div>
          <p className="ae-final-address">
            Sway Larimer
            <br />
            1428 Larimer St., Denver, CO 80202
            <br />
            <a href={AESCAPE_PHONE_HREF} data-track="aescape-final-call">
              {AESCAPE_PHONE}
            </a>
          </p>
          <nav aria-label="More at Sway" className="ae-more">
            <Link href="/massages/" data-track="aescape-more-massages">
              Massages
            </Link>
            <Link href="/facials/" data-track="aescape-more-facials">
              Facials
            </Link>
            <Link href="/remedy-tech/" data-track="aescape-more-remedy">
              Remedy Room
            </Link>
          </nav>
        </div>
      </section>
    </div>
  );
}
