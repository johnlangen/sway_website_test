"use client";
/**
 * The gift card checkout on one page (12/10/2026; the Spavia site's GiftExpressCheckout, approved
 * there by John: "amazing"), in Sway's style. Three numbered parts that open one at a time:
 *   1 Your gift (amount, design, holiday bonus) → 2 Who is it for? → 3 Payment (buyer + card).
 * A finished part folds to one summary line with Edit. The button reads Continue, then Continue to
 * payment, then Purchase · $X: no Purchase button until Payment is open. On a computer the gift, the
 * total and the button stay in view beside the form; on a phone the button rides in the bottom bar.
 *
 * No email code: Purchase runs the server's "guest" action (finds or makes the buyer's profile at
 * this location, new card only), then the quote (Mindbody's no-charge test sale), stops uncharged if
 * the server's price differs from the page's, then the purchase. All from one tap.
 *
 * Card details are never in React state, never logged or stored: GiftCardFields keeps them in the
 * form, read once at Purchase and cleared after.
 *
 * GiftCheckoutChoice renders the step-by-step GiftCheckoutFlow instead for ?v=1, #gift= links, a
 * paused checkout, and any hour the no-code checkout is closed (catalog express:false or guest
 * express_off → onFallback).
 *
 * Tracking (flow "gift", step names of their own so the step-by-step funnel isn't inflated; see
 * lib/ops/labels.ts): one-open, one-gift-done, one-recipient-done, one-payment-open,
 * one-purchase-tap, one-stopped (variant = the box), one-guest-ok / one-guest-fail, one-edit,
 * one-error, one-fallback, one-result-<state>.
 */
import { useEffect, useRef, useState } from "react";
import { trackStep } from "@/lib/ops/client";
import { giftAmountOptions, defaultGiftAmount } from "@/lib/giftCards/amounts";
import { GIFT_ACTIVATION_NOTICE, GIFT_CARD_TERMS, MAX_GIFT } from "@/lib/giftCards/terms";
import { giftDate, giftDeliveryLabel, lastGiftDate, nextDay } from "@/lib/giftCards/schedule";
import GiftDateCalendar from "./GiftDateCalendar";
import type { GiftBonusChoice, GiftDetails, GiftProduct } from "@/lib/giftCards/catalog";
import type { GiftResult, GiftReview } from "@/lib/giftCards/checkout";
import { HOLIDAY_BONUS, bonusTerms, holidayBonusOpen, qualifiesForBonus } from "@/lib/holidayBonus";
import { fireGiftAdsConversion } from "@/lib/giftCards/ads";
import { readGclid } from "@/lib/gclid";
import EmailSuggestion, { useEmailSuggestion } from "@/app/components/EmailSuggestion";
import GiftDesignPicker from "./GiftDesignPicker";
import GiftStickyActions from "./GiftStickyActions";
import IssuedGift from "./IssuedGift";
import { WEBSITE_SUPPORT } from "@/lib/giftCards/support";
import GiftCardFields, { checkGiftCardFields, clearGiftCard, readGiftCard } from "./GiftCardFields";
import useGiftValidation from "./useGiftValidation";
import type { PublicGiftSite } from "./GiftCheckoutFlow";

const FORM = "sway-gift-one-page";
const button =
  "inline-flex min-h-12 items-center justify-center rounded-full bg-[#113D33] px-7 py-3 text-base font-semibold text-white transition hover:bg-[#0c2a23] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A776D] disabled:opacity-60";
const link = "min-h-11 text-sm font-semibold underline underline-offset-4";
const field =
  "mt-1.5 min-h-12 w-full rounded-xl border border-[#113D33]/25 bg-white px-4 py-3 text-base font-normal text-[#113D33] placeholder:text-[#113D33]/40 focus:outline-none focus:ring-2 focus:ring-[#113D33]/40 aria-[invalid=true]:border-[#B4541B]";
const label = "block text-sm font-semibold";
const money = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
const money2 = (n: number) => `$${n.toFixed(2)}`;

type Busy = false | "guest" | "quote" | "purchase" | "check";
type Part = 1 | 2 | 3;
const PART_NAMES: Record<Part, string> = { 1: "gift", 2: "recipient", 3: "payment" };

/** The server's "details" messages (lib/giftCards/catalog.ts giftSelection) → the box they're about */
const DETAIL_FIELDS = [
  // Before the recipient's: "the bonus recipient email" also reads "recipient email"
  ["bonus recipient email", "bonusEmail"],
  ["bonus recipient name", "bonusName"],
  ["recipient email", "recipientEmail"],
  ["recipient name", "recipient"],
  ["sender name", "sender"],
  ["gift title", "title"],
  ["the message", "message"],
  ["delivery date", "deliveryDate"],
  ["first name", "firstName"],
] as const;

const codeOf = (e: unknown) => (e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "");

