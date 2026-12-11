"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { trackStep } from "@/lib/ops/client";

// "Your visit": four moments of an Aescape session at Sway Larimer, one photo each. Ported from the
// Spavia site's Fishers page (12/10/2026), for Sway (John 12/11/2026) with Sway's own photography.
// Tracked (flow aescape): page-moment (variant = the moment tapped, once a visit each).
const moments = [
  { name: "Arrive", heading: "Leave the day at the door.", copy: "Arrive 15 minutes early. We'll have compression apparel ready in your size and help you settle in.", image: "/assets/aescapeMobile.jpg", alt: "An Aescape robotic arm in soft light", caption: "The technology is new. The welcome is Sway." },
  { name: "Choose", heading: "Make this time your own.", copy: "Choose your focus, pressure and music from the touchscreen. Every adjustment is within reach.", image: "/assets/aescapeblog5.jpg", alt: "A guest adjusting their massage on the Aescape touchscreen", caption: "Your focus. Your pressure. Your pace." },
  { name: "Unwind", heading: "Two arms. All your attention.", copy: "Settle into coordinated movement, shaped to your body. Adjust the pressure or pause whenever you like.", image: "/assets/aescapeblog3.jpg", alt: "The Aescape table and its two arms, seen from above", caption: "Nothing to do. Nowhere else to be." },
  { name: "Return", heading: "Find your way back to this feeling.", copy: "No oils to rinse away. Your preferences are saved for next time, so your next session starts where this one left off.", image: "/assets/aescapeblog6.jpg", alt: "A close-up of an Aescape massage surface on a guest's leg", caption: "Back to your day, lighter." },
];

const seen = new Set<string>();

export default function VisitRitual() {
  const [index, setIndex] = useState(0);
  const [displayed, setDisplayed] = useState(0);
  const requested = useRef(0);
  const ready = useRef(new Set<number>());
  const moment = moments[index];
  function choose(next: number) {
    const name = moments[next].name.toLowerCase();
    if (!seen.has(name)) {
      seen.add(name);
      trackStep("aescape", "page-moment", name);
    }
    requested.current = next;
    setIndex(next);
    if (ready.current.has(next)) setDisplayed(next);
  }
  async function loaded(image: HTMLImageElement, imageIndex: number) {
    try {
      await image.decode();
    } catch {
      /* The loaded image can still be shown. */
    }
    ready.current.add(imageIndex);
    if (requested.current === imageIndex) setDisplayed(imageIndex);
  }
  return (
    <div className="ae-ritual">
      <div className="ae-ritual-copy">
        <p className="ae-eyebrow">02 / Your visit</p>
        <h2>
          A new kind of massage.
          <br />
          <em>The same Sway calm.</em>
        </h2>
        <div className="ae-ritual-menu" role="group" aria-label="Explore your visit">
          {moments.map((item, i) => (
            <button key={item.name} type="button" aria-pressed={index === i} aria-controls="ae-ritual-detail" onClick={() => choose(i)} data-track={`aescape-visit-${item.name.toLowerCase()}`}>
              <span>0{i + 1}</span>
              {item.name}
              <span aria-hidden="true">↗</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ae-ritual-story">
        <div className="ae-ritual-frame" aria-busy={index !== displayed}>
          {/* All photos mount together and load lazily; the last decoded one stays until the next is ready. */}
          {moments.map((item, i) => (
            <Image
              key={item.image}
              src={item.image}
              alt={displayed === i ? item.alt : ""}
              aria-hidden={displayed !== i}
              fill
              loading="lazy"
              sizes="(min-width: 1280px) 660px, (min-width: 900px) 55vw, (min-width: 640px) calc(100vw - 48px), calc(100vw - 32px)"
              onLoad={(event) => void loaded(event.currentTarget, i)}
              data-active={displayed === i}
              className="ae-ritual-image object-cover"
            />
          ))}
          <span className="ae-frame-number" aria-hidden="true">
            0{index + 1}
          </span>
          <p className="ae-frame-caption">{moment.caption}</p>
        </div>
        <div id="ae-ritual-detail" aria-live="polite" aria-atomic="true" className="ae-ritual-detail">
          <div key={index} className="ae-copy-enter">
            <h3>{moment.heading}</h3>
            <p>{moment.copy}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
