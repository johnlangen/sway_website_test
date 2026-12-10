"use client";
/**
 * The card form of the one-page gift checkout (GiftOnePageCheckout; the Spavia site's
 * GiftCardFields, 12/10/2026). Written the way the card reads: the number in groups, the expiration
 * as MM / YY in one box, each box checked with its own message when the buyer leaves it.
 *
 * The card number, expiration and security code are NEVER in React state: they stay in the form and
 * are read once, at Purchase (readGiftCard), and the number and code are cleared after.
 * The billing address stays: Mindbody refuses the sale without it where address checks are on, and
 * lib/giftCards/payment.ts validateGiftCard requires every one of these boxes.
 */
import { useState } from "react";
import type useGiftValidation from "./useGiftValidation";
import { cardFieldError, formatCardNumber, formatExpiry, splitExpiry } from "@/lib/giftCards/cardFormat";

const digits = (s: string) => s.replace(/\D/g, "");
const input = (form: HTMLFormElement, key: string) => {
  const el = form.elements.namedItem(`card-${key}`);
  return el instanceof HTMLInputElement ? el : null;
};

/** Mark every card box right or wrong for the form's own checks. Run before validating: a browser
 *  can fill the boxes in without the typing events that check them. */
export function checkGiftCardFields(form: HTMLFormElement) {
  const number = input(form, "number")?.value || "";
  for (const key of ["number", "exp", "cvv", "state", "postalCode"]) {
    const el = input(form, key);
    if (!el) continue;
    if (key === "number") el.value = formatCardNumber(el.value);
    if (key === "exp") el.value = formatExpiry(el.value);
    const message = cardFieldError(key, el.value, number);
    el.setCustomValidity(message);
    if (message) el.dataset.errorMessage = message;
    else delete el.dataset.errorMessage;
  }
}

/** The card as lib/giftCards/payment.ts expects it. Read once, at Purchase; never stored. */
export function readGiftCard(form: HTMLFormElement) {
  const value = (key: string) => input(form, key)?.value.trim() || "";
  const { month, year } = splitExpiry(value("exp"));
  return {
    holder: value("holder"),
    number: digits(value("number")),
    month,
    year,
    cvv: value("cvv"),
    address: value("address"),
    city: value("city"),
    state: value("state").toUpperCase(),
    postalCode: value("postalCode"),
  };
}

export function clearGiftCard(form: HTMLFormElement) {
  for (const key of ["number", "cvv"]) {
    const el = input(form, key);
    if (el) el.value = "";
  }
}

const box =
  "mt-1.5 min-h-12 w-full rounded-xl border border-[#113D33]/25 bg-white px-4 py-3 text-base font-normal text-[#113D33] placeholder:text-[#113D33]/40 focus:outline-none focus:ring-2 focus:ring-[#113D33]/40 aria-[invalid=true]:border-[#B4541B]";
const label = "block text-sm font-semibold";

export default function GiftCardFields({
  disabled,
  validation,
  buyerName,
}: {
  disabled: boolean;
  validation: ReturnType<typeof useGiftValidation>;
  /** The buyer's own name: the name on the card unless they say it's different (not card data) */
  buyerName: string;
}) {
  const [otherName, setOtherName] = useState<string | null>(null);
  // What's wrong with a box the buyer has just left (the message only, never what was typed)
  const [hints, setHints] = useState<Record<string, string>>({});
  const problem = (el: HTMLInputElement, key: string) => cardFieldError(key, el.value, el.form ? input(el.form, "number")?.value : "");
  const check = (key: string) => (e: React.FormEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    if (key === "number") el.value = formatCardNumber(el.value);
    if (key === "exp") el.value = formatExpiry(el.value);
    if (key === "state") el.value = el.value.toUpperCase();
    // While typing, only clear a message that no longer applies; a new one waits until they leave the box
    if (!problem(el, key)) {
      el.setCustomValidity("");
      delete el.dataset.errorMessage;
      if (hints[key]) setHints((h) => ({ ...h, [key]: "" }));
    }
  };
  const leave = (key: string) => (e: React.FocusEvent<HTMLInputElement>) => {
    const message = problem(e.currentTarget, key);
    e.currentTarget.setCustomValidity(message);
    if (message) e.currentTarget.dataset.errorMessage = message;
    if ((hints[key] || "") !== message) setHints((h) => ({ ...h, [key]: message }));
  };
  const field = (key: string, name: string, complete: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}, className = "") => (
    <div className={className}>
      <label className={label}>
        {name}
        <input
          {...validation.field(`card-${key}`, name)}
          type="text"
          autoComplete={complete}
          required
          maxLength={100}
          onInput={check(key)}
          onBlur={leave(key)}
          className={`${box} ${hints[key] ? "!border-[#B4541B]" : ""}`}
          {...more}
        />
      </label>
      {validation.errorFor(`card-${key}`) ??
        (hints[key] ? (
          <span role="status" className="mt-1.5 block text-sm text-[#8a3b10]">
            {hints[key]}
          </span>
        ) : null)}
    </div>
  );
  return (
    <fieldset disabled={disabled} className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-4">
      <legend className="sr-only">Card details</legend>
      {field("number", "Card number", "cc-number", { inputMode: "numeric", maxLength: 23, placeholder: "1234 1234 1234 1234" }, "col-span-2")}
      {field("exp", "Expiration", "cc-exp", { inputMode: "numeric", maxLength: 9, placeholder: "MM / YY" })}
      {field("cvv", "Security code", "cc-csc", { inputMode: "numeric", maxLength: 4, placeholder: "CVC" })}
      {otherName === null ? (
        // One box fewer: the card is in the buyer's name unless they say otherwise
        <p className="col-span-2 -my-1 text-sm text-[#113D33]/75">
          <input type="hidden" name="card-holder" value={buyerName} />
          Name on card: <span className="font-semibold text-[#113D33]">{buyerName || "your name above"}</span>.{" "}
          <button type="button" data-track="gift-one-card-name" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => setOtherName(buyerName)}>
            Change
          </button>
        </p>
      ) : (
        <div className="col-span-2">
          <label className={label}>
            Name on card
            <input
              {...validation.field("card-holder", "Name on card")}
              type="text"
              autoComplete="cc-name"
              required
              maxLength={100}
              value={otherName}
              onChange={(e) => setOtherName(e.target.value)}
              className={box}
            />
          </label>
          {validation.errorFor("card-holder")}
        </div>
      )}
      {field("address", "Billing address", "billing address-line1", {}, "col-span-2")}
      <div className="col-span-2 grid grid-cols-[minmax(0,1fr)_4.5rem_6.5rem] gap-x-3 sm:grid-cols-[minmax(0,1fr)_5.5rem_9rem]">
        {field("city", "City", "billing address-level2")}
        {field("state", "State", "billing address-level1", { maxLength: 2, placeholder: "CO", autoCapitalize: "characters" })}
        {field("postalCode", "ZIP code", "billing postal-code", { inputMode: "numeric", maxLength: 10 })}
      </div>
    </fieldset>
  );
}
