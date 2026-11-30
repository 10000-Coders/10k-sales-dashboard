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
        "flex min-h-[112px] min-w-0 flex-col justify-between rounded-xl border px-4 py-3.5 text-left shadow-sm transition",
        t.box,
        onClick &&
          "hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      )}
    >
      <div className="min-w-0">
        <p className={cn("text-2xl font-bold tabular-nums tracking-tight xl:text-[1.65rem]", t.value)}>
          {pending ? "…" : value}
        </p>
        <p className="mt-1 truncate text-xs leading-snug text-muted-foreground sm:text-sm" title={sub ? `${label} · ${sub}` : label}>
          <span className="font-medium text-foreground/80">{label}</span>
          {sub && !pending ? <span> · {sub}</span> : null}
        </p>
      </div>
      {action && !pending ? (
        <span className={cn("mt-2 inline-flex max-w-full items-center gap-1 truncate text-xs font-semibold sm:text-sm", t.action)}>
          <span className="truncate">{action}</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </span>
      ) : (
        <span className="mt-2 h-5" aria-hidden />
      )}
    </Wrapper>
  );
}

/**
 * Metrics row: actual campaign totals (Sent / Delivered / Read / Replied / Failed /
 * Not responded) — the same numbers as the Campaigns table, not unique-people counts.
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

  const counts = shown?.people || {};
  const total = Number(counts.total) || 0;
  const delivered = Number(counts.delivered) || 0;
  const click = (key, enabled = true) => (onTileClick && enabled ? () => onTileClick(key) : undefined);
  const listClick = (key, n) => click(key, listActions && Number(n) > 0);

  return (
    <section className={cn("space-y-2", className)} aria-busy={loading || undefined}>
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-foreground">{scopeLabel || "Overview"}</h2>
        <span
          className="inline-flex text-muted-foreground"
          title={
            shown?.countMode === "wati_overview"
              ? "Totals from WATI for this period (same as the WATI dashboard cards)."
              : "Actual totals from the selected campaigns (same as the Campaigns table). A contact in several campaigns is counted in each."
          }
        >
          <Info className="h-3.5 w-3.5" aria-hidden />
        </span>
        {loading && !pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Updating" />
        ) : null}
        {error && !loading ? <span className="text-xs text-destructive">{error}</span> : null}
      </div>
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="grid min-w-[720px] grid-cols-6 gap-3">
          <Tile
            pending={pending}
            value={formatWatiNumber(counts.sent)}
            label="Sent"
            sub={`${formatWatiNumber(total)} total`}
          />
          <Tile
            pending={pending}
            value={formatWatiNumber(counts.delivered)}
            label="Delivered"
            sub={`${pctText(counts.delivered, total)} of total`}
          />
          <Tile
            pending={pending}
            value={formatWatiNumber(counts.read)}
            label="Read"
            sub={`${pctText(counts.read, delivered)} of delivered`}
            action={listActions && counts.read ? "View list" : null}
            onClick={listClick("read", counts.read)}
          />
          <Tile
            pending={pending}
            tone="success"
            value={formatWatiNumber(counts.responded)}
            label="Replied"
            sub={`${pctText(counts.responded, delivered)} of delivered`}
            action={counts.responded ? "View responded leads" : null}
            onClick={click("replied", Number(counts.responded) > 0)}
          />
          <Tile
            pending={pending}
            value={formatWatiNumber(counts.failed)}
            label="Failed"
            sub="never delivered"
            action={listActions && counts.failed ? "View list" : null}
            onClick={listClick("failed", counts.failed)}
          />
          <Tile
            pending={pending}
            value={formatWatiNumber(counts.not_responded)}
            label="Not responded"
            sub="delivered, no reply"
            action={listActions && counts.not_responded ? "View list" : null}
            onClick={listClick("not_responded", counts.not_responded)}
          />
        </div>
      </div>
    </section>
  );
}
