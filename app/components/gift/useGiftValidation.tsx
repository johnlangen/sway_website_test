"use client";
import { useId, useState } from "react";

/**
 * Form checks for the one-page gift checkout (the Spavia site's useFormValidation, 12/10/2026).
 * Only messages are kept in React state, never what was typed (card boxes above all).
 *
 * validate(form, { within, firstOnly, onInvalid }):
 *  - within: check only the boxes inside this element (one part of the page)
 *  - firstOnly: show one message, on the first box that needs attention
 *  - onInvalid: that box's name (tracking, or opening the part that holds it)
 */
export default function useGiftValidation() {
  const id = useId();
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate(form: HTMLFormElement, options: { firstOnly?: boolean; onInvalid?: (name: string) => void; within?: HTMLElement } = {}) {
    let next: Record<string, string> = {};
    let first: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | undefined;
    for (const field of Array.from(form.elements)) {
      if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) || !field.name || field.disabled) continue;
      if (field instanceof HTMLInputElement && field.type === "hidden") continue;
      if (options.within && !options.within.contains(field)) continue;
      const label = field.dataset.label || "this box";
      if (field.validity.valueMissing || (field.required && !field.value.trim())) {
        // data-missing-message: for a box whose short label reads badly in a sentence ("To", "From")
        next[field.name] = field.dataset.missingMessage || `Please enter ${label.toLowerCase()}.`;
      } else if (field.validity.typeMismatch) {
        next[field.name] = "Enter a complete email address, such as name@example.com.";
      } else if (!field.validity.valid) {
        next[field.name] = field.dataset.errorMessage || `Please check ${label.toLowerCase()}.`;
      }
      if (next[field.name] && !first) first = field;
    }
    if (first && options.firstOnly) next = { [first.name]: next[first.name] };
    if (first) options.onInvalid?.(first.name);
    setErrors(next);
    // Wait for the part to open and the message to render before focus
    if (first) {
      const target = first;
      requestAnimationFrame(() => target.focus());
    }
    return !first;
  }

  /** When the buyer leaves a box: say what is wrong with what they typed, there and then (the
   *  Spavia site, 12/13/2026: people fix an error faster on leaving the box than at the button).
   *  An empty box stays quiet until the button. */
  function leave(field: HTMLInputElement) {
    if (!field.name || !field.value.trim() || field.validity.valid) return;
    const label = field.dataset.label || "this box";
    const message = field.validity.typeMismatch
      ? "Enter a complete email address, such as name@example.com."
      : field.dataset.errorMessage || `Please check ${label.toLowerCase()}.`;
    setErrors((now) => ({ ...now, [field.name]: message }));
  }
  /** While they type: the message goes the moment the box is right */
  function fixed(field: HTMLInputElement) {
    if (field.name && field.validity.valid && field.value.trim())
      setErrors((now) => {
        if (!now[field.name]) return now;
        const rest = { ...now };
        delete rest[field.name];
        return rest;
      });
  }

  /** Mark one box with the server's message and focus it once its part is open */
  function flag(name: string, message: string) {
    setErrors({ [name]: message });
    setTimeout(() => (document.querySelector(`[name="${name}"]`) as HTMLElement | null)?.focus(), 80);
  }

  return {
    validate,
    flag,
    leave,
    fixed,
    clear: () => setErrors({}),
    /** `label` names the box in messages. Every box sits inside its visible <label>, which is its
     *  accessible name. */
    field: (name: string, label: string) => ({
      name,
      "data-label": label,
      "aria-invalid": errors[name] ? true : undefined,
      "aria-describedby": errors[name] ? `${id}-${name}-error` : undefined,
    }),
    errorFor: (name: string) =>
      errors[name] ? (
        <span id={`${id}-${name}-error`} role="alert" className="mt-1.5 block text-sm font-normal text-[#8a3b10]">
          {errors[name]}
        </span>
      ) : null,
  };
}
