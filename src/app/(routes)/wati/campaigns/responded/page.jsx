"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useDispatch, useSelector } from "react-redux";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import withPrivateAuth from "@/components/withPrivateAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CampaignMultiSelect,
  FilterSingleSelect,
  SourceMultiSelect,
  TEXT_REPLY_OPTION,
  WATI_DATE_PRESETS,
} from "@/components/wati/CampaignWorkspaceFilters";
import { DonutCard, buildChartConfig } from "@/components/wati/DonutCard";
import CampaignChips from "@/components/wati/CampaignChips";
import CampaignRecipientsTable from "@/components/wati/CampaignRecipientsTable";
import RecipientDetailDrawer from "@/components/wati/RecipientDetailDrawer";
import { Input } from "@/components/ui/input";
import { colorForIndex } from "@/components/ui/chart-pie";
import { getInquirySourceLabel } from "@/constants/leadInquirySource";
import {
  closeRecipientDrawer,
  exportRecipients,
  fetchOverview,
  fetchRecipientDrawer,
  fetchResponsesList,
  fetchResponsesSummary,
  openRecipientDrawer,
} from "@/redux/features/wati/watiSlice";
import { formatWatiNumber } from "@/lib/watiFormatters";
import {
  PERIOD_SCOPE,
  WATI_MAX_RANGE_DAYS,
  clampWatiRange,
  watiDayKey,
} from "@/lib/watiConstants";
import { todayStr } from "@/lib/dateUtils";
import { getWatiRangeForPreset } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
const NONE_ONLY = "none";

// The API returns campaign created times as real instants, and the backend buckets
// campaigns by the WATI account's calendar day (the same day WATI's dashboard shows).
// watiDayKey buckets the same way, independent of the viewer's browser timezone.
function inDateRange(createdAt, dateFrom, dateTo) {
  const day = watiDayKey(createdAt);
  if (!day) return true; // unknown date stays visible until metadata loads
  if (dateFrom && day < dateFrom) return false;
  if (dateTo && day > dateTo) return false;
  return true;
}

// Reply colours: Interested green, typed text blue, Not interested red, others orange/palette.
function replyColor(entry, index) {
  const label = String(entry.label || "").toLowerCase();
  if (entry.kind === "text") return "#2563EB";
  if (label.includes("not interest")) return "#DC2626";
  if (label.includes("interest")) return "#15803D";
  if (label.includes("info") || label.includes("more")) return "#D97706";
  return colorForIndex(index + 4);
}

function sourceColor(index) {
  const palette = ["#C2410C", "#2563EB", "#15803D", "#D97706", "#7C3AED", "#0891B2", "#DB2777", "#4F46E5"];
  return palette[index % palette.length];
}

function useFilters() {
  const searchParams = useSearchParams();
  return useMemo(() => {
    const get = (key) => searchParams?.get(key);
    const ids = (get("campaign") || "").split(",").filter(Boolean);
    const onlyRaw = get("only"); // null = all, "none" = none, "a,b" = subset
    let onlyMode = "all";
    let only = [];
    if (onlyRaw === NONE_ONLY) onlyMode = "none";
    else if (onlyRaw != null && onlyRaw !== "") {
      onlyMode = "subset";
      only = onlyRaw.split(",").filter(Boolean);
    }
    const preset = get("preset") || "last30";
    const fallback = getWatiRangeForPreset(preset === "custom" ? "last30" : preset);
    // Old / hand-edited links may carry a longer range: keep its end, trim the start.
    const urlRange = clampWatiRange(get("date_from") || fallback.from, get("date_to") || fallback.to, "to");
    return {
      ids,
      // "period" = every campaign in date_from..date_to (no ids in the URL); the page loads
      // the list for the picker and the API resolves the same list server-side.
      scope: get("scope") === PERIOD_SCOPE ? PERIOD_SCOPE : "",
      onlyMode,
      only,
      source: get("source") || "",
      replyChoice: get("reply_choice") || "",
      preset,
      dateFrom: urlRange.from,
      dateTo: urlRange.to,
      page: Math.max(Number(get("page")) || 1, 1),
      ordering: get("ordering") || "-last_activity",
    };
  }, [searchParams]);
}

