"use client";

import { Button } from "@/components/ui/button";
import { FileText, MessageCircle, Users } from "lucide-react";

const DATE_INPUT_CLASS =
  "h-10 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function StatCard({ icon: Icon, value, label }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <div className="text-xl font-semibold tabular-nums text-foreground">{value}</div>
        <div className="text-sm text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}

const DEFAULT_LABELS = { leads: "Meta leads", instant_form: "Forms", whatsapp: "WhatsApp" };

export default function CampaignsStatHeader({
  totals,
  labels = DEFAULT_LABELS,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onPresetDays,
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard icon={Users} value={totals.leads ?? 0} label={labels.leads} />
        <StatCard icon={FileText} value={totals.instant_form ?? 0} label={labels.instant_form} />
        <StatCard
          icon={MessageCircle}
          value={(totals.whatsapp_ad ?? 0) + (totals.whatsapp ?? 0)}
          label={labels.whatsapp}
        />
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-3">
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          From
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => onDateFromChange(e.target.value)}
            className={DATE_INPUT_CLASS}
            title="One date alone filters that day only"
          />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          To
          <input
            type="date"
            value={dateTo}
            onChange={(e) => onDateToChange(e.target.value)}
            className={DATE_INPUT_CLASS}
          />
        </label>
        <div className="flex flex-wrap gap-1.5 pb-0.5">
          <Button type="button" size="sm" variant="outline" onClick={() => onPresetDays(1)}>
            Today
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => onPresetDays(7)}>
            7 days
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => onPresetDays(14)}>
            14 days
          </Button>
        </div>
      </div>
    </div>
  );
}
