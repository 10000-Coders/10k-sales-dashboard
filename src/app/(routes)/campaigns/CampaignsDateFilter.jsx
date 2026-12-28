"use client";

import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

/** Day-count windows, not PeriodPresets' named calendar periods (today/this week/...) —
 * Campaigns deliberately has no "All time" option (unbounded query-load risk). */
const PRESET_DAYS = [
  { days: 1, label: "Today" },
  { days: 7, label: "7 days" },
  { days: 14, label: "14 days" },
];

function monthStartIso(date = new Date()) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1, 12);
  return first.toISOString().slice(0, 10);
}

function daysAgoIso(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function todayIso() {
  return daysAgoIso(0);
}

/** Same compact row shape as the dashboard's PeriodPresets — no boxed card,
 * and the active preset is actually highlighted. */
export default function CampaignsDateFilter({
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onPresetDays,
  onPresetMonth,
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="campaigns-date-from" className="sr-only">
        Start date
      </label>
      <Input
        id="campaigns-date-from"
        type="date"
        value={dateFrom}
        onChange={(e) => onDateFromChange(e.target.value)}
        className="h-9 w-auto"
        title="One date alone filters that day only"
        aria-label="Start date"
      />
      <span className="text-muted-foreground">to</span>
      <label htmlFor="campaigns-date-to" className="sr-only">
        End date
      </label>
      <Input
        id="campaigns-date-to"
        type="date"
        value={dateTo}
        onChange={(e) => onDateToChange(e.target.value)}
        className="h-9 w-auto"
        aria-label="End date"
      />
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Date range preset">
        <button
          type="button"
          role="tab"
          aria-selected={dateFrom === monthStartIso() && dateTo === todayIso()}
          onClick={onPresetMonth}
          className={cn(
            "rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
            dateFrom === monthStartIso() && dateTo === todayIso()
              ? "border-primary bg-primary text-primary-foreground"
              : "border-input bg-background hover:bg-muted"
          )}
        >
          This month
        </button>
        {PRESET_DAYS.map((p) => {
          const active = dateFrom === daysAgoIso(p.days - 1) && dateTo === todayIso();
          return (
            <button
              key={p.days}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onPresetDays(p.days)}
              className={cn(
                "rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-background hover:bg-muted"
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