/** Always responded — this page is Responded leads only. */
function apiFilters(activeIds, f) {
  // Whole period selected: send the period, not every id (short URLs, no campaign cap).
  const wholePeriod = f.scope === PERIOD_SCOPE && f.onlyMode === "all";
  return {
    ids: wholePeriod ? [] : activeIds,
    scope: wholePeriod ? PERIOD_SCOPE : "",
    source: f.source,
    wa_response: "responded",
    reply_choice: f.replyChoice,
    date_from: f.dateFrom,
    date_to: f.dateTo,
  };
}

function PerCampaignTable({ data, loading }) {
  const buttons = data?.buttons || [];
  const rows = data?.rows || [];
  const total = data?.total;
  const cell = "px-4 py-3 text-right tabular-nums whitespace-nowrap";
  const colCount = 4 + buttons.length;
  return (
    <div className="max-h-[420px] overflow-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="sticky top-0 z-10 bg-muted/95 text-xs text-muted-foreground backdrop-blur">
          <tr>
            <th className="px-4 py-3 text-left font-medium">Campaign</th>
            <th className={cn(cell, "font-medium")}>Delivered</th>
            <th className={cn(cell, "font-medium")}>Responded</th>
            {buttons.map((b) => (
              <th key={b} className={cn(cell, "font-medium")}>
                {b}
              </th>
            ))}
            <th className={cn(cell, "font-medium")}>Typed a text</th>
          </tr>
        </thead>
        <tbody>
          {loading && !rows.length ? (
            <tr>
              <td colSpan={colCount} className="py-8 text-center text-muted-foreground">
                <Loader2 className="mx-auto h-5 w-5 animate-spin" />
              </td>
            </tr>
          ) : null}
          {rows.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="max-w-[320px] truncate px-4 py-3" title={r.name}>
                {r.name}
              </td>
              <td className={cell}>{formatWatiNumber(r.delivered)}</td>
              <td className={cell}>
                <span className="font-semibold">{formatWatiNumber(r.responded)}</span>{" "}
                <span className="text-muted-foreground">({r.responded_pct}%)</span>
              </td>
              {buttons.map((b, i) => (
                <td
                  key={b}
                  className={cn(cell, i === 0 && Number(r.buttons?.[b]) > 0 && "font-semibold text-emerald-700")}
                >
                  {formatWatiNumber(r.buttons?.[b] || 0)}
                </td>
              ))}
              <td className={cell}>{formatWatiNumber(r.typed)}</td>
            </tr>
          ))}
          {total && rows.length > 1 ? (
            <tr className="border-t bg-muted/40 font-semibold">
              <td className="px-4 py-3">Total</td>
              <td className={cell}>{formatWatiNumber(total.delivered)}</td>
              <td className={cell}>{formatWatiNumber(total.responded)}</td>
              {buttons.map((b, i) => (
                <td key={b} className={cn(cell, i === 0 && "text-emerald-700")}>
                  {formatWatiNumber(total.buttons?.[b] || 0)}
                </td>
              ))}
              <td className={cell}>{formatWatiNumber(total.typed)}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function RespondedLeadsInner() {
  const dispatch = useDispatch();
  const router = useRouter();
  const searchParams = useSearchParams();
  const f = useFilters();
  const summary = useSelector((s) => s.wati.responses.summary);
  const list = useSelector((s) => s.wati.responses.list);
  const exporting = useSelector((s) => s.wati.responses.exporting);
  const exportError = useSelector((s) => s.wati.responses.exportError);
  const drawer = useSelector((s) => s.wati.drawer);

  /** Update URL params (null/"" removes). Any filter change goes back to page 1. */
  const setParams = useCallback(
    (updates, { keepPage = false } = {}) => {
      const q = new URLSearchParams(searchParams?.toString() || "");
      Object.entries(updates).forEach(([key, value]) => {
        if (value == null || value === "") q.delete(key);
        else q.set(key, String(value));
      });
      if (!keepPage) q.delete("page");
      router.replace(`/wati/campaigns/responded?${q}`, { scroll: false });
    },
    [router, searchParams]
  );

  const data = summary.data;
  const campaigns = data?.campaigns || [];
  // Campaign-sum replies — matches the main campaigns page Replied tile.
  const respondedCount = data?.responded_vs_not?.responded ?? null;
  const uniqueResponded = data?.unique_responded ?? data?.per_campaign?.unique?.responded ?? null;
  // Back to the campaigns page with the same campaigns and period it was opened from
  // (no ids = every campaign in the period).
  const backHref = useMemo(() => {
    const q = new URLSearchParams();
    if (f.scope !== PERIOD_SCOPE && f.ids.length) q.set("campaign", f.ids.join(","));
    if (f.preset) q.set("preset", f.preset);
    if (f.dateFrom) q.set("date_from", f.dateFrom);
    if (f.dateTo) q.set("date_to", f.dateTo);
    const qs = q.toString();
    return qs ? `/wati/campaigns?${qs}` : "/wati/campaigns";
  }, [f.scope, f.ids, f.preset, f.dateFrom, f.dateTo]);

  // Remember name + created_at for the full URL selection (survives date / subset narrowing).
  const campaignMetaRef = useRef({});
  campaigns.forEach((c) => {
    const id = String(c.id);
    campaignMetaRef.current[id] = {
      name: c.name || campaignMetaRef.current[id]?.name || id,
      created_at: c.created_at || campaignMetaRef.current[id]?.created_at || null,
    };
  });
  (data?.per_campaign?.rows || []).forEach((c) => {
    const id = String(c.id);
    campaignMetaRef.current[id] = {
      name: c.name || campaignMetaRef.current[id]?.name || id,
      created_at: c.created_at || campaignMetaRef.current[id]?.created_at || null,
    };
  });

  // Period scope: load the period's campaigns (same WATI-window list as the main page)
  // for the picker and the "No campaigns" state. Requests themselves send scope=period.
  const periodKey = `${f.dateFrom}|${f.dateTo}`;
  const [periodList, setPeriodList] = useState({ key: "", ids: [] });
  const periodRequestRef = useRef(0);
  useEffect(() => {
    if (f.scope !== PERIOD_SCOPE || periodList.key === periodKey) return;
    const requestId = ++periodRequestRef.current;
    dispatch(fetchOverview({ date_from: f.dateFrom, date_to: f.dateTo, page: 1 }))
      .unwrap()
      .then((res) => {
        if (requestId !== periodRequestRef.current) return; // a newer period was picked
        const rows = res?.results || [];
        rows.forEach((r) => {
          const id = String(r.id);
          campaignMetaRef.current[id] = {
            name: r.name || campaignMetaRef.current[id]?.name || id,
            created_at: r.created_at || campaignMetaRef.current[id]?.created_at || null,
          };
        });
        setPeriodList({ key: periodKey, ids: rows.map((r) => String(r.id)).filter(Boolean) });
      })
      .catch(() => {
        if (requestId === periodRequestRef.current) setPeriodList({ key: periodKey, ids: [] });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, f.scope, periodKey]);
  const periodLoading = f.scope === PERIOD_SCOPE && periodList.key !== periodKey;
  const baseIds = useMemo(
    () => (f.scope === PERIOD_SCOPE ? (periodLoading ? [] : periodList.ids) : f.ids),
    [f.scope, f.ids, periodLoading, periodList.ids]
  );

  const inRangeIds = useMemo(() => {
    return baseIds.filter((id) =>
      inDateRange(campaignMetaRef.current[id]?.created_at, f.dateFrom, f.dateTo)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseIds, f.dateFrom, f.dateTo, campaigns, data?.per_campaign?.rows]);

  const campaignOptions = useMemo(
    () =>
      inRangeIds.map((id) => ({
        value: id,
        label: campaignMetaRef.current[id]?.name || id,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inRangeIds, campaigns]
  );

  const selectedCampaigns = useMemo(() => {
    if (f.onlyMode === "none") return [];
    if (f.onlyMode === "subset") return f.only.filter((id) => inRangeIds.includes(id));
    return inRangeIds;
  }, [f.onlyMode, f.only, inRangeIds]);

  const activeIds = selectedCampaigns;
  const filters = useMemo(() => apiFilters(activeIds, f), [activeIds, f]);
  const filtersKey = JSON.stringify(filters);
  // With scope=period the filters carry no ids, so they don't change when the period's
  // campaign list finishes loading — the fetches must also re-run when it becomes ready.
  const hasCampaigns = activeIds.length > 0;

  useEffect(() => {
    if (!hasCampaigns) return;
    dispatch(fetchResponsesSummary(filters));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, filtersKey, hasCampaigns]);

  useEffect(() => {
    if (!hasCampaigns) return;
    dispatch(fetchResponsesList({ ...filters, page: f.page, page_size: PAGE_SIZE, ordering: f.ordering }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, filtersKey, hasCampaigns, f.page, f.ordering]);

  // First visit with no dates in the URL → write the default period once.
  useEffect(() => {
    if (searchParams?.get("date_from") || searchParams?.get("date_to")) return;
    if (!f.ids.length && f.scope !== PERIOD_SCOPE) return;
    setParams({ preset: f.preset, date_from: f.dateFrom, date_to: f.dateTo }, { keepPage: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.ids.join(","), f.scope]);

  const handleCampaignsChange = useCallback(
    (values) => {
      if (!values.length) {
        setParams({ only: NONE_ONLY });
        return;
      }
      const allSelected =
        values.length === inRangeIds.length && inRangeIds.every((id) => values.includes(id));
      setParams({ only: allSelected ? "" : values.join(",") });
    },
    [setParams, inRangeIds]
  );

  // A new period means a new campaign list: switch to the whole period (scope=period).
  // The old `campaign` ids only covered the period the page was opened with, so filtering
  // them by date could never add campaigns (a wider range showed "No campaigns").
  const changePeriod = useCallback(
    ({ preset, dateFrom, dateTo, extra = {} }) => {
      if (!dateFrom || !dateTo) return;
      setParams({
        ...extra,
        preset,
        date_from: dateFrom,
        date_to: dateTo,
        scope: PERIOD_SCOPE,
        campaign: "",
        only: "",
      });
    },
    [setParams]
  );

  const handlePresetChange = useCallback(
    (preset) => {
      const range = getWatiRangeForPreset(preset);
      changePeriod({ preset, dateFrom: range.from, dateTo: range.to });
    },
    [changePeriod]
  );

  // Custom range keeps from <= to: moving one end past the other drags the other along.
  const shownFrom = f.dateFrom;
  const shownTo = f.dateTo;
  const shownPreset = f.preset;
  // Keep from <= to and the range within WATI_MAX_RANGE_DAYS (the edited end wins).
  const handleDateFromChange = useCallback(
    (value) => {
      if (!value) return;
      const next = clampWatiRange(value, shownTo, "from");
      changePeriod({ preset: "custom", dateFrom: next.from, dateTo: next.to });
    },
    [changePeriod, shownTo]
  );
  const handleDateToChange = useCallback(
    (value) => {
      if (!value) return;
      const next = clampWatiRange(shownFrom, value, "to");
      changePeriod({ preset: "custom", dateFrom: next.from, dateTo: next.to });
    },
    [changePeriod, shownFrom]
  );

  const replyOptions = useMemo(
    () => [
      { value: "", label: "All responses" },
      ...(data?.by_reply || []).map((r) => ({
        value: r.kind === "text" ? TEXT_REPLY_OPTION : r.value,
        label: `${r.label} (${formatWatiNumber(r.count)})`,
      })),
    ],
    [data?.by_reply]
  );

  // "What they responded" donut.
  const replySeries = useMemo(
    () =>
      (data?.by_reply || []).map((r, i) => {
        const key = `r${i}`;
        return {
          key,
          label: r.label,
          name: r.label,
          value: r.count,
          color: replyColor(r, i),
          fill: `var(--color-${key})`,
          choice: r.kind === "text" ? TEXT_REPLY_OPTION : r.value,
        };
      }),
    [data?.by_reply]
  );
  const replyConfig = useMemo(() => buildChartConfig(replySeries), [replySeries]);
  const activeReplyKey = replySeries.find((s) => s.choice === f.replyChoice)?.key;

  // "Where responders came from" donut (same layout as reply breakdown).
  const sourceSeries = useMemo(
    () =>
      (data?.by_source || []).map((r, i) => {
        const key = `s${i}`;
        const label =
          r.value === "unknown"
            ? "Unknown / not in CRM"
            : getInquirySourceLabel(r.source) || r.source || "Unknown";
        return {
          key,
          label,
          name: label,
          value: r.count,
          color: sourceColor(i),
          fill: `var(--color-${key})`,
          sourceValue: r.value,
        };
      }),
    [data?.by_source]
  );
  const sourceConfig = useMemo(() => buildChartConfig(sourceSeries), [sourceSeries]);
  const activeSourceKey = sourceSeries.find((s) => s.sourceValue === f.source)?.key;
  const sourceTotal = sourceSeries.reduce((sum, s) => sum + s.value, 0);

  const openDrawerFor = useCallback(
    (row) => {
      const phone = row.phone;
      const leadOrPhone = row.lead_id != null ? String(row.lead_id) : phone;
      const broadcastId = row.broadcast_id || row.primary_broadcast_id;
      if (!phone || !broadcastId) return;
      dispatch(
        openRecipientDrawer({
          phone,
          leadOrPhone,
          previewName: row.display_name || row.lead_name || `Contact · ${phone}`,
        })
      );
      dispatch(
        fetchRecipientDrawer({
          broadcastId,
          leadOrPhone,
          phone,
          scopeCampaign: true,
          // Every selected campaign this contact received, not just the latest one.
          campaignIds: Array.isArray(row.campaign_ids) ? row.campaign_ids : [],
        })
      );
    },
    [dispatch]
  );

  if (!f.ids.length && f.scope !== PERIOD_SCOPE) {
    return (
      <div className="p-8">
        <p className="text-sm text-muted-foreground">
          No campaigns selected.{" "}
          <Link href="/wati/campaigns" className="font-medium text-[#C2410C] underline">
            Pick campaigns
          </Link>{" "}
          to see who responded.
        </p>
      </div>
    );
  }

  const listCount = list.data?.count ?? 0;

  return (
    <div className="flex w-full max-w-full flex-1 flex-col gap-5 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Link
              href={backHref}
              aria-label="Back to selected campaigns"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight">Responded leads</h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">
              {!activeIds.length
                ? "0"
                : respondedCount == null
                  ? "…"
                  : formatWatiNumber(respondedCount)}{" "}
              replies
            </span>{" "}
            across{" "}
            <span className="font-semibold text-foreground">
              {activeIds.length === 1
                ? campaignMetaRef.current[activeIds[0]]?.name || "this campaign"
                : `${activeIds.length || 0} selected campaigns`}
            </span>
            {uniqueResponded != null && activeIds.length ? (
              <span>
                {" "}
                · {formatWatiNumber(uniqueResponded)} unique leads
              </span>
            ) : null}
            {f.dateFrom && f.dateTo ? (
              <span>
                {" "}
                · {f.dateFrom} → {f.dateTo}
              </span>
            ) : null}
          </p>
          {activeIds.length > 1 ? (
            <CampaignChips
              className="mt-2"
              max={2}
              campaigns={activeIds.map((id) => ({
                id,
                label: campaignMetaRef.current[id]?.name || id,
              }))}
            />
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
          <Button
            type="button"
            className="gap-2 bg-[#C2410C] text-white hover:bg-[#9A3412]"
            disabled={exporting || !listCount || !activeIds.length}
            onClick={() => dispatch(exportRecipients(filters))}
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export to Excel
          </Button>
          {exportError ? <span className="max-w-xs text-xs text-destructive">{exportError}</span> : null}
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-border/60 bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <span className="block text-xs text-muted-foreground">Period</span>
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Date range preset">
              {WATI_DATE_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  role="tab"
                  aria-selected={shownPreset === p.value}
                  onClick={() => handlePresetChange(p.value)}
                  className={cn(
                    "h-9 rounded-md border px-3 text-sm font-medium transition-colors",
                    shownPreset === p.value
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background hover:bg-muted"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="block text-xs text-muted-foreground">
              Custom range (up to {WATI_MAX_RANGE_DAYS} days)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                value={shownFrom}
                max={todayStr()}
                onChange={(e) => handleDateFromChange(e.target.value)}
                className="h-9 w-auto"
                aria-label="Start date"
              />
              <span className="text-sm text-muted-foreground">to</span>
              <Input
                type="date"
                value={shownTo}
                max={todayStr()}
                onChange={(e) => handleDateToChange(e.target.value)}
                className="h-9 w-auto"
                aria-label="End date"
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <CampaignMultiSelect
            options={campaignOptions}
            selected={selectedCampaigns}
            onChange={handleCampaignsChange}
            className="w-full sm:w-[280px]"
            allLabel={
              inRangeIds.length > 1
                ? `All ${inRangeIds.length} campaigns in period`
                : inRangeIds.length === 1
                  ? "Campaign in period"
                  : "No campaigns in period"
            }
          />
          <SourceMultiSelect
            selected={f.source ? f.source.split(",") : []}
            onChange={(values) => setParams({ source: values.join(",") })}
            className="w-full sm:w-[180px]"
          />
          <FilterSingleSelect
            id="responded-reply"
            label="WA status (button / text)"
            options={replyOptions}
            value={f.replyChoice}
            onChange={(v) => setParams({ reply_choice: v })}
            className="w-full sm:w-[210px]"
          />
          <Button
            type="button"
            variant="outline"
            className="h-9 font-semibold text-[#C2410C]"
            onClick={() => {
              const range = getWatiRangeForPreset("last30");
              changePeriod({
                preset: "last30",
                dateFrom: range.from,
                dateTo: range.to,
                extra: { source: "", reply_choice: "", ordering: "" },
              });
            }}
          >
            Reset
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Period limits which campaigns appear. Campaign and other filters apply to the list and Excel
          export.
        </p>
      </div>

      {summary.error ? <p className="text-sm text-destructive">{summary.error}</p> : null}

      {periodLoading ? (
        <p className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border/70 bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading campaigns for this period…
        </p>
      ) : !activeIds.length ? (
        <p className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
          {inRangeIds.length
            ? "Select at least one campaign to see responded leads."
            : "No campaigns in this period. Widen the date range or pick a different period."}
        </p>
      ) : null}

      <div className={cn("grid gap-4 lg:grid-cols-2", !activeIds.length && "pointer-events-none opacity-40")}>
        <DonutCard
          title="What they responded"
          description="Button clicked or text typed · click a slice to filter Students & contacts"
          series={activeIds.length ? replySeries : []}
          chartConfig={replyConfig}
          centerTotal={activeIds.length ? respondedCount || 0 : 0}
          centerLabel="replied"
          pctBase={activeIds.length ? replySeries.reduce((s, r) => s + r.value, 0) : 0}
          loading={Boolean(activeIds.length && summary.loading && !data)}
          emptyMessage="No replies for these filters."
          activeKey={activeReplyKey}
          onSliceClick={(seg) =>
            setParams({
              reply_choice: seg.choice === f.replyChoice ? "" : seg.choice,
            })
          }
        />
        <DonutCard
          title="Where responders came from"
          description={`Lead source mix · center total matches campaigns page (${formatWatiNumber(
            activeIds.length ? respondedCount || 0 : 0
          )} replies)`}
          series={activeIds.length ? sourceSeries : []}
          chartConfig={sourceConfig}
          centerTotal={activeIds.length ? respondedCount || 0 : 0}
          centerLabel="replied"
          pctBase={activeIds.length ? sourceTotal : 0}
          loading={Boolean(activeIds.length && summary.loading && !data)}
          emptyMessage="No responders for these filters."
          activeKey={activeSourceKey}
          onSliceClick={(seg) =>
            setParams({
              source: seg.sourceValue === f.source ? "" : seg.sourceValue,
            })
          }
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Responses per campaign{" "}
            <span className="text-sm font-normal text-muted-foreground">— how many leads clicked each button</span>
          </CardTitle>
        </CardHeader>
        {!activeIds.length ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            Select at least one campaign to see per-campaign responses.
          </p>
        ) : (
          <>
            <PerCampaignTable data={data?.per_campaign} loading={summary.loading} />
            <p className="border-t px-4 py-3 text-xs text-muted-foreground">
              Totals match the Replied count on the campaigns page (a lead who replied in several
              campaigns is counted in each).
              {data?.multi_campaign_repliers
                ? ` ${formatWatiNumber(data.multi_campaign_repliers)} lead${
                    data.multi_campaign_repliers === 1 ? "" : "s"
                  } replied in more than one campaign — they still appear once in Students & contacts below.`
                : ""}
            </p>
          </>
        )}
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Students &amp; contacts{" "}
            <span className="text-sm font-normal text-muted-foreground">
              — unique leads
              {activeIds.length
                ? ` · showing ${formatWatiNumber(listCount)}${
                    uniqueResponded != null && !f.replyChoice && !f.source
                      ? ` of ${formatWatiNumber(uniqueResponded)}`
                      : ""
                  }`
                : ""}
              {activeIds.length && f.replyChoice
                ? ` · ${f.replyChoice === TEXT_REPLY_OPTION ? "typed a text" : f.replyChoice}`
                : ""}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!activeIds.length ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Select at least one campaign to see responded leads.
            </p>
          ) : (
            <>
              {list.error ? <p className="mb-2 text-sm text-destructive">{list.error}</p> : null}
              <CampaignRecipientsTable
                results={list.data?.results || []}
                loading={list.loading}
                page={list.data?.page || f.page}
                count={listCount}
                pageSize={PAGE_SIZE}
                onPageChange={(p) => setParams({ page: p > 1 ? p : "" }, { keepPage: true })}
                onRowClick={openDrawerFor}
                showSearch={false}
                showCampaign
                showReplyColumn
                ordering={f.ordering}
                onOrderingChange={(v) => setParams({ ordering: v === "-last_activity" ? "" : v })}
                emptyMessage="No leads match these filters."
              />
            </>
          )}
        </CardContent>
      </Card>

      <RecipientDetailDrawer
        open={drawer.open}
        loading={drawer.loading}
        error={drawer.error}
        data={drawer.data}
        previewName={drawer.previewName}
        previewPhone={drawer.phone}
        onClose={() => dispatch(closeRecipientDrawer())}
      />
    </div>
  );
}

function RespondedLeadsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center p-8">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <RespondedLeadsInner />
    </Suspense>
  );
}

export default withPrivateAuth(RespondedLeadsPage);
