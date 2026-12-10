import { NextResponse } from "next/server";
import { giftBarcodePng, giftBarcodeSignatureOk, validGiftCode } from "@/lib/giftCards/barcode";

export const runtime = "nodejs";

// The barcode image in a gift card email (lib/giftCards/barcode.ts). Signed: only numbers we issued.
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!validGiftCode(code) || !giftBarcodeSignatureOk(code, new URL(req.url).searchParams.get("s")))
    return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(await giftBarcodePng(code)), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
