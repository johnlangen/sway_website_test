"use client";
// The delivery date for a gift, as a calendar of the days it can be sent (the Spavia site's
// GiftDateCalendar, 12/13/2026; here 12/14). It replaces the browser's own date box in the one-page
// checkout: iPhones do not hold that box to its first and last day (WebKit bug 225639), so a buyer
// could pick a day we cannot send on and only hear at Continue. Here a day that cannot be chosen is
// not a button at all.

const DAY = 86400000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const longDay = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

/** `first` and `last`: the days that can be chosen, as YYYY-MM-DD, both included */
export default function GiftDateCalendar({
  first,
  last,
  value,
  onChange,
}: {
  first: string;
  last: string;
  value: string;
  onChange: (date: string) => void;
}) {
  const start = Date.parse(first);
  const end = Date.parse(last);
  // One block per month, each from the week of its first day that can be chosen to the week of its last
  const months: { key: string; title: string; cells: (string | null)[] }[] = [];
  for (let time = start; time <= end; ) {
    const day = new Date(time);
    const month = day.getUTCMonth();
    const monthEnd = Math.min(end, Date.UTC(day.getUTCFullYear(), month + 1, 0));
    const from = time - day.getUTCDay() * DAY;
    const to = monthEnd + (6 - new Date(monthEnd).getUTCDay()) * DAY;
    const cells: (string | null)[] = [];
    for (let cell = from; cell <= to; cell += DAY) cells.push(new Date(cell).getUTCMonth() === month ? iso(cell) : null);
    months.push({
      key: iso(time).slice(0, 7),
      title: day.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
      cells,
    });
    time = monthEnd + DAY;
  }
  return (
    <div role="group" aria-label="Delivery date" className="max-w-xs">
      {months.map((month) => (
        <div key={month.key} className="mt-4 first:mt-1">
          <p className="text-sm font-semibold">{month.title}</p>
          <div aria-hidden="true" className="mt-2 grid grid-cols-7 text-center text-xs text-[#113D33]/75">
            {["S", "M", "T", "W", "T", "F", "S"].map((letter, i) => (
              <span key={i}>{letter}</span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-y-1">
            {month.cells.map((date, i) =>
              !date ? (
                <span key={i} />
              ) : date < first || date > last ? (
                <span key={i} aria-hidden="true" className="flex min-h-11 items-center justify-center text-sm text-[#113D33]/25">
                  {Number(date.slice(8))}
                </span>
              ) : (
                <button
                  key={i}
                  type="button"
                  aria-label={longDay(date)}
                  aria-pressed={date === value}
                  onClick={() => onChange(date)}
                  className={`flex min-h-11 items-center justify-center rounded-full text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A776D] ${
                    date === value ? "bg-[#113D33] font-semibold text-white" : "text-[#113D33] hover:bg-[#EBE4D1]"
                  }`}
                >
                  {Number(date.slice(8))}
                </button>
              ),
            )}
          </div>
        </div>
      ))}
      <p aria-live="polite" className="mt-3 text-sm text-[#113D33]/80">
        {value >= first && value <= last ? longDay(value) : "Choose a day."}
      </p>
    </div>
  );
}
