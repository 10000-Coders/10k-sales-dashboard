"use client";

import { Suspense, useCallback, useEffect, useMemo } from "react";
import Link from "next/link";
import { useDispatch, useSelector } from "react-redux";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Loader2, X } from "lucide-react";
import withPrivateAuth from "@/components/withPrivateAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  FilterSingleSelect,
  MESSAGE_STATUS_FILTER_OPTIONS,
  SourceMultiSelect,
  TEXT_REPLY_OPTION,
} from "@/components/wati/CampaignWorkspaceFilters";
import { DonutCard, buildChartConfig } from "@/components/wati/DonutCard";
import CampaignChips from "@/components/wati/CampaignChips";
import CampaignRecipientsTable from "@/components/wati/CampaignRecipientsTable";
import RecipientDetailDrawer from "@/components/wati/RecipientDetailDrawer";
import { colorForIndex } from "@/components/ui/chart-pie";
import { getInquirySourceLabel } from "@/constants/leadInquirySource";
import {
  closeRecipientDrawer,
  exportRecipients,
  fetchRecipientDrawer,
  fetchResponsesList,
  fetchResponsesSummary,
  openRecipientDrawer,
} from "@/redux/features/wati/watiSlice";
import { formatWatiNumber } from "@/lib/watiFormatters";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
// "any" in the URL = All responses (no param = the page default, Responded).
const RESPONSE_OPTIONS = [
  { value: "responded", label: "Responded" },
  { value: "not_responded", label: "Not responded" },
  { value: "any", label: "All responses" },
];
const FOLLOW_UP_OPTIONS = [
  { value: "", label: "Any follow-up" },
  { value: "none", label: "No follow-up yet" },
  { value: "done", label: "Followed up" },
];
const DELIVERY_OPTIONS = [{ value: "", label: "All delivery" }, ...MESSAGE_STATUS_FILTER_OPTIONS.slice(1)];

// Reply colours: Interested green, typed text blue, Not interested grey, others orange/palette.
function replyColor(entry, index) {
  const label = String(entry.label || "").toLowerCase();
  if (entry.kind === "text") return "#2563EB";
  if (label.includes("not interest")) return "#94A3B8";
  if (label.includes("interest")) return "#15803D";
  if (label.includes("info") || label.includes("more")) return "#D97706";
  return colorForIndex(index + 4);
}

function useFilters() {
  const searchParams = useSearchParams();
  return useMemo(() => {
    const get = (key) => searchParams?.get(key) || "";
    const ids = get("campaign").split(",").filter(Boolean);
    const response = get("wa_response") || "responded";
    return {
      ids,
      only: get("only"),
      source: get("source"),
      messageStatus: get("message_status"),
      waResponse: response,
      replyChoice: response === "responded" ? get("reply_choice") : "",
      followUp: get("follow_up"),
      page: Math.max(Number(get("page")) || 1, 1),
      ordering: get("ordering") || "-last_activity",
    };
  }, [searchParams]);
}

function apiFilters(f) {
  return {
    ids: f.ids,
    campaign: f.only,
    source: f.source,
    message_status: f.messageStatus,
    wa_response: f.waResponse === "any" ? "" : f.waResponse,
    reply_choice: f.replyChoice,
    follow_up: f.followUp,
  };
}

