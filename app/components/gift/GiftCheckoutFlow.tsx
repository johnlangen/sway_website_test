"use client";
/**
 * The native gift card checkout (lib/giftCards; the Spavia site's GiftCheckoutFlow, ported 10/28).
 * Steps: gift (amount + design) → delivery (who, message, when) → email → code → account (choose or
 * create) → payment → review (card fields for a new card, terms, consent) → done. Opening the
 * page with #gift=<token> shows that purchased gift instead.
 *
 * The card number is read from the form only at the moment of purchase, sent once to our server
 * (which hands it straight to Mindbody) and cleared from the form right away. Nothing about the
 * card is kept in this component's state.
 */
import { useEffect, useRef, useState } from "react";
import { trackStep, useFlowTrack } from "@/lib/ops/client";
import { defaultGiftAmount, giftAmountOptions } from "@/lib/giftCards/amounts";
import { GIFT_ACTIVATION_NOTICE, GIFT_CARD_TERMS, MAX_GIFT } from "@/lib/giftCards/terms";
import { giftDate, giftDeliveryLabel, lastGiftDate, nextDay } from "@/lib/giftCards/schedule";
import type { GiftBonusChoice, GiftDetails, GiftProduct } from "@/lib/giftCards/catalog";
import { HOLIDAY_BONUS, bonusTerms, holidayBonusOpen, qualifiesForBonus } from "@/lib/holidayBonus";
import type { GiftResult, GiftReview } from "@/lib/giftCards/checkout";
import GiftDesignPicker from "./GiftDesignPicker";
import GiftStickyActions from "./GiftStickyActions";
import { fireGiftAdsConversion } from "@/lib/giftCards/ads";
import { readGclid } from "@/lib/gclid";
import IssuedGift from "./IssuedGift";
import { WEBSITE_SUPPORT } from "@/lib/giftCards/support";
import EmailSuggestion, { useEmailSuggestion } from "@/app/components/EmailSuggestion";

export type PublicGiftSite = {
  slug: string;
  name: string;
  /** Empty for a spa with no phone line yet */
  phone: string;
  contactEmail: string;
  timezone: string;
  /** "Mountain", "Eastern": how the 9 a.m. send time is named */
  zone: string;
  /** Not open yet: the line shown on the first screen, the review and the confirmation */
  opening?: string;
  mindbodyUrl: string;
};

// account-name: the chosen account has no name on it, and the buyer adds it (12/16/2026)
type Step = "loading" | "gift" | "delivery" | "email" | "code" | "profiles" | "profile" | "account-name" | "payment" | "review" | "done";
type Buyer = { id: string; firstName: string; lastName: string; hasCard: boolean; cardLastFour: string | null };

const button =
  "inline-flex min-h-12 items-center justify-center rounded-full bg-[#113D33] px-7 py-3 font-semibold text-white transition hover:bg-[#0c2a23] disabled:opacity-60";
const link = "min-h-11 text-sm font-semibold underline underline-offset-4";

/** What a busy button says, with a spinner, so a slow Mindbody answer doesn't invite a second tap (12/10/2026, the Spavia site's) */
function Working({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 animate-spin motion-reduce:animate-none" fill="none">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      {label}
    </span>
  );
}
const field =
  "mt-1.5 w-full rounded-xl border border-[#113D33]/25 bg-white px-4 py-3 text-base text-[#113D33] focus:outline-none focus:ring-2 focus:ring-[#113D33]/40 aria-[invalid=true]:border-[#B4541B]";
const label = "block text-sm font-semibold";

const CARD_FIELDS = [
  ["holder", "Name on card", "cc-name", "sm:col-span-2"],
  ["number", "Card number", "cc-number", "sm:col-span-2"],
  ["month", "Expiration month (MM)", "cc-exp-month", ""],
  ["year", "Expiration year (YYYY)", "cc-exp-year", ""],
  ["cvv", "Security code", "cc-csc", ""],
  ["postalCode", "Billing ZIP code", "billing postal-code", ""],
  ["address", "Billing street address", "billing address-line1", "sm:col-span-2"],
  ["city", "City", "billing address-level2", ""],
  ["state", "State (2 letters)", "billing address-level1", ""],
] as const;

/** What a card box wants, when what's typed doesn't fit (messages only; the card is read and sent as before) */
const CARD_FORMAT: Partial<Record<(typeof CARD_FIELDS)[number][0], string>> = {
  month: "Enter the month as MM, like 04.",
  year: "Enter the year as YYYY, like 2029.",
  cvv: "Enter the 3 or 4 digit security code.",
  postalCode: "Enter a 5-digit ZIP code.",
  state: "Enter the state as 2 letters, like CO.",
};

const money = (n: number) => `$${n.toFixed(2)}`;
/** "December 17" for a YYYY-MM-DD day */
const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

