"use client";

/**
 * Campaigns — manager Meta inbox (non-technical friendly).
 *
 * Jobs:
 * 1) Needs assigning — Instant Forms still waiting
 * 2) WhatsApp — chats on connected numbers (incl. organic)
 * 3) Browse campaigns — Instant Form + WhatsApp Ads only (ads tree)
 * 4) Repeat enquiries — matched phones, chats across counselors, import errors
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
import { CheckSquare, Search, Users, X } from "lucide-react";
import CampaignsLeadTable from "./CampaignsLeadTable";
import CampaignsAssignDialog from "./CampaignsAssignDialog";
import CampaignsStatHeader from "./CampaignsStatHeader";
import CampaignsDateFilter from "./CampaignsDateFilter";
import CampaignsBrowseSection from "./CampaignsBrowseSection";
import CampaignsDuplicateSection from "./CampaignsDuplicateSection";
import CampaignsWhatsAppSection from "./CampaignsWhatsAppSection";
import CampaignsPager from "./CampaignsPager";

function daysAgoIso(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function todayIso() {
  return daysAgoIso(0);
}

function monthStartIso() {
  const d = new Date();
  d.setDate(1);
  d.setHours(12, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

/** Browse is ads-only (Instant Form + WhatsApp Ads). Organic WhatsApp lives
 * under the WhatsApp tab / Duplicate "By counselor" — never in this tree. */
const BROWSE_CHANNEL_API = {
  "": "ads",
  instant_form: "instant_form",
  whatsapp_ad: "whatsapp_ad",
};

