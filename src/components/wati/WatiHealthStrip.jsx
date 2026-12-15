"use client";

import { Button } from "@/components/ui/button";
import { formatClock, formatWatiTime, quietHoursActive } from "@/lib/watiLabels";
import { Loader2 } from "lucide-react";

const STOPPED_AFTER_S = 120;

export default function WatiHealthStrip({ health, settings, usage, loading, error, onRetry }) {
  if (loading && !health) {
    return (
      <div className="flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Checking WhatsApp sender…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
        <span>{error}</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }

  const age = health?.worker_heartbeat_age_s;
  const stopped = age == null || age > STOPPED_AFTER_S;
  const quiet = quietHoursActive(settings);
  const limit = Number(usage?.limit || settings?.monthly_api_limit || 0);
  const used = Number(usage?.used || 0);
  const paused = Boolean(settings?.pause_on_limit && limit > 0 && used >= limit);

  let tone = "border-emerald-200 bg-emerald-50 text-emerald-900";
  let message = "Sender is running.";
  if (stopped) {
    tone = "border-red-200 bg-red-50 text-red-900";
    message = "Sender has stopped. Waiting messages will stay waiting.";
  } else if (paused) {
    tone = "border-amber-200 bg-amber-50 text-amber-950";
    message = "Sending is paused because the monthly WhatsApp limit is reached.";
  } else if (quiet) {
    tone = "border-amber-200 bg-amber-50 text-amber-950";
    message = `Quiet hours — messages will send after ${formatClock(settings?.quiet_end || "08:30")}.`;
  }

  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${tone}`}>
      <p className="font-medium">{message}</p>
      <p className="mt-1 text-xs opacity-80">
        Messages waiting: {health?.queue_pending ?? 0}
        {" · "}
        Last WhatsApp update: {formatWatiTime(health?.last_webhook_at)}
      </p>
    </div>
  );
}
