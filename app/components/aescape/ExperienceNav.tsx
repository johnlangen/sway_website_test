"use client";

import { useEffect, useState } from "react";
import { AESCAPE_BOOK } from "@/lib/aescape";
import { trackStep } from "@/lib/ops/client";

// The chapter bar under the menu on /aescape (ported from the Spavia site's Fishers page, 12/10/2026;
// Sway since 12/11/2026). It marks the chapter in view and carries a Book button, since Sway is open.
// It also counts each chapter the first time it scrolls into view (flow aescape, step page-<id>),
// so the page shows how far down people read.
const chapters = [
  { id: "how", name: "Experience" },
  { id: "visit", name: "Your visit" },
  { id: "sessions", name: "Sessions" },
  { id: "membership", name: "Membership" },
  { id: "questions", name: "Questions" },
];

export default function ExperienceNav() {
  const [active, setActive] = useState("");
  useEffect(() => {
    let frame = 0;
    const counted = new Set<string>();
    const update = () => {
      frame = 0;
      let current = "";
      for (const chapter of chapters) {
        const section = document.getElementById(chapter.id);
        if (section && section.getBoundingClientRect().top <= window.innerHeight * 0.4) current = chapter.id;
      }
      setActive(current);
      if (current && !counted.has(current)) {
        counted.add(current);
        trackStep("aescape", `page-${current}`);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <nav aria-label="Explore Aescape" className="aescape-chapters">
      <div className="ae-chapters-inner">
        <span className="ae-chapters-title">Aescape at Sway</span>
        <div className="ae-chapters-links">
          {chapters.map((chapter) => (
            <a key={chapter.id} href={`#${chapter.id}`} aria-current={active === chapter.id ? "location" : undefined} data-track={`aescape-chapter-${chapter.id}`}>
              {chapter.name}
            </a>
          ))}
        </div>
        <a href={AESCAPE_BOOK} className="ae-chapters-book" data-track="aescape-chapter-book">
          Book
        </a>
      </div>
    </nav>
  );
}
