"use client";

import { useEffect, useState } from "react";
import { spotsLeftLabel } from "./clubFounding";
import type { ClubLocationKey } from "./clubLocations";

/** The real spots-left line from Mindbody; null until enough are taken to show it. */
export function useFoundingSpots(clubKey: ClubLocationKey) {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/founding/count/?club=${clubKey}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setLabel(spotsLeftLabel(d.claimed, d.cap)))
      .catch(() => {});
  }, [clubKey]);
  return label;
}

/**
 * Founding spots taken at a launch site (Union Market), from the same Mindbody count. null until it
 * loads, when Mindbody can't be read, or when `slug` is null (a spa with nothing on sale yet).
 */
export function useLaunchSpots(slug: string | null) {
  const [spots, setSpots] = useState<{ claimed: number; cap: number } | null>(null);
  useEffect(() => {
    if (!slug) return;
    fetch(`/api/founding/count/?club=${slug}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && typeof d.claimed === "number" && typeof d.cap === "number" && setSpots({ claimed: d.claimed, cap: d.cap }))
      .catch(() => {});
  }, [slug]);
  return spots;
}
