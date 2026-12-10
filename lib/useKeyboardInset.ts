"use client";
import { useEffect, useState } from "react";

const TYPING = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/**
 * How far a bottom action bar must lift to sit above the phone keyboard: 0 unless a text field has
 * focus and the gap is keyboard-sized (the Spavia site's 12/7 fix, ported 12/10/2026). Measured on
 * every scroll before, so on older iPhones Safari's collapsing toolbar and the edge bounce moved the
 * bar up and down while the guest scrolled ("constantly trying to snap to the bottom").
 */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const el = document.activeElement as HTMLElement | null;
      const typing =
        !!el && (TYPING.has(el.tagName) || el.isContentEditable) && !["checkbox", "radio", "button", "submit"].includes((el as HTMLInputElement).type);
      const gap = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
      // The toolbar and the bounce move things by well under 120px; a keyboard is 250px+
      setInset(typing && gap > 120 ? gap : 0);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
    };
  }, []);
  return inset;
}
