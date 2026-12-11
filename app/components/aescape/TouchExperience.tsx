"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArmMaterials, ArticulatedArm, armParts, positionArm } from "./ArticulatedArms";
import { trackStep } from "@/lib/ops/client";

// "Map, Move, Feel": the interactive drawing on /aescape. Ported from the Spavia site's Fishers page
// (12/10-11/2026, Claude then Codex; Codex night pass through 2c5c479 ported 12/11), for Sway (John 12/11/2026). It plays itself once through the three
// chapters when in view, then hands the pressure slider to the guest.
// Tracked (flow aescape, once a visit each): page-scene (variant map / move / feel = a chapter tapped),
// page-pressure (the guest moved the pressure), page-replay (Replay tour).
const once = new Set<string>();
const trackOnce = (step: string, variant?: string) => {
  const key = `${step}:${variant ?? ""}`;
  if (once.has(key)) return;
  once.add(key);
  trackStep("aescape", step, variant);
};


const chapters = [
  { label: "Map", title: "It starts with you.", text: "Aescape maps your contours before the first touch. Every massage starts with your body." },
  { label: "Move", title: "Two arms. One rhythm.", text: "Two massage surfaces follow your back in a slow, coordinated rhythm." },
  { label: "Feel", title: "Your pressure. Your pace.", text: "Lighter or deeper. Move the slider and watch the touch respond." },
];
const outline = "M355 76 L355 109 Q343 127 283 141 Q252 149 250 180 L269 280 Q278 338 283 396 Q400 413 517 396 Q522 338 531 280 L550 180 Q548 149 517 141 Q457 127 445 109 L445 76";
const mesh = Array.from({ length: 34 }, (_, row) => {
  const y = 134 + row * 7.5;
  const width = 143 - Math.max(0, y - 193) * .14;
  return Array.from({ length: 33 }, (_, col) => {
    const x = 400 - width + col * width / 16;
    const arch = Math.sin(col / 32 * Math.PI) * (13 + Math.sin(row / 33 * Math.PI) * 14);
    // Stable across V8 and WebKit's slightly different trigonometric precision.
    return { x: Number(x.toFixed(3)), y: Number((y - arch).toFixed(3)), row, col };
  });
}).flat();
// Stable SVG children keep slider input from reconciling thousands of dots.
const faintDots = mesh.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="1.3"/>);
const mappedDots = mesh.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="1.6"/>);
// Enough time to read each beat, with overlapping movement throughout.
const durations = [2000, 2300, 2900];
const ease = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const pressureWord = (value: number) => ["Light", "Medium", "Firm", "Deep"][Math.min(3, Math.floor(value / 25.01))];