/** An on/off switch with its label (role=switch, aria-checked: never color only) */
function Switch({ on, onChange, track, children }: { on: boolean; onChange: (on: boolean) => void; track: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-track={track}
      onClick={() => onChange(!on)}
      className="flex min-h-12 w-full items-center justify-between gap-4 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A776D]"
    >
      <span className="min-w-0 font-semibold">{children}</span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-[#113D33]" : "bg-[#113D33]/25"}`}>
        <span
          className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-[left] motion-reduce:transition-none ${on ? "left-[1.375rem]" : "left-0.5"}`}
        />
      </span>
    </button>
  );
}

export default function GiftOnePageCheckout({ site, onFallback }: { site: PublicGiftSite; onFallback: () => void }) {
  const [phase, setPhase] = useState<"loading" | "form" | "done" | "failed">("loading");
  const [part, setPart] = useState<Part>(1);
  const [busy, setBusy] = useState<Busy>(false);
  const [error, setError] = useState("");
  const [products, setProducts] = useState<GiftProduct[]>([]);
  const [customEntry, setCustomEntry] = useState(false);
  const [amountText, setAmountText] = useState<string | null>(null);
  const today = giftDate(site.timezone);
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
  const [toThem, setToThem] = useState(true);
  const [scheduled, setScheduled] = useState(false);
  // "Another day" was tapped: the calendar is open even while a quick day is the one chosen
  const [otherDay, setOtherDay] = useState(false);
  // A later delivery date: tomorrow through the last day a gift can be scheduled
  const firstLaterDate = nextDay(today);
  const lastLaterDate = lastGiftDate(site.timezone);
  // The days most buyers schedule for, as one tap each (the Spavia site, 12/13/2026: 246 of its
  // scheduled gifts since 11/20 were for December 24 or 25). Only the ones that can still be chosen.
  const quickDays = [
    { date: `${firstLaterDate.slice(0, 4)}-12-24`, name: "Christmas Eve", short: "Dec 24", key: "dec-24" },
    { date: `${firstLaterDate.slice(0, 4)}-12-25`, name: "Christmas Day", short: "Dec 25", key: "dec-25" },
  ].filter((day) => day.date >= firstLaterDate && day.date <= lastLaterDate);
  const calendarOpen = !quickDays.length || otherDay || !quickDays.some((day) => day.date === details.deliveryDate);
  const [titleOpen, setTitleOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  // The buyer (not card data). The card stays in the form: GiftCardFields.
  const [email, setEmail] = useState("");
  const [buyer, setBuyer] = useState({ firstName: "", lastName: "", mobilePhone: "" });
  const [result, setResult] = useState<GiftResult | null>(null);
  const [recovered, setRecovered] = useState(false);
  const [checkFeedback, setCheckFeedback] = useState("");
  const validation = useGiftValidation();
  const heading = useRef<HTMLHeadingElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  /** The server session made for these buyer details: made again only if they change */
  const sessionFor = useRef("");
  /** Back from an Edit: the part to return to */
  const editedFrom = useRef(0);
  /** Funnel steps counted once a checkout */
  const counted = useRef(new Set<string>());
  const once = (step: string, variant?: string, value?: number) => {
    if (counted.current.has(step)) return;
    counted.current.add(step);
    trackStep("gift", step, variant, typeof value === "number" ? { value } : undefined);
  };

  const product = products.find((p) => p.id === details.productId);
  const total = product ? (product.custom ? details.amount : product.price) : 0;
  const value = product ? (product.custom ? details.amount : product.value) : 0;
  const hasAmount = Number.isFinite(total) && total > 0;
  const design = product?.designs.find((d) => d.id === details.designId);

  // Holiday bonus (lib/holidayBonus.ts): on by date; ?bonuspreview=1 shows it early (look only: the
  // server decides at the quote whether a purchase carries one)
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
  const bonusOption = giftAmountOptions(products).find((x) => !x.entry && x.amount === HOLIDAY_BONUS.minValue);
  useEffect(() => {
    // Seen when the offer is first on screen (shared detail step with the step-by-step checkout)
    if (phase !== "form" || part !== 1 || !bonusOpen || !product || counted.current.has("bonus-shown")) return;
    counted.current.add("bonus-shown");
    trackStep("gift", "bonus-shown", bonusEligible ? "unlocked" : "offer");
  }, [phase, part, bonusOpen, product, bonusEligible]);

  // "Did you mean ...@gmail.com?" on the two typed addresses
  const emailCheck = useEmailSuggestion(email, "gift", "one-buyer");
  const recipientCheck = useEmailSuggestion(toThem ? details.recipientEmail : "", "gift", "one-recipient");
  const bonusEmailCheck = useEmailSuggestion(bonusEligible && bonusWho === "other" ? bonusEmail : "", "gift", "one-bonus");

  // Each error shown to the buyer, with the part it was shown on
  const lastError = useRef("");
  useEffect(() => {
    if (!error || error === lastError.current) return;
    lastError.current = error;
    trackStep("gift", "one-error", PART_NAMES[part], { error });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  // Started from the holiday pop-up's button (?from=popup): the same counts as the step-by-step checkout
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

  /** Open the part that holds this box */
  function openPartOf(name: string) {
    const n = Number(document.querySelector(`#${FORM} [name="${name}"]`)?.closest("[data-part]")?.getAttribute("data-part"));
    if (n === 1 || n === 2 || n === 3) setPart(n);
  }

  async function run(work: () => Promise<void>, first: Busy = "check") {
    if (busy) return;
    setBusy(first);
    setError("");
    try {
      await work();
    } catch (e) {
      const code = codeOf(e);
      const message = e instanceof Error ? e.message : "Please try again.";
      if (code === "express_off") {
        // The no-code checkout closed this hour (declined-card guard): the checkout with the email code
        trackStep("gift", "one-fallback", "guest");
        onFallback();
        return;
      }
      if (code === "session") sessionFor.current = "";
      // A detail the server refuses: mark that box and take the buyer to it
      const name =
        code === "date"
          ? "deliveryDate"
          : code === "details"
            ? DETAIL_FIELDS.find(([words]) => message.includes(words))?.[1]
            : code === "email"
              ? "email"
              : code === "amount" && customEntry
                ? "amount"
                : undefined;
      if (name && document.querySelector(`#${FORM} [name="${name}"]`)) {
        if (name === "title") setTitleOpen(true);
        if (name === "deliveryDate") setScheduled(true);
        openPartOf(name);
        validation.flag(name, message);
        trackStep("gift", "one-error", name, { error: message });
        return;
      }
      if (code === "amount" || code === "design" || code === "product") setPart(1);
      setError(message);
      setTimeout(() => errorBox.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
    } finally {
      setBusy(false);
    }
  }

  async function loadCatalog() {
    type Catalog = { products: GiftProduct[]; express?: boolean };
    // A phone that drops the first request ("Load failed", the Spavia site 12/10) gets a second try
    const r = await api<Catalog>("catalog").catch(async (e) => {
      if (codeOf(e) !== "network") throw e;
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return api<Catalog>("catalog");
    });
    if (r.express === false) {
      trackStep("gift", "one-fallback", "catalog");
      onFallback();
      return false;
    }
    const start = defaultGiftAmount(r.products);
    const p = r.products.find((x) => x.id === start?.productId) || r.products[0];
    if (!p) throw Error("Gift cards can't be bought online here right now. Please use the Mindbody link below.");
    setProducts(r.products);
    setDetails((d) => ({ ...d, productId: p.id, amount: start && !start.entry ? start.amount : p.price, designId: p.designs[0].id }));
    setPhase("form");
    return true;
  }

  // First load: the catalog, then any purchase already on this order (a buyer coming back)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!(await loadCatalog()) || !active) return;
        try {
          const s = await api<{ result: GiftResult | null }>("status");
          if (active && s.result) {
            setResult(s.result);
            setRecovered(true);
            setPhase("done");
          }
        } catch {
          /* No session yet: nothing to show */
        }
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : "Please reload the page.");
        setPhase("failed");
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.slug]);

  useEffect(() => {
    if (phase === "form") once("one-open");
  }, [phase]);

  // A newly opened part comes to the top, and a screen reader lands on its heading
  const partShown = useRef(false);
  useEffect(() => {
    if (phase !== "form") return;
    if (part === 3) once("one-payment-open");
    if (!partShown.current) {
      partShown.current = true;
      return;
    }
    const section = document.getElementById(`gift-part-${part}`);
    section?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    section?.querySelector("h2")?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part]);

  // Purchase: the buyer's session (once), the quote, the price check, then the charge
  async function purchase(form: HTMLFormElement) {
    const who = [email.trim().toLowerCase(), buyer.firstName.trim(), buyer.lastName.trim(), buyer.mobilePhone.trim()].join("|");
    const review = async () => {
      if (sessionFor.current !== who) {
        setBusy("guest");
        try {
          const g = await api<{ active: boolean; existing: boolean; named?: boolean }>("guest", { email: email.trim(), profile: buyer });
          trackStep("gift", "one-guest-ok", g.existing ? "existing" : "new");
          // Their existing profile had no name on it, and now has the one typed here
          if (g.named) trackStep("gift", "account-name-saved", "one");
        } catch (e) {
          trackStep("gift", "one-guest-fail", codeOf(e) || "error");
          throw e;
        }
        sessionFor.current = who;
      }
      setBusy("quote");
      return api<{ quote: GiftReview }>("quote", {
        details: {
          ...details,
          payment: "new",
          // "Someone else" is sent only while its boxes are on screen (the amount can drop below the bonus after)
          ...(bonusWho !== "other" ? { bonus: bonusWho } : bonusEligible ? { bonus: bonusWho, bonusName, bonusEmail } : {}),
          recipientEmail: toThem ? details.recipientEmail : email.trim(),
          deliveryDate: scheduled ? details.deliveryDate : today,
        },
      });
    };
    let q: { quote: GiftReview };
    try {
      q = await review();
    } catch (e) {
      // The hour ran out between two taps: start the session again, once
      if (codeOf(e) !== "session") throw e;
      sessionFor.current = "";
      q = await review();
    }
    // The buyer agreed to the total on this page. Anything else from the server stops here, uncharged.
    if (Math.abs(q.quote.amount - total) > 0.001 || Math.abs(q.quote.value - value) > 0.001)
      throw new Error(`The price of this gift is now ${money2(q.quote.amount)} for a ${money2(q.quote.value)} gift card. Nothing was charged. Please reload the page and try again.`);
    if (bonusLive && bonusEligible && !q.quote.giftBonus)
      throw new Error("The holiday bonus is no longer available for this gift. Nothing was charged. Please reload the page to continue.");
    setBusy("purchase");
    const card = readGiftCard(form);
    let r: { result: GiftResult };
    try {
      // gclid: the ad click id saved at landing, attribution only (lib/gclid.ts). look: which checkout.
      r = await api<{ result: GiftResult }>("commit", { quoteId: q.quote.id, accepted: true, card, gclid: readGclid(), look: "one" });
    } catch (err) {
      const code = codeOf(err);
      // No answer, or our server failed: the charge may still be going through. If a purchase was
      // recorded, show its checking screen instead of inviting a second one.
      if (code && code !== "network" && code !== "unavailable") throw err;
      const s = await api<{ result: GiftResult | null }>("status").catch(() => undefined);
      if (s === undefined) r = { result: { state: "pending", reference: "your gift purchase" } };
      else if (!s.result) throw err;
      else r = { result: s.result };
    }
    clearGiftCard(form);
    setRecovered(false);
    setResult(r.result);
    setPhase("done");
  }

  async function startOver() {
    await api("new");
    setResult(null);
    setRecovered(false);
    setCheckFeedback("");
    counted.current = new Set(["one-open"]);
    partShown.current = false;
    setPart(1);
    setPhase("form");
  }

  // The done screen: heading in focus, top of the page
  useEffect(() => {
    if (phase !== "done") return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [phase]);

  // How it ended (counted again if a pending purchase settles while they're on the page)
  useEffect(() => {
    if (phase === "done" && result?.state && !recovered)
      trackStep("gift", `one-result-${result.state}`, site.slug, result.state === "purchased" && typeof result.amount === "number" ? { value: result.amount } : undefined);
  }, [phase, result?.state, result?.amount, recovered, site.slug]);
  useEffect(() => {
    if (phase !== "done" || result?.state !== "purchased" || !fromPopup.current) return;
    fromPopup.current = false;
    try {
      sessionStorage.removeItem("sway_gift_from_popup");
    } catch {
      /* fine */
    }
    trackStep("gift", "popup-purchased", site.slug);
  }, [phase, result?.state, site.slug]);

  // GA4 + Google Ads: a completed purchase, once (the same events as the step-by-step checkout)
  const pushed = useRef("");
  useEffect(() => {
    if (result?.state !== "purchased" || result.replay || recovered || pushed.current === result.reference) return;
    pushed.current = result.reference;
    const adsSent = fireGiftAdsConversion({ value: result.amount ?? 0, transactionId: `gift-${site.slug}-${result.saleId ?? result.reference}` });
    const w = window as unknown as { dataLayer?: unknown[] };
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({
      event: "gift_card_purchase_complete",
      value: result.amount,
      currency: "USD",
      gift_location: site.slug,
      ads_conversion_sent: adsSent,
      checkout_look: "one",
    });
  }, [result, recovered, site.slug]);

  // A purchase Mindbody didn't answer: check by itself every 30 seconds (the server settles it)
  const waiting = phase === "done" && (result?.state === "unconfirmed" || result?.state === "pending");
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

  // ---------------------------------------------------------------- the form's one button
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    setError("");
    const stopped = (name: string) => {
      trackStep("gift", "one-stopped", name);
      openPartOf(name);
    };
    if (part < 3) {
      // Each Continue checks only its own part, one message at a time
      const within = form.querySelector<HTMLElement>(`[data-part="${part}"]`) ?? undefined;
      if (!validation.validate(form, { firstOnly: true, within, onInvalid: stopped })) return;
      if (part === 2 && toThem && recipientCheck.holdSubmit()) return;
      if (part === 2 && bonusEligible && bonusWho === "other" && bonusEmailCheck.holdSubmit()) return;
      if (part === 1 && !counted.current.has("one-gift-done")) {
        // What they went on with (shared detail steps with the step-by-step checkout)
        trackStep("gift", "amount", customEntry ? `typed-${Math.min(MAX_GIFT, Math.max(25, Math.round(value / 25) * 25))}` : String(Math.round(value)));
        trackStep("gift", "design", String(details.designId));
        if (bonusOpen) trackStep("gift", "bonus-continue", bonusEligible ? "with" : "without");
      }
      if (part === 2 && bonusEligible && !counted.current.has("one-recipient-done")) trackStep("gift", "bonus-who", bonusWho);
      once(part === 1 ? "one-gift-done" : "one-recipient-done");
      const next = Math.min(3, Math.max(part + 1, editedFrom.current)) as Part;
      editedFrom.current = 0;
      validation.clear();
      setPart(next);
      return;
    }
    once("one-purchase-tap");
    checkGiftCardFields(form);
    if (!validation.validate(form, { firstOnly: true, onInvalid: stopped })) return;
    if (emailCheck.holdSubmit()) return;
    void run(() => purchase(form), "guest");
  }

  const working = (text: string) => (
    <>
      <span aria-hidden="true" className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none" />
      {text}
    </>
  );
  const busyText = busy === "guest" ? "Checking your details…" : busy === "quote" ? "Confirming the price…" : busy === "purchase" ? "Purchasing…" : "One moment…";
  const actionButton = (extraClass = "") => (
    <button form={FORM} data-track={part === 3 ? "gift-one-purchase" : `gift-one-continue-${part}`} disabled={!!busy} className={`${button} ${extraClass}`}>
      {part === 1 ? "Continue" : part === 2 ? "Continue to payment" : busy ? working(busyText) : `Purchase · ${hasAmount ? money(total) : ""}`}
    </button>
  );

  const partHead = (n: Part, title: string, summary: React.ReactNode) => (
    <>
      <div className="flex items-center gap-4">
        <h2 tabIndex={-1} className={`flex min-w-0 flex-1 items-baseline gap-3 text-2xl font-semibold tracking-tight outline-none ${n > part ? "text-[#113D33]/45" : ""}`}>
          <span
            aria-hidden="true"
            className={`flex h-7 w-7 shrink-0 translate-y-[-2px] items-center justify-center rounded-full text-sm tabular-nums ${n <= part ? "bg-[#113D33] text-white" : "bg-[#113D33]/10 text-[#113D33]/60"}`}
          >
            {n < part ? "✓" : n}
          </span>
          {title}
        </h2>
        {n < part && (
          <button
            type="button"
            data-track={`gift-one-edit-${n}`}
            aria-expanded={false}
            aria-controls={`gift-part-body-${n}`}
            disabled={!!busy}
            className={`${link} shrink-0`}
            onClick={() => {
              editedFrom.current = Math.max(editedFrom.current, part);
              trackStep("gift", "one-edit", PART_NAMES[n]);
              validation.clear();
              setPart(n);
            }}
          >
            Edit<span className="sr-only"> {title}</span>
          </button>
        )}
      </div>
      {n < part && <p className="mt-1 break-words pl-10 text-sm text-[#113D33]/75">{summary}</p>}
    </>
  );

  const lines = product && (
    <dl className="space-y-2.5 text-sm">
      <div className="flex justify-between gap-4">
        <dt>Gift card value</dt>
        <dd>{Number.isFinite(value) && value > 0 ? money2(value) : "Choose an amount"}</dd>
      </div>
      {bonusEligible && (
        <div className="flex justify-between gap-4">
          <dt>Holiday bonus: free {HOLIDAY_BONUS.treatment}</dt>
          <dd className="shrink-0">Included</dd>
        </div>
      )}
      <div className="flex justify-between gap-4 border-t border-[#113D33]/10 pt-3 text-base font-semibold">
        <dt>Total</dt>
        <dd>{hasAmount ? money2(total) : "-"}</dd>
      </div>
    </dl>
  );
  const finePrint = (
    <p className="text-sm leading-relaxed text-[#113D33]/80">
      {giftDeliveryLabel(details.deliveryDate, scheduled, site.zone)}
      {scheduled ? ". Ready to use 24 hours after purchase" : ""}. No fees.
    </p>
  );
  const stickyHint = hasAmount ? (
    <>
      <strong className="font-semibold text-[#113D33]">{money(value)} gift card</strong>
      {details.recipient.trim() ? ` for ${details.recipient.trim()}` : ""}
      {bonusEligible ? " · holiday bonus included" : ""}
    </>
  ) : (
    "Choose an amount to continue"
  );
  const partBox = "scroll-mt-[calc(56px+env(safe-area-inset-top)+1rem)] border-t border-[#113D33]/15 py-6";
  const h3 = "text-sm font-semibold uppercase tracking-[0.14em] text-[#4A776D]";

  return (
    <div
      className="min-h-screen bg-[#F7F4E9] px-5 pb-48 pt-[calc(56px+env(safe-area-inset-top)+1.75rem)] text-[#113D33] sm:pt-[calc(56px+env(safe-area-inset-top)+3rem)] lg:pb-24"
      data-ops-private
    >
      <style>{`@media print{body *{visibility:hidden}#sway-issued-gift,#sway-issued-gift *{visibility:visible}#sway-issued-gift{position:absolute;left:0;top:0;width:100%}}`}</style>
      <div className="mx-auto max-w-6xl">
        {phase === "loading" && (
          <p role="status" className="py-24 text-center text-[#113D33]/75">
            One moment…
          </p>
        )}

        {phase === "failed" && (
          <div role="alert" className="max-w-2xl rounded-xl border border-[#B4541B]/40 bg-white p-5 text-sm text-[#8a3b10]">
            {error}
          </div>
        )}

        {phase === "done" && result && (
          <div className="max-w-2xl">
            <h1 ref={heading} tabIndex={-1} className="font-vance text-4xl font-semibold tracking-tight outline-none md:text-5xl">
              {result.state === "purchased" ? (recovered ? "Your earlier gift purchase" : "Your gift card is ready") : "Checking your purchase"}
            </h1>
            {site.opening && (
              <p role="note" className="mt-5 rounded-2xl bg-[#E9EDDF] px-5 py-4 text-sm leading-relaxed">
                {site.opening}
              </p>
            )}
            {error && (
              <div ref={errorBox} role="alert" className="mt-5 rounded-xl border border-[#B4541B]/40 bg-white p-4 text-sm text-[#8a3b10]">
                {error}
              </div>
            )}
            <section className="mt-6 rounded-2xl bg-white p-6 shadow-[0_10px_30px_-15px_rgba(17,61,51,0.25)]">
              {recovered && result.state === "purchased" && (
                <div className="mb-6 rounded-xl bg-[#E9EDDF] p-5" role="status">
                  <p className="font-semibold">This is a gift you already bought.</p>
                  <p className="mt-1 text-sm leading-relaxed">Opening it didn’t charge you again. Want to send another one?</p>
                  <button type="button" data-track="gift-one-another" disabled={!!busy} className={`${button} mt-4`} onClick={() => void run(startOver)}>
                    Send another gift
                  </button>
                </div>
              )}
              <div role="status" aria-live="polite" aria-atomic="true">
                <h2 className="text-2xl font-semibold tracking-tight">
                  {result.state === "purchased"
                    ? `${money2(result.value ?? result.amount ?? 0)} gift card purchased`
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
                <button type="button" data-track="gift-one-again" disabled={!!busy} className={`${button} mt-5`} onClick={() => void run(startOver)}>
                  Buy your gift again
                </button>
              )}
              {result.delivery && <p className="mt-4">{result.delivery}</p>}
              {result.bonus && <p className="mt-2">{result.bonus}</p>}
              {result.buyerReceipt && <p className="mt-2 text-sm">{result.buyerReceipt}</p>}
              {result.saleId && <p className="mt-2 text-sm">Order number: {result.saleId}</p>}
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
                  data-track="gift-one-check"
                  disabled={!!busy}
                  className={`${button} mt-5`}
                  onClick={() =>
                    void run(async () => {
                      const before = `${result.state}:${result.deliveryCheckNeeded ? 1 : 0}`;
                      const r = await api<{ result: GiftResult | null }>("status");
                      const next = r.result ?? (result.state !== "purchased" ? { state: "released" as const, reference: result.reference } : result);
                      setResult(next);
                      setCheckFeedback(`${next.state}:${next.deliveryCheckNeeded ? 1 : 0}` === before ? "Checked just now. Nothing has changed yet." : "Updated.");
                    })
                  }
                >
                  {result.state === "purchased" ? "Check email delivery" : "Check purchase status"}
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
                <button type="button" data-track="gift-one-another" disabled={!!busy} className={`${link} mt-6 block`} onClick={() => void run(startOver)}>
                  Send another gift
                </button>
              )}
            </section>
          </div>
        )}

        {phase === "form" && product && (
          <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_360px]">
            <form id={FORM} noValidate className="min-w-0" onSubmit={onSubmit}>
              <header className="mb-6 sm:mb-8">
                <a href={`/locations/${site.slug}/gift-cards/`} className="text-sm font-semibold underline underline-offset-4">
                  ← Gift cards at {site.name}
                </a>
                <h1 className="mt-4 font-vance text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">A Sway gift card</h1>
                <p className="mt-3 text-[#113D33]/80">From {site.name}, good at any Sway or Spavia spa. Delivered by email.</p>
                {/* A location that isn't open yet says so before anything is chosen */}
                {site.opening && (
                  <p role="note" className="mt-5 rounded-2xl bg-[#E9EDDF] px-5 py-4 text-sm leading-relaxed">
                    {site.opening}
                  </p>
                )}
              </header>

              {/* 1 Your gift */}
              <section id="gift-part-1" className={partBox}>
                {partHead(
                  1,
                  "Your gift",
                  <>
                    {money(value)} gift card
                    {bonusEligible && `, with a free ${HOLIDAY_BONUS.treatment}`}
                  </>,
                )}
                <div id="gift-part-body-1" data-part="1" hidden={part !== 1}>
                  <div className="space-y-5 pt-5">
                    <fieldset>
                      <legend className={h3}>Amount</legend>
                      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                        {giftAmountOptions(products).map((o) => {
                          const active = o.entry ? customEntry : !customEntry && o.productId === details.productId && o.amount === details.amount;
                          const p = products.find((x) => x.id === o.productId)!;
                          return (
                            <button
                              key={o.key}
                              type="button"
                              aria-pressed={active}
                              data-track={`gift-one-amount-${o.entry ? "other" : o.amount}`}
                              onClick={() => {
                                setCustomEntry(o.entry);
                                setAmountText(null);
                                setDetails((d) => ({ ...d, productId: p.id, amount: o.entry ? (p.custom && d.amount > 0 ? d.amount : p.price) : o.amount }));
                              }}
                              className={`flex min-h-14 items-center justify-center rounded-xl border px-2 text-center text-lg font-semibold leading-tight transition ${
                                active ? "border-[#113D33] bg-[#113D33] text-white" : "border-[#113D33]/20 bg-white hover:border-[#113D33]/60"
                              }`}
                            >
                              {o.entry ? "Other" : o.label}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                    {customEntry && product.custom && (
                      <div className="max-w-xs">
                        <label className={label}>
                          Your amount, $1 to ${MAX_GIFT.toLocaleString("en-US")}
                          <span className="relative block">
                            <span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 mt-[3px] -translate-y-1/2 text-[#113D33]/60">
                              $
                            </span>
                            <input
                              {...validation.field("amount", "Gift amount in dollars")}
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              pattern="(?:[1-9]\d{0,2}|1\d{3})(?:\.\d{1,2})?|2000(?:\.0{1,2})?"
                              data-error-message={`Enter an amount from $1 to $${MAX_GIFT.toLocaleString("en-US")}.`}
                              required
                              value={amountText !== null && Number(amountText) === details.amount ? amountText : details.amount > 0 ? String(details.amount) : ""}
                              onChange={(e) => {
                                let text = e.target.value.replace(/[^0-9.]/g, "");
                                const dot = text.indexOf(".");
                                if (dot !== -1) text = text.slice(0, dot + 1) + text.slice(dot + 1).replace(/\./g, "").slice(0, 2);
                                text = text.replace(/^0+(?=\d)/, "");
                                setAmountText(text);
                                setDetails((d) => ({ ...d, amount: Number(text) || 0 }));
                              }}
                              className={`${field} pl-8`}
                            />
                          </span>
                        </label>
                        {validation.errorFor("amount")}
                      </div>
                    )}
                    {bonusOpen && (
                      // The holiday bonus, Sway's forest and gold, kept short
                      <div aria-live="polite" className="relative overflow-hidden rounded-2xl bg-[#113D33] px-5 py-4 text-[#F7F4E9] shadow-[0_14px_34px_-16px_rgba(17,61,51,0.7)]">
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_12%,rgba(226,197,143,0.3),transparent_45%)]"
                        />
                        <div className="relative">
                          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#E2C58F]">
                            {bonusEligible ? (
                              <>
                                <span aria-hidden="true">✓ </span>Holiday bonus included
                              </>
                            ) : (
                              `Holiday bonus · ${HOLIDAY_BONUS.saleWindowLabel}`
                            )}
                          </p>
                          <p className="mt-1.5 text-lg font-semibold leading-snug">
                            {bonusEligible
                              ? `A free ${HOLIDAY_BONUS.treatment} comes with your gift`
                              : `Purchase $${HOLIDAY_BONUS.minValue}+, receive a free ${HOLIDAY_BONUS.treatment}`}
                          </p>
                          <p className="mt-1 text-sm leading-relaxed text-[#F7F4E9]/85">
                            Redeemable only at {site.name}, {HOLIDAY_BONUS.windowLabel}.
                          </p>
                          {!bonusEligible && bonusOption && (
                            <button
                              type="button"
                              data-track="gift-bonus-nudge"
                              className="mt-3 inline-flex min-h-11 items-center rounded-full bg-[#E2C58F] px-5 font-semibold text-[#113D33] transition hover:bg-[#EFD9AC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E2C58F]"
                              onClick={() => {
                                trackStep("gift", "bonus-nudge", Number.isFinite(value) ? String(Math.round(value)) : "none");
                                setCustomEntry(false);
                                setDetails((d) => ({ ...d, productId: bonusOption.productId, amount: bonusOption.amount }));
                              }}
                            >
                              Make it ${HOLIDAY_BONUS.minValue}
                            </button>
                          )}
                          {!bonusLive && <p className="mt-2 text-xs text-[#F7F4E9]/75">Preview only: this offer starts November 26.</p>}
                        </div>
                      </div>
                    )}
                    <div>
                      <h3 className={`${h3} mb-2`}>Design</h3>
                      <GiftDesignPicker sleek designs={product.designs} selected={details.designId} onChange={(designId) => setDetails((d) => ({ ...d, designId }))} />
                    </div>
                  </div>
                </div>
              </section>

              {/* 2 Who is it for? */}
              <section id="gift-part-2" className={partBox}>
                {partHead(
                  2,
                  "Who is it for?",
                  <>
                    To {details.recipient}
                    {toThem ? ` · ${details.recipientEmail}` : " · emailed to you"}
                    {scheduled && ` · ${giftDeliveryLabel(details.deliveryDate, true, site.zone)}`}
                  </>,
                )}
                <div id="gift-part-body-2" data-part="2" hidden={part !== 2}>
                  <div className="space-y-4 pt-5">
                    <div className="grid grid-cols-2 gap-x-3 gap-y-4">
                      <div>
                        <label className={label}>
                          To
                          <input
                            {...validation.field("recipient", "the recipient’s name")}
                            data-missing-message="Enter the recipient’s name."
                            value={details.recipient}
                            onChange={(e) => setDetails((d) => ({ ...d, recipient: e.target.value }))}
                            className={field}
                            placeholder="Their name"
                            autoComplete="off"
                            maxLength={50}
                            required
                          />
                        </label>
                        {validation.errorFor("recipient")}
                      </div>
                      <div>
                        <label className={label}>
                          From
                          <input
                            {...validation.field("sender", "your name")}
                            data-missing-message="Enter your name, as it should read on the gift."
                            value={details.sender}
                            onChange={(e) => setDetails((d) => ({ ...d, sender: e.target.value }))}
                            className={field}
                            placeholder="Your name"
                            maxLength={50}
                            required
                          />
                        </label>
                        {validation.errorFor("sender")}
                      </div>
                    </div>
                    <div className="divide-y divide-[#113D33]/10 border-y border-[#113D33]/10">
                      <div className="py-1">
                        <Switch
                          on={toThem}
                          track="gift-one-to-them"
                          onChange={(on) => {
                            if (!on) trackStep("gift", "one-to-self", "switch");
                            setToThem(on);
                          }}
                        >
                          Email it to them
                          <span className="block text-sm font-normal text-[#113D33]/75">
                            {toThem ? "We’ll send it for you." : "It comes to you instead, to print or forward."}
                          </span>
                        </Switch>
                        {toThem && (
                          <div className="pb-4 pt-1">
                            <label className={label}>
                              Their email
                              <input
                                {...validation.field("recipientEmail", "their email")}
                                data-missing-message="Enter their email, or turn off “Email it to them”."
                                type="email"
                                required
                                maxLength={100}
                                inputMode="email"
                                // Someone else's address: the browser would offer the buyer's own
                                autoComplete="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                className={field}
                                value={details.recipientEmail}
                                onChange={(e) => {
                                  validation.fixed(e.currentTarget);
                                  setDetails((d) => ({ ...d, recipientEmail: e.target.value }));
                                }}
                                onBlur={(e) => validation.leave(e.currentTarget)}
                              />
                            </label>
                            {validation.errorFor("recipientEmail")}
                            <EmailSuggestion check={recipientCheck} onUse={(v) => setDetails((d) => ({ ...d, recipientEmail: v }))} />
                            {/* A buyer without the recipient's email stalls here (the Spavia site, Stamford 12/11) */}
                            <button
                              type="button"
                              data-track="gift-one-no-email"
                              className="mt-3 min-h-11 text-left text-sm text-[#113D33]/80 underline underline-offset-4"
                              onClick={() => {
                                trackStep("gift", "one-to-self", "link");
                                setToThem(false);
                              }}
                            >
                              Don’t have their email? Send it to yourself instead.
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="py-1">
                        <Switch
                          on={scheduled}
                          track="gift-one-later"
                          onChange={(later) => {
                            setScheduled(later);
                            if (later) trackStep("gift", "one-date", "on");
                            // Starts on the day most buyers choose (Christmas Day while it can be), else tomorrow
                            if (later && details.deliveryDate <= today) setOtherDay(false);
                            setDetails((d) => ({ ...d, deliveryDate: later ? (d.deliveryDate > today ? d.deliveryDate : (quickDays.at(-1)?.date ?? firstLaterDate)) : today }));
                          }}
                        >
                          Deliver later
                          <span className="block text-sm font-normal text-[#113D33]/75">
                            {scheduled ? `Sent at 9 a.m. ${site.zone} time that day. Your receipt comes today.` : "Sent right after purchase."}
                          </span>
                        </Switch>
                        {scheduled && (
                          <div className="pb-4 pt-1">
                            {quickDays.length > 0 && (
                              <div role="group" aria-label="Delivery day" className="mb-3 grid max-w-md grid-cols-3 gap-2">
                                {[...quickDays, { date: "", name: "Another day", short: "Choose", key: "other" }].map((day) => {
                                  const on = day.date ? !calendarOpen && details.deliveryDate === day.date : calendarOpen;
                                  return (
                                    <button
                                      key={day.key}
                                      type="button"
                                      aria-pressed={on}
                                      data-track={`gift-one-date-${day.key}`}
                                      onClick={() => {
                                        trackStep("gift", "one-date", day.key);
                                        if (!day.date) return setOtherDay(true);
                                        setOtherDay(false);
                                        setDetails((d) => ({ ...d, deliveryDate: day.date }));
                                      }}
                                      className={`min-h-14 rounded-xl border px-3 py-2 text-left text-sm leading-tight transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A776D] ${
                                        on ? "border-[#113D33] bg-[#113D33] text-white" : "border-[#113D33]/20 bg-white hover:border-[#113D33]/60"
                                      }`}
                                    >
                                      <span className="block font-semibold">{day.name}</span>
                                      <span className={`block ${on ? "text-white/80" : "text-[#113D33]/75"}`}>{day.short}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            {calendarOpen && (
                              <GiftDateCalendar
                                first={firstLaterDate}
                                last={lastLaterDate}
                                value={details.deliveryDate}
                                onChange={(deliveryDate) => {
                                  trackStep("gift", "one-date", "picked");
                                  setDetails((d) => ({ ...d, deliveryDate }));
                                }}
                              />
                            )}
                            {/* Not typed in: it lets a date the server refuses be marked here (run, above) */}
                            <input type="hidden" name="deliveryDate" value={details.deliveryDate} />
                            {validation.errorFor("deliveryDate")}
                          </div>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className={label}>
                        Message <span className="font-normal text-[#113D33]/75">(optional)</span>
                        <textarea
                          {...validation.field("message", "your message")}
                          className={field}
                          value={details.message}
                          onChange={(e) => setDetails((d) => ({ ...d, message: e.target.value }))}
                          rows={2}
                          maxLength={300}
                        />
                      </label>
                      {validation.errorFor("message")}
                    </div>
                    {titleOpen ? (
                      <div>
                        <label className={label}>
                          Title on the gift
                          <input
                            {...validation.field("title", "the gift title")}
                            value={details.title}
                            onChange={(e) => setDetails((d) => ({ ...d, title: e.target.value }))}
                            className={field}
                            maxLength={50}
                            required
                          />
                        </label>
                        {validation.errorFor("title")}
                      </div>
                    ) : (
                      <p className="text-sm text-[#113D33]/75">
                        The gift reads “{details.title}”.{" "}
                        <button type="button" data-track="gift-one-title" className="min-h-11 font-semibold text-[#113D33] underline underline-offset-4" onClick={() => setTitleOpen(true)}>
                          Change
                        </button>
                      </p>
                    )}
                    {bonusEligible && (
                      <fieldset className="rounded-2xl border border-[#113D33]/15 bg-white p-5">
                        <legend className="px-1 font-semibold">Who receives the holiday bonus?</legend>
                        <p className="text-sm leading-relaxed text-[#113D33]/80">
                          The free {HOLIDAY_BONUS.treatment} arrives in its own email and{" "}
                          <strong className="font-semibold text-[#113D33]">can be used only at {site.name}</strong>. If they live somewhere else, you might keep it for
                          yourself.
                        </p>
                        <div className="mt-3 grid gap-2">
                          {(
                            [
                              ["recipient", "Send it with the gift", `To ${toThem ? details.recipient.trim() || "your recipient" : "you, with the gift"}`],
                              ["self", "Keep it for myself", "To your email"],
                              ["other", "Send it to someone else", "Add their name and email"],
                            ] as const
                          ).map(([who, text, note]) => (
                            <label
                              key={who}
                              className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-4 ${bonusWho === who ? "border-[#113D33] bg-[#E9EDDF]" : "border-[#113D33]/20 bg-white"}`}
                            >
                              <input
                                type="radio"
                                name="bonus-who"
                                value={who}
                                data-track={`gift-one-bonus-${who}`}
                                className="mt-0.5 h-5 w-5 shrink-0 accent-[#113D33]"
                                checked={bonusWho === who}
                                onChange={() => setBonusWho(who)}
                              />
                              <span className="min-w-0">
                                <span className="block font-semibold">{text}</span>
                                <span className="mt-0.5 block break-words text-sm text-[#113D33]/75">{note}</span>
                              </span>
                            </label>
                          ))}
                        </div>
                        {bonusWho === "other" && (
                          <div className="mt-4 space-y-4">
                            <div>
                              <label className={label}>
                                Their name
                                <input
                                  {...validation.field("bonusName", "their name")}
                                  data-missing-message="Enter the name of the person getting the bonus."
                                  className={field}
                                  maxLength={50}
                                  required
                                  value={bonusName}
                                  onChange={(e) => {
                                    validation.fixed(e.currentTarget);
                                    setBonusName(e.target.value);
                                  }}
                                />
                              </label>
                              {validation.errorFor("bonusName")}
                            </div>
                            <div>
                              <label className={label}>
                                Their email
                                <input
                                  {...validation.field("bonusEmail", "their email")}
                                  data-missing-message="Enter the email the bonus code should go to."
                                  type="email"
                                  required
                                  maxLength={100}
                                  inputMode="email"
                                  autoComplete="off"
                                  autoCapitalize="none"
                                  spellCheck={false}
                                  className={field}
                                  value={bonusEmail}
                                  onChange={(e) => {
                                    validation.fixed(e.currentTarget);
                                    setBonusEmail(e.target.value);
                                  }}
                                  onBlur={(e) => validation.leave(e.currentTarget)}
                                />
                              </label>
                              {validation.errorFor("bonusEmail")}
                              <EmailSuggestion check={bonusEmailCheck} onUse={setBonusEmail} />
                            </div>
                            <p className="text-sm text-[#113D33]/75">The bonus code goes out the same day as the gift, in its own email from you.</p>
                          </div>
                        )}
                      </fieldset>
                    )}
                  </div>
                </div>
              </section>

              {/* 3 Payment */}
              <section id="gift-part-3" className={`${partBox} border-b`}>
                {partHead(3, "Payment", null)}
                <div id="gift-part-body-3" data-part="3" hidden={part !== 3}>
                  <div className="space-y-4 pt-5">
                    <div>
                      <label className={label}>
                        Your email <span className="font-normal text-[#113D33]/75">for the receipt</span>
                        <input
                          {...validation.field("email", "your email")}
                          className={field}
                          type="email"
                          autoComplete="email"
                          maxLength={100}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </label>
                      {validation.errorFor("email")}
                      <EmailSuggestion check={emailCheck} onUse={setEmail} />
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
                      {(
                        [
                          ["firstName", "First name", "given-name"],
                          ["lastName", "Last name", "family-name"],
                          ["mobilePhone", "Mobile number", "tel"],
                        ] as const
                      ).map(([key, name, complete]) => (
                        <div key={key} className={key === "mobilePhone" ? "col-span-2 sm:col-span-1" : ""}>
                          <label className={label}>
                            {name}
                            <input
                              {...validation.field(key, name)}
                              autoComplete={complete}
                              required
                              maxLength={key === "mobilePhone" ? 20 : 40}
                              type={key === "mobilePhone" ? "tel" : "text"}
                              {...(key === "mobilePhone" ? { pattern: "\\+?[\\d\\s\\(\\)\\.\\-]{10,20}", "data-error-message": "Enter a 10-digit mobile number." } : {})}
                              className={field}
                              value={buyer[key]}
                              onChange={(e) => {
                                const text = e.target.value;
                                setBuyer((b) => ({ ...b, [key]: text }));
                              }}
                            />
                          </label>
                          {validation.errorFor(key)}
                        </div>
                      ))}
                    </div>
                    <p className="pt-2 text-sm text-[#113D33]/75">Charged once by {site.name}. Your card isn’t saved.</p>
                    <GiftCardFields disabled={!!busy} validation={validation} buyerName={`${buyer.firstName} ${buyer.lastName}`.trim()} />
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-6">
                {error && (
                  <div ref={errorBox} role="alert" className="rounded-xl border border-[#B4541B]/40 bg-white p-4 text-sm text-[#8a3b10]">
                    {error}
                  </div>
                )}
                {part === 3 && (
                  <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm lg:hidden">
                    {lines}
                    {finePrint}
                  </div>
                )}
                <div className="hidden lg:block">{actionButton("w-full")}</div>
                <p hidden={part !== 3} className="text-sm leading-relaxed text-[#113D33]/80">
                  By purchasing you agree to the{" "}
                  <button
                    type="button"
                    data-track="gift-one-terms"
                    aria-expanded={termsOpen}
                    aria-controls="gift-one-terms"
                    className="min-h-11 font-semibold underline underline-offset-2"
                    onClick={() => setTermsOpen(!termsOpen)}
                  >
                    gift card terms
                  </button>{" "}
                  and authorize a {hasAmount ? money2(total) : ""} charge to your card.
                </p>
                <div id="gift-one-terms" hidden={!termsOpen || part !== 3} className="rounded-2xl bg-white p-5 text-sm shadow-sm">
                  <p className="whitespace-pre-line leading-relaxed">
                    {GIFT_ACTIVATION_NOTICE}
                    {`\n\n${GIFT_CARD_TERMS}`}
                    {product.terms ? `\n\n${product.terms}` : ""}
                    {bonusEligible ? `\n\nHoliday bonus: ${bonusTerms(site.name)}` : ""}
                  </p>
                </div>
              </section>
              <div className="lg:hidden">
                <GiftStickyActions hint={stickyHint}>{actionButton()}</GiftStickyActions>
              </div>
            </form>

            {/* The gift as they make it, the total and the button, in view the whole way down */}
            <aside aria-label="Your gift" className="hidden self-start lg:sticky lg:top-[calc(56px+env(safe-area-inset-top)+1.5rem)] lg:block">
              <div className="overflow-hidden rounded-2xl border border-[#113D33]/10 bg-white shadow-[0_10px_30px_-15px_rgba(17,61,51,0.25)]">
                <div className="bg-[#E9EDDF] px-10 py-6">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={design?.image}
                    alt="Your chosen design"
                    width={600}
                    height={600}
                    className="mx-auto block aspect-square w-full max-w-[200px] rounded-lg object-cover shadow-[0_12px_24px_-12px_rgba(17,61,51,0.45)]"
                  />
                </div>
                <div className="space-y-4 p-6">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-[#4A776D]">{site.name}</p>
                    <p className="mt-2 font-vance text-2xl font-semibold leading-snug tracking-tight">{details.title || "A moment just for you"}</p>
                    <p className="mt-1 break-words text-sm text-[#113D33]/75">
                      To {details.recipient || "someone special"} · From {details.sender || "you"}
                    </p>
                    {details.message && <p className="mt-2 line-clamp-2 break-words text-sm italic text-[#113D33]/75">“{details.message}”</p>}
                  </div>
                  <div className="border-t border-[#113D33]/10 pt-4">{lines}</div>
                  {actionButton("w-full")}
                  {finePrint}
                </div>
              </div>
            </aside>
          </div>
        )}

        <p role="status" aria-live="polite" className="sr-only">
          {busy ? busyText : ""}
        </p>
        {phase !== "loading" && (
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
        )}
      </div>
    </div>
  );
}