function SourceBars({ rows = [], loading }) {
  const max = Math.max(...rows.map((r) => r.count), 1);
  if (loading) return <p className="py-16 text-center text-sm text-muted-foreground">Loading…</p>;
  if (!rows.length) {
    return <p className="py-16 text-center text-sm text-muted-foreground">No responders for these filters.</p>;
  }
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.value} className="grid grid-cols-[110px_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate" title={r.source}>
            {r.value === "unknown" ? "Unknown / not in CRM" : getInquirySourceLabel(r.source) || r.source}
          </span>
          <span className="h-2.5 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-[#C2410C]"
              style={{ width: `${Math.max((r.count / max) * 100, 2)}%` }}
            />
          </span>
          <span className="whitespace-nowrap tabular-nums">
            <span className="font-semibold">{formatWatiNumber(r.count)}</span>{" "}
            <span className="text-xs text-muted-foreground">{Math.round(r.pct)}%</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function PerCampaignTable({ data, loading }) {
  const buttons = data?.buttons || [];
  const rows = data?.rows || [];
  const unique = data?.unique;
  const cell = "px-4 py-3 text-right tabular-nums whitespace-nowrap";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-muted/60 text-xs text-muted-foreground">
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
            <th className={cn(cell, "font-medium")}>Not responded</th>
          </tr>
        </thead>
        <tbody>
          {loading && !rows.length ? (
            <tr>
              <td colSpan={5 + buttons.length} className="py-8 text-center text-muted-foreground">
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
              <td className={cell}>{formatWatiNumber(r.not_responded)}</td>
            </tr>
          ))}
          {unique && rows.length > 1 ? (
            <tr className="border-t bg-muted/40 font-semibold">
              <td className="px-4 py-3">Unique leads</td>
              <td className={cell}>{formatWatiNumber(unique.delivered)}</td>
              <td className={cell}>{formatWatiNumber(unique.responded)}</td>
              {buttons.map((b, i) => (
                <td key={b} className={cn(cell, i === 0 && "text-emerald-700")}>
                  {formatWatiNumber(unique.buttons?.[b] || 0)}
                </td>
              ))}
              <td className={cell}>{formatWatiNumber(unique.typed)}</td>
              <td className={cell}>{formatWatiNumber(unique.not_responded)}</td>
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

  const filters = useMemo(() => apiFilters(f), [f]);
  const filtersKey = JSON.stringify(filters);

  useEffect(() => {
    if (!f.ids.length) return;
    dispatch(fetchResponsesSummary(filters));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, filtersKey]);

  useEffect(() => {
    if (!f.ids.length) return;
    dispatch(fetchResponsesList({ ...filters, page: f.page, page_size: PAGE_SIZE, ordering: f.ordering }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, filtersKey, f.page, f.ordering]);

  /** Update URL params (null/"" removes). Any filter change goes back to page 1. */
  const setParams = useCallback(
    (updates, { keepPage = false } = {}) => {
      const q = new URLSearchParams(searchParams?.toString() || "");
      Object.entries(updates).forEach(([key, value]) => {
        if (value == null || value === "") q.delete(key);
        else q.set(key, String(value));
      });
      if (!keepPage) q.delete("page");
      if (q.get("wa_response") && q.get("wa_response") !== "responded") q.delete("reply_choice");
      router.replace(`/wati/campaigns/responded?${q}`, { scroll: false });
    },
    [router, searchParams]
  );

  const data = summary.data;
  const campaigns = data?.campaigns || [];
  const respondedCount = data?.responded_vs_not?.responded ?? null;
  const backHref = `/wati/campaigns?campaign=${encodeURIComponent(f.ids.join(","))}`;

  const campaignOptions = useMemo(
    () => [
      { value: "", label: f.ids.length > 1 ? `All ${f.ids.length} selected campaigns` : "Selected campaign" },
      ...(f.ids.length > 1 ? campaigns.map((c) => ({ value: c.id, label: c.name || c.id })) : []),
    ],
    [campaigns, f.ids.length]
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

  const rvn = data?.responded_vs_not;
  const rvnSeries = useMemo(
    () => [
      { key: "responded", label: "Responded", color: "#15803D", value: rvn?.responded || 0 },
      { key: "not_responded", label: "Not responded", color: "#CBD5E1", value: rvn?.not_responded || 0 },
    ].map((d) => ({ ...d, name: d.label, fill: `var(--color-${d.key})` })),
    [rvn]
  );
  const rvnConfig = useMemo(() => buildChartConfig(rvnSeries), [rvnSeries]);

  const activeChips = useMemo(() => {
    const chips = [];
    if (f.only) {
      const name = campaigns.find((c) => c.id === f.only)?.name || f.only;
      chips.push({ key: "only", label: `Campaign: ${name}` });
    }
    if (f.source) chips.push({ key: "source", label: `Source: ${f.source.split(",").join(", ")}` });
    if (f.messageStatus) {
      const opt = MESSAGE_STATUS_FILTER_OPTIONS.find((o) => o.value === f.messageStatus);
      chips.push({ key: "message_status", label: `WA delivery: ${opt?.label || f.messageStatus}` });
    }
    const response = RESPONSE_OPTIONS.find((o) => o.value === f.waResponse);
    chips.push({ key: "wa_response", label: `WA response: ${response?.label || f.waResponse}`, fixed: f.waResponse === "responded" });
    if (f.replyChoice) {
      chips.push({
        key: "reply_choice",
        label: `Reply: ${f.replyChoice === TEXT_REPLY_OPTION ? "Typed a text" : f.replyChoice}`,
      });
    }
    if (f.followUp) {
      chips.push({ key: "follow_up", label: FOLLOW_UP_OPTIONS.find((o) => o.value === f.followUp)?.label });
    }
    return chips;
  }, [f, campaigns]);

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
      dispatch(fetchRecipientDrawer({ broadcastId, leadOrPhone, phone, scopeCampaign: true }));
    },
    [dispatch]
  );

  if (!f.ids.length) {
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
  const listTitle =
    f.waResponse === "not_responded"
      ? "Leads who didn't respond"
      : f.waResponse === "any"
        ? "All leads"
        : "Leads who responded";

  return (
    <div className="flex w-full max-w-full flex-1 flex-col gap-5 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">
            <Link href={backHref} className="text-[#C2410C] underline underline-offset-2">
              WATI campaigns
            </Link>{" "}
            / Replied
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Responded leads</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">
              {respondedCount == null ? "…" : formatWatiNumber(respondedCount)} leads
            </span>{" "}
            replied across{" "}
            <span className="font-semibold text-foreground">
              {f.ids.length === 1
                ? campaigns[0]?.name || "this campaign"
                : `${f.ids.length} selected campaigns`}
            </span>
          </p>
          {f.ids.length > 1 && campaigns.length ? (
            <CampaignChips
              className="mt-2"
              max={2}
              campaigns={campaigns.map((c) => ({ id: c.id, label: c.name || c.id }))}
            />
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
          <Button
            type="button"
            className="gap-2 bg-[#C2410C] text-white hover:bg-[#9A3412]"
            disabled={exporting || !listCount}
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
          <FilterSingleSelect
            id="responded-campaign"
            label="Campaign"
            options={campaignOptions}
            value={f.only}
            onChange={(v) => setParams({ only: v })}
            className="w-full sm:w-[240px]"
          />
          <SourceMultiSelect
            selected={f.source ? f.source.split(",") : []}
            onChange={(values) => setParams({ source: values.join(",") })}
            className="w-full sm:w-[180px]"
          />
          <FilterSingleSelect
            id="responded-delivery"
            label="WA delivery"
            options={DELIVERY_OPTIONS}
            value={f.messageStatus}
            onChange={(v) => setParams({ message_status: v })}
            className="w-[calc(50%-6px)] sm:w-[170px]"
          />
          <FilterSingleSelect
            id="responded-response"
            label="WA response"
            options={RESPONSE_OPTIONS}
            value={f.waResponse}
            onChange={(v) => setParams({ wa_response: v === "responded" ? "" : v })}
            className="w-[calc(50%-6px)] sm:w-[170px]"
          />
          {f.waResponse === "responded" ? (
            <FilterSingleSelect
              id="responded-reply"
              label="WA status (button / text)"
              options={replyOptions}
              value={f.replyChoice}
              onChange={(v) => setParams({ reply_choice: v })}
              className="w-full sm:w-[210px]"
            />
          ) : null}
          <FilterSingleSelect
            id="responded-follow-up"
            label="Follow-up"
            options={FOLLOW_UP_OPTIONS}
            value={f.followUp}
            onChange={(v) => setParams({ follow_up: v, ...(v ? { wa_response: "" } : {}) })}
            className="w-full sm:w-[170px]"
          />
          <Button
            type="button"
            variant="outline"
            className="h-9 font-semibold text-[#C2410C]"
            onClick={() =>
              setParams({
                only: "",
                source: "",
                message_status: "",
                wa_response: "",
                reply_choice: "",
                follow_up: "",
                ordering: "",
              })
            }
          >
            Reset
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Active:</span>
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 font-medium text-[#C2410C] dark:bg-orange-950/30"
            >
              {chip.label}
              {chip.fixed ? null : (
                <button
                  type="button"
                  aria-label={`Remove ${chip.label}`}
                  className="rounded-full p-0.5 hover:bg-orange-100"
                  onClick={() => setParams({ [chip.key]: "" })}
                >
                  <X className="h-3 w-3" aria-hidden />
                </button>
              )}
            </span>
          ))}
          <span className="ml-auto text-muted-foreground">Filters apply to the list and to the Excel export</span>
        </div>
      </div>

      {summary.error ? <p className="text-sm text-destructive">{summary.error}</p> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <DonutCard
          title="What they responded"
          description="Button clicked or text typed · click a slice to show only those leads"
          series={replySeries}
          chartConfig={replyConfig}
          centerTotal={respondedCount || 0}
          centerLabel="replied"
          loading={summary.loading && !data}
          emptyMessage="No replies for these filters."
          stacked
          activeKey={activeReplyKey}
          onSliceClick={(seg) =>
            setParams({
              wa_response: "",
              reply_choice: seg.choice === f.replyChoice ? "" : seg.choice,
            })
          }
        />
        <DonutCard
          title="Responded vs not responded"
          description={`Of ${formatWatiNumber(rvn?.delivered || 0)} leads the message reached`}
          series={rvnSeries}
          chartConfig={rvnConfig}
          centerTotal={rvn?.delivered || 0}
          centerLabel="delivered"
          loading={summary.loading && !data}
          emptyMessage="No delivered messages yet."
          footer={
            rvn?.not_responded ? (
              <button
                type="button"
                className="mt-3 text-sm font-semibold text-[#C2410C] underline underline-offset-2"
                onClick={() => setParams({ wa_response: "not_responded", follow_up: "" })}
              >
                See the {formatWatiNumber(rvn.not_responded)} who didn&apos;t respond →
              </button>
            ) : null
          }
        />
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Where responders came from</CardTitle>
            <CardDescription>
              Lead source of the {formatWatiNumber(respondedCount || 0)} responders
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SourceBars rows={data?.by_source || []} loading={summary.loading && !data} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Responses per campaign{" "}
            <span className="text-sm font-normal text-muted-foreground">— how many leads clicked each button</span>
          </CardTitle>
        </CardHeader>
        <PerCampaignTable data={data?.per_campaign} loading={summary.loading} />
        {data?.multi_campaign_repliers ? (
          <p className="border-t px-4 py-3 text-xs text-muted-foreground">
            {formatWatiNumber(data.multi_campaign_repliers)} lead
            {data.multi_campaign_repliers === 1 ? "" : "s"} replied in more than one campaign — they
            count once in “Unique leads”. Their latest response is used.
          </p>
        ) : null}
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {listTitle}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              — showing {formatWatiNumber(listCount)}
              {f.replyChoice
                ? ` · ${f.replyChoice === TEXT_REPLY_OPTION ? "typed a text" : f.replyChoice}`
                : f.waResponse === "responded"
                  ? " · all responses"
                  : ""}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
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
            showReplyColumn={f.waResponse !== "not_responded"}
            ordering={f.ordering}
            onOrderingChange={(v) => setParams({ ordering: v === "-last_activity" ? "" : v })}
            emptyMessage="No leads match these filters."
          />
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
