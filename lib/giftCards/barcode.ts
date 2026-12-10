import { createHash, timingSafeEqual } from "crypto";

/**
 * The gift card's scannable barcode (Code 128 of the Mindbody card number), the same one the gift PDF
 * carries. Ported 12/10/2026 from the Spavia site (Greenlake 11/30: "they don't seem to have barcodes
 * on them for scanning purposes"): the email and the printable gift page showed only the number.
 */
const options = (text: string) => ({ bcid: "code128", text, scale: 3, height: 8, includetext: false });

async function bwip() {
  const mod = await import("bwip-js");
  return (mod as unknown as { default?: typeof mod }).default ?? mod;
}

/** SVG for the printable gift page */
export async function giftBarcodeSvg(code: string) {
  return (await bwip()).toSVG(options(code));
}

/** PNG for the gift email (email apps don't show inline SVG) */
export async function giftBarcodePng(code: string) {
  return (await bwip()).toBuffer(options(code));
}

// The email's image address is signed, so the route only draws numbers we issued
function signature(code: string) {
  const secret = process.env.MINDBODY_API_KEY || process.env.OPS_KEY || "";
  return createHash("sha256").update(`sway-gift-barcode|${secret}|${code}`).digest("hex").slice(0, 24);
}
export function giftBarcodeSignatureOk(code: string, given: string | null) {
  const want = signature(code);
  return !!given && given.length === want.length && timingSafeEqual(Buffer.from(given), Buffer.from(want));
}
export const validGiftCode = (code: string) => /^[0-9A-Za-z]{4,40}$/.test(code);
export const giftBarcodeUrl = (origin: string, code: string) => `${origin}/api/gift-barcode/${encodeURIComponent(code)}/?s=${signature(code)}`;
