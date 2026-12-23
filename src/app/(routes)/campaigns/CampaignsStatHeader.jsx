"use client";

import { ArrowRight, FileText, MessageCircle, RotateCcw } from "lucide-react";

function SummaryCard({ icon: Icon, value, label, hint, onClick, loading }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-h-[96px] items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xl font-semibold tabular-nums text-foreground">
          {loading ? "—" : value}
        </span>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden="true" />
    </button>
  );
}

export default function CampaignsStatHeader({
  totals,
  repeatCount,
  multiCounselorCount,
  summaryLoading,
  onShowCampaigns,
  onShowRepeats,
  onShowMultiCounselor,
}) {
  const campaignLeads = (totals.instant_form ?? 0) + (totals.whatsapp_ad ?? 0);

  return (
    <section aria-label="Management summary" className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <h2 className="text-sm font-semibold text-foreground">At a glance</h2>
        <p className="text-xs text-muted-foreground">Counts follow the selected date range</p>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <SummaryCard
          icon={FileText}
          value={campaignLeads}
          loading={summaryLoading}
          label="Leads from forms and ads"
          hint="Open campaign results"
          onClick={onShowCampaigns}
        />
        <SummaryCard
          icon={RotateCcw}
          value={repeatCount ?? 0}
          loading={repeatCount === null}
          label="Repeat enquiries"
          hint="Same phone came in again"
          onClick={onShowRepeats}
        />
        <SummaryCard
          icon={MessageCircle}
          value={multiCounselorCount ?? 0}
          loading={multiCounselorCount === null}
          label="Chats across counselors"
          hint="One person messaged multiple numbers"
          onClick={onShowMultiCounselor}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">New leads by source:</span>
        <span className="rounded-full bg-muted/60 px-2.5 py-1">
          Instant Forms <span className="font-semibold tabular-nums text-foreground">{summaryLoading ? "—" : totals.instant_form ?? 0}</span>
        </span>
        <span className="rounded-full bg-muted/60 px-2.5 py-1">
          WhatsApp Ads <span className="font-semibold tabular-nums text-foreground">{summaryLoading ? "—" : totals.whatsapp_ad ?? 0}</span>
        </span>
        <span className="rounded-full bg-muted/60 px-2.5 py-1">
          WhatsApp messages <span className="font-semibold tabular-nums text-foreground">{summaryLoading ? "—" : totals.whatsapp ?? 0}</span>
        </span>
      </div>
    </section>
  );
}