/** Matches LeadReassignClient's REASSIGN_PAGE_SIZE so pagination behaves the same everywhere. */
const LEADS_PAGE_SIZE = 50;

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
  const [proofInitialView, setProofInitialView] = useState("repeat");

  // Start on the current month for management reporting; all requests remain
  // date-bounded and the quick day ranges are still available.
  const [dateFrom, setDateFrom] = useState(() => monthStartIso());
  const [dateTo, setDateTo] = useState(() => todayIso());
  const [globalLeadSearch, setGlobalLeadSearch] = useState("");
  const [repeatCount, setRepeatCount] = useState(null);
  const [multiCounselorCount, setMultiCounselorCount] = useState(null);

  const [tree, setTree] = useState({ campaigns: [], totals: {} });
  const [treeLoading, setTreeLoading] = useState(false);

  /** Drill path: [] = campaigns, [camp], [camp, adset], [camp, adset, ad] */
  const [path, setPath] = useState([]);

  /** "" | "instant_form" | "whatsapp_ad" — Browse Campaigns only (ads). */
  const [browseChannel, setBrowseChannel] = useState("");
  const [browseTree, setBrowseTree] = useState({ campaigns: [], totals: {} });
  const [browseTreeLoading, setBrowseTreeLoading] = useState(false);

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

  const reviewSummaryRequestId = useRef(0);
  const fetchReviewSummary = useCallback(async () => {
    if (!canManage) return;
    const requestId = ++reviewSummaryRequestId.current;
    const [repeatResult, counselorResult] = await Promise.allSettled([
      axios.get("/meta/ingest-proof/", {
        params: {
          outcome: "matched_existing",
          page: 1,
          page_size: 1,
          ...dateParams,
        },
      }),
      axios.get("/meta/attribution/duplicate-tree/", {
        params: { channel: "whatsapp", count_only: "true", ...dateParams },
      }),
    ]);
    if (requestId !== reviewSummaryRequestId.current) return;
    setRepeatCount(
      repeatResult.status === "fulfilled" ? repeatResult.value.data.count || 0 : null
    );
    setMultiCounselorCount(
      counselorResult.status === "fulfilled"
        ? counselorResult.value.data.duplicate_count || 0
        : null
    );
    if (repeatResult.status === "rejected" || counselorResult.status === "rejected") {
      showErrorToast("Some review counts could not be loaded.");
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
    // WhatsApp tab loads its own counselor → leads drill; skip shared fetch.
    if (mode === "whatsapp") {
      return null;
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

  /** Browse leads table only after opening a specific ad. */
  const showLeadsInBrowse = mode === "browse" && path.length >= 3;

  const leadsRequestId = useRef(0);
  const fetchLeads = useCallback(async () => {
    if (!canManage) return;
    if (mode === "proof" || mode === "whatsapp" || !leadQuery) {
      if (mode === "whatsapp" || mode === "proof") {
        setLeads([]);
        setLeadsCount(0);
      }
      return;
    }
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
        page_size: LEADS_PAGE_SIZE,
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
    fetchReviewSummary();
  }, [fetchReviewSummary]);

  useEffect(() => {
    fetchBrowseTree();
  }, [fetchBrowseTree]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    setLeadsPage(1);
    setSelectedIds(new Set());
  }, [mode, path, searchDebounced, dateFrom, dateTo, browseChannel]);

  // A drilled-into campaign/adset node holds its .adsets/.ads array captured
  // at drill time from the old browseTree — stale once the channel or date
  // range changes and browseTree is refetched. Same fix as dupPath's effect.
  useEffect(() => {
    setPath([]);
  }, [browseChannel, dateFrom, dateTo]);

  const assignableLeads = useMemo(() => leads.filter((l) => l.assignable), [leads]);

  const setPresetDays = (days) => {
    setDateFrom(daysAgoIso(days - 1));
    setDateTo(todayIso());
  };

  const setPresetMonth = () => {
    setDateFrom(monthStartIso());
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

  return (
    <div className="flex w-full max-w-full flex-1 flex-col gap-5 p-4 sm:p-6 lg:p-8">
      <CampaignsStatHeader
        totals={totals}
        repeatCount={repeatCount}
        multiCounselorCount={multiCounselorCount}
        summaryLoading={treeLoading}
        onShowCampaigns={() => {
          setGlobalLeadSearch("");
          setMode("browse");
          setPath([]);
          setBrowseChannel("");
        }}
        onShowRepeats={() => {
          setGlobalLeadSearch("");
          setProofInitialView("repeat");
          setMode("proof");
          setPath([]);
        }}
        onShowMultiCounselor={() => {
          setGlobalLeadSearch("");
          setProofInitialView("counselor");
          setMode("proof");
          setPath([]);
        }}
      />

      {/* Main sections + date range */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg border border-border bg-card p-0.5">
          <button
            type="button"
            onClick={() => {
              setGlobalLeadSearch("");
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
              setGlobalLeadSearch("");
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
            onClick={() => {
              setGlobalLeadSearch("");
              setMode("browse");
              setPath([]);
            }}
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
              setGlobalLeadSearch("");
              setProofInitialView("repeat");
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
            Repeat enquiries
          </button>
        </div>

        <CampaignsDateFilter
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onPresetDays={setPresetDays}
          onPresetMonth={setPresetMonth}
        />
      </div>

      <div className="relative w-full max-w-lg">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={globalLeadSearch}
          onChange={(event) => {
            const value = event.target.value;
            setGlobalLeadSearch(value);
            if (value.trim()) setMode("whatsapp");
          }}
          placeholder="Find a person by name or mobile"
          className="h-10 pl-9 pr-9"
          aria-label="Find a person by name or mobile across all counselors"
        />
        {globalLeadSearch ? (
          <button
            type="button"
            onClick={() => setGlobalLeadSearch("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Clear person search"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      <p className="-mt-4 text-xs text-muted-foreground">
        Search checks all counselors and dates, then shows the lead’s source and WhatsApp conversations.
      </p>

      {/* ——— Needs assigning (Instant Forms queue) ——— */}
      {mode === "assign" ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <span className="text-foreground">
              <span className="font-semibold tabular-nums">{leadsCount}</span>
              <span className="ml-1.5 text-muted-foreground">waiting in these dates</span>
            </span>
            {queueCount > leadsCount ? (
              <span className="text-xs text-muted-foreground">
                All-time backlog <span className="tabular-nums font-medium text-foreground/80">{queueCount}</span>
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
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
              className="gap-2 disabled:border disabled:border-input disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none"
            >
              <CheckSquare className="h-4 w-4" />
              Assign{assignableSelected.length ? ` (${assignableSelected.length})` : ""}
            </Button>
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

          <CampaignsPager
            page={leadsPage}
            pageSize={LEADS_PAGE_SIZE}
            count={leadsCount}
            onPageChange={setLeadsPage}
            loading={leadsLoading}
          />
        </section>
      ) : null}

      {/* ——— WhatsApp: counselor → leads + chat ——— */}
      {mode === "whatsapp" ? (
        <CampaignsWhatsAppSection
          dateFrom={dateFrom}
          dateTo={dateTo}
          searchValue={globalLeadSearch}
        />
      ) : null}

      {/* ——— Browse like Meta ——— */}
      {mode === "browse" ? (
        <CampaignsBrowseSection
          tree={browseTree}
          treeLoading={browseTreeLoading}
          leads={leads}
          leadsLoading={leadsLoading}
          leadsCount={leadsCount}
          leadsPage={leadsPage}
          leadsPageSize={LEADS_PAGE_SIZE}
          onLeadsPageChange={setLeadsPage}
          path={path}
          setPath={setPath}
          channel={browseChannel}
          setChannel={setBrowseChannel}
          showLeadsInBrowse={showLeadsInBrowse}
          search={search}
          setSearch={setSearch}
          selectedIds={selectedIds}
          onToggle={toggleId}
          onToggleAll={toggleAllAssignable}
          assignableSelected={assignableSelected}
          assignableLeads={assignableLeads}
          onOpenAssignDialog={() => setDialogOpen(true)}
        />
      ) : null}

      {/* ——— Repeat enquiries and other records for manager review ——— */}
      {mode === "proof" ? (
        <CampaignsDuplicateSection
          dateFrom={dateFrom}
          dateTo={dateTo}
          initialView={proofInitialView}
          onFindContact={(mobile) => {
            setGlobalLeadSearch(mobile || "");
            setMode("whatsapp");
          }}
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
