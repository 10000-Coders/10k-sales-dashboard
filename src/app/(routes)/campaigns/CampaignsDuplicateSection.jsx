"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "@/axios";
import useToast from "@/hooks/useToast";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ChevronRight, Loader2 } from "lucide-react";
import CampaignsStatHeader from "./CampaignsStatHeader";
import { CHANNEL_LABEL } from "./CampaignsLeadTable";

const CHANNEL_FILTERS = [
  { key: "", label: "All" },
  { key: "instant_form", label: "Instant Form" },
  { key: "whatsapp_ad", label: "WhatsApp Ads" },
  { key: "whatsapp", label: "WhatsApp (organic)" },
];

function formatWhen(value) {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CampaignsDuplicateSection({
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onPresetDays,
}) {
  const { showErrorToast, showSuccessToast } = useToast();

  const dateParams = useMemo(() => {
    const params = {};
    if (dateFrom) params.date_from = dateFrom;
    if (dateTo) params.date_to = dateTo;
    return params;
  }, [dateFrom, dateTo]);

  const [dupChannel, setDupChannel] = useState("");
  const [dupPath, setDupPath] = useState([]);
  const [dupTree, setDupTree] = useState({ campaigns: [] });
  const [dupTreeLoading, setDupTreeLoading] = useState(false);
  const [dupTotals, setDupTotals] = useState({
    leads: 0,
    instant_form: 0,
    whatsapp_ad: 0,
    whatsapp: 0,
  });

  const [dupEvents, setDupEvents] = useState([]);
  const [dupEventsLoading, setDupEventsLoading] = useState(false);

  const [importFailures, setImportFailures] = useState([]);
  const [importFailuresLoading, setImportFailuresLoading] = useState(false);

  // The hierarchy table respects dupChannel, but the header's per-channel
  // breakdown must not — same lesson as CampaignsBrowseSection's totals
  // fix: the backend computes a channel-scoped duplicate_count, so folding
  // dupChannel into the header's numbers would make Forms/WhatsApp cards
  // go wrong whenever a filter other than "All" is active.
  const dupTreeRequestId = useRef(0);
  const fetchDuplicateTree = useCallback(async () => {
    const requestId = ++dupTreeRequestId.current;
    setDupTreeLoading(true);
    try {
      const hierarchyParams = { ...dateParams };
      if (dupChannel) hierarchyParams.channel = dupChannel;
      const [hierarchyRes, formRes, waAdRes, waRes] = await Promise.all([
        axios.get("/meta/attribution/duplicate-tree/", { params: hierarchyParams }),
        axios.get("/meta/attribution/duplicate-tree/", {
          params: { ...dateParams, channel: "instant_form" },
        }),
        axios.get("/meta/attribution/duplicate-tree/", {
          params: { ...dateParams, channel: "whatsapp_ad" },
        }),
        axios.get("/meta/attribution/duplicate-tree/", {
          params: { ...dateParams, channel: "whatsapp" },
        }),
      ]);
      if (requestId !== dupTreeRequestId.current) return;
      setDupTree({ campaigns: hierarchyRes.data.campaigns || [] });
      const instantForm = formRes.data.duplicate_count ?? 0;
      const whatsappAd = waAdRes.data.duplicate_count ?? 0;
      const whatsapp = waRes.data.duplicate_count ?? 0;
      setDupTotals({
        leads: instantForm + whatsappAd + whatsapp,
        instant_form: instantForm,
        whatsapp_ad: whatsappAd,
        whatsapp,
      });
    } catch (err) {
      if (requestId !== dupTreeRequestId.current) return;
      showErrorToast(err.response?.data?.detail || "Could not load duplicate trace.");
      setDupTree({ campaigns: [] });
    } finally {
      if (requestId === dupTreeRequestId.current) setDupTreeLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateParams, dupChannel]);

  useEffect(() => {
    fetchDuplicateTree();
  }, [fetchDuplicateTree]);

  useEffect(() => {
    setDupPath([]);
  }, [dupChannel, dateFrom, dateTo]);

  const camp = dupPath[0];
  const adset = dupPath[1];
  const ad = dupPath[2];

  let dupRows = [];
  let dupLevel = "campaign";
  if (!camp) {
    dupLevel = "campaign";
    dupRows = dupTree.campaigns || [];
  } else if (!adset) {
    dupLevel = "adset";
    dupRows = camp.adsets || [];
  } else if (!ad) {
    dupLevel = "ad";
    dupRows = adset.ads || [];
  } else {
    dupLevel = "events";
  }

  const drillInto = (row) => {
    if (dupLevel === "campaign") {
      setDupPath([{ id: row.id, name: row.name, adsets: row.adsets }]);
    } else if (dupLevel === "adset") {
      setDupPath([camp, { id: row.id, name: row.name, ads: row.ads }]);
    } else if (dupLevel === "ad") {
      setDupPath([camp, adset, { id: row.id, name: row.name }]);
    }
  };

  const goBack = () => setDupPath((p) => p.slice(0, -1));

  const dupEventsRequestId = useRef(0);
  const fetchDuplicateEvents = useCallback(async () => {
    if (dupPath.length !== 3) {
      setDupEvents([]);
      return;
    }
    const requestId = ++dupEventsRequestId.current;
    setDupEventsLoading(true);
    try {
      const { data } = await axios.get("/meta/ingest-proof/", {
        params: {
          outcome: "matched_existing",
          campaign_id: camp.id,
          adset_id: adset.id,
          ad_id: ad.id,
          page_size: 100,
          ...dateParams,
        },
      });
      if (requestId !== dupEventsRequestId.current) return;
      setDupEvents(data.results || []);
    } catch (err) {
      if (requestId !== dupEventsRequestId.current) return;
      showErrorToast(err.response?.data?.detail || "Could not load duplicate events.");
      setDupEvents([]);
    } finally {
      if (requestId === dupEventsRequestId.current) setDupEventsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dupPath, dateParams]);

  useEffect(() => {
    fetchDuplicateEvents();
  }, [fetchDuplicateEvents]);

  const importFailuresRequestId = useRef(0);
  const fetchImportFailures = useCallback(async () => {
    const requestId = ++importFailuresRequestId.current;
    setImportFailuresLoading(true);
    try {
      const { data } = await axios.get("/meta/ingest-proof/", {
        params: { outcome: "fetch_failed", page_size: 100, ...dateParams },
      });
      if (requestId !== importFailuresRequestId.current) return;
      setImportFailures(data.results || []);
    } catch (err) {
      if (requestId !== importFailuresRequestId.current) return;
      showErrorToast(err.response?.data?.detail || "Could not load import failures.");
      setImportFailures([]);
    } finally {
      if (requestId === importFailuresRequestId.current) setImportFailuresLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateParams]);

  useEffect(() => {
    fetchImportFailures();
  }, [fetchImportFailures]);

  const handleRetry = async (eventId) => {
    let result;
    try {
      const res = await axios.post(`/meta/webhook-events/${eventId}/retry/`);
      result = res.data;
    } catch (err) {
      showErrorToast(err.response?.data?.detail || "Retry failed.");
      return;
    }
    try {
      const { data } = await axios.get("/meta/ingest-proof/", {
        params: { outcome: "fetch_failed", page_size: 100, ...dateParams },
      });
      setImportFailures(data.results || []);
    } catch (err) {
      showErrorToast(err.response?.data?.detail || "Could not refresh import failures.");
    }
    // The retry response is the authoritative post-retry state (Review Focus
    // #4) — the refetched list is only for the card's display, which the
    // backend now keeps in sync by excluding resolved raw_events.
    if (result.error) {
      showErrorToast(`Still failing: ${result.error}`);
    } else {
      showSuccessToast("Import recovered.");
    }
  };

  return (
    <section className="space-y-4">
      <CampaignsStatHeader
        totals={dupTotals}
        labels={{ leads: "Duplicates", instant_form: "From Instant Form", whatsapp: "From WhatsApp" }}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={onDateFromChange}
        onDateToChange={onDateToChange}
        onPresetDays={onPresetDays}
      />

      {/* Channel filter */}
      <div className="inline-flex flex-wrap rounded-lg border border-border bg-card p-0.5">
        {CHANNEL_FILTERS.map((f) => (
          <button
            key={f.key || "all"}
            type="button"
            onClick={() => setDupChannel(f.key)}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium transition-colors",
              dupChannel === f.key
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Breadcrumb */}
      <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label="Duplicate trace path">
        <button
          type="button"
          className={cn(
            "rounded px-1.5 py-0.5 font-medium",
            dupPath.length === 0 ? "text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
          onClick={() => setDupPath([])}
        >
          All campaigns
        </button>
        {dupPath.map((node, i) => (
          <span key={`${node.id}-${i}`} className="flex items-center gap-1">
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            <button
              type="button"
              className={cn(
                "max-w-[200px] truncate rounded px-1.5 py-0.5 font-medium",
                i === dupPath.length - 1
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
              onClick={() => setDupPath(dupPath.slice(0, i + 1))}
            >
              {node.name}
            </button>
          </span>
        ))}
      </nav>

      {dupPath.length > 0 ? (
        <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={goBack}>
          Back
        </Button>
      ) : null}

      {/* Hierarchy list */}
      {dupLevel !== "events" && dupLevel !== "ad" ? (
        dupTreeLoading ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : !dupRows.length ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            No duplicates in this range.
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3">
                    {dupLevel === "campaign" ? "Campaign" : dupLevel === "adset" ? "Ad set" : "Ad"}
                  </th>
                  <th className="px-4 py-3 text-right tabular-nums">Duplicates</th>
                  <th className="w-10 px-2" />
                </tr>
              </thead>
              <tbody>
                {dupRows.map((row) => (
                  <tr
                    key={row.id || row.name}
                    className="cursor-pointer border-b border-amber-200/70 last:border-0 hover:bg-amber-50/60"
                    onClick={() => drillInto(row)}
                  >
                    <td className="px-4 py-3.5 font-medium text-foreground">{row.name}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-amber-800">
                      {row.duplicate_count}
                    </td>
                    <td className="px-2 text-muted-foreground">
                      <ChevronRight className="h-4 w-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {dupLevel === "ad" ? (
        !dupRows.length ? (
          <p className="py-12 text-center text-sm text-muted-foreground">No ads in this ad set.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3">Ad</th>
                  <th className="px-4 py-3 text-right">Duplicates</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {dupRows.map((row) => (
                  <tr
                    key={row.id || row.name}
                    className="cursor-pointer border-b border-amber-200/70 last:border-0 hover:bg-amber-50/60"
                    onClick={() => drillInto(row)}
                  >
                    <td className="px-4 py-3.5 font-medium">{row.name}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-amber-800">
                      {row.duplicate_count}
                    </td>
                    <td className="px-2 text-muted-foreground">
                      <ChevronRight className="h-4 w-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {/* Ad-level duplicate events — read-only, nothing to assign */}
      {dupLevel === "events" ? (
        <div className="space-y-3 pt-2">
          <h2 className="text-sm font-semibold text-foreground">
            Duplicate events
            <span className="ml-2 font-normal text-muted-foreground">({dupEvents.length})</span>
          </h2>
          {dupEventsLoading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : !dupEvents.length ? (
            <p className="px-2 py-12 text-center text-sm text-muted-foreground">
              No duplicate events under this ad.
            </p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Incoming mobile</th>
                    <th className="px-4 py-3">Matched lead</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3">When</th>
                  </tr>
                </thead>
                <tbody>
                  {dupEvents.map((row) => (
                    <tr key={row.id} className="border-b border-border/70 last:border-0">
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {row.mobile || "—"}
                      </td>
                      <td className="px-4 py-3 text-foreground">{row.lead_name || "—"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.owner_name || "—"}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                        {formatWhen(row.occurred_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* Import failures — a flat list, never part of the duplicate hierarchy */}
      {importFailuresLoading ? null : importFailures.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-4">
          <h2 className="text-sm font-semibold text-red-800">
            Import failures
            <span className="ml-2 font-normal text-red-700">({importFailures.length})</span>
          </h2>
          <div className="space-y-2">
            {importFailures.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-red-200 bg-card p-3"
              >
                <div className="space-y-0.5">
                  <div className="text-sm text-foreground">
                    {formatWhen(row.occurred_at)} ·{" "}
                    <span className="text-muted-foreground">
                      {CHANNEL_LABEL[row.channel] || row.channel}
                    </span>
                  </div>
                  <p className="max-w-xl text-xs text-red-700">{row.error || "Graph fetch failed"}</p>
                </div>
                {row.raw_event_id ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleRetry(row.raw_event_id)}
                  >
                    Retry
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