export default function TouchExperience() {
  const [chapter, setChapter] = useState(0);
  const [automatic, setAutomatic] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const beam = useRef<SVGGElement>(null);
  const reveal = useRef<SVGRectElement>(null);
  const leftArm = useRef<SVGGElement>(null);
  const rightArm = useRef<SVGGElement>(null);
  const arms = useRef<SVGGElement>(null);
  const mappedSurface = useRef<SVGGElement>(null);
  const pressurePanel = useRef<HTMLDivElement>(null);
  const sceneCaption = useRef<HTMLParagraphElement>(null);
  const id = useId().replace(/:/g, "");
  const slider = useRef<HTMLInputElement>(null);
  const readout = useRef<HTMLOutputElement>(null);
  const renderedPressure = useRef(-1);
  const scene = useRef({ chapter: 0, elapsed: 0, time: 0, automatic: true, pressure: 38, directPressure: false, contact: .38, velocity: 0, arrival: 0, feel: 0 });
  const redraw = useRef<() => void>(() => {});
  const running = playing && visible && !reduced;

  const renderPressure = useCallback((value: number, writeValue = true) => {
    if (slider.current) {
      // Let native dragging own the thumb. Only the demo and +/- buttons write it.
      if (writeValue) slider.current.value = String(value);
      slider.current.style.setProperty("--pressure", `${value}%`);
      slider.current.setAttribute("aria-valuetext", `${pressureWord(value)}, ${Math.round(value)} percent`);
    }
    if (readout.current) readout.current.textContent = `${pressureWord(value)} · ${Math.round(value)}%`;
    renderedPressure.current = value;
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    const observer = new IntersectionObserver(([entry]) => { setVisible(entry.isIntersecting && !document.hidden); update(); }, {threshold: .15});
    if (root.current) observer.observe(root.current);
    const onVisibility = () => {
      const rect = root.current?.getBoundingClientRect();
      setVisible(!document.hidden && !!rect && rect.bottom > 0 && rect.top < window.innerHeight);
    };
    document.addEventListener("visibilitychange", onVisibility);
    media.addEventListener("change", update);
    return () => { observer.disconnect(); media.removeEventListener("change", update); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);

  useEffect(() => {
    const left = armParts(leftArm.current);
    const right = armParts(rightArm.current);
    let frame = 0;
    let last = 0;
    const paint = () => {
      const state = scene.current;
      const t = state.time / 1000;
      const progress = Math.min(state.elapsed / durations[state.chapter], 1);
      root.current?.style.setProperty("--chapter-progress", String(progress));
      {
        const scan = state.chapter === 0 ? Math.min(state.elapsed / 1850, 1) : 1;
        const y = 90 + (1 - Math.cos(scan * Math.PI)) * 159.5;
        beam.current?.setAttribute("transform", `translate(0 ${y})`);
        beam.current?.setAttribute("opacity", String(1 - ease((scan - .85) / .15)));
        reveal.current?.setAttribute("height", String(reduced ? 470 : y));
      }
      // One continuous scene: the scan resolves into the arms, then the control.
      // A quiet vertical stroke eases naturally at the shoulders and lower back.
      const motion = t * .88;
      const approach = 1 - state.arrival;
      positionArm(left, 334 + Math.sin(motion) * 1.4 - approach * 46, 274 - Math.cos(motion) * 32 - approach * 12, state.contact, -3 + Math.sin(motion) * 2);
      positionArm(right, 334 + Math.sin(motion + .12) * 1.4 - approach * 46, 274 - Math.cos(motion + .12) * 32 - approach * 12, state.contact, -3 + Math.sin(motion + .12) * 2);
      arms.current?.setAttribute("opacity", String(state.arrival));
      mappedSurface.current?.setAttribute("opacity", String(.8 - state.arrival * .6));
      if (pressurePanel.current) {
        pressurePanel.current.style.opacity = String(state.feel);
        pressurePanel.current.style.transform = `translateY(${(1 - state.feel) * 5}px)`;
      }
      if (sceneCaption.current) sceneCaption.current.style.opacity = String(1 - state.feel);
      if (renderedPressure.current !== state.pressure) renderPressure(state.pressure);
    };
    const tick = (now: number) => {
      frame = 0;
      const dt = last ? Math.min(now - last, 100) : 0;
      last = now;
      const state = scene.current;
      if (running) {
        if (state.arrival > .02) state.time += dt * (1 - state.contact * .22);
        state.elapsed += dt;
        if (state.automatic && state.elapsed >= durations[state.chapter]) {
          if (state.chapter < 2) {
            state.elapsed -= durations[state.chapter];
            state.chapter += 1;
            setChapter(state.chapter);
          } else {
            // Finish exactly at the centre and leave Feel ready for the guest.
            state.pressure = 50;
            state.automatic = false;
            setAutomatic(false);
          }
        }
        if (state.automatic && state.chapter === 2) {
          state.pressure = state.elapsed <= 1350
            ? 38 + 62 * ease(state.elapsed / 1200)
            : 100 - 50 * ease((state.elapsed - 1350) / 1300);
        }
      }
      const target = state.chapter === 2 ? state.pressure / 100 : .38;
      const arrivalTarget = state.chapter === 0 ? state.automatic ? ease((state.elapsed - 1050) / 850) : 0 : 1;
      const feelTarget = state.chapter === 2 ? 1 : state.chapter === 1 && state.automatic ? ease((state.elapsed - 1750) / 500) : 0;
      // Critically damped loading: quick to meet pressure, gentler to release it.
      // Exact integration keeps the feel consistent across phone frame rates.
      // A very short settle bridges uneven pointer events on phones without
      // delaying the native thumb or readout. The demo uses gentler loading.
      const spring = state.directPressure ? 65 : target > state.contact ? 30 : 26;
      const seconds = dt / 1000;
      const displacement = state.contact - target;
      const impulse = state.velocity + spring * displacement;
      const decay = Math.exp(-spring * seconds);
      state.contact = Math.max(0, Math.min(1, target + (displacement + impulse * seconds) * decay));
      state.velocity = (state.velocity - spring * impulse * seconds) * decay;
      if (state.contact === 0 || state.contact === 1) state.velocity = 0;
      state.arrival += (arrivalTarget - state.arrival) * (1 - Math.exp(-dt / 110));
      state.feel += (feelTarget - state.feel) * (1 - Math.exp(-dt / 100));
      paint();
      if (running || Math.abs(target - state.contact) > .001 || Math.abs(state.velocity) > .001 || Math.abs(arrivalTarget - state.arrival) > .001 || Math.abs(feelTarget - state.feel) > .001) frame = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (reduced) {
        scene.current.contact = scene.current.chapter === 2 ? scene.current.pressure / 100 : .38;
        scene.current.velocity = 0;
        scene.current.arrival = scene.current.chapter === 0 ? 0 : 1;
        scene.current.feel = scene.current.chapter === 2 ? 1 : 0;
        paint();
      } else if (visible && !frame) { last = 0; frame = requestAnimationFrame(tick); }
    };
    redraw.current = wake;
    paint();
    wake();
    return () => { cancelAnimationFrame(frame); redraw.current = () => {}; };
  }, [running, reduced, visible, renderPressure]);

  useEffect(() => { redraw.current(); }, [chapter]);

  function takeControl() { scene.current.automatic = false; setAutomatic(false); }
  function select(index: number) {
    takeControl();
    scene.current.chapter = index;
    scene.current.elapsed = 0;
    setChapter(index);
    redraw.current();
    trackOnce("page-scene", chapters[index].label.toLowerCase());
  }
  function changePressure(value: number, direct = false) {
    takeControl();
    scene.current.pressure = Math.max(0, Math.min(100, value));
    trackOnce("page-pressure");
    scene.current.directPressure = direct;
    renderPressure(scene.current.pressure, !direct);
    redraw.current();
  }
  function replay() {
    scene.current.automatic = true;
    scene.current.chapter = 0;
    scene.current.elapsed = 0;
    scene.current.pressure = 38;
    scene.current.directPressure = false;
    trackOnce("page-replay");
    setAutomatic(true);
    setChapter(0);
    setPlaying(true);
    redraw.current();
  }

  return (
    <div ref={root} className="ae-touch" data-playing={running} data-chapter={chapter} data-auto={automatic && !reduced}>
      <div className="ae-touch-copy">
        <p className="ae-eyebrow">01 / The technology, brought to life</p>
        <h2>Personal by<br /><em>design.</em></h2>
        <div className="ae-scene-tabs" role="group" aria-label="Explore the Aescape experience">
          {chapters.map((item, i) => <button key={item.label} type="button" aria-pressed={chapter === i} aria-controls="ae-scene-description" onFocus={takeControl} onClick={() => select(i)}><span>0{i+1}</span>{item.label}</button>)}
        </div>
        <div id="ae-scene-description" className="ae-scene-description" aria-live={automatic ? "off" : "polite"} aria-atomic="true">
          {chapters.map((item, i) => <div key={item.label} className="ae-chapter-copy" data-active={chapter === i} aria-hidden={chapter !== i}><h3>{item.title}</h3><p>{item.text}</p></div>)}
        </div>
      </div>
      <div className="ae-touch-visual">
        <div className="ae-instrument-label"><span>Rear view / upper body</span><span>{chapter === 2 ? "Pressure illustration" : "Interactive illustration"}</span></div>
        <svg viewBox="60 35 680 420" className="ae-back-study" aria-hidden="true" focusable="false">
          <defs>
            <clipPath id={`${id}-back`}><path d={outline} /></clipPath>
            <clipPath id={`${id}-scan`}><rect ref={reveal} x="0" y="0" width="800" height={reduced ? 470 : 0} /></clipPath>
            <linearGradient id={`${id}-cloth`} x1="0" y1="0" x2="1" y2="0"><stop stopColor="currentColor" stopOpacity=".02"/><stop offset=".5" stopColor="currentColor" stopOpacity=".13"/><stop offset="1" stopColor="currentColor" stopOpacity=".02"/></linearGradient>
            <ArmMaterials id={id} />
          </defs>
          <g className="ae-reticle" fill="none" stroke="currentColor" strokeOpacity=".2"><path d="M205 110 V65 H250 M550 65 H595 V110 M205 365 V415 H250 M550 415 H595 V365"/><path d="M400 35 V53 M400 427 V445"/></g>
          <path d={outline} fill={`url(#${id}-cloth)`} stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5"/>
          {/* Clothing seams and a straight cropped hem make this unmistakably a back study. */}
          <path d="M355 109 Q400 139 445 109 M283 141 Q307 164 294 207 M517 141 Q493 164 506 207 M287 385 Q400 400 513 385" fill="none" stroke="currentColor" strokeOpacity=".25"/>
          <g clipPath={`url(#${id}-back)`}>
            <g opacity=".2" fill="currentColor">{faintDots}</g>
            <g ref={mappedSurface} clipPath={`url(#${id}-scan)`} opacity=".8" className="ae-mesh" fill="currentColor">
              {mappedDots}
            </g>
            <g className="ae-contours" fill="none" stroke="currentColor" strokeWidth=".8" strokeOpacity=".35">{Array.from({length:12},(_,i)=><path key={i} d={`M255 ${148+i*22} Q400 ${95+i*24} 545 ${148+i*22}`}/>)}</g>
          </g>
          <g ref={beam} className="ae-scan-beam" transform="translate(0 180)"><path d="M220 0 H580" stroke="currentColor" strokeWidth="2"/><path d="M205 -8 V8 M595 -8 V8" stroke="currentColor"/><circle cx="220" cy="0" r="3" fill="white"/><circle cx="580" cy="0" r="3" fill="white"/></g>
          <g ref={arms} className="ae-arms" opacity="0">
            <ArticulatedArm id={id} ref={leftArm} />
            <ArticulatedArm id={id} ref={rightArm} mirrored />
          </g>
          <text x="400" y="451" textAnchor="middle" fill="currentColor" opacity=".65" fontSize="10" letterSpacing="3">SHOULDERS &amp; UPPER BACK</text>
        </svg>
        <div className="ae-scene-controls">
          <div className="ae-control-stage">
          <p ref={sceneCaption} className="ae-scene-caption" aria-hidden={chapter === 2}>{chapter === 0 ? "A map as individual as you." : "Coordinated movement. Consistent touch."}</p>
          <div ref={pressurePanel} className="ae-live-pressure" inert={chapter !== 2} aria-hidden={chapter !== 2}>
            <div className="ae-pressure-heading"><label htmlFor="ae-live-pressure">Your pressure</label><output ref={readout} htmlFor="ae-live-pressure" aria-live="off">Medium · 38%</output></div>
            <div className="ae-touchscreen-slider" onFocusCapture={takeControl}>
              <button type="button" aria-label="Decrease pressure" onClick={()=>changePressure(scene.current.pressure - 10)}>−</button>
              <input ref={slider} id="ae-live-pressure" type="range" min="0" max="100" step="any" defaultValue="38" onPointerDown={takeControl} onInput={e=>changePressure(Number(e.currentTarget.value), true)} aria-valuetext="Medium, 38 percent"/>
              <button type="button" aria-label="Increase pressure" onClick={()=>changePressure(scene.current.pressure + 10)}>+</button>
            </div>
            <div className="ae-pressure-scale" aria-hidden="true"><span>Lighter</span><span>Deeper</span></div>
          </div>
          </div>
          <div className="ae-scene-footer">
            {!automatic && !reduced ? <button className="ae-replay-tour" type="button" onClick={replay}>↻ Replay tour</button> : <span>{reduced ? "Explore at your pace" : "Map → Move → Feel"}</span>}
            <button type="button" onClick={()=>setPlaying(p=>!p)} className="ae-motion-button" disabled={reduced}>{reduced ? "Still view" : playing ? "Ⅱ Pause" : "▷ Play"}<span className="sr-only"> animation</span></button>
          </div>
        </div>
      </div>
    </div>
  );
}