export default function GiftCheckoutFlow({ site, paused = false }: { site: PublicGiftSite; paused?: boolean }) {
  const [step, setStep] = useState<Step>("loading");
  const [giftToken, setGiftToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [invalid, setInvalid] = useState<Record<string, string>>({});
  /** The server marked a box on the step it sent the guest back to: keep that message through the step change */
  const flagged = useRef(false);
  const [products, setProducts] = useState<GiftProduct[]>([]);
  const [customEntry, setCustomEntry] = useState(false);
  // The typed amount as text, so the box can be cleared and retyped on a phone (12/10/2026: a number box fought it)
  const [amountText, setAmountText] = useState("");
  const [scheduled, setScheduled] = useState(false);
  const [self, setSelf] = useState(false);
  const [email, setEmail] = useState("");
  // The typed sign-in code (digits only)
  const [code, setCode] = useState("");
  const [profiles, setProfiles] = useState<Buyer[]>([]);
  const [buyer, setBuyer] = useState<Buyer | null>(null);
  const [quote, setQuote] = useState<GiftReview | null>(null);
  const [result, setResult] = useState<GiftResult | null>(null);
  const [recovered, setRecovered] = useState(false);
  const [checkFeedback, setCheckFeedback] = useState("");
  const today = giftDate(site.timezone);
  // "call Sway Larimer at …", or "email Sway Union Market at …" where there is no phone line yet
  const help = site.phone ? `call ${site.name} at ${site.phone}` : `email ${site.name} at ${site.contactEmail}`;
  const [details, setDetails] = useState<GiftDetails>({
    productId: 0,
    amount: 200,
    designId: 0,
    recipient: "",
    recipientEmail: "",
    sender: "",
    title: "A moment just for you",
    message: "",
    deliveryDate: today,
    payment: "new",
  });
  const heading = useRef<HTMLHeadingElement>(null);
  /** The amount and design were counted for this checkout (once: coming back to edit is the same guest) */
  const picked = useRef(false);
  const product = products.find((p) => p.id === details.productId);
  const value = product ? (product.custom ? details.amount : product.value) : 0;
  // Holiday bonus (lib/holidayBonus.ts): on by date. ?bonuspreview=1 shows the offer on this screen
  // before it starts (look only: the server still decides by date whether a purchase carries one).
  const [bonusWho, setBonusWho] = useState<GiftBonusChoice>("recipient");
  // "Send it to someone else": who that is (12/16/2026, the Spavia site's)
  const [bonusName, setBonusName] = useState("");
  const [bonusEmail, setBonusEmail] = useState("");
  const [bonusPreview, setBonusPreview] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("bonuspreview")) setBonusPreview(true);
  }, []);
  const bonusLive = holidayBonusOpen(site.slug, site.timezone);
  const bonusOpen = bonusLive || bonusPreview;
  const bonusEligible = bonusOpen && !!product && qualifiesForBonus(value);
  const bonusSeen = useRef(false);
  useEffect(() => {
    // Counted once a checkout, when the offer is first on screen (variant: already at $200 or not)
    if (step !== "gift" || !bonusOpen || !product || bonusSeen.current) return;
    bonusSeen.current = true;
    trackStep("gift", "bonus-shown", bonusEligible ? "unlocked" : "offer");
  }, [step, bonusOpen, product, bonusEligible]);
  // "Did you mean ...@gmail.com?" on the two addresses typed by hand (a typo here = no code, or a gift that bounces)
  const emailCheck = useEmailSuggestion(email, "gift", "signin");
  const recipientCheck = useEmailSuggestion(self ? "" : details.recipientEmail, "gift", "recipient");
  const bonusEmailCheck = useEmailSuggestion(bonusEligible && bonusWho === "other" ? bonusEmail : "", "gift", "bonus");
  useFlowTrack("gift", step, product ? String(product.custom ? "custom" : product.id) : null, error, step === "done" && result?.state === "purchased" ? result.amount : undefined);
  // How the purchase ended: purchased, pending, unconfirmed or released. Counted again if a pending
  // purchase settles while the guest is still on the page. Tracking only.
  useEffect(() => {
    if (step === "done" && result?.state) trackStep("gift", `result-${result.state}`);
  }, [step, result?.state]);
  // Did this checkout start from the holiday pop-up's button (?from=popup)? Remembered for the tab, so
  // the purchase at the end counts too (John 12/3 on the Spavia site: "how many clicked it and
  // purchased after clicking"). Tracking only.
  const fromPopup = useRef(false);
  useEffect(() => {
    try {
      const k = "sway_gift_from_popup";
      if (new URLSearchParams(window.location.search).get("from") === "popup" && sessionStorage.getItem(k) !== site.slug) {
        sessionStorage.setItem(k, site.slug);
        trackStep("gift", "popup-checkout", site.slug);
      }
      fromPopup.current = sessionStorage.getItem(k) === site.slug;
    } catch {
      /* storage off: the checkout works, it just isn't tied to the pop-up */
    }
  }, [site.slug]);
  useEffect(() => {
    if (step !== "done" || result?.state !== "purchased" || !fromPopup.current) return;
    fromPopup.current = false;
    try {
      sessionStorage.removeItem("sway_gift_from_popup");
    } catch {
      /* fine */
    }
    trackStep("gift", "popup-purchased", site.slug);
  }, [step, result?.state, site.slug]);

  async function api<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
    let r: Response;
    try {
      r = await fetch(`/api/gift-cards/${action}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, slug: site.slug }),
        cache: "no-store",
      });
    } catch {
      throw Object.assign(new Error("Your connection dropped. Please try again."), { code: "network" });
    }
    let b: { message?: string; error?: string } & Record<string, unknown>;
    try {
      b = await r.json();
    } catch {
      throw Object.assign(new Error("The spa's system took too long to answer. Please try again in a minute."), { code: "network" });
    }
    if (!r.ok) throw Object.assign(new Error(b.message || "That didn't go through. Please try again."), { code: b.error });
    return b as T;
  }

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
      const message = e instanceof Error ? e.message : "Please try again.";
      // A code limit was shown (variant = which: code_wait 30 s, code_limit per email, code_limit_ip,
      // code_paused = the site-wide cap)
      if (code.startsWith("code_")) trackStep("gift", "code-limit", code);
      if (code === "session") {
        setBuyer(null);
        setQuote(null);
        setStep("email");
      } else if (code === "details" || code === "date") {
        // A detail refused at payment lives on the delivery screen: go back there with that box
        // marked and focused (the Spavia site's: a Boca Raton buyer, five tries at a message naming a
        // box she couldn't see)
        const name = code === "date" ? "deliveryDate" : DETAIL_FIELDS.find(([, words]) => message.includes(words))?.[0];
        if (step !== "delivery") {
          setQuote(null);
          setStep("delivery");
        }
        // A box that isn't on screen (Send it now, or sent to their own email) gets the message up top
        if (name && !(name === "deliveryDate" && !scheduled) && !(name === "recipientEmail" && self) && !(name.startsWith("bonus") && bonusWho !== "other")) {
          trackStep("gift", "server-field", name);
          flagged.current = step !== "delivery";
          setInvalid({ [name]: message });
          setTimeout(() => {
            const el = document.getElementById(`gift-${name}`);
            el?.focus({ preventScroll: true });
            el?.scrollIntoView({ block: "center" });
          }, 80);
          return;
        }
      } else if ((code === "amount" || code === "design" || code === "product") && step !== "gift") {
        setQuote(null);
        setStep("gift");
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  /**
   * Native checks with our own messages; returns false and marks the first bad field. The messages
   * say what to do, as on the Spavia site's checkout (useFormValidation): an empty box "Please enter
   * …" (or its data-missing-message), an email without a domain the example, anything else its
   * data-error-message (or the range set with setCustomValidity), else "Please check …".
   * Each stopped tap is counted with the box and why (never what was typed).
   */
  function validate(form: HTMLFormElement) {
    const bad: Record<string, string> = {};
    let why = "";
    for (const el of Array.from(form.elements)) {
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) || !el.name || el.disabled) continue;
      if (el.checkValidity()) continue;
      const name = (el.dataset.label || "this field").toLowerCase();
      const v = el.validity;
      const empty = v.valueMissing || (el.required && !el.value.trim());
      bad[el.name] = empty
        ? el.dataset.missingMessage || `Please enter ${name}.`
        : v.typeMismatch
          ? "Enter a complete email address, such as name@example.com."
          : el.dataset.errorMessage || (v.customError && el.validationMessage) || `Please check ${name}.`;
      if (!why) why = `${el.name}-${empty ? "empty" : v.typeMismatch ? "format" : "invalid"}`;
    }
    setInvalid(bad);
    const first = Object.keys(bad)[0];
    if (first) {
      trackStep("gift", "stopped", `${step}-${why}`);
      // Once the messages have rendered (aria-describedby points at them), focus the first box and
      // bring it to the middle of the screen, clear of the header and the bottom button bar
      requestAnimationFrame(() => {
        const el = form.elements.namedItem(first) as HTMLElement | null;
        el?.focus({ preventScroll: true });
        el?.scrollIntoView({ block: "center" });
      });
    }
    return !first;
  }
  /** "Please check the highlighted details below" over a form that stopped (the Spavia site's summary) */
  const invalidSummary = (
    <div role="alert" className={Object.keys(invalid).length ? "rounded-xl border-l-4 border-[#B4541B] bg-white p-4 text-sm" : undefined}>
      {Object.keys(invalid).length > 0 && "Please check the highlighted details below before continuing."}
    </div>
  );
  /** Which Personalize box a server "details" message is about (lib/giftCards/catalog.ts giftSelection) */
  const DETAIL_FIELDS = [
    // Before the recipient's: "the bonus recipient email" also reads "recipient email"
    ["bonusEmail", "bonus recipient email"],
    ["bonusName", "bonus recipient name"],
    ["recipientEmail", "recipient email"],
    ["recipient", "recipient name"],
    ["sender", "sender name"],
    ["title", "gift title"],
    ["message", "the message"],
  ] as const;
  const fieldProps = (name: string, text: string) => ({
    name,
    id: `gift-${name}`,
    "data-label": text,
    "aria-invalid": invalid[name] ? true : undefined,
    "aria-describedby": invalid[name] ? `gift-${name}-error` : undefined,
  });
  const fieldError = (name: string) =>
    invalid[name] ? (
      <p id={`gift-${name}-error`} className="mt-1 text-sm text-[#8a3b10]">
        {invalid[name]}
      </p>
    ) : null;

  async function loadCatalog() {
    const r = await api<{ products: GiftProduct[] }>("catalog");
    const start = defaultGiftAmount(r.products);
    const p = r.products.find((x) => x.id === start?.productId) || r.products[0];
    if (!p) throw Error("Gift cards can't be bought online here right now. Please use the Mindbody link below.");
    setProducts(r.products);
    setDetails((d) => ({ ...d, productId: p.id, amount: start && !start.entry ? start.amount : p.price, designId: p.designs[0].id }));
    setStep("gift");
  }

  /** A purchase on this order already (a guest coming back): show it rather than selling again */
  async function checkStatus(fromCheckout: boolean) {
    const r = await api<{ result: GiftResult | null }>("status");
    if (fromCheckout && r.result?.state === "purchased") {
      await api("new");
      return false;
    }
    if (r.result) {
      setResult(r.result);
      setRecovered(!fromCheckout);
      setStep("done");
      return true;
    }
    return false;
  }

  async function choose(p: Buyer) {
    const r = await api<{ profile: Buyer }>("choose", { clientId: p.id });
    setBuyer(r.profile);
    setDetails((d) => ({ ...d, payment: r.profile.hasCard ? "stored" : "new", sender: d.sender || r.profile.firstName }));
    // An account with no name on it gets one before paying, so the sale isn't on a blank profile
    // (the Spavia site's 59623b8). Tracked as the account-name screen.
    setStep(r.profile.firstName && r.profile.lastName ? "payment" : "account-name");
  }

  async function account() {
    if (await checkStatus(true)) return;
    const r = await api<{ email: string; profiles: Buyer[] }>("account");
    setEmail(r.email);
    setProfiles(r.profiles);
    if (r.profiles.length === 1) await choose(r.profiles[0]);
    else setStep(r.profiles.length ? "profiles" : "profile");
  }

  async function review() {
    const r = await api<{ quote: GiftReview }>("quote", {
      details: {
        ...details,
        // "Someone else" is sent only while its boxes are on screen (the amount can drop below the bonus after)
        ...(bonusWho !== "other" ? { bonus: bonusWho } : bonusEligible ? { bonus: bonusWho, bonusName, bonusEmail } : {}),
        recipientEmail: self ? email : details.recipientEmail,
        deliveryDate: scheduled ? details.deliveryDate : today,
      },
    });
    setQuote(r.quote);
    setStep("review");
  }

  async function startOver() {
    await api("new");
    setResult(null);
    setQuote(null);
    setRecovered(false);
    picked.current = false;
    setStep("gift");
  }

  // The email booking saved on this device (this location's booking first, else Larimer's) fills in
  // the email box, as a convenience only: the 6-digit code is still asked for, and no account or card
  // shows before it (John 12/16/2026; booking's sign-in is not trusted here because it never asks
  // for a code). Tracked: email-prefill-shown, then email-prefill-used kept | changed.
  const prefilled = useRef("");
  const prefilledSent = useRef(false);
  useEffect(() => {
    if (step !== "email" || prefilled.current || email) return;
    let saved = "";
    try {
      const keys = [`sway_club_booking_email_${site.slug}`, "sway_booking_email"];
      for (const k of keys) {
        const v = (localStorage.getItem(k) ?? "").trim().toLowerCase();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 254) {
          saved = v;
          break;
        }
      }
    } catch {
      /* Storage blocked: nothing to fill in */
    }
    if (!saved) return;
    prefilled.current = saved;
    setEmail(saved);
    trackStep("gift", "email-prefill-shown", site.slug);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // First load: a gift link, else the catalog (and any purchase already on this order)
  useEffect(() => {
    let active = true;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("gift") || "";
    if (/^[a-f0-9]{64}$/.test(token)) {
      setGiftToken(token);
      setStep("done");
      return;
    }
    (async () => {
      if (paused) {
        // No new purchases: only a purchase already on this order (verified guests) can be shown
        try {
          if (active && (await checkStatus(false))) return;
        } catch {
          /* Not verified: nothing to show */
        }
        if (active) setStep("loading");
        return;
      }
      try {
        await loadCatalog();
        try {
          if (active) await checkStatus(false);
        } catch {
          /* Not verified yet: nothing to show */
        }
      } catch (e) {
        if (active) {
          setError(e instanceof Error ? e.message : "Please reload the page.");
          setStep("gift");
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.slug]);

  // Focus each step's heading (screen readers and keyboards land on the new step). A new step starts
  // without the last one's box messages, unless the server just marked one there.
  useEffect(() => {
    if (flagged.current) flagged.current = false;
    else setInvalid({});
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }, [step]);

  // A purchase Mindbody didn't answer: check by itself every 30 seconds (the server settles it)
  const waiting = step === "done" && (result?.state === "unconfirmed" || result?.state === "pending");
  const [waitedLong, setWaitedLong] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = window.setInterval(async () => {
      if (++tries === 20) setWaitedLong(true);
      if (tries > 40) return window.clearInterval(timer);
      try {
        const r = await api<{ result: GiftResult | null }>("status");
        setResult((prev) => r.result ?? (prev ? { state: "released", reference: prev.reference } : prev));
      } catch {
        /* next tick */
      }
    }, 30000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);

  // GA4: a completed purchase (count-once is the server's job; this is for Google's reports)
  const pushed = useRef("");
  useEffect(() => {
    if (result?.state !== "purchased" || result.replay || recovered || pushed.current === result.reference) return;
    pushed.current = result.reference;
    // Google Ads: the sale and its amount, once (lib/giftCards/ads.ts). Not on a repeat or a gift
    // opened again later; the Mindbody sale id makes Google drop a duplicate.
    const adsSent = fireGiftAdsConversion({ value: result.amount ?? 0, transactionId: `gift-${site.slug}-${result.saleId ?? result.reference}` });
    const w = window as unknown as { dataLayer?: unknown[] };
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ event: "gift_card_purchase_complete", value: result.amount, currency: "USD", gift_location: site.slug, ads_conversion_sent: adsSent });
  }, [result, recovered, site.slug]);

  const titles: Record<Step, string> = {
    loading: paused ? `Gift cards at ${site.name}` : "Preparing your gift",
    gift: "Give the gift of wellness",
    delivery: "Make it personal",
    email: "Your email for the receipt",
    code: "Check your email",
    profiles: "Choose your account",
    profile: "A few details",
    "account-name": "Add your name",
    payment: "How would you like to pay?",
    review: "Review your gift",
    done: giftToken ? "Your Sway gift card" : result?.state === "purchased" ? (recovered ? "Your earlier gift purchase" : "Your gift card is ready") : "Checking your purchase",
  };
  const progress = ["gift", "loading"].includes(step) ? 0 : step === "delivery" ? 1 : 2;
  // The bottom bar's left-hand line: what they're buying, always in view
  const stickyHint =
    Number.isFinite(value) && value > 0 ? (
      <>
        <strong className="font-semibold text-[#113D33]">{money(value)} gift card</strong>
        {details.recipient.trim() ? ` for ${details.recipient.trim()}` : ""} · {site.name}
        {bonusEligible ? " · free holiday bonus included" : ""}
      </>
    ) : (
      "Choose an amount to continue"
    );

  const preview = product ? (
    <div className="overflow-hidden rounded-2xl border border-[#113D33]/10 bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.25)]">
      <div className="bg-[#E9E3D0] px-10 py-7">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={product.designs.find((d) => d.id === details.designId)?.image}
          alt="Your chosen design"
          width={600}
          height={600}
          className="mx-auto block aspect-square w-full max-w-[240px] rounded-lg object-cover shadow-[0_12px_24px_-12px_rgba(17,61,51,0.45)]"
        />
      </div>
      <div className="p-7">
        <p className="text-xs uppercase tracking-[0.2em] text-[#4A776D]">{site.name}</p>
        <p className="mt-3 text-2xl font-semibold tracking-tight">{details.title || "A moment just for you"}</p>
        <p className="my-4 text-5xl font-semibold tracking-tight">{Number.isFinite(value) && value > 0 ? money(value) : "Choose an amount"}</p>
        <p className="text-sm">
          To {details.recipient || "someone special"}
          <br />
          From {details.sender || "you"}
        </p>
        {details.message && <p className="mt-3 whitespace-pre-wrap break-words text-sm italic">“{details.message}”</p>}
        <p className="mt-5 border-t border-[#113D33]/10 pt-5 text-xs leading-relaxed text-[#113D33]/75">
          {giftDeliveryLabel(details.deliveryDate, scheduled, site.zone)}. Print or download it anytime from its private link.
        </p>
      </div>
    </div>
  ) : null;

  return (
    <div className="min-h-screen bg-[#F7F4E9] px-5 pb-44 pt-28 font-vance text-[#113D33] md:pt-32">
      <style>{`@media print{body *{visibility:hidden}#sway-issued-gift,#sway-issued-gift *{visibility:visible}#sway-issued-gift{position:absolute;left:0;top:0;width:100%}}`}</style>
      <div className="mx-auto max-w-6xl">
        <a href={`/locations/${site.slug}/gift-cards/`} className="text-sm font-semibold underline underline-offset-4 print:hidden">
          ← Gift cards at {site.name}
        </a>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-[#113D33]/15 pb-4 text-sm print:hidden">
          <span className="font-semibold">A gift from {site.name}</span>
          <span className="text-[#113D33]/75">Email delivery · Printable keepsake</span>
        </div>

        {step !== "done" && (
          <ol aria-label="Checkout progress" className="mt-6 flex gap-6 text-sm sm:gap-10 print:hidden">
            {["Your gift", "Recipient", "Checkout"].map((name, i) => (
              <li
                key={name}
                aria-current={progress === i ? "step" : undefined}
                className={`border-b-2 pb-3 ${progress === i ? "border-[#113D33] font-semibold" : "border-transparent text-[#113D33]/75"}`}
              >
                <span aria-hidden="true">{progress > i ? "✓ " : `0${i + 1} `}</span>
                {name}
              </li>
            ))}
          </ol>
        )}

        <h1 ref={heading} tabIndex={-1} className="mt-7 text-4xl font-semibold tracking-tight outline-none md:text-5xl" style={{ scrollMarginTop: 120 }}>
          {titles[step]}
        </h1>

        {/* A spa that isn't open yet says so before the amount, on the review and with the confirmation */}
        {site.opening && ["gift", "review", "done"].includes(step) && (
          <p role="note" className="mt-5 max-w-2xl rounded-2xl bg-[#D7E5DD] px-5 py-4 text-sm leading-relaxed">
            {site.opening}
          </p>
        )}

        {!["done", "loading"].includes(step) && product && (
          <details className="mt-5 rounded-2xl bg-white p-4 shadow-sm lg:hidden">
            <summary className="cursor-pointer text-sm font-semibold">
              Preview your gift · {Number.isFinite(value) && value > 0 ? money(value) : "choose an amount"}
            </summary>
            <div className="mt-4">{preview}</div>
          </details>
        )}

        <div className={`mt-8 ${!["done", "loading"].includes(step) ? "grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-14" : "max-w-2xl"}`}>
          <div className="min-w-0">
            {notice && (
              <p role="status" className="mb-5 rounded-xl bg-[#D7E5DD] p-4 text-sm">
                {notice}
              </p>
            )}
            {error && (
              <div role="alert" className="mb-5 rounded-xl border border-[#B4541B]/40 bg-white p-4 text-sm text-[#8a3b10]">
                {error}
              </div>
            )}
            {step === "loading" &&
              (paused ? (
                <div className="rounded-2xl bg-white p-6 shadow-sm">
                  <p className="leading-relaxed">Online gift cards are paused for a moment. You can still buy one through our Mindbody store, or {help}.</p>
                  <a href={site.mindbodyUrl} className={`${button} mt-5`}>
                    Buy a gift card on Mindbody
                  </a>
                </div>
              ) : (
                <p role="status">One moment…</p>
              ))}
            {giftToken && <IssuedGift slug={site.slug} token={giftToken} />}

            {step === "gift" && product && (
              <form
                noValidate
                className="space-y-10"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!validate(e.currentTarget)) return;
                  // Tracking only: the amount and design they went on with, once a checkout
                  if (!picked.current) {
                    picked.current = true;
                    trackStep("gift", "amount", customEntry ? `typed-${Math.min(MAX_GIFT, Math.max(25, Math.round(value / 25) * 25))}` : String(Math.round(value)));
                    trackStep("gift", "design", String(details.designId));
                    if (bonusOpen) trackStep("gift", "bonus-continue", bonusEligible ? "with" : "without");
                  }
                  setStep("delivery");
                }}
              >
                {invalidSummary}
                <fieldset>
                  <legend className="text-xl font-semibold tracking-tight">Choose an amount</legend>
                  <p className="mt-1 text-sm text-[#113D33]/75">Good for massages, facials, Aescape and recovery, at any Sway.</p>
                  <div className="mt-4 grid grid-cols-3 gap-2.5 sm:flex sm:flex-wrap">
                    {giftAmountOptions(products).map((o) => {
                      const active = o.entry ? customEntry : !customEntry && o.productId === details.productId && o.amount === details.amount;
                      const p = products.find((x) => x.id === o.productId)!;
                      return (
                        <button
                          key={o.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setCustomEntry(o.entry);
                            if (o.entry && p.custom) setAmountText(Number.isFinite(details.amount) ? String(details.amount) : "");
                            setDetails((d) => ({ ...d, productId: p.id, amount: o.entry ? (p.custom ? d.amount : p.price) : o.amount }));
                          }}
                          className={`flex min-h-14 items-center justify-center rounded-lg border px-3 text-center text-lg font-semibold leading-tight transition sm:min-w-[96px] sm:px-6 ${
                            active ? "border-[#113D33] bg-[#113D33] text-white" : "border-[#113D33]/25 bg-white hover:border-[#113D33]"
                          }`}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                  {customEntry && product.custom && (
                    <div className="mt-4 max-w-sm rounded-xl border border-[#113D33]/15 bg-white p-5">
                      <label htmlFor="gift-amount" className={label}>
                        Gift amount in dollars
                      </label>
                      <input
                        {...fieldProps("amount", "Gift amount")}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        pattern="\$?[0-9]{1,4}(\.[0-9]{1,2})?"
                        data-error-message={`Enter an amount from $1 to $${MAX_GIFT.toLocaleString("en-US")}.`}
                        required
                        value={amountText}
                        onChange={(e) => {
                          const text = e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 8);
                          setAmountText(text);
                          const n = Number(text);
                          // The pattern checks the shape; this checks the $1 to $2,000 range
                          e.target.setCustomValidity(
                            text && (!Number.isFinite(n) || n < 1 || n > MAX_GIFT) ? `Enter an amount from $1 to $${MAX_GIFT.toLocaleString("en-US")}.` : "",
                          );
                          setDetails((d) => ({ ...d, amount: text === "" || !Number.isFinite(n) || n < 1 || n > MAX_GIFT ? NaN : Math.round(n * 100) / 100 }));
                        }}
                        className={field}
                      />
                      <p className="mt-1.5 text-sm text-[#113D33]/75">Any amount from $1 to ${MAX_GIFT.toLocaleString("en-US")}.</p>
                      {fieldError("amount")}
                    </div>
                  )}
                </fieldset>
                {bonusOpen && (
                  // Festive on purpose: forest and gold, the one dark block on the page
                  <div aria-live="polite" className="relative overflow-hidden rounded-2xl bg-[#113D33] p-5 text-[#F7F4E9] shadow-[0_14px_34px_-16px_rgba(17,61,51,0.7)] sm:p-7">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_12%,rgba(226,197,143,0.32),transparent_45%),radial-gradient(circle_at_8%_100%,rgba(226,197,143,0.16),transparent_50%)]"
                    />
                    <div className="relative">
                      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#E2C58F]">
                        {bonusEligible ? (
                          <>
                            <span aria-hidden="true">✓ </span>Holiday bonus unlocked
                          </>
                        ) : (
                          `Holiday bonus · ${HOLIDAY_BONUS.saleWindowLabel}`
                        )}
                      </p>
                      {bonusEligible ? (
                        <>
                          <p className="mt-2 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
                            Your ${Number.isInteger(value) ? value : value.toFixed(2)} gift comes with a free {HOLIDAY_BONUS.treatment}
                          </p>
                          <p className="mt-3 text-sm leading-relaxed text-[#F7F4E9]/85">
                            Redeemable only at {site.name}, {HOLIDAY_BONUS.windowLabel}. You’ll choose who receives it on the next step. Your gift card works at any Sway or
                            Spavia spa.
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="mt-2 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
                            Purchase ${HOLIDAY_BONUS.minValue}+, receive a free {HOLIDAY_BONUS.treatment}
                          </p>
                          <p className="mt-3 text-sm leading-relaxed text-[#F7F4E9]/85">
                            Choose ${HOLIDAY_BONUS.minValue} or more and we’ll add a bonus treatment at {site.name}, to enjoy {HOLIDAY_BONUS.windowLabel}.
                          </p>
                          {(() => {
                            const o = giftAmountOptions(products).find((x) => !x.entry && x.amount === HOLIDAY_BONUS.minValue);
                            return o ? (
                              <button
                                type="button"
                                data-track="gift-bonus-nudge"
                                className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#E2C58F] px-6 font-semibold text-[#113D33] transition hover:bg-[#EFD9AC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E2C58F]"
                                onClick={() => {
                                  trackStep("gift", "bonus-nudge", Number.isFinite(value) ? String(Math.round(value)) : "none");
                                  setCustomEntry(false);
                                  setDetails((d) => ({ ...d, productId: o.productId, amount: o.amount }));
                                }}
                              >
                                Make it ${HOLIDAY_BONUS.minValue} →
                              </button>
                            ) : null;
                          })()}
                        </>
                      )}
                      {!bonusLive && <p className="mt-4 text-xs text-[#F7F4E9]/75">Preview only: this offer starts November 26.</p>}
                    </div>
                  </div>
                )}
                <GiftDesignPicker designs={product.designs} selected={details.designId} onChange={(designId) => setDetails((d) => ({ ...d, designId }))} />
                <GiftStickyActions hint={stickyHint}>
                  <button data-track="gift-next-gift" className={button}>
                    Next: who it’s for →
                  </button>
                </GiftStickyActions>
              </form>
            )}

            {step === "delivery" && (
              <form
                noValidate
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!validate(e.currentTarget)) return;
                  if (!self && recipientCheck.holdSubmit()) return;
                  if (bonusEligible && bonusWho === "other" && bonusEmailCheck.holdSubmit()) return;
                  if (bonusEligible) trackStep("gift", "bonus-who", bonusWho);
                  void run(async () => {
                    if (buyer) return setStep("payment");
                    try {
                      await account();
                    } catch {
                      setStep("email");
                    }
                  });
                }}
              >
                {invalidSummary}
                <label className="flex items-center gap-3 rounded-xl bg-white p-4">
                  <input type="checkbox" className="h-5 w-5 accent-[#113D33]" checked={self} onChange={(e) => setSelf(e.target.checked)} />
                  Send it to my own email so I can give it in person
                </label>
                {!self && (
                  <div>
                    <label htmlFor="gift-recipientEmail" className={label}>
                      Recipient’s email
                    </label>
                    <input
                      {...fieldProps("recipientEmail", "Recipient email")}
                      data-missing-message="Enter their email, or send it to yourself instead."
                      type="email"
                      required
                      maxLength={100}
                      autoComplete="off"
                      value={details.recipientEmail}
                      onChange={(e) => setDetails((d) => ({ ...d, recipientEmail: e.target.value }))}
                      className={field}
                    />
                    {fieldError("recipientEmail")}
                    <EmailSuggestion check={recipientCheck} onUse={(v) => setDetails((d) => ({ ...d, recipientEmail: v }))} />
                    {/* A buyer without the recipient's email stalls here (the Spavia site, Stamford 12/11) */}
                    <button
                      type="button"
                      data-track="gift-no-email"
                      className="mt-3 min-h-11 text-left text-sm text-[#113D33]/80 underline underline-offset-4"
                      onClick={() => {
                        trackStep("gift", "to-self-link");
                        setSelf(true);
                      }}
                    >
                      Don’t have their email? Send it to yourself instead.
                    </button>
                  </div>
                )}
                {(
                  [
                    ["recipient", "Recipient’s name", 50],
                    ["sender", "From (your name)", 50],
                    ["title", "Gift title", 50],
                  ] as const
                ).map(([key, text, max]) => (
                  <div key={key}>
                    <label htmlFor={`gift-${key}`} className={label}>
                      {text}
                    </label>
                    <input
                      {...fieldProps(key, text)}
                      required
                      maxLength={max}
                      value={details[key]}
                      onChange={(e) => setDetails((d) => ({ ...d, [key]: e.target.value }))}
                      className={field}
                    />
                    {fieldError(key)}
                  </div>
                ))}
                <div>
                  <label htmlFor="gift-message" className={label}>
                    Your message (optional)
                  </label>
                  <textarea
                    {...fieldProps("message", "Your message")}
                    rows={3}
                    maxLength={300}
                    value={details.message}
                    onChange={(e) => setDetails((d) => ({ ...d, message: e.target.value }))}
                    className={field}
                  />
                  <p className="mt-1 text-xs text-[#113D33]/75">{300 - details.message.length} characters left</p>
                </div>
                {bonusEligible && (
                  <fieldset className="rounded-2xl border border-[#B08D57]/70 bg-white p-5">
                    <legend className="px-1 text-lg font-semibold">Who gets the holiday bonus?</legend>
                    <p className="text-sm leading-relaxed text-[#113D33]/80">
                      Your gift includes a free {HOLIDAY_BONUS.treatment}, valid {HOLIDAY_BONUS.windowLabel}. It arrives in its own email with a bonus code.
                    </p>
                    <p className="mt-2 text-sm leading-relaxed">
                      <strong>The bonus can be used only at {site.name}.</strong> If they live somewhere else, you might keep it for yourself.
                    </p>
                    <div className="mt-4 grid gap-3">
                      {(
                        [
                          ["recipient", "Send it with the gift", `We’ll email the bonus code to ${self ? "you" : details.recipient.trim() || "your recipient"}`],
                          ["self", "Keep it for myself", "We’ll email the bonus code to you"],
                          ["other", "Send it to someone else", "Add their name and email"],
                        ] as const
                      ).map(([who, text, note]) => (
                        <label
                          key={who}
                          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${bonusWho === who ? "border-[#113D33] bg-[#D7E5DD]/60" : "border-[#113D33]/20 bg-white"}`}
                        >
                          <input
                            type="radio"
                            name="bonus-who"
                            value={who}
                            data-track={`gift-bonus-${who}`}
                            className="mt-0.5 h-5 w-5 shrink-0 accent-[#113D33]"
                            checked={bonusWho === who}
                            onChange={() => setBonusWho(who)}
                          />
                          <span>
                            <span className="block font-semibold">{text}</span>
                            <span className="mt-0.5 block text-sm text-[#113D33]/75">{note}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                    {bonusWho === "other" && (
                      <div className="mt-5 space-y-5">
                        <div>
                          <label htmlFor="gift-bonusName" className={label}>
                            Their name
                          </label>
                          <input
                            {...fieldProps("bonusName", "Their name")}
                            data-missing-message="Enter the name of the person getting the bonus."
                            required
                            maxLength={50}
                            value={bonusName}
                            onChange={(e) => setBonusName(e.target.value)}
                            className={field}
                          />
                          {fieldError("bonusName")}
                        </div>
                        <div>
                          <label htmlFor="gift-bonusEmail" className={label}>
                            Their email
                          </label>
                          <input
                            {...fieldProps("bonusEmail", "Their email")}
                            data-missing-message="Enter the email the bonus code should go to."
                            type="email"
                            required
                            maxLength={100}
                            autoComplete="off"
                            value={bonusEmail}
                            onChange={(e) => setBonusEmail(e.target.value)}
                            className={field}
                          />
                          {fieldError("bonusEmail")}
                          <EmailSuggestion check={bonusEmailCheck} onUse={setBonusEmail} />
                        </div>
                        <p className="text-sm text-[#113D33]/75">The bonus code goes out the same day as the gift, in its own email from you.</p>
                      </div>
                    )}
                  </fieldset>
                )}
                <fieldset className="border-t border-[#113D33]/10 pt-5">
                  <legend className="text-lg font-semibold">When should it arrive?</legend>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {[false, true].map((later) => (
                      <label
                        key={String(later)}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 ${scheduled === later ? "border-[#113D33] bg-[#D7E5DD]/60" : "border-[#113D33]/20 bg-white"}`}
                      >
                        <input
                          type="radio"
                          name="schedule"
                          className="h-5 w-5 accent-[#113D33]"
                          checked={scheduled === later}
                          onChange={() => {
                            setScheduled(later);
                            setDetails((d) => ({ ...d, deliveryDate: later ? (d.deliveryDate > today ? d.deliveryDate : nextDay(today)) : today }));
                          }}
                        />
                        {later ? "Pick a date" : "Send it now"}
                      </label>
                    ))}
                  </div>
                  {scheduled && (
                    <div className="mt-4 max-w-xs">
                      <label htmlFor="gift-deliveryDate" className={label}>
                        Delivery date
                      </label>
                      <input
                        {...fieldProps("deliveryDate", "Delivery date")}
                        data-error-message={`Choose a delivery date from ${dayLabel(nextDay(today))} to ${dayLabel(lastGiftDate(site.timezone))}. To send it today, choose “Send it now”.`}
                        type="date"
                        required
                        min={nextDay(today)}
                        max={lastGiftDate(site.timezone)}
                        value={details.deliveryDate}
                        onChange={(e) => setDetails((d) => ({ ...d, deliveryDate: e.target.value }))}
                        className={field}
                      />
                      <p className="mt-1.5 text-sm text-[#113D33]/75">Sent at 9 a.m. {site.zone} time, up to 29 days ahead. Your receipt comes today.</p>
                      {fieldError("deliveryDate")}
                    </div>
                  )}
                </fieldset>
                <p className="text-sm text-[#113D33]/75">{GIFT_ACTIVATION_NOTICE}</p>
                <GiftStickyActions hint={stickyHint}>
                  <button data-track="gift-next-delivery" disabled={busy} className={button}>
                    {busy ? <Working label="One moment…" /> : "Continue to checkout →"}
                  </button>
                </GiftStickyActions>
              </form>
            )}

            {step === "email" && (
              <form
                noValidate
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!validate(e.currentTarget)) return;
                  if (emailCheck.holdSubmit()) return;
                  if (prefilled.current && !prefilledSent.current) {
                    prefilledSent.current = true;
                    trackStep("gift", "email-prefill-used", email.trim().toLowerCase() === prefilled.current ? "kept" : "changed");
                  }
                  void run(async () => {
                    await api("begin", { email });
                    setCode("");
                    setStep("code");
                  });
                }}
              >
                <p className="leading-relaxed text-[#113D33]/80">
                  No password needed. We’ll send a 6-digit code to confirm it’s you, then use your {site.name} account (or set one up) for the purchase.
                </p>
                {invalidSummary}
                <div>
                  <label htmlFor="gift-email" className={label}>
                    Your email
                  </label>
                  <input
                    {...fieldProps("email", "Your email")}
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={field}
                  />
                  {fieldError("email")}
                  <EmailSuggestion check={emailCheck} onUse={setEmail} />
                </div>
                <GiftStickyActions hint={stickyHint}>
                  <button data-track="gift-next-email" disabled={busy} className={button}>
                    {busy ? <Working label="Sending your code…" /> : "Send my code"}
                  </button>
                </GiftStickyActions>
              </form>
            )}

            {step === "code" && (
              <form
                noValidate
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!validate(e.currentTarget)) return;
                  void run(async () => {
                    await api("verify", { code });
                    await account();
                  });
                }}
              >
                <p>
                  Enter the 6-digit code we sent to <strong className="break-words">{email}</strong>. It can take a minute to arrive.
                </p>
                {invalidSummary}
                <div className="max-w-xs">
                  <label htmlFor="gift-code" className={label}>
                    Verification code
                  </label>
                  <input
                    {...fieldProps("code", "Verification code")}
                    data-error-message="Enter the 6-digit code from the email."
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    required
                    value={code}
                    // Digits only, so a pasted "123 456" or "Your code is 123456" fits (no maxLength:
                    // it would cut a pasted code before the spaces come out)
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    className={`${field} text-center text-2xl tracking-[0.4em]`}
                  />
                  {fieldError("code")}
                  <p className="mt-2 text-sm text-[#113D33]/75">Not in your inbox? Check spam or promotions for “Sway verification code”.</p>
                </div>
                <GiftStickyActions hint={stickyHint}>
                  <button data-track="gift-next-code" disabled={busy} className={button}>
                    {busy ? <Working label="Checking your code…" /> : "Verify & continue"}
                  </button>
                </GiftStickyActions>
                <div className="flex flex-wrap items-center gap-5">
                  <button
                    type="button"
                    disabled={busy}
                    className={link}
                    data-track="gift-code-resend"
                    onClick={() =>
                      void run(async () => {
                        trackStep("gift", "code-resend");
                        await api("begin", { email });
                        setCode("");
                        setNotice(`A new code is on its way to ${email}. Only the newest code works.`);
                      })
                    }
                  >
                    Send a new code
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={link}
                    data-track="gift-code-new-email"
                    onClick={() => {
                      trackStep("gift", "code-new-email");
                      setNotice("");
                      setStep("email");
                    }}
                  >
                    Use a different email
                  </button>
                </div>
              </form>
            )}

            {step === "profiles" && (
              <div className="space-y-3">
                <p className="text-[#113D33]/80">You have more than one account at {site.name}. Which one should this purchase go on?</p>
                {profiles.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => choose(p))}
                    className="block w-full rounded-2xl border border-[#113D33]/20 bg-white p-5 text-left transition hover:border-[#113D33]/60 disabled:opacity-60"
                  >
                    <span className="font-semibold">{p.firstName || p.lastName ? `${p.firstName} ${p.lastName}`.trim() : "Your account (no name on it yet)"}</span>
                    <span className="mt-1 block text-sm text-[#113D33]/75">{p.hasCard ? `Saved card ending in ${p.cardLastFour}` : "No saved card"}</span>
                  </button>
                ))}
              </div>
            )}

            {step === "profile" && (
              <form
                noValidate
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!validate(e.currentTarget)) return;
                  const f = new FormData(e.currentTarget);
                  void run(async () => {
                    let r: { profile: Buyer };
                    try {
                      r = await api<{ profile: Buyer }>("profile", {
                        profile: { firstName: f.get("firstName"), lastName: f.get("lastName"), mobilePhone: f.get("mobilePhone") },
                      });
                    } catch (err) {
                      // The account was created after all (Mindbody can answer an error after writing it): pick it
                      if (err && typeof err === "object" && "code" in err && (err as { code: unknown }).code === "account_exists") {
                        await account();
                        setNotice("We found your account. You’re all set to continue.");
                        return;
                      }
                      throw err;
                    }
                    setBuyer(r.profile);
                    setDetails((d) => ({ ...d, payment: "new", sender: d.sender || r.profile.firstName }));
                    setStep("payment");
                  });
                }}
              >
                <p className="leading-relaxed text-[#113D33]/80">
                  We’ll set up your {site.name} guest account with {email} to record the purchase. No password needed.
                </p>
                {invalidSummary}
                <fieldset disabled={busy} className="grid gap-5 sm:grid-cols-2">
                  <legend className="sr-only">Your details</legend>
                  {(
                    [
                      ["firstName", "First name", "given-name", "text"],
                      ["lastName", "Last name", "family-name", "text"],
                      ["mobilePhone", "Mobile number", "tel", "tel"],
                    ] as const
                  ).map(([key, text, complete, type]) => (
                    <div key={key} className={key === "mobilePhone" ? "sm:col-span-2" : ""}>
                      <label htmlFor={`gift-${key}`} className={label}>
                        {text}
                      </label>
                      <input
                        {...fieldProps(key, text)}
                        type={type}
                        autoComplete={complete}
                        required
                        maxLength={key === "mobilePhone" ? 20 : 40}
                        minLength={key === "mobilePhone" ? 10 : 1}
                        data-error-message={key === "mobilePhone" ? "Enter a 10-digit mobile number." : undefined}
                        className={field}
                      />
                      {fieldError(key)}
                    </div>
                  ))}
                </fieldset>
                <GiftStickyActions hint={stickyHint}>
                  <button data-track="gift-next-profile" disabled={busy} className={button}>
                    {busy ? <Working label="Saving your details…" /> : "Continue to payment →"}
                  </button>
                </GiftStickyActions>
              </form>
            )}

            {step === "account-name" && buyer && (
              <form
                noValidate
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!validate(e.currentTarget)) return;
                  const f = new FormData(e.currentTarget);
                  void run(async () => {
                    const r = await api<{ profile: Buyer }>("profile", { profile: { firstName: f.get("firstName"), lastName: f.get("lastName") } });
                    trackStep("gift", "account-name-saved", "steps");
                    setBuyer(r.profile);
                    setDetails((d) => ({ ...d, sender: d.sender || r.profile.firstName }));
                    setStep("payment");
                  });
                }}
              >
                <p className="leading-relaxed text-[#113D33]/80">
                  Your {site.name} account for {email} doesn’t have your name on it yet. Add it so the purchase is recorded under your name.
                </p>
                {invalidSummary}
                <fieldset disabled={busy} className="grid gap-5 sm:grid-cols-2">
                  <legend className="sr-only">Your name</legend>
                  {(
                    [
                      ["firstName", "First name", "given-name"],
                      ["lastName", "Last name", "family-name"],
                    ] as const
                  ).map(([key, text, complete]) => (
                    <div key={key}>
                      <label htmlFor={`gift-${key}`} className={label}>
                        {text}
                      </label>
                      <input
                        {...fieldProps(key, text)}
                        autoComplete={complete}
                        required
                        maxLength={40}
                        defaultValue={key === "firstName" ? buyer.firstName : buyer.lastName}
                        className={field}
                      />
                      {fieldError(key)}
                    </div>
                  ))}
                </fieldset>
                <GiftStickyActions hint={stickyHint}>
                  <button data-track="gift-next-account-name" disabled={busy} className={button}>
                    {busy ? <Working label="Saving your name…" /> : "Continue to payment →"}
                  </button>
                </GiftStickyActions>
              </form>
            )}

            {step === "payment" && buyer && (
              <div className="space-y-5">
                <p className="text-sm text-[#113D33]/75">
                  Receipt to {email} · {buyer.firstName} {buyer.lastName}
                </p>
                <fieldset className="space-y-3">
                  <legend className="sr-only">Payment method</legend>
                  {buyer.hasCard && (
                    <label
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-5 ${details.payment === "stored" ? "border-[#113D33] bg-[#D7E5DD]/60" : "border-[#113D33]/20 bg-white"}`}
                    >
                      <input
                        type="radio"
                        name="payment"
                        className="h-5 w-5 accent-[#113D33]"
                        checked={details.payment === "stored"}
                        onChange={() => setDetails((d) => ({ ...d, payment: "stored" }))}
                      />
                      Saved card ending in {buyer.cardLastFour}
                    </label>
                  )}
                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-5 ${details.payment === "new" ? "border-[#113D33] bg-[#D7E5DD]/60" : "border-[#113D33]/20 bg-white"}`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      className="h-5 w-5 accent-[#113D33]"
                      checked={details.payment === "new"}
                      onChange={() => setDetails((d) => ({ ...d, payment: "new" }))}
                    />
                    A new credit or debit card
                  </label>
                </fieldset>
                <p className="text-sm text-[#113D33]/75">Nothing is charged until you confirm on the next screen.</p>
                <GiftStickyActions hint={stickyHint}>
                  <button type="button" data-track="gift-next-payment" disabled={busy} className={button} onClick={() => void run(review)}>
                    {busy ? <Working label="Confirming the price…" /> : "Review my gift →"}
                  </button>
                </GiftStickyActions>
                <div className="flex flex-wrap items-center gap-5">
                  <button
                    type="button"
                    disabled={busy}
                    className={link}
                    onClick={() => {
                      setBuyer(null);
                      setStep("email");
                    }}
                  >
                    Use a different email
                  </button>
                </div>
              </div>
            )}

            {step === "review" && quote && (
              <form
                noValidate
                className="space-y-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  if (!validate(form)) return;
                  const data = new FormData(form);
                  const card =
                    quote.payment === "new" ? Object.fromEntries(CARD_FIELDS.map(([key]) => [key, String(data.get(`card-${key}`) || "")])) : undefined;
                  // The card number and code leave the form as soon as they're read
                  for (const key of ["number", "cvv"]) {
                    const el = form.elements.namedItem(`card-${key}`);
                    if (el instanceof HTMLInputElement) el.value = "";
                  }
                  void run(async () => {
                    let r: { result: GiftResult };
                    try {
                      // gclid: the ad click id saved at landing, attribution only (lib/gclid.ts)
                      r = await api<{ result: GiftResult }>("commit", { quoteId: quote.id, accepted: true, card, gclid: readGclid() });
                    } catch (err) {
                      // No answer, or our server failed: the charge may still be going through. If a
                      // purchase was recorded, show its checking screen instead of inviting a second one
                      const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
                      // The review ran out before Purchase (the Spavia site, Lafayette 11/8: five taps on
                      // the same stale review). Nothing was charged: make a fresh review and ask once
                      // more, instead of refusing every tap.
                      if (code === "quote") {
                        await review();
                        throw new Error(
                          quote.payment === "new"
                            ? "Your review timed out, so we refreshed it. Nothing was charged. Check your gift, enter your card again and tap the button once more."
                            : "Your review timed out, so we refreshed it. Nothing was charged. Check your gift and tap the button once more.",
                        );
                      }
                      if (code && code !== "network" && code !== "unavailable") throw err;
                      const s = await api<{ result: GiftResult | null }>("status").catch(() => undefined);
                      if (s === undefined) r = { result: { state: "pending", reference: "your gift purchase" } };
                      else if (!s.result) throw err;
                      else r = { result: s.result };
                    }
                    setRecovered(false);
                    setResult(r.result);
                    setStep("done");
                  });
                }}
              >
                <div className="rounded-2xl bg-white p-6 shadow-sm">
                  <p className="text-lg font-semibold">{quote.title}</p>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt>Gift card value</dt>
                      <dd>{money(quote.value)}</dd>
                    </div>
                    <div className="flex justify-between gap-4 text-base font-semibold">
                      <dt>Charged today</dt>
                      <dd>{money(quote.amount)}</dd>
                    </div>
                    <div>
                      <dt className="text-[#113D33]/75">Payment</dt>
                      <dd>{quote.payment === "new" ? "New card (enter it below)" : `Saved card ending in ${quote.cardLastFour}`}</dd>
                    </div>
                    <div>
                      <dt className="text-[#113D33]/75">To</dt>
                      <dd className="break-words">
                        {quote.recipient} · {quote.recipientEmail}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#113D33]/75">From</dt>
                      <dd>{quote.sender}</dd>
                    </div>
                    <div>
                      <dt className="text-[#113D33]/75">Delivery</dt>
                      <dd>{giftDeliveryLabel(quote.deliveryDate, quote.deliveryDate !== today, site.zone)}</dd>
                    </div>
                    <div>
                      <dt className="text-[#113D33]/75">Issued by</dt>
                      <dd>{site.name}</dd>
                    </div>
                  </dl>
                  {quote.message && <p className="mt-4 whitespace-pre-line text-sm italic">“{quote.message}”</p>}
                  {quote.giftBonus && (
                    <div className="mt-5 rounded-xl border border-[#B08D57]/70 bg-[#F7F4E9] p-4 text-sm leading-relaxed">
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#75561F]">Holiday bonus included</p>
                      <p className="mt-2">
                        Free {HOLIDAY_BONUS.treatment}, redeemable only at {site.name}, {HOLIDAY_BONUS.windowLabel}. Your gift card works at any Sway or Spavia spa.
                      </p>
                      <p className="mt-2 text-[#113D33]/80">
                        Bonus code goes to {quote.giftBonus.name} · {quote.giftBonus.email}, {quote.giftBonus.scheduledAt ? `on ${giftDeliveryLabel(quote.giftBonus.date, true)}` : "right after purchase"}.
                      </p>
                    </div>
                  )}
                </div>

                {/* Said before payment, where it can't be missed (the Spavia site's review) */}
                <p className="rounded-xl border-l-4 border-[#113D33] bg-[#D7E5DD]/60 p-4 text-sm leading-relaxed">{GIFT_ACTIVATION_NOTICE}</p>

                {quote.payment === "new" && (
                  <fieldset disabled={busy} className="grid gap-4 rounded-2xl bg-white p-6 shadow-sm sm:grid-cols-2">
                    <legend className="px-1 text-lg font-semibold">Card details</legend>
                    <p className="text-sm text-[#113D33]/75 sm:col-span-2">
                      Charged once by {site.name} and not saved. American Express uses the 4-digit code on the front.
                    </p>
                    {CARD_FIELDS.map(([key, text, complete, span]) => (
                      <div key={key} className={span}>
                        <label htmlFor={`gift-card-${key}`} className={label}>
                          {text}
                        </label>
                        <input
                          {...fieldProps(`card-${key}`, text)}
                          data-error-message={CARD_FORMAT[key]}
                          type={key === "cvv" ? "password" : "text"}
                          autoComplete={complete}
                          required
                          inputMode={["number", "month", "year", "cvv", "postalCode"].includes(key) ? "numeric" : undefined}
                          maxLength={key === "cvv" || key === "year" ? 4 : key === "month" || key === "state" ? 2 : key === "number" ? 23 : key === "postalCode" ? 10 : 100}
                          pattern={
                            key === "cvv" ? "[0-9]{3,4}" : key === "month" ? "0?[1-9]|1[0-2]" : key === "year" ? "[0-9]{4}" : key === "state" ? "[A-Za-z]{2}" : key === "postalCode" ? "[0-9]{5}(-[0-9]{4})?" : undefined
                          }
                          className={field}
                        />
                        {fieldError(`card-${key}`)}
                      </div>
                    ))}
                  </fieldset>
                )}

                <details className="rounded-2xl bg-white p-5 shadow-sm">
                  <summary className="cursor-pointer font-semibold">{quote.giftBonus ? "Gift card and holiday bonus terms" : "Gift card terms"}</summary>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed">
                    {GIFT_ACTIVATION_NOTICE}
                    {"\n\n"}
                    {GIFT_CARD_TERMS}
                    {quote.product.terms ? `\n\n${quote.product.terms}` : ""}
                    {quote.giftBonus ? `\n\nHoliday bonus: ${bonusTerms(site.name)}` : ""}
                  </p>
                </details>

                {invalidSummary}
                <div>
                  <label className="flex items-start gap-3 text-sm leading-relaxed">
                    <input {...fieldProps("accepted", "the terms checkbox")} type="checkbox" required className="mt-0.5 h-5 w-5 shrink-0 accent-[#113D33]" />
                    I agree to the gift card terms and authorize a {money(quote.amount)} charge to my card, and the gift email to {quote.recipientEmail}.
                  </label>
                  {fieldError("accepted")}
                </div>

                <GiftStickyActions hint={`${money(quote.amount)} charged today by ${site.name}`}>
                  <button data-track="gift-purchase" disabled={busy} className={button}>
                    {busy ? <Working label="Purchasing…" /> : `${quote.deliveryDate !== today ? "Schedule my gift" : "Send my gift"} · ${money(quote.amount)}`}
                  </button>
                </GiftStickyActions>
                <div className="flex flex-wrap items-center gap-5">
                  <button
                    type="button"
                    disabled={busy}
                    className={link}
                    data-track="gift-review-edit"
                    onClick={() => {
                      setQuote(null);
                      setStep("gift");
                    }}
                  >
                    Edit gift
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={link}
                    data-track="gift-review-payment"
                    onClick={() => {
                      setQuote(null);
                      setStep("payment");
                    }}
                  >
                    Change payment
                  </button>
                </div>
                {/* Purchase tapped and the page lost its answer (a dropped connection, a reload): look
                    for that purchase instead of buying again (the Spavia site's review) */}
                <button
                  type="button"
                  disabled={busy}
                  className={`${link} block`}
                  data-track="gift-check-submitted"
                  onClick={() =>
                    void run(async () => {
                      trackStep("gift", "check-submitted");
                      const s = await api<{ result: GiftResult | null }>("status");
                      if (!s.result) throw Error("No purchase has been submitted on this checkout yet.");
                      // This checkout's own purchase, so it shows (and counts) as the one just made
                      setRecovered(false);
                      setResult(s.result);
                      setStep("done");
                    })
                  }
                >
                  Already tapped purchase? Check for it
                </button>
              </form>
            )}

            {step === "done" && result && (
              <section className="rounded-2xl bg-white p-6 shadow-sm">
                {recovered && result.state === "purchased" && (
                  <div className="mb-6 rounded-xl bg-[#D7E5DD]/60 p-5" role="status">
                    <p className="font-semibold">This is a gift you already bought.</p>
                    <p className="mt-1 text-sm leading-relaxed">Opening it didn’t charge you again. Want to send another one?</p>
                    <button type="button" disabled={busy} className={`${button} mt-4`} onClick={() => void run(startOver)}>
                      Send another gift
                    </button>
                  </div>
                )}
                <div role="status" aria-live="polite" aria-atomic="true">
                  <h2 className="text-2xl font-semibold tracking-tight">
                    {result.state === "purchased"
                      ? `${money(result.value ?? result.amount ?? 0)} gift card purchased`
                      : result.state === "released"
                        ? "Nothing was charged"
                        : "We’re checking your purchase"}
                  </h2>
                  <p className="mt-3 leading-relaxed">
                    {result.state === "purchased"
                      ? "Thank you! Your gift is ready. You can download or print it below anytime."
                      : result.state === "released"
                        ? "The spa’s system didn’t answer in time, so this purchase didn’t go through and your card wasn’t charged. You can buy your gift again now."
                        : "The spa’s system didn’t answer in time, so we’re checking whether your purchase went through. Please don’t buy again yet. This page checks by itself, usually within a few minutes."}
                  </p>
                </div>
                {result.state === "released" && (
                  <button type="button" disabled={busy} className={`${button} mt-5`} onClick={() => void run(startOver)}>
                    Buy your gift again
                  </button>
                )}
                {result.delivery && <p className="mt-4">{result.delivery}</p>}
                {result.bonus && <p className="mt-2">{result.bonus}</p>}
                {result.buyerReceipt && <p className="mt-2 text-sm">{result.buyerReceipt}</p>}
                {result.saleId && <p className="mt-2 text-sm">Order number: {result.saleId}</p>}
                {result.state === "purchased" && !recovered && (
                  <p className="mt-2 text-sm">
                    {result.balance !== undefined && result.balance === result.value
                      ? `${money(result.balance)} gift card balance confirmed.`
                      : "The gift card can be used once the 24-hour activation hold ends."}
                  </p>
                )}
                {waiting && waitedLong && (
                  <p className="mt-4 text-sm" role="status">
                    Still checking after 10 minutes. Please don’t buy again. Email{" "}
                    <a
                      data-track="gift-support-email"
                      className="underline underline-offset-4"
                      href={`mailto:${WEBSITE_SUPPORT}?subject=${encodeURIComponent(`Gift card check ${result.reference}`)}`}
                    >
                      {WEBSITE_SUPPORT}
                    </a>{" "}
                    with reference {result.reference} and we’ll sort it out.
                  </p>
                )}
                {(result.state === "unconfirmed" || result.state === "pending" || result.deliveryCheckNeeded) && (
                  <button
                    type="button"
                    disabled={busy}
                    className={`${button} mt-5`}
                    onClick={() =>
                      void run(async () => {
                        const before = `${result.state}:${result.deliveryCheckNeeded ? 1 : 0}`;
                        const r = await api<{ result: GiftResult | null }>("status");
                        const next = r.result ?? (result.state !== "purchased" ? { state: "released" as const, reference: result.reference } : result);
                        setResult(next);
                        setCheckFeedback(
                          `${next.state}:${next.deliveryCheckNeeded ? 1 : 0}` === before
                            ? "Checked just now. Nothing has changed yet."
                            : next.state === "purchased" && result.state !== "purchased"
                              ? "Your gift is purchased."
                              : "Updated.",
                        );
                      })
                    }
                  >
                    {busy ? <Working label="Checking…" /> : result.state === "purchased" ? "Check email delivery" : "Check purchase status"}
                  </button>
                )}
                {checkFeedback && (
                  <p className="mt-2 text-sm" role="status">
                    {checkFeedback}
                  </p>
                )}
                <p className="mt-5 break-all text-xs text-[#113D33]/75">Reference: {result.reference}</p>
                {result.giftToken && <IssuedGift slug={site.slug} token={result.giftToken} />}
                {result.state === "purchased" && !recovered && (
                  <button type="button" disabled={busy} className={`${link} mt-6 block`} onClick={() => void run(startOver)}>
                    Send another gift
                  </button>
                )}
              </section>
            )}
          </div>

          {!["done", "loading"].includes(step) && product && (
            <aside className="hidden self-start lg:sticky lg:top-28 lg:block" aria-label="Your gift preview">
              {preview}
            </aside>
          )}
        </div>

        {!["gift", "done", "loading"].includes(step) && (
          <button
            type="button"
            disabled={busy}
            className={`${link} mt-6 print:hidden`}
            onClick={() => {
              setError("");
              setQuote(null);
              setStep("gift");
            }}
          >
            ← Edit your gift
          </button>
        )}
        <p role="status" aria-live="polite" className="sr-only">
          {busy ? "One moment…" : ""}
        </p>
        <p className="mt-10 text-sm text-[#113D33]/80 print:hidden">
          <a className="underline underline-offset-4" href={site.mindbodyUrl} target="_blank" rel="noopener noreferrer">
            Prefer to buy through Mindbody?<span className="sr-only"> (opens in new tab)</span>
          </a>
          <br />
          {site.phone ? (
            <>
              Questions? Call {site.name} at{" "}
              <a className="underline underline-offset-4" href={`tel:${site.phone.replace(/\D/g, "")}`}>
                {site.phone}
              </a>{" "}
              or email{" "}
            </>
          ) : (
            <>Questions? Email {site.name} at </>
          )}
          <a className="underline underline-offset-4" href={`mailto:${site.contactEmail}`}>
            {site.contactEmail}
          </a>
          .
        </p>
      </div>
    </div>
  );
}
