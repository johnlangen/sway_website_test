// The two Aescape arms drawn in SVG, moved by positionArm (simple two-link reach). Ported as is from
// the Spavia site's Fishers Aescape page (12/10/2026, ~/spavia-website src/components/aescape/), for
// Sway's /aescape (John 12/11/2026). Neutral studio greys, no brand colors.
import type { Ref } from "react";

/** Neutral studio shades for the molded shells and polished wrist collars. */
export function ArmMaterials({ id }: { id: string }) {
  return <>
    <linearGradient id={`${id}-shell`} x1="0" y1="0" x2="0" y2="1">
      <stop stopColor="#8b8d86"/><stop offset=".12" stopColor="#bfc1b9"/>
      <stop offset=".32" stopColor="#e5e5df"/><stop offset=".46" stopColor="#fcfcf7"/>
      <stop offset=".58" stopColor="#e4e4dc"/><stop offset=".8" stopColor="#ababa2"/>
      <stop offset="1" stopColor="#797d72"/>
    </linearGradient>
    <radialGradient id={`${id}-joint`} cx=".32" cy=".23" r=".86">
      <stop stopColor="#f5f5ef"/><stop offset=".36" stopColor="#e1e1d9"/>
      <stop offset=".68" stopColor="#b1b1a8"/><stop offset=".88" stopColor="#7a7a70"/>
      <stop offset="1" stopColor="#4d4d43"/>
    </radialGradient>
    <linearGradient id={`${id}-cap`} x1=".15" y1="0" x2=".9" y2=".8">
      <stop stopColor="#e9eae3"/><stop offset=".5" stopColor="#d6d8ce"/>
      <stop offset=".82" stopColor="#a9afa0"/><stop offset="1" stopColor="#7a8371"/>
    </linearGradient>
    <linearGradient id={`${id}-wrist`} x1="0" y1=".2" x2="1" y2=".7">
      <stop stopColor="#818179"/><stop offset=".24" stopColor="#dfdfd6"/>
      <stop offset=".45" stopColor="#f5f5ed"/><stop offset=".66" stopColor="#d4d4cb"/>
      <stop offset=".88" stopColor="#919187"/><stop offset="1" stopColor="#66665c"/>
    </linearGradient>
    <linearGradient id={`${id}-collar`} x1="0" y1="0" x2="1" y2="0">
      <stop stopColor="#303532"/><stop offset=".13" stopColor="#707570"/>
      <stop offset=".23" stopColor="#eff2ed"/><stop offset=".29" stopColor="#acb0a9"/>
      <stop offset=".42" stopColor="#454b47"/><stop offset=".55" stopColor="#777c75"/>
      <stop offset=".69" stopColor="#f6f8f3"/><stop offset=".77" stopColor="#bcc0b8"/>
      <stop offset=".87" stopColor="#494e47"/><stop offset="1" stopColor="#a0a599"/>
    </linearGradient>
    <linearGradient id={`${id}-contact-shell`} x1=".2" y1="0" x2=".8" y2="1">
      <stop stopColor="#f9f9f3"/><stop offset=".35" stopColor="#e8e8df"/>
      <stop offset=".66" stopColor="#c0c0b4"/><stop offset=".86" stopColor="#8a8a7c"/>
      <stop offset="1" stopColor="#5f5f52"/>
    </linearGradient>
    <linearGradient id={`${id}-pad`} x1="0" y1="0" x2="0" y2="1">
      <stop stopColor="#bfbfb5"/><stop offset=".45" stopColor="#7e7e70"/><stop offset="1" stopColor="#3e3e33"/>
    </linearGradient>
    <radialGradient id={`${id}-contact`}>
      <stop stopColor="currentColor" stopOpacity=".05"/>
      <stop offset=".45" stopColor="currentColor" stopOpacity=".52"/>
      <stop offset=".7" stopColor="currentColor" stopOpacity=".2"/>
      <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </radialGradient>
    <radialGradient id={`${id}-shadow`}>
      <stop stopColor="black" stopOpacity=".95"/><stop offset=".48" stopColor="black" stopOpacity=".75"/>
      <stop offset="1" stopColor="black" stopOpacity="0"/>
    </radialGradient>
    <filter id={`${id}-arm-shadow`} x="-35%" y="-35%" width="170%" height="180%">
      <feDropShadow dx="2" dy="5" stdDeviation="3" floodColor="black" floodOpacity=".65"/>
    </filter>
  </>;
}

