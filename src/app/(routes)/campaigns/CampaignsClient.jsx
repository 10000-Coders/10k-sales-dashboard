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
import { cn } from "@/lib/utils";
import useToast from "@/hooks/useToast";
import { CheckSquare, Search, Users } from "lucide-react";
import CampaignsLeadTable from "./CampaignsLeadTable";
import CampaignsAssignDialog from "./CampaignsAssignDialog";
import CampaignsStatHeader from "./CampaignsStatHeader";
import CampaignsBrowseSection from "./CampaignsBrowseSection";
import CampaignsDuplicateSection from "./CampaignsDuplicateSection";

function daysAgoIso(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function todayIso() {
  return daysAgoIso(0);
}

/** UI filter key -> API `channel` value. "whatsapp_organic" has no 1:1 API
 * name of its own; it maps to the plain "whatsapp" channel (as opposed to
 * "whatsapp_any" which also includes whatsapp_ad). */
const BROWSE_CHANNEL_API = {
  "": "",
  instant_form: "instant_form",
  whatsapp_ad: "whatsapp_ad",
  whatsapp_organic: "whatsapp",
};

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

  // Default to a 7-day window, not blank — blank means every fetch (tree,
  // leads, proof) runs unbounded, which is exactly what "no All time option"
  // was meant to prevent (Global Constraint).
  const [dateFrom, setDateFrom] = useState(() => daysAgoIso(6));
  const [dateTo, setDateTo] = useState(() => todayIso());

  const [tree, setTree] = useState({ campaigns: [], totals: {} });
  const [treeLoading, setTreeLoading] = useState(false);

  /** Drill path: [] = campaigns, [camp], [camp, adset], [camp, adset, ad] */
  const [path, setPath] = useState([]);

  /** "" | "instant_form" | "whatsapp_ad" | "whatsapp_organic" — Browse Campaigns only. */
  const [browseChannel, setBrowseChannel] = useState("");
  const [browseTree, setBrowseTree] = useState({ campaigns: [], totals: {} });
  const [browseTreeLoading, setBrowseTreeLoading] = useState(false);

  const [transferCountInput, setTransferCountInput] = useState("");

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

  // Separate from fetchTree/tree above: the backend computes `totals` from
  // the already channel-filtered queryset, so folding `channel` into the
  // shared fetchTree would corrupt the KPI header and the other tabs' badges
  // (e.g. the WhatsApp tab's count going to 0 while Browse has an Instant
  // Form filter active). This fetch is scoped to Browse Campaigns only; its
  // `totals` are never read, only its `campaigns` hierarchy.
  const browseTreeRequestId = useRef(0);
  const fetchBrowseTree = useCallback(async () => {
    if (!canManage || mode !== "browse") return;
    const requestId = ++browseTreeRequestId.current;
    setBrowseTreeLoading(true);
    try {
      const params = { ...dateParams };
      const apiChannel = BROWSE_CHANNEL_API[browseChannel] || "";
      if (apiChannel) params.channel = apiChannel;
      const { data } = await axios.get("/meta/attribution/tree/", { params });
      if (requestId !== browseTreeRequestId.current) return;
      setBrowseTree({ campaigns: data.campaigns || [], totals: data.totals || {} });
    } catch (err) {
      if (requestId !== browseTreeRequestId.current) return;
      showErrorToast(err.response?.data?.detail || "Could not load campaigns.");
      setBrowseTree({ campaigns: [], totals: {} });
    } finally {
      if (requestId === browseTreeRequestId.current) setBrowseTreeLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, mode, dateParams, browseChannel]);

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
    const apiChannel = BROWSE_CHANNEL_API[browseChannel] || "";
    if (apiChannel) params.channel = apiChannel;
    if (camp) params.campaign_id = camp.id;
    if (adset) params.adset_id = adset.id;
    if (ad) params.ad_id = ad.id;
    return params;
  }, [mode, path, dateParams, browseChannel]);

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

  useEffect(() => {
    fetchTree();
  }, [fetchTree]);

  useEffect(() => {
    fetchBrowseTree();
  }, [fetchBrowseTree]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    setLeadsPage(1);
    setSelectedIds(new Set());
    setShowLeadsAtLevel(false);
    setTransferCountInput("");
  }, [mode, path, searchDebounced, dateFrom, dateTo, browseChannel]);

  // A drilled-into campaign/adset node holds its .adsets/.ads array captured
  // at drill time from the old browseTree — stale once the channel or date
  // range changes and browseTree is refetched. Same fix as dupPath's effect.
  useEffect(() => {
    setPath([]);
  }, [browseChannel, dateFrom, dateTo]);

  const assignableLeads = useMemo(() => leads.filter((l) => l.assignable), [leads]);

  const transferCount = useMemo(() => {
    const parsed = Number.parseInt(transferCountInput, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.min(parsed, assignableLeads.length);
  }, [transferCountInput, assignableLeads.length]);

  useEffect(() => {
    if (!transferCountInput) return;
    if (transferCount <= 0) return;
    setSelectedIds(new Set(assignableLeads.slice(0, transferCount).map((l) => l.id)));
  }, [transferCountInput, transferCount, assignableLeads]);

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
      await Promise.all([fetchTree(), fetchBrowseTree(), fetchLeads()]);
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

      {/* Duplicate Proof renders its own CampaignsStatHeader below, fed
          duplicate counts instead of lead counts — not this one. */}
      {mode !== "proof" ? (
        <CampaignsStatHeader
          totals={totals}
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onPresetDays={setPresetDays}
        />
      ) : null}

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
          </button>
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
            showOwnerColumn={mode !== "assign"}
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
            showOwnerColumn={mode !== "assign"}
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
        <CampaignsBrowseSection
          tree={browseTree}
          treeLoading={browseTreeLoading}
          leads={leads}
          leadsLoading={leadsLoading}
          leadsCount={leadsCount}
          path={path}
          setPath={setPath}
          channel={browseChannel}
          setChannel={setBrowseChannel}
          showLeadsAtLevel={showLeadsAtLevel}
          setShowLeadsAtLevel={setShowLeadsAtLevel}
          showLeadsInBrowse={showLeadsInBrowse}
          search={search}
          setSearch={setSearch}
          selectedIds={selectedIds}
          onToggle={toggleId}
          onToggleAll={toggleAllAssignable}
          assignableSelected={assignableSelected}
          assignableLeads={assignableLeads}
          transferCountInput={transferCountInput}
          setTransferCountInput={setTransferCountInput}
          onOpenAssignDialog={() => setDialogOpen(true)}
        />
      ) : null}

      {/* ——— Duplicate proof (Meta ingest outcomes) ——— */}
      {mode === "proof" ? (
        <CampaignsDuplicateSection
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onPresetDays={setPresetDays}
        />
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
