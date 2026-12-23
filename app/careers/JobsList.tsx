"use client";

import { useMemo, useState } from "react";
import type { OpenJob } from "@/lib/careers";

/**
 * Open roles with filters (John 12/23): job title and location checkboxes with counts, like the
 * Discovered careers page. Nothing ticked = every role. Locations group by state; "+" opens the
 * cities. Tracked by click (data-track careers-filter-*, careers-apply-<title>).
 */
const STATES: Record<string, string> = { CO: "Colorado", TX: "Texas", DC: "Washington, DC", VA: "Virginia", MD: "Maryland" };

const box =
  "h-5 w-5 shrink-0 rounded border-[#113D33]/40 text-[#113D33] focus:ring-2 focus:ring-[#113D33]/30 focus:ring-offset-1";
const count = "ml-auto min-w-[2rem] rounded bg-[#D7E5DD] px-2 py-0.5 text-center text-xs font-semibold text-[#113D33]";
const head = "text-xs font-semibold uppercase tracking-[0.3em] text-[#4A776D]";

function toggle(list: string[], v: string) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export default function JobsList({ jobs }: { jobs: OpenJob[] }) {
  const [titles, setTitles] = useState<string[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [open, setOpen] = useState<string[]>([]);

  const titleCounts = useMemo(() => {
    const m = new Map<string, number>();
    jobs.forEach((j) => m.set(j.title, (m.get(j.title) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [jobs]);

  const stateGroups = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    jobs.forEach((j) => {
      const s = j.state || "CO";
      const c = m.get(s) ?? new Map<string, number>();
      c.set(j.city || "Denver", (c.get(j.city || "Denver") ?? 0) + 1);
      m.set(s, c);
    });
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [jobs]);

  const shown = jobs.filter(
    (j) =>
      (titles.length === 0 || titles.includes(j.title)) &&
      (states.length === 0 && cities.length === 0 ? true : states.includes(j.state) || cities.includes(`${j.state}|${j.city}`)),
  );

  return (
    <div>
      <div className="border-y border-[#113D33]/15 py-8">
        <h3 className="text-2xl font-semibold tracking-tight">Filter jobs</h3>
        <div className="mt-6 grid gap-8 sm:grid-cols-2">
          <fieldset>
            <legend className={head}>Job title</legend>
            <ul className="mt-4 space-y-3">
              {titleCounts.map(([t, n]) => (
                <li key={t}>
                  <label className="flex cursor-pointer items-center gap-3" data-track={`careers-filter-title ${t}`}>
                    <input type="checkbox" className={box} checked={titles.includes(t)} onChange={() => setTitles((l) => toggle(l, t))} />
                    <span>{t}</span>
                    <span className={count} aria-label={`${n} ${n === 1 ? "opening" : "openings"}`}>{n}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <fieldset>
            <legend className={head}>Locations</legend>
            <ul className="mt-4 space-y-3">
              {stateGroups.map(([s, cityMap]) => {
                const n = [...cityMap.values()].reduce((a, b) => a + b, 0);
                const name = STATES[s] ?? s;
                const expanded = open.includes(s);
                return (
                  <li key={s}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-label={`${expanded ? "Hide" : "Show"} cities in ${name}`}
                        onClick={() => setOpen((l) => toggle(l, s))}
                        data-track={`careers-filter-expand ${s}`}
                        className="flex h-6 w-6 items-center justify-center rounded text-lg leading-none text-[#113D33] hover:bg-[#113D33]/10"
                      >
                        {expanded ? "−" : "+"}
                      </button>
                      <label className="flex flex-1 cursor-pointer items-center gap-3" data-track={`careers-filter-state ${s}`}>
                        <input type="checkbox" className={box} checked={states.includes(s)} onChange={() => setStates((l) => toggle(l, s))} />
                        <span>{name}</span>
                        <span className={count} aria-label={`${n} ${n === 1 ? "opening" : "openings"}`}>{n}</span>
                      </label>
                    </div>
                    {expanded && (
                      <ul className="ml-8 mt-3 space-y-3">
                        {[...cityMap.entries()].map(([c, cn]) => {
                          const key = `${s}|${c}`;
                          return (
                            <li key={key}>
                              <label className="flex cursor-pointer items-center gap-3" data-track={`careers-filter-city ${c}`}>
                                <input type="checkbox" className={box} checked={cities.includes(key)} onChange={() => setCities((l) => toggle(l, key))} />
                                <span>{c}</span>
                                <span className={count} aria-label={`${cn} ${cn === 1 ? "opening" : "openings"}`}>{cn}</span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        </div>
      </div>

      <ul className="mt-8 space-y-3" aria-live="polite">
        {shown.map((j) => (
          <li
            key={j.id}
            className="flex flex-col gap-4 rounded-2xl bg-white p-6 shadow-[0_10px_30px_-15px_rgba(17,61,51,0.18)] sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="text-xl font-semibold">{j.title}</p>
              <p className="mt-1 text-sm text-[#113D33]/75">Sway · {j.city || "Denver"}, {j.state || "CO"}</p>
            </div>
            <a
              href={j.url}
              target="_blank"
              rel="noopener noreferrer"
              data-track={`careers-apply ${j.title}`}
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#113D33] px-7 py-3 font-semibold text-white transition hover:bg-[#0c2a23]"
            >
              Apply<span className="sr-only"> for {j.title} (opens in new tab)</span>
            </a>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="rounded-2xl bg-white p-6 text-[#113D33]/80">No openings match those filters. Clear a box to see more.</li>
        )}
      </ul>
    </div>
  );
}
