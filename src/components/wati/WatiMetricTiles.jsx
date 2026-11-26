"use client";

import { useRef } from "react";
import { ArrowRight, Info, Loader2 } from "lucide-react";
import { formatWatiNumber } from "@/lib/watiFormatters";
import { cn } from "@/lib/utils";

function pctText(part, whole) {
  if (!whole) return "0%";
  const value = (Number(part) / Number(whole)) * 100;
  return `${value >= 10 ? Math.round(value) : Math.round(value * 10) / 10}%`;
}

const TONES = {
  default: { box: "border-border/60 bg-card", value: "text-foreground", action: "text-[#C2410C]" },
  success: {
    box: "border-emerald-500/70 bg-emerald-50/60 dark:bg-emerald-950/20",
    value: "text-emerald-700 dark:text-emerald-400",
    action: "text-emerald-700 dark:text-emerald-400",
  },
  warn: {
    box: "border-[#C2410C]/70 bg-amber-50/70 dark:bg-amber-950/20",
    value: "text-[#9A3412] dark:text-orange-300",
    action: "text-[#9A3412] dark:text-orange-300",
  },
};

function Tile({ value, label, sub, action, onClick, tone = "default", pending }) {
  const t = TONES[tone];
  const Wrapper = onClick ? "button" : "div";
  return (
    <Wrapper
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex min-h-[104px] flex-col items-start rounded-xl border px-5 py-4 text-left shadow-sm transition",
        t.box,
        onClick &&
          "hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      )}
    >
      <p className={cn("text-3xl font-bold tabular-nums tracking-tight", t.value)}>
        {pending ? "…" : value}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {label}
        {sub && !pending ? <span> · {sub}</span> : null}
      </p>
      {action && !pending ? (
        <span className={cn("mt-1.5 inline-flex items-center gap-1 text-sm font-semibold", t.action)}>
          {action}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      ) : null}
    </Wrapper>
  );
}

/**
 * The one metrics row for every WATI campaigns view (All, several selected, one campaign).
 * Same 8 tiles in the same order; counts are people (one per person across the campaigns).
 *
 * metrics:      wati_audience.metrics payload ({ people, response_rate, oldest_waiting_hours })
 * loading:      a request is in flight — the last numbers stay on screen with a small spinner
 * onTileClick:  (key) => void for "replied" | "read" | "failed" | "not_responded"
 * listActions:  Read / Failed / Not responded filter the list below (off on the All view)
 */
export default function WatiMetricTiles({
  metrics,
  loading,
  error,
  onTileClick,
  listActions = true,
  scopeLabel,
  className = "",
}) {
  // Stale-while-loading: keep the last good numbers so the row never flashes to "…".
  const lastRef = useRef(null);
  if (metrics) lastRef.current = metrics;
  const shown = metrics || lastRef.current;
  const pending = !shown;

  const people = shown?.people || {};
  const delivered = Number(people.delivered) || 0;
  const click = (key, enabled = true) => (onTileClick && enabled ? () => onTileClick(key) : undefined);
  const listClick = (key, n) => click(key, listActions && Number(n) > 0);

  return (
    <section className={cn("space-y-2", className)} aria-busy={loading || undefined}>
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-foreground">{scopeLabel || "Overview"}</h2>
        <span
          className="inline-flex text-muted-foreground"
          title="Counts are people: someone messaged by several of these campaigns counts once, with their best result (replied > read > delivered > sent > failed)."
        >
          <Info className="h-3.5 w-3.5" aria-hidden />
        </span>
        {loading && !pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Updating" />
        ) : null}
        {error && !loading ? <span className="text-xs text-destructive">{error}</span> : null}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Tile
          pending={pending}
          value={formatWatiNumber(people.sent)}
          label="Sent"
          sub={`${formatWatiNumber(people.total)} people`}
        />
        <Tile
          pending={pending}
          value={formatWatiNumber(people.delivered)}
          label="Delivered"
          sub={`${pctText(people.delivered, people.total)} of people`}
        />
        <Tile
          pending={pending}
          value={formatWatiNumber(people.read)}
          label="Read"
          sub={`${pctText(people.read, delivered)} of delivered`}
          action={listActions && people.read ? "View list" : null}
          onClick={listClick("read", people.read)}
        />
        <Tile
          pending={pending}
          tone="success"
          value={formatWatiNumber(people.responded)}
          label="Replied"
          sub={`${pctText(people.responded, delivered)} of delivered`}
          action={people.responded ? "View responded leads" : null}
          onClick={click("replied", Number(people.responded) > 0)}
        />
        <Tile
          pending={pending}
          value={formatWatiNumber(people.failed)}
          label="Failed"
          sub="never delivered"
          action={listActions && people.failed ? "View list" : null}
          onClick={listClick("failed", people.failed)}
        />
        <Tile
          pending={pending}
          value={formatWatiNumber(people.not_responded)}
          label="Not responded"
          sub="delivered, no reply"
          action={listActions && people.not_responded ? "View list" : null}
          onClick={listClick("not_responded", people.not_responded)}
        />
        <Tile
          pending={pending}
          value={`${shown?.response_rate ?? 0}%`}
          label="Response rate"
          sub="replied ÷ delivered"
        />
      </div>
    </section>
  );
}
