/**
 * How the one-page gift checkout's card boxes are written and checked as the buyer types
 * (app/components/gift/GiftCardFields.tsx; the Spavia site's gift-card-format.ts, 12/10/2026).
 * Nothing here stores or sends anything. Safe to import in the browser.
 */
const digits = (s: string) => s.replace(/\D/g, "");
const amex = (n: string) => /^3[47]/.test(n);

function luhn(n: string) {
  let total = 0;
  for (let i = n.length - 1, doubled = false; i >= 0; i--, doubled = !doubled) {
    let d = Number(n[i]);
    if (doubled) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    total += d;
  }
  return total % 10 === 0;
}

/** "4242424242424242" → "4242 4242 4242 4242"; American Express 4-6-5 */
export function formatCardNumber(raw: string) {
  const n = digits(raw).slice(0, 19);
  if (amex(n)) return [n.slice(0, 4), n.slice(4, 10), n.slice(10, 15)].filter(Boolean).join(" ");
  return n.replace(/(.{4})(?=.)/g, "$1 ");
}

/** "1229" → "12 / 29"; "5" → "05"; a full year (12/2029) reads as its last two digits */
export function formatExpiry(raw: string) {
  let n = digits(raw);
  if (n.length === 1 && Number(n) > 1) n = `0${n}`;
  if (n.length === 6) n = n.slice(0, 2) + n.slice(4);
  n = n.slice(0, 4);
  return n.length > 2 ? `${n.slice(0, 2)} / ${n.slice(2)}` : n;
}

/** What's wrong with a box, in words for the buyer ("" when it's fine or still empty) */
export function cardFieldError(key: string, value: string, number = "", now = new Date()) {
  if (!value.trim()) return "";
  if (key === "number") {
    const n = digits(value);
    return n.length >= (amex(n) ? 15 : 13) && luhn(n) ? "" : "Check the card number.";
  }
  if (key === "exp") {
    const n = digits(value);
    const month = Number(n.slice(0, 2));
    const year = 2000 + Number(n.slice(2));
    if (n.length !== 4 || month < 1 || month > 12) return "Enter the expiration as MM / YY.";
    return year * 12 + month < now.getFullYear() * 12 + now.getMonth() + 1 ? "This card has expired." : "";
  }
  if (key === "cvv") {
    const want = amex(digits(number)) ? 4 : 3;
    return new RegExp(`^\\d{${want}}$`).test(value.trim())
      ? ""
      : want === 4
        ? "American Express: the four digits on the front."
        : "The three digits on the back.";
  }
  if (key === "state") return /^[A-Za-z]{2}$/.test(value.trim()) ? "" : "Two letters, such as CO.";
  if (key === "postalCode") return /^\d{5}(-\d{4})?$/.test(value.trim()) ? "" : "Five digits.";
  return "";
}

/** The expiration box ("12 / 29") as the month and four-digit year the server expects */
export function splitExpiry(value: string) {
  const n = digits(value);
  return { month: n.slice(0, 2), year: `20${n.slice(2, 4)}` };
}