// Silhouettes follow the broad housings, narrow necks and offset wrist in the photos.
const upperShell = "M-24 -24 C-8 -37 22 -34 48 -29 C78 -24 100 -16 133 -14 C155 -14 169 -26 186 -20 C208 -13 209 13 190 24 C172 34 153 23 133 21 C100 20 77 29 48 32 C16 38 -9 34 -24 23 C-37 12 -37 -12 -24 -24Z";
const forearmShell = "M-23 -21 C-5 -34 20 -30 40 -24 C64 -17 87 -15 113 -21 C132 -26 145 -35 161 -26 C181 -14 177 12 162 22 C144 34 129 24 112 22 C84 19 63 26 42 31 C16 38 -7 32 -24 20 C-37 9 -36 -9 -23 -21Z";
const contactShell = "M-22 24 C-31 23 -42 30 -39 41 C-36 50 -21 54 -10 65 C-4 72 7 72 14 65 C25 56 40 53 40 42 C40 31 29 25 23 24 C11 32 -10 32 -22 24Z";

export function ArticulatedArm({ id, mirrored, ref }: { id: string; mirrored?: boolean; ref: Ref<SVGGElement> }) {
  const material = (name: string) => `url(#${id}-${name})`;
  const side = mirrored ? "right" : "left";
  return <g ref={ref} data-mirrored={mirrored ? "true" : undefined} transform={mirrored ? "translate(800 0) scale(-1 1)" : undefined}>
    <defs>
      <linearGradient data-part="upper-light" id={`${id}-${side}-upper-light`} href={`#${id}-shell`} gradientUnits="userSpaceOnUse" x1="92" y1="-36" x2="92" y2="36"/>
      <linearGradient data-part="forearm-light" id={`${id}-${side}-forearm-light`} href={`#${id}-shell`} gradientUnits="userSpaceOnUse" x1="77" y1="-36" x2="77" y2="36"/>
      <linearGradient data-part="collar-light" id={`${id}-${side}-collar-light`} href={`#${id}-collar`}/>
    </defs>
    <g clipPath={`url(#${id}-back)`}>
      <g data-part="contact" transform="translate(334 278)">
        <g data-part="footprint" opacity=".5">
          <path d="M-36 -27 Q0 -40 36 -27 C65 -16 62 8 39 24 L15 40 Q0 51 -15 40 L-39 24 C-62 8 -65 -16 -36 -27Z" fill={material("contact")}/>
        </g>
        <ellipse data-part="contact-shadow" rx="47" ry="28" fill={material("shadow")}/>
        <path data-part="compression" d="M-39 10 Q0 36 39 10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity=".4"/>
      </g>
    </g>
    <g filter={material("arm-shadow")}>
      <g transform="translate(132 403)">
        <path d="M-35 -9 L-39 20 Q0 39 39 20 L35 -9Z" fill={material("wrist")}/>
        <path d="M-38 16 Q0 31 38 16 L38 22 Q0 38 -38 22Z" fill="#292f2a"/>
        <ellipse rx="34" ry="20" cy="-9" fill={material("joint")}/>
        <ellipse rx="25" ry="14" cy="-10" fill="#5b5f54"/>
      </g>
      <g data-part="upper" transform="translate(132 403) rotate(-80)">
        <path d={upperShell} fill={`url(#${id}-${side}-upper-light)`} stroke="#abafa5" strokeWidth=".6"/>
        <path d="M28 23 C73 29 104 16 137 17 Q168 16 188 20 C172 34 153 23 133 21 C100 20 77 29 48 32 Q25 34 12 29Z" fill="#484c41" opacity=".18"/>
        <path d="M26 -25 C65 -28 98 -13 132 -13" fill="none" stroke="#fffff8" strokeOpacity=".4" strokeWidth="4" strokeLinecap="round"/>
        <path d="M59 -27 Q52 0 59 30 M145 -17 Q139 1 146 23" fill="none" stroke="#3c4137" strokeOpacity=".7" strokeWidth="1"/>
        <path d="M33 4 Q86 9 138 4" fill="none" stroke="#6a6e62" strokeOpacity=".3" strokeWidth=".8"/>
        <path d="M-22 -21 C-8 -31 7 -30 19 -17 Q28 0 18 20 C7 32 -10 29 -22 19 Q-34 0 -22 -21Z" fill={material("cap")}/>
        <path d="M-23 -14 Q-29 2 -18 20" fill="none" stroke="#f5f7f0" strokeWidth="1.4" opacity=".6"/>
        <ellipse cx="72" cy="16" rx="2.6" ry="1.8" fill="#565c50"/><ellipse cx="125" cy="13" rx="2.6" ry="1.8" fill="#565c50"/>
        <path d="M70 14.5 L73 14 M123 11.5 L126 11" stroke="#e8ebe3" strokeWidth=".7"/>
      </g>
      <g data-part="forearm" transform="translate(164 222) rotate(9)">
        <path d={forearmShell} fill={`url(#${id}-${side}-forearm-light)`} stroke="#b2b6ab" strokeWidth=".6"/>
        <path d="M22 25 Q70 15 109 17 C135 17 143 27 161 19 C144 34 129 24 112 22 C84 19 63 26 42 31 Q19 36 5 29Z" fill="#515749" opacity=".23"/>
        <path d="M32 -24 Q70 -13 111 -20" fill="none" stroke="#fffff8" strokeOpacity=".4" strokeWidth="3.8" strokeLinecap="round"/>
        <path d="M47 -22 Q40 2 47 30 M121 -24 Q115 -1 124 25" fill="none" stroke="#4e5246" strokeOpacity=".65" strokeWidth="1"/>
        <path d="M43 5 Q81 1 110 3" fill="none" stroke="#6b7063" strokeOpacity=".32" strokeWidth=".7"/>
        <path d="M-23 -20 Q-2 -34 17 -19 C29 -7 29 13 16 24 Q-2 35 -23 18 Q-34 0 -23 -20Z" fill={material("cap")}/>
        <path d="M-23 -13 Q-29 2 -18 19" fill="none" stroke="#fbfff6" strokeOpacity=".6" strokeWidth="1.4"/>
        <ellipse cx="55" cy="15" rx="2.4" ry="1.8" fill="#5e6356"/><ellipse cx="108" cy="12" rx="2.4" ry="1.8" fill="#5e6356"/>
        <path d="M53 13.5 L56 13 M106 10.5 L109 10" stroke="#f2f4ed" strokeWidth=".6"/>
      </g>
      <g data-part="wrist" transform="translate(334 207) rotate(-3)">
        {/* Offset housing and oval access panel, rather than a spherical joint. */}
        <path d="M-34 -32 C-23 -43 -9 -36 4 -43 C19 -48 30 -36 32 -19 L33 -4 Q28 10 8 12 L-14 6 C-39 5 -47 -17 -34 -32Z" fill={material("wrist")} stroke="#b8bcb0" strokeWidth=".5"/>
        <path d="M-32 -29 C-24 -37 -11 -30 -7 -17 Q-3 -4 -13 1 C-30 4 -40 -15 -32 -29Z" fill={material("joint")}/>
        <path d="M-34 -25 Q-40 -10 -25 -1" fill="none" stroke="#f1f3ec" strokeOpacity=".65" strokeWidth="1.5"/>
        <path d="M4 -40 Q20 -43 25 -24" fill="none" stroke="#ffffff" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round"/>
        <path d="M-17 2 Q8 12 30 0 L28 15 Q6 26 -17 15Z" fill={`url(#${id}-${side}-collar-light)`}/>
        <path d="M-17 4 Q7 15 30 2 M-17 13 Q7 24 28 13" fill="none" stroke="#e9ede4" strokeWidth=".9" opacity=".85"/>
        <path d="M-17 16 Q6 26 28 16 L25 35 Q5 45 -22 32Z" fill={material("wrist")}/>
        <path d="M-17 17 L-21 29 M25 18 L23 31" stroke="#f6f8f1" strokeOpacity=".4"/>
        {/* The hardware remains rigid; only the thin underside yields. */}
        <g data-part="cushion" transform="translate(0 59)">
          <path d="M-30 -4 Q0 -12 30 -4 Q23 7 7 13 Q0 16 -7 13 Q-23 7 -30 -4Z" fill={material("pad")}/>
        </g>
        <path d={contactShell} fill={material("contact-shell")} stroke="#ccd0c3" strokeWidth=".6"/>
        <path d="M-20 29 C-31 28 -35 35 -31 41 C-23 43 -11 51 -4 59" fill="none" stroke="#fdfff8" strokeOpacity=".8" strokeWidth="2" strokeLinecap="round"/>
        <path d="M22 30 Q34 34 32 43 Q20 51 10 61" fill="none" stroke="#707665" strokeOpacity=".45" strokeWidth="1.2"/>
        <path d="M-4 39 Q7 45 11 59" fill="none" stroke="#f3f5ed" strokeWidth="5" strokeOpacity=".25" strokeLinecap="round"/>
        <ellipse cx="21" cy="29" rx="1.7" ry="1.3" fill="#606655"/>
      </g>
    </g>
  </g>;
}

