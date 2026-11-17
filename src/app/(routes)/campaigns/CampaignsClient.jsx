"use client";

/**
 * Campaigns — manager view of Meta leads (same hierarchy as Meta Ads Manager).
 *
 * Jobs:
 * 1) Needs assigning — Instant Form leads waiting in the queue
 * 2) Browse — Campaign → Ad set → Ad → leads (drill-down + breadcrumb)
 * 3) Duplicate proof — Meta new vs same-phone match vs Graph fetch failed
 *
 * Assign opens a focused dialog: counselor + SMM source.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import axios from "@/axios";
import { useSalesPersons } from "@/hooks/useSalesData";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import useToast from "@/hooks/useToast";
import {
  ArrowLeft,
  CheckSquare,
  ChevronRight,
  Loader2,
  Search,
  Users,
} from "lucide-react";
import CampaignsLeadTable from "./CampaignsLeadTable";
import CampaignsAssignDialog from "./CampaignsAssignDialog";

const CHANNEL_LABEL = {
  instant_form: "Instant Form",
  whatsapp_ad: "WhatsApp Ad",
  whatsapp: "WhatsApp",
};

const OUTCOME_LABEL = {
  new_lead: "New lead",
  matched_existing: "Same phone",
  fetch_failed: "Fetch failed",
};

const OUTCOME_STYLE = {
  new_lead: "bg-emerald-50 text-emerald-800",
  matched_existing: "bg-amber-50 text-amber-900",
  fetch_failed: "bg-red-50 text-red-800",
};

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

function daysAgoIso(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function todayIso() {
  return daysAgoIso(0);
}

const DATE_INPUT_CLASS =
  "h-10 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function CampaignsClient() {
  const { showErrorToast, showSuccessToast } = useToast();
  const user = useSelector((state) => state.userAuth?.user);
  const role = (user?.role || "").toLowerCase();
  const canManage = role === "manager" || role === "super_admin";

  const { persons } = useSalesPersons({ enabled: canManage });
  // Assign target = counselors only (not managers / SMM inbox).
  const counselors = useMemo(
    () =>
      persons.filter((p) => {
        const r = (p.role || "").toLowerCase();
        const st = (p.status || "").toLowerCase();
        return r === "counselor" && st !== "inactive" && st !== "blocked";
      }),
    [persons]
  );

  /** "assign" | "whatsapp" | "browse" | "proof" */
  const [mode, setMode] = useState("assign");

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [tree, setTree] = useState({ campaigns: [], totals: {} });
  const [treeLoading, setTreeLoading] = useState(false);

  const [proofOutcome, setProofOutcome] = useState(""); // "" = all
  const [proofRows, setProofRows] = useState([]);
  const [proofTotals, setProofTotals] = useState({
    all: 0,
    new_lead: 0,
    matched_existing: 0,
    fetch_failed: 0,
  });
  const [proofCount, setProofCount] = useState(0);
  const [proofPage, setProofPage] = useState(1);
  const [proofLoading, setProofLoading] = useState(false);

  /** Drill path: [] = campaigns, [camp], [camp, adset], [camp, adset, ad] */
  const [path, setPath] = useState([]);

  const [leads, setLeads] = useState([]);
  const [leadsCount, setLeadsCount] = useState(0);
  const [leadsPage, setLeadsPage] = useState(1);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [toPersonId, setToPersonId] = useState("");
  const [smmSource, setSmmSource] = useState("");
  const [transferring, setTransferring] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const dateParams = useMemo(() => {
    const params = {};
    if (dateFrom) params.date_from = dateFrom;
    if (dateTo) params.date_to = dateTo;
    return params;
  }, [dateFrom, dateTo]);

  const treeRequestId = useRef(0);
  const fetchTree = useCallback(async () => {
    if (!canManage) return;
    const requestId = ++treeRequestId.current;
    setTreeLoading(true);
    try {
      const { data } = await axios.get("/meta/attribution/tree/", { params: dateParams });
      if (requestId !== treeRequestId.current) return; // a newer request already landed
      setTree({ campaigns: data.campaigns || [], totals: data.totals || {} });
    } catch (err) {
      if (requestId !== treeRequestId.current) return;
      showErrorToast(err.response?.data?.detail || "Could not load campaigns.");
      setTree({ campaigns: [], totals: {} });
    } finally {
      if (requestId === treeRequestId.current) setTreeLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, dateParams]);

  const leadQuery = useMemo(() => {
    if (mode === "assign") {
      return { channel: "instant_form", queue_only: "true", ...dateParams };
    }
    if (mode === "whatsapp") {
      return { channel: "whatsapp_any", ...dateParams };
    }
    const camp = path[0];
    const adset = path[1];
    const ad = path[2];
    const params = { ...dateParams };
    if (camp) params.campaign_id = camp.id;
    if (adset) params.adset_id = adset.id;
    if (ad) params.ad_id = ad.id;
    return params;
  }, [mode, path, dateParams]);

  /** Leads table only after opening an ad, or when manager asks to view leads at current level. */
  const [showLeadsAtLevel, setShowLeadsAtLevel] = useState(false);
  const showLeadsInBrowse =
    mode === "browse" && (path.length >= 3 || (path.length >= 1 && showLeadsAtLevel));

  const leadsRequestId = useRef(0);
  const fetchLeads = useCallback(async () => {
    if (!canManage) return;
    if (mode === "proof") return;
    if (mode === "browse" && !showLeadsInBrowse) {
      setLeads([]);
      setLeadsCount(0);
      return;
    }
    const requestId = ++leadsRequestId.current;
    setLeadsLoading(true);
    try {
      const params = {
        page: leadsPage,
        page_size: 50,
        ...leadQuery,
      };
      if (searchDebounced) params.search = searchDebounced;
      const { data } = await axios.get("/meta/attribution/leads/", { params });
      if (requestId !== leadsRequestId.current) return; // a newer request already landed
      setLeads(data.results || []);
      setLeadsCount(data.count || 0);
      setSelectedIds(new Set());
    } catch (err) {
      if (requestId !== leadsRequestId.current) return;
      showErrorToast(err.response?.data?.detail || "Could not load leads.");
      setLeads([]);
      setLeadsCount(0);
    } finally {
      if (requestId === leadsRequestId.current) setLeadsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, mode, path, showLeadsInBrowse, leadQuery, leadsPage, searchDebounced]);

  const proofRequestId = useRef(0);
  const fetchProof = useCallback(async () => {
    if (!canManage || mode !== "proof") return;
    const requestId = ++proofRequestId.current;
    setProofLoading(true);
    try {
      const params = {
        page: proofPage,
        page_size: 50,
        ...dateParams,
      };
      if (proofOutcome) params.outcome = proofOutcome;
      if (searchDebounced) params.search = searchDebounced;
      const { data } = await axios.get("/meta/ingest-proof/", { params });
      if (requestId !== proofRequestId.current) return;
      setProofRows(data.results || []);
      setProofCount(data.count || 0);
      setProofTotals({
        all: data.totals?.all ?? 0,
        new_lead: data.totals?.new_lead ?? 0,
        matched_existing: data.totals?.matched_existing ?? 0,
        fetch_failed: data.totals?.fetch_failed ?? 0,
      });
    } catch (err) {
      if (requestId !== proofRequestId.current) return;
      showErrorToast(err.response?.data?.detail || "Could not load duplicate proof.");
      setProofRows([]);
      setProofCount(0);
      setProofTotals({ all: 0, new_lead: 0, matched_existing: 0, fetch_failed: 0 });
    } finally {
      if (requestId === proofRequestId.current) setProofLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, mode, dateParams, proofOutcome, proofPage, searchDebounced]);

  useEffect(() => {
    fetchTree();
  }, [fetchTree]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    fetchProof();
  }, [fetchProof]);

  useEffect(() => {
    setLeadsPage(1);
    setProofPage(1);
    setSelectedIds(new Set());
    setShowLeadsAtLevel(false);
  }, [mode, path, searchDebounced, dateFrom, dateTo, proofOutcome]);

  const clearDates = () => {
    setDateFrom("");
    setDateTo("");
  };

  const setPresetDays = (days) => {
    setDateFrom(daysAgoIso(days - 1));
    setDateTo(todayIso());
  };

  const assignableSelected = useMemo(
    () => leads.filter((l) => selectedIds.has(l.id) && l.assignable),
    [leads, selectedIds]
  );

  const toggleId = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllAssignable = () => {
    const ids = leads.filter((l) => l.assignable).map((l) => l.id);
    if (!ids.length) return;
    const allOn = ids.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOn) ids.forEach((id) => next.delete(id));
      else ids.forEach((id) => next.add(id));
      return next;
    });
  };

  const handleConfirmAssign = async () => {
    if (!toPersonId) {
      showErrorToast("Select a counselor.");
      return;
    }
    if (!smmSource) {
      showErrorToast("Select the SMM source.");
      return;
    }
    if (!assignableSelected.length) {
      showErrorToast("Select Instant Form leads first.");
      return;
    }
    setTransferring(true);
    try {
      const { data } = await axios.post("/meta/attribution/transfer/", {
        lead_ids: assignableSelected.map((l) => l.id),
        to_sales_person: Number(toPersonId),
        source: smmSource,
        reason: "Assigned from Campaigns",
      });
      const skipped = data.skipped_count || 0;
      showSuccessToast(
        skipped
          ? `Assigned ${data.updated_count}. Skipped ${skipped}.`
          : `Assigned ${data.updated_count} to ${data.to_sales_person_name}.`
      );
      setDialogOpen(false);
      setToPersonId("");
      setSmmSource("");
      setSelectedIds(new Set());
      await Promise.all([fetchTree(), fetchLeads()]);
    } catch (err) {
      const detail = err.response?.data?.detail;
      showErrorToast(
        typeof detail === "string"
          ? detail
          : err.response?.data?.source?.[0] || "Assign failed."
      );
    } finally {
      setTransferring(false);
    }
  };

  if (!canManage) {
    return (
      <div className="mx-auto max-w-md px-6 py-16 text-center">
        <Users className="mx-auto mb-3 h-9 w-9 text-muted-foreground" />
        <h1 className="text-lg font-semibold">Managers only</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Campaigns is for managers to review Meta leads and assign Instant Forms.
        </p>
      </div>
    );
  }

  const totals = tree.totals || {};
  const queueCount = totals.queue ?? 0;
  const totalPages = Math.max(1, Math.ceil(leadsCount / 50));
  const proofTotalPages = Math.max(1, Math.ceil(proofCount / 50));

  const camp = path[0];
  const adset = path[1];
  const ad = path[2];

  let browseRows = [];
  let browseLevel = "campaign";
  if (mode === "browse") {
    if (!camp) {
      browseLevel = "campaign";
      browseRows = tree.campaigns || [];
    } else if (!adset) {
      browseLevel = "adset";
      browseRows = camp.adsets || [];
    } else if (!ad) {
      browseLevel = "ad";
      browseRows = adset.ads || [];
    } else {
      browseLevel = "leads";
    }
  }

  const drillInto = (row) => {
    setShowLeadsAtLevel(false);
    if (browseLevel === "campaign") {
      setPath([{ id: row.id, name: row.name, adsets: row.adsets }]);
    } else if (browseLevel === "adset") {
      setPath([camp, { id: row.id, name: row.name, ads: row.ads }]);
    } else if (browseLevel === "ad") {
      setPath([camp, adset, { id: row.id, name: row.name }]);
    }
  };

  const goBack = () => {
    setPath((p) => p.slice(0, -1));
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-6">
      {/* Header — one purpose */}
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Campaigns</h1>
        <p className="max-w-xl text-sm text-muted-foreground">
          Same structure as Meta Ads Manager: pick a date range, see which campaign / ad set / ad
          brought how many leads, and assign Instant Forms waiting in the queue.
        </p>
      </header>

      {/* Date range — applies across Campaigns tabs */}
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-3">
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          From
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={DATE_INPUT_CLASS}
            title="One date alone filters that day only"
          />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          To
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={DATE_INPUT_CLASS}
          />
        </label>
        <div className="flex flex-wrap gap-1.5 pb-0.5">
          <Button type="button" size="sm" variant="outline" onClick={() => setPresetDays(1)}>
            Today
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setPresetDays(7)}>
            7 days
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setPresetDays(14)}>
            14 days
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={clearDates}>
            All time
          </Button>
        </div>
      </div>

      {/* Mode switch */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-lg border border-border bg-card p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode("assign");
              setPath([]);
            }}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium transition-colors",
              mode === "assign"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Needs assigning
            {queueCount > 0 ? (
              <span
                className={cn(
                  "ml-2 inline-flex min-w-[1.25rem] justify-center rounded-full px-1.5 text-xs tabular-nums",
                  mode === "assign"
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-amber-100 text-amber-900"
                )}
              >
                {queueCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("whatsapp");
              setPath([]);
            }}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium transition-colors",
              mode === "whatsapp"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            WhatsApp
            <span
              className={cn(
                "ml-2 inline-flex min-w-[1.25rem] justify-center rounded-full px-1.5 text-xs tabular-nums",
                mode === "whatsapp"
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {(totals.whatsapp_ad ?? 0) + (totals.whatsapp ?? 0)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMode("browse")}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium transition-colors",
              mode === "browse"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Browse campaigns
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("proof");
              setPath([]);
            }}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium transition-colors",
              mode === "proof"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Duplicate proof
            {proofTotals.matched_existing > 0 || proofTotals.fetch_failed > 0 ? (
              <span
                className={cn(
                  "ml-2 inline-flex min-w-[1.25rem] justify-center rounded-full px-1.5 text-xs tabular-nums",
                  mode === "proof"
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                )}
              >
                {(proofTotals.matched_existing || 0) + (proofTotals.fetch_failed || 0)}
              </span>
            ) : null}
          </button>
        </div>
        <div className="ml-auto flex gap-4 text-sm text-muted-foreground">
          <span>
            Meta leads{" "}
            <strong className="tabular-nums text-foreground">{totals.leads ?? 0}</strong>
          </span>
          <span>
            Forms{" "}
            <strong className="tabular-nums text-foreground">{totals.instant_form ?? 0}</strong>
          </span>
          <span className="hidden sm:inline">
            WhatsApp{" "}
            <strong className="tabular-nums text-foreground">
              {(totals.whatsapp_ad ?? 0) + (totals.whatsapp ?? 0)}
            </strong>
          </span>
        </div>
      </div>

      {/* ——— Needs assigning (Instant Forms queue) ——— */}
      {mode === "assign" ? (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Instant Form leads still in the Meta queue. Select rows, then assign.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or mobile"
                  className="h-10 pl-8"
                />
              </div>
              <Button
                type="button"
                disabled={!assignableSelected.length}
                onClick={() => setDialogOpen(true)}
                className="gap-2"
              >
                <CheckSquare className="h-4 w-4" />
                Assign{assignableSelected.length ? ` (${assignableSelected.length})` : ""}
              </Button>
            </div>
          </div>

          <CampaignsLeadTable
            leads={leads}
            loading={leadsLoading}
            selectedIds={selectedIds}
            onToggle={toggleId}
            onToggleAll={toggleAllAssignable}
            showAssignCheckbox
            emptyText="No Instant Form leads waiting. New form submissions will appear here."
          />

          {totalPages > 1 ? (
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                Page {leadsPage} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={leadsPage <= 1}
                  onClick={() => setLeadsPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={leadsPage >= totalPages}
                  onClick={() => setLeadsPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ——— WhatsApp (already owned by mapped counselor — proof only) ——— */}
      {mode === "whatsapp" ? (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-xl text-sm text-muted-foreground">
              Messages that hit your WhatsApp Business numbers. These already belong to the counselor
              mapped to that number — no assign step. Ad names appear here when Marketing API access
              is available.
            </p>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or mobile"
                className="h-10 pl-8"
              />
            </div>
          </div>

          <CampaignsLeadTable
            leads={leads}
            loading={leadsLoading}
            selectedIds={selectedIds}
            onToggle={toggleId}
            onToggleAll={toggleAllAssignable}
            showAssignCheckbox={false}
            emptyText="No WhatsApp Meta leads yet. Inbound chats on mapped numbers will show here."
          />

          {totalPages > 1 ? (
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>
                Page {leadsPage} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={leadsPage <= 1}
                  onClick={() => setLeadsPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={leadsPage >= totalPages}
                  onClick={() => setLeadsPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ——— Browse like Meta ——— */}
      {mode === "browse" ? (
        <section className="space-y-4">
          {/* Breadcrumb */}
          <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label="Campaign path">
            <button
              type="button"
              className={cn(
                "rounded px-1.5 py-0.5 font-medium",
                path.length === 0
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
              onClick={() => setPath([])}
            >
              All campaigns
            </button>
            {path.map((node, i) => (
              <span key={`${node.id}-${i}`} className="flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                <button
                  type="button"
                  className={cn(
                    "max-w-[200px] truncate rounded px-1.5 py-0.5 font-medium",
                    i === path.length - 1
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  onClick={() => setPath(path.slice(0, i + 1))}
                >
                  {node.name}
                </button>
              </span>
            ))}
          </nav>

          {path.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" size="sm" className="gap-1 -ml-2" onClick={goBack}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              {path.length < 3 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowLeadsAtLevel(true)}
                >
                  View leads at this level
                </Button>
              ) : null}
            </div>
          ) : null}

          {/* Hierarchy list */}
          {browseLevel !== "leads" && browseLevel !== "ad" ? (
            treeLoading ? (
              <div className="flex justify-center py-16 text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : !browseRows.length ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                No campaigns with Meta leads yet.
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-3">
                        {browseLevel === "campaign"
                          ? "Campaign"
                          : browseLevel === "adset"
                            ? "Ad set"
                            : "Ad"}
                      </th>
                      <th className="px-4 py-3 text-right tabular-nums">Leads</th>
                      <th className="w-10 px-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {browseRows.map((row) => (
                      <tr
                        key={row.id || row.name}
                        className="cursor-pointer border-b border-border/70 last:border-0 hover:bg-muted/40"
                        onClick={() => drillInto(row)}
                      >
                        <td className="px-4 py-3.5 font-medium text-foreground">{row.name}</td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-muted-foreground">
                          {row.lead_count}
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

          {/* At ad-set level also allow opening ads; at ad level show leads.
              When browseLevel is "ad", show ads list that drills to leads. */}
          {browseLevel === "ad" ? (
            !browseRows.length ? (
              <p className="py-12 text-center text-sm text-muted-foreground">No ads in this ad set.</p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-3">Ad</th>
                      <th className="px-4 py-3 text-right">Leads</th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {browseRows.map((row) => (
                      <tr
                        key={row.id || row.name}
                        className="cursor-pointer border-b border-border/70 last:border-0 hover:bg-muted/40"
                        onClick={() => drillInto(row)}
                      >
                        <td className="px-4 py-3.5 font-medium">{row.name}</td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-muted-foreground">
                          {row.lead_count}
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

          {/* Leads at current drill (campaign / adset / ad) — show when path has selection */}
          {showLeadsInBrowse ? (
            <div className="space-y-3 pt-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  Leads here
                  <span className="ml-2 font-normal text-muted-foreground">({leadsCount})</span>
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-52">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search"
                      className="h-9 pl-8"
                    />
                  </div>
                  {assignableSelected.length > 0 ? (
                    <Button type="button" size="sm" onClick={() => setDialogOpen(true)}>
                      Assign ({assignableSelected.length})
                    </Button>
                  ) : null}
                </div>
              </div>
              <CampaignsLeadTable
                leads={leads}
                loading={leadsLoading}
                selectedIds={selectedIds}
                onToggle={toggleId}
                onToggleAll={toggleAllAssignable}
                showAssignCheckbox
                emptyText="No leads under this selection."
              />
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ——— Duplicate proof (Meta ingest outcomes) ——— */}
      {mode === "proof" ? (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Every Meta webhook outcome: new CRM lead, same phone already owned, or Graph fetch
              failed. Phone dedupe already runs in webhooks — this is the proof.
            </p>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search mobile or ad"
                className="h-9 pl-8"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { key: "", label: "All", count: proofTotals.all },
              { key: "new_lead", label: "New lead", count: proofTotals.new_lead },
              {
                key: "matched_existing",
                label: "Same phone",
                count: proofTotals.matched_existing,
              },
              { key: "fetch_failed", label: "Fetch failed", count: proofTotals.fetch_failed },
            ].map((chip) => (
              <button
                key={chip.key || "all"}
                type="button"
                onClick={() => setProofOutcome(chip.key)}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-sm transition-colors",
                  proofOutcome === chip.key
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {chip.label}
                <span className="ml-1.5 tabular-nums opacity-80">{chip.count}</span>
              </button>
            ))}
          </div>

          {proofLoading ? (
            <div className="flex items-center justify-center py-20 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : !proofRows.length ? (
            <p className="px-2 py-16 text-center text-sm text-muted-foreground">
              No Meta ingest events in this range.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>When</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead>Channel</TableHead>
                    <TableHead>Mobile</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Ad / Campaign</TableHead>
                    <TableHead>Detail</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {proofRows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {formatWhen(row.occurred_at)}
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "inline-flex rounded-md px-2 py-0.5 text-xs font-medium",
                            OUTCOME_STYLE[row.outcome] || "bg-muted text-muted-foreground"
                          )}
                        >
                          {OUTCOME_LABEL[row.outcome] || row.outcome}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {CHANNEL_LABEL[row.channel] || row.channel}
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {row.mobile || "—"}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {row.owner_name || "—"}
                        {row.lead_name ? (
                          <span className="mt-0.5 block text-xs text-muted-foreground/80">
                            {row.lead_name}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-[14rem] truncate text-sm text-muted-foreground">
                        {row.meta_ad_name || row.meta_campaign_name || row.meta_ad_id || "—"}
                      </TableCell>
                      <TableCell className="max-w-[16rem] truncate text-xs text-muted-foreground">
                        {row.outcome === "fetch_failed"
                          ? row.error || "Graph fetch failed"
                          : row.meta_leadgen_id || row.meta_wamid || "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {proofCount > 50 ? (
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>
                Page {proofPage} of {proofTotalPages} ({proofCount})
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={proofPage <= 1}
                  onClick={() => setProofPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={proofPage >= proofTotalPages}
                  onClick={() => setProofPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <CampaignsAssignDialog
        open={dialogOpen}
        count={assignableSelected.length}
        counselors={counselors}
        toPersonId={toPersonId}
        setToPersonId={setToPersonId}
        smmSource={smmSource}
        setSmmSource={setSmmSource}
        transferring={transferring}
        onClose={() => setDialogOpen(false)}
        onConfirm={handleConfirmAssign}
      />
    </div>
  );
}