export function armParts(root: SVGGElement | null) {
  if (!root) return null;
  const part = (name: string) => root.querySelector<SVGElement>(`[data-part="${name}"]`)!;
  return { upper: part("upper"), forearm: part("forearm"), wrist: part("wrist"), cushion: part("cushion"), contact: part("contact"), footprint: part("footprint"), shadow: part("contact-shadow"), compression: part("compression"), upperLight: part("upper-light"), forearmLight: part("forearm-light"), collarLight: part("collar-light"), mirrored: root.hasAttribute("data-mirrored") };
}

/** Fixed-length links follow a surface contact point; pressure settles the pose. */
export function positionArm(parts: ReturnType<typeof armParts>, x: number, y: number, pressure: number, tilt: number) {
  if (!parts) return;
  const baseX = 132, baseY = 403, upperLength = 184, forearmLength = 154;
  const rollDegrees = tilt + pressure * 7;
  const roll = rollDegrees * Math.PI / 180;
  // Exaggerated surface displacement makes this illustration readable on phones.
  // Shells never squash or stretch; the thin contact layer compresses slightly.
  const contactY = y + pressure * 22;
  const height = 74 - pressure * 4.5;
  const wristX = x + Math.sin(roll) * height;
  const wristY = contactY - Math.cos(roll) * height;
  const dx = wristX - baseX, dy = wristY - baseY;
  const distance = Math.hypot(dx, dy);
  const cosine = Math.max(-1, Math.min(1, (distance ** 2 + upperLength ** 2 - forearmLength ** 2) / (2 * distance * upperLength)));
  const shoulder = Math.atan2(dy, dx) - Math.acos(cosine);
  const elbowX = baseX + Math.cos(shoulder) * upperLength;
  const elbowY = baseY + Math.sin(shoulder) * upperLength;
  const elbow = Math.atan2(wristY - elbowY, wristX - elbowX);
  const degrees = 180 / Math.PI;
  parts.upper.setAttribute("transform", `translate(${baseX} ${baseY}) rotate(${shoulder * degrees})`);
  parts.forearm.setAttribute("transform", `translate(${elbowX} ${elbowY}) rotate(${elbow * degrees})`);
  parts.wrist.setAttribute("transform", `translate(${wristX} ${wristY}) rotate(${rollDegrees})`);
  parts.cushion.setAttribute("transform", `translate(0 59) scale(${1 + pressure * .06} ${1 - pressure * .3})`);
  parts.contact.setAttribute("transform", `translate(${x} ${contactY + 3}) rotate(${rollDegrees})`);
  parts.footprint.setAttribute("transform", `scale(${.5 + pressure * .8})`);
  parts.footprint.setAttribute("opacity", String(.15 + pressure * .8));
  parts.shadow.setAttribute("transform", `scale(${.75 + pressure * .3} ${.65 + pressure * .35})`);
  parts.shadow.setAttribute("opacity", String(.3 + pressure * .65));
  parts.compression.setAttribute("transform", `scale(${.72 + pressure * .32})`);
  parts.compression.setAttribute("opacity", String(.12 + pressure * .72));
  parts.collarLight.setAttribute("gradientTransform", `translate(${pressure * .06} 0) rotate(${-rollDegrees * .3} .5 .5)`);
  // A fixed studio light, rather than highlights that rotate with each shell.
  const lightDirection = Math.atan2(-1, parts.mirrored ? .4 : -.4);
  for (const [gradient, angle, centre] of [[parts.upperLight, shoulder, 92], [parts.forearmLight, elbow, 77]] as const) {
    const lightX = Math.cos(lightDirection - angle) * 56;
    const lightY = Math.sin(lightDirection - angle) * 36;
    gradient.setAttribute("x1", String(centre + lightX));
    gradient.setAttribute("y1", String(lightY));
    gradient.setAttribute("x2", String(centre - lightX));
    gradient.setAttribute("y2", String(-lightY));
  }
}
