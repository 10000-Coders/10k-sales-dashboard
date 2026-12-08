"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useRouter, useSearchParams } from "next/navigation";
import withPrivateAuth from "@/components/withPrivateAuth";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Download, Loader2, Megaphone, RefreshCw } from "lucide-react";
import CampaignWorkspaceFilters, {
  WATI_DATE_PRESETS,
  MAX_SELECTED_CAMPAIGNS,
  MESSAGE_STATUS_FILTER_OPTIONS,
  WA_RESPONSE_FILTER_OPTIONS,
  TEXT_REPLY_OPTION,
} from "@/components/wati/CampaignWorkspaceFilters";
import CreateCampaignDrawer from "@/components/wati/CreateCampaignDrawer";
import CampaignRecipientsTable from "@/components/wati/CampaignRecipientsTable";
import CampaignsTable, { sumCampaignRows } from "@/components/wati/CampaignsTable";
import WatiMetricTiles from "@/components/wati/WatiMetricTiles";
import RecipientDetailDrawer from "@/components/wati/RecipientDetailDrawer";
import { Button } from "@/components/ui/button";
import {
  WATI_CAMPAIGNS_PAGE_SIZE,
  WATI_TABLE_PAGE_SIZE,
  closeRecipientDrawer,
  exportRecipients,
  fetchCampaignDetail,
  fetchCampaignMetrics,
  fetchOverview,
  fetchRecipientDrawer,
  fetchRecipients,
  openRecipientDrawer,
} from "@/redux/features/wati/watiSlice";
import { getWatiRangeForPreset } from "@/lib/dateUtils";
import { PERIOD_SCOPE, WATI_LOCALE, clampWatiRange } from "@/lib/watiConstants";
import { useDebounce } from "@/hooks/useDebounce";

const SYNC_POLL_INTERVAL_MS = 15000;

// Follow-up audience selection on a single campaign:
//   all  -> every recipient matching the filters (all pages) minus `excluded` phones
//   some -> only the `included` phones the manager ticked
const ALL_SELECTION = { mode: "all", excluded: new Map(), included: new Map() };
const EMPTY_PICK = { mode: "some", excluded: new Map(), included: new Map() };
// After a manual Refresh only: poll briefly while snapshots finish syncing.
const SYNC_POLL_MAX_MS = 60000;

/** Tile metrics from the same campaign-row sums as the Campaigns table footer. */
function metricsFromCampaignSums(rows = []) {
  const t = sumCampaignRows(rows);
  const delivered = Number(t.delivered) || 0;
  const replied = Number(t.replied) || 0;
  return {
    people: {
      total: Number(t.recipients) || 0,
      sent: Number(t.sent) || 0,
      delivered,
      read: Number(t.read) || 0,
      failed: Number(t.failed) || 0,
      responded: replied,
      not_responded: Math.max(delivered - replied, 0),
    },
    response_rate: delivered ? Math.round((replied / delivered) * 1000) / 10 : 0,
    countMode: "campaign_sum",
  };
}

/** Tile metrics from WATI's period overview (same numbers as the WATI dashboard cards). */
function metricsFromWatiOverview(overviewMetrics) {
  if (!overviewMetrics) return null;
  const sent = Number(overviewMetrics.sent) || 0;
  const delivered = Number(overviewMetrics.delivered) || 0;
  const read = Number(overviewMetrics.read) || 0;
  const replied = Number(overviewMetrics.replied) || 0;
  const failed = Number(overviewMetrics.failed) || 0;
  return {
    people: {
      // WATI's own total (sent + failed), not the table's row sum, so tiles stay one source.
      total: sent + failed,
      sent,
      delivered,
      read,
      failed,
      responded: replied,
      not_responded: Math.max(delivered - replied, 0),
    },
    response_rate: delivered ? Math.round((replied / delivered) * 1000) / 10 : 0,
    countMode: "wati_overview",
  };
}

const DEFAULT_PRESET = "last30";
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Period to open with: the address bar's preset / date_from / date_to (coming back from
 * Responded keeps the period the campaigns were picked in), else Last 30 days.
 * URL dates win over the preset; the preset label is kept only while it still matches them.
 */
function initialPeriodFromUrl(searchParams) {
  const urlPreset = searchParams?.get("preset") || "";
  const knownPreset = WATI_DATE_PRESETS.some((p) => p.value === urlPreset) ? urlPreset : "";
  const from = searchParams?.get("date_from") || "";
  const to = searchParams?.get("date_to") || "";
  if (DAY_RE.test(from) && DAY_RE.test(to) && from <= to) {
    // Old / hand-edited links may carry a longer range: keep its end, trim the start.
    const range = clampWatiRange(from, to, "to");
    const presetRange = knownPreset ? getWatiRangeForPreset(knownPreset) : null;
    const presetMatches =
      presetRange && presetRange.from === range.from && presetRange.to === range.to;
    return { preset: presetMatches ? knownPreset : "", from: range.from, to: range.to };
  }
  const preset = knownPreset || DEFAULT_PRESET;
  const range = getWatiRangeForPreset(preset);
  return { preset, from: range.from, to: range.to };
}

function formatSyncedAgo(iso) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const mins = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

function WatiCampaignsPageInner() {
  const dispatch = useDispatch();
  const router = useRouter();
  const searchParams = useSearchParams();

  const overview = useSelector((state) => state.wati.overview);
  const detail = useSelector((state) => state.wati.detail);
  const recipients = useSelector((state) => state.wati.recipients);
  const metricsState = useSelector((state) => state.wati.metrics);
  const drawer = useSelector((state) => state.wati.drawer);
  const exporting = useSelector((state) => state.wati.responses.exporting);
  const exportError = useSelector((state) => state.wati.responses.exportError);

  const campaignFromUrl = searchParams?.get("campaign") || "";
  const initialCampaign = campaignFromUrl && campaignFromUrl !== "all" ? campaignFromUrl : "";
  const [initialPeriod] = useState(() => initialPeriodFromUrl(searchParams));

  // Comma-separated ids. Empty = none yet (auto-filled from the period once overview loads).
  const [selectedCampaign, setSelectedCampaign] = useState(initialCampaign);
  // Ids written to the address bar ("" = every campaign in the period is selected).
  const [urlCampaign, setUrlCampaign] = useState(initialCampaign);
  // Opened with campaigns in the address bar (e.g. back from Responded): keep that
  // selection when the period loads instead of re-ticking every campaign.
  const restoreSelectionRef = useRef(Boolean(initialCampaign));
  const [preset, setPreset] = useState(initialPeriod.preset);
  const [dateFrom, setDateFrom] = useState(initialPeriod.from);
  const [dateTo, setDateTo] = useState(initialPeriod.to);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [messageStatus, setMessageStatus] = useState("");
  const [waResponse, setWaResponse] = useState("");
  // WA status filter (button label / "__text__"); only applies while WA response = Responded.
  const [waReply, setWaReply] = useState("");
  const [replyOptions, setReplyOptions] = useState([]);
  const [filterSources, setFilterSources] = useState([]);
  const [recipientsPage, setRecipientsPage] = useState(1);
  // Last activity sort for the recipients table: "" (WATI order) | "-last_activity" | "last_activity".
  const [recipientOrdering, setRecipientOrdering] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [audienceSelection, setAudienceSelection] = useState(ALL_SELECTION);
  const [followUpOpen, setFollowUpOpen] = useState(false);
  // Silent overview polling only after the user clicks Refresh (not on every page open).
  const [overviewPollEnabled, setOverviewPollEnabled] = useState(false);
  const sourceFilterParam = filterSources.join(",");
  // Re-select every campaign in the period when the date range changes.
  // Period the current selection was made for. Until it equals the active range, the
  // selection still belongs to the previous period, so nothing is fetched for it.
  const [selectionRange, setSelectionRange] = useState("");

  const debouncedSearch = useDebounce(search, 400);
  // Explicit ticked campaign ids (never a magic "all" value).
  const selectedCampaignIds = useMemo(
    () =>
      !selectedCampaign || selectedCampaign === "all"
        ? []
        : String(selectedCampaign).split(",").filter(Boolean),
    [selectedCampaign]
  );
  const periodCampaignIds = useMemo(
    () =>
      (overview.data?.results || [])
        .map((r) => String(r.id))
        .filter(Boolean)
        .slice(0, MAX_SELECTED_CAMPAIGNS),
    [overview.data?.results]
  );
  // Overview table when every campaign in the period is selected (default).
  const isAll =
    periodCampaignIds.length > 0 &&
    selectedCampaignIds.length === periodCampaignIds.length &&
    periodCampaignIds.every((id) => selectedCampaignIds.includes(id));
  const isNone = selectedCampaignIds.length === 0;
  const isMulti = selectedCampaignIds.length > 1;
  const selectionReady = selectionRange === `${dateFrom}|${dateTo}`;
  const showReplyColumn = !isNone && waResponse === "responded";
  const replyFilter = showReplyColumn ? waReply : "";
  // All campaigns selected: the Students & contacts list loads only once a search or
  // filter is applied (an unfiltered list across every campaign is too heavy to default to).
  const allViewFiltered = Boolean(
    isAll && (appliedSearch || messageStatus || waResponse || filterSources.length)
  );
  const showPeopleList = !isNone && (!isAll || allViewFiltered);

  useEffect(() => {
    const fromUrl = searchParams?.get("campaign");
    if (fromUrl == null) return;
    const normalized = fromUrl === "all" ? "" : fromUrl;
    // Keep the address-bar writer in step, or its next write would restore the old ids.
    setUrlCampaign(normalized);
    if (normalized !== selectedCampaign) setSelectedCampaign(normalized);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Single writer for the address bar: selected campaigns + period. Going to Responded and
  // back (or reloading) then reopens the same campaigns and dates. Reads the live URL, not
  // `searchParams`, so an outside navigation is never overwritten with stale values.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    const before = q.toString();
    if (urlCampaign) q.set("campaign", urlCampaign);
    else q.delete("campaign");
    if (preset) q.set("preset", preset);
    else q.delete("preset");
    q.set("date_from", dateFrom);
    q.set("date_to", dateTo);
    const qs = q.toString();
    if (qs === before) return;
    router.replace(`/wati/campaigns?${qs}`, { scroll: false });
  }, [router, urlCampaign, preset, dateFrom, dateTo]);

  // Debounced search applies automatically
  useEffect(() => {
    setRecipientsPage(1);
    setAppliedSearch(debouncedSearch.trim());
  }, [debouncedSearch]);

  // Load snapshot-backed overview only (no refresh=1). Manual Refresh enqueues WATI sync.
  useEffect(() => {
    dispatch(
      fetchOverview({
        date_from: dateFrom,
        date_to: dateTo,
        page: 1,
        page_size: WATI_CAMPAIGNS_PAGE_SIZE,
        refresh: false,
      })
    );
  }, [dispatch, dateFrom, dateTo]);

  // Single campaign: cached detail only. Re-sync from WATI happens on Refresh.
  // Several campaigns: the combined detail carries the tiles and per-campaign rows.
  // Tiles describe the campaigns + period only — the list filters never refetch them.
  useEffect(() => {
    if (!selectionReady || isAll || isNone) return;
    dispatch(fetchCampaignDetail(selectedCampaign));
  }, [dispatch, selectionReady, isAll, isNone, selectedCampaign]);

  // Tiles for period overview and for one campaign (sums also come from campaign rows).
  useEffect(() => {
    if (!selectionReady || isMulti || isNone) return;
    dispatch(
      fetchCampaignMetrics(
        isAll ? { date_from: dateFrom, date_to: dateTo } : { ids: String(selectedCampaign) }
      )
    );
  }, [dispatch, selectionReady, isAll, isNone, isMulti, selectedCampaign, dateFrom, dateTo]);

  useEffect(() => {
    // Narrowed selection: always load recipients. All selected: only when filtered.
    if (!selectionReady || !showPeopleList) return;
    dispatch(
      fetchRecipients({
        // All selected: send the period, not every id (keeps the URL short).
        broadcastId: isAll ? "" : selectedCampaign,
        scope: isAll ? PERIOD_SCOPE : "",
        search: appliedSearch,
        message_status: messageStatus,
        wa_response: waResponse,
        sales_outcome: replyFilter,
        source: sourceFilterParam,
        date_from: dateFrom,
        date_to: dateTo,
        page: recipientsPage,
        page_size: WATI_TABLE_PAGE_SIZE,
        ordering: recipientOrdering,
        refresh: false,
      })
    );
  }, [
    recipientOrdering,
    dispatch,
    selectionReady,
    showPeopleList,
    isAll,
    selectedCampaign,
    appliedSearch,
    messageStatus,
    waResponse,
    replyFilter,
    sourceFilterParam,
    dateFrom,
    dateTo,
    recipientsPage,
  ]);

  // After manual Refresh only: poll overview while snapshots report syncing (15s, max 60s).
  const pollStartedAtRef = useRef(0);
  const [pollExpired, setPollExpired] = useState(false);
  const overviewSyncing = Boolean(isAll && overview.data?.syncing);
  useEffect(() => {
    if (!overviewPollEnabled || !overviewSyncing || pollExpired) return undefined;
    if (!pollStartedAtRef.current) pollStartedAtRef.current = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - pollStartedAtRef.current > SYNC_POLL_MAX_MS) {
        clearInterval(timer);
        setPollExpired(true);
        setOverviewPollEnabled(false);
        return;
      }
      dispatch(
        fetchOverview({
          date_from: dateFrom,
          date_to: dateTo,
          page: 1,
          page_size: WATI_CAMPAIGNS_PAGE_SIZE,
          silent: true,
        })
      );
    }, SYNC_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [overviewPollEnabled, overviewSyncing, pollExpired, dispatch, dateFrom, dateTo]);
  useEffect(() => {
    if (!overviewSyncing) {
      pollStartedAtRef.current = 0;
      setOverviewPollEnabled(false);
    }
  }, [overviewSyncing]);
  useEffect(() => {
    pollStartedAtRef.current = 0;
    setPollExpired(false);
    setOverviewPollEnabled(false);
  }, [dateFrom, dateTo]);
  const showSyncing = Boolean(overviewSyncing && overviewPollEnabled && !pollExpired);
  const lastSyncedAt = isAll ? overview.data?.last_synced_at : detail.data?.synced_at;

  // When the period loads or the date range changes, tick every campaign in that period.
  // Wait for the overview of *this* range: right after a period change the store still holds
  // the previous period's rows, and acting on them kept the old campaigns selected.
  useEffect(() => {
    const rangeKey = `${dateFrom}|${dateTo}`;
    if (overview.loading || overview.error || overview.range !== rangeKey) return;
    if (selectionRange === rangeKey) return;
    setSelectionRange(rangeKey);
    let nextIds = periodCampaignIds;
    if (restoreSelectionRef.current) {
      // First load after opening with campaigns in the address bar (back from Responded,
      // reload): keep the ones in this period. None left → fall back to every campaign.
      restoreSelectionRef.current = false;
      const kept = selectedCampaignIds.filter((id) => periodCampaignIds.includes(id));
      if (kept.length) nextIds = kept;
    }
    const next = nextIds.join(",");
    const nextIsAll =
      periodCampaignIds.length > 0 &&
      nextIds.length === periodCampaignIds.length &&
      periodCampaignIds.every((id) => nextIds.includes(id));
    // Every campaign in the period is selected: no ids in the address bar.
    setUrlCampaign(nextIsAll ? "" : next);
    // An empty period clears the selection ("No campaigns in this period").
    if (next === selectedCampaign) return;
    setSelectedCampaign(next);
    setRecipientsPage(1);
    dispatch(closeRecipientDrawer());
  }, [
    dispatch,
    periodCampaignIds,
    selectedCampaignIds,
    dateFrom,
    dateTo,
    overview.loading,
    overview.error,
    overview.range,
    selectionRange,
    selectedCampaign,
  ]);

  const handleRefresh = useCallback(async () => {
    setAppliedSearch(search.trim());
    setRefreshing(true);
    try {
      const campaignId = isAll || isNone ? "" : selectedCampaign;
      // Single/multi: the detail refresh rebuilds the contact list from WATI (and re-checks
      // "failed" contacts against their chats) — load the table only after it finishes, so
      // the table shows the corrected statuses instead of a half-rebuilt list.
      if (campaignId) {
        await dispatch(fetchCampaignDetail({ broadcastId: campaignId, refresh: true }));
      }
      if (!isMulti) {
        dispatch(
          fetchCampaignMetrics(
            campaignId ? { ids: campaignId } : { date_from: dateFrom, date_to: dateTo }
          )
        );
      }
      await Promise.all([
        // Period overview: enqueue a background WATI sync for this page's campaigns.
        // Selection: only those campaigns are recomputed (detail refresh above).
        dispatch(
          fetchOverview({
            date_from: dateFrom,
            date_to: dateTo,
            page: 1,
            page_size: WATI_CAMPAIGNS_PAGE_SIZE,
            refresh: !campaignId,
          })
        ),
        campaignId
          ? dispatch(
              fetchRecipients({
                broadcastId: campaignId,
                search: search.trim(),
                message_status: messageStatus,
                wa_response: waResponse,
                sales_outcome: replyFilter,
                source: sourceFilterParam,
                date_from: dateFrom,
                date_to: dateTo,
                page: recipientsPage,
                page_size: WATI_TABLE_PAGE_SIZE,
                ordering: recipientOrdering,
                refresh: true,
              })
            )
          : Promise.resolve(),
      ]);
      pollStartedAtRef.current = Date.now();
      setPollExpired(false);
      // Period Refresh may enqueue background sync — allow brief silent polls.
      if (!campaignId) setOverviewPollEnabled(true);
    } finally {
      setRefreshing(false);
    }
  }, [
    dispatch,
    search,
    selectedCampaign,
    isAll,
    isNone,
    isMulti,
    dateFrom,
    dateTo,
    messageStatus,
    waResponse,
    replyFilter,
    sourceFilterParam,
    recipientsPage,
    recipientOrdering,
  ]);

  /** Accepts one id or an array of ids from the checkbox picker. [] = none selected. */
  const handleCampaignChange = useCallback(
    (value) => {
      const ids = Array.isArray(value)
        ? value.map(String).filter(Boolean)
        : value && value !== "all"
          ? [String(value)]
          : [];
      const next = ids.join(",");
      const nextIsAll =
        periodCampaignIds.length > 0 &&
        ids.length === periodCampaignIds.length &&
        periodCampaignIds.every((id) => ids.includes(id));
      const wasAllOrNone = isAll || isNone;
      const crossesOverview = nextIsAll || wasAllOrNone || !ids.length;
      setSelectedCampaign(next);
      setRecipientsPage(1);
      if (crossesOverview) {
        setSearch("");
        setAppliedSearch("");
        setWaResponse("");
        setWaReply("");
        setReplyOptions([]);
        setMessageStatus("");
        setFilterSources([]);
      }
      dispatch(closeRecipientDrawer());
      // All selected → no ids in the address bar (it is also sent as Referer on API calls).
      setUrlCampaign(nextIsAll ? "" : next);
    },
    [dispatch, isAll, isNone, periodCampaignIds]
  );

  const handlePresetChange = useCallback((value) => {
    setPreset(value);
    const range = getWatiRangeForPreset(value);
    setDateFrom(range.from);
    setDateTo(range.to);
    setRecipientsPage(1);
  }, []);

  // Custom range: ignore a cleared input, keep from <= to, and keep the range within
  // WATI_MAX_RANGE_DAYS — the edited end wins and the other end is dragged along.
  const handleDateFromChange = useCallback(
    (value) => {
      if (!value) return;
      const next = clampWatiRange(value, dateTo, "from");
      setPreset("");
      setDateFrom(next.from);
      setDateTo(next.to);
      setRecipientsPage(1);
    },
    [dateTo]
  );

  const handleDateToChange = useCallback(
    (value) => {
      if (!value) return;
      const next = clampWatiRange(dateFrom, value, "to");
      setPreset("");
      setDateFrom(next.from);
      setDateTo(next.to);
      setRecipientsPage(1);
    },
    [dateFrom]
  );

  const campaignOptions = useMemo(() => {
    const rows = overview.data?.results || [];
    const opts = rows.map((r) => ({
      value: String(r.id),
      label: r.name || r.id,
    }));
    // Selected campaigns outside the loaded date range still need a named option.
    const namesFromDetail = {};
    if (isMulti) {
      (detail.data?.campaigns || []).forEach((c) => {
        if (c?.id) namesFromDetail[String(c.id)] = c.name || c.id;
      });
    } else if (detail.data?.id) {
      namesFromDetail[String(detail.data.id)] = detail.data.name || detail.data.id;
    }
    selectedCampaignIds
      .filter((id) => !opts.some((o) => o.value === id))
      .reverse()
      .forEach((id) => opts.unshift({ value: id, label: namesFromDetail[id] || id }));
    return opts;
  }, [overview.data?.results, isMulti, selectedCampaignIds, detail.data]);

  const tilesScope = isNone
    ? "No campaigns selected"
    : isAll
      ? `${selectedCampaignIds.length} campaigns in this period`
      : isMulti
        ? `${selectedCampaignIds.length} selected campaigns`
        : "This campaign";
  // Same snapshot rows as the period table, filtered to the ticked campaigns.
  // Using overview for both "all selected" and "subset" keeps unchecking subtractive.
  const selectedOverviewRows = useMemo(() => {
    if (isNone) return [];
    const overviewRows = overview.data?.results || [];
    if (isAll) return overviewRows;
    const selected = new Set(selectedCampaignIds);
    return overviewRows.filter((r) => selected.has(String(r.id)));
  }, [isNone, isAll, overview.data?.results, selectedCampaignIds]);

  // Campaigns table under the tiles when a subset is selected.
  const singleCampaignRows = useMemo(() => {
    if (isAll || isNone) return [];
    if (selectedOverviewRows.length) return selectedOverviewRows;
    if (isMulti) {
      return String(detail.data?.id || "") === String(selectedCampaign) ? detail.data?.rows || [] : [];
    }
    const id = String(selectedCampaign);
    return String(detail.data?.id || "") === id ? [detail.data] : [];
  }, [
    isAll,
    isNone,
    isMulti,
    selectedOverviewRows,
    selectedCampaign,
    detail.data,
  ]);

  // Period view: WATI overview totals (match WATI UI). Subset: sum of selected campaign rows.
  const campaignRowsForTiles = isNone ? [] : isAll ? selectedOverviewRows : singleCampaignRows;
  const tileMetrics = useMemo(() => {
    if (isNone) return null;
    if (isAll) {
      const fromWati = metricsFromWatiOverview(overview.data?.overview_metrics);
      if (fromWati && (fromWati.people.sent || fromWati.people.delivered || fromWati.people.failed)) {
        return fromWati;
      }
    }
    if (!campaignRowsForTiles.length) return null;
    return metricsFromCampaignSums(campaignRowsForTiles);
  }, [isNone, isAll, overview.data?.overview_metrics, campaignRowsForTiles]);
  // All view: sync note from the listed rows (the combined detail isn't loaded there).
  const allViewSync = useMemo(() => {
    if (!isAll) return null;
    const times = selectedOverviewRows.map((r) => r.synced_at).filter(Boolean).sort();
    return {
      total: selectedOverviewRows.length,
      synced: times.length,
      partial: selectedOverviewRows.filter((r) => r.sync_error).length,
      latest_synced_at: times.length ? times[times.length - 1] : null,
    };
  }, [isAll, selectedOverviewRows]);
  const tilesLoading = overview.loading;
  const tilesError = overview.error;
  // Unique-people total for the Students & contacts "showing X of Y" line (not campaign sums).
  // All view has no combined detail loaded, so it shows the plain filtered count.
  const uniquePeopleTotal = isAll
    ? null
    : isMulti
    ? detail.data?.metrics?.people?.total
    : metricsState.data?.metrics?.people?.total;
  const filtersActive = Boolean(
    appliedSearch || messageStatus || waResponse || replyFilter || sourceFilterParam
  );

  // A new campaign/filter combination is a new audience: start again from "all matching".
  useEffect(() => {
    setAudienceSelection(ALL_SELECTION);
  }, [selectedCampaign, appliedSearch, messageStatus, waResponse, replyFilter, sourceFilterParam]);

  // WA status dropdown choices come with the Responded table data; keep the last ones while
  // the table reloads so the dropdown doesn't flicker.
  const replyOptionsFromApi = recipients.data?.reply_options;
  useEffect(() => {
    if (!showReplyColumn) {
      setReplyOptions([]);
      return;
    }
    if (Array.isArray(replyOptionsFromApi)) setReplyOptions(replyOptionsFromApi);
  }, [showReplyColumn, replyOptionsFromApi]);

  const recipientsCount = Number(recipients.data?.count) || 0;
  const audienceCount =
    audienceSelection.mode === "all"
      ? Math.max(recipientsCount - audienceSelection.excluded.size, 0)
      : audienceSelection.included.size;

  const isRowSelected = useCallback(
    (row) => {
      const phone = String(row?.phone || "");
      if (!phone) return false;
      return audienceSelection.mode === "all"
        ? !audienceSelection.excluded.has(phone)
        : audienceSelection.included.has(phone);
    },
    [audienceSelection]
  );

  const setRowsSelected = useCallback((rows, checked) => {
    setAudienceSelection((prev) => {
      const key = prev.mode === "all" ? "excluded" : "included";
      const next = new Map(prev[key]);
      rows.forEach((row) => {
        const phone = String(row?.phone || "");
        if (!phone) return;
        // In "all" mode a checked row is one NOT in the excluded map.
        const add = prev.mode === "all" ? !checked : checked;
        if (add) next.set(phone, row);
        else next.delete(phone);
      });
      return { ...prev, [key]: next };
    });
  }, []);

  const handleToggleRow = useCallback(
    (row) => setRowsSelected([row], !isRowSelected(row)),
    [setRowsSelected, isRowSelected]
  );

  const audienceFilterLabel = useMemo(() => {
    const parts = [];
    const response = WA_RESPONSE_FILTER_OPTIONS.find((o) => o.value && o.value === waResponse);
    if (response) parts.push(response.label);
    if (replyFilter) {
      const reply = replyOptions.find((o) => o.value === replyFilter);
      parts.push(reply?.label || (replyFilter === TEXT_REPLY_OPTION ? "Text reply" : replyFilter));
    }
    const status = MESSAGE_STATUS_FILTER_OPTIONS.find((o) => o.value && o.value === messageStatus);
    if (status) parts.push(status.label);
    if (sourceFilterParam) parts.push(`Source: ${filterSources.join(", ")}`);
    if (appliedSearch) parts.push(`Search: ${appliedSearch}`);
    return parts.join(" · ");
  }, [
    waResponse,
    replyFilter,
    replyOptions,
    messageStatus,
    sourceFilterParam,
    filterSources,
    appliedSearch,
  ]);

  const followUpAudience = useMemo(() => {
    if (!showPeopleList) return null;
    // All view loads no combined detail; take the names from the period overview rows.
    const combinedNames = isAll
      ? (overview.data?.results || []).map((r) => r?.name).filter(Boolean)
      : isMulti
        ? (detail.data?.campaigns || []).map((c) => c?.name).filter(Boolean)
        : [];
    return {
      // Several campaigns → the backend combines them to one row (and one send) per person.
      broadcastId: isMulti ? null : String(selectedCampaign),
      broadcastIds: isMulti ? selectedCampaignIds : null,
      // Never a wall of names in a title: two read fine, more become a count.
      campaignName: isMulti
        ? combinedNames.length === 2
          ? combinedNames.join(" + ")
          : `${selectedCampaignIds.length} selected campaigns`
        : detail.data?.name || String(selectedCampaign),
      campaignNames: isMulti ? combinedNames : null,
      filters: {
        search: appliedSearch,
        message_status: messageStatus,
        wa_response: waResponse,
        sales_outcome: replyFilter,
        source: sourceFilterParam,
      },
      excludePhones:
        audienceSelection.mode === "all" ? Array.from(audienceSelection.excluded.keys()) : [],
      includePhones:
        audienceSelection.mode === "some" ? Array.from(audienceSelection.included.keys()) : [],
      count: audienceCount,
      filterLabel: audienceFilterLabel,
    };
  }, [
    isAll,
    showPeopleList,
    isMulti,
    selectedCampaign,
    selectedCampaignIds,
    overview.data?.results,
    detail.data?.name,
    detail.data?.campaigns,
    appliedSearch,
    messageStatus,
    waResponse,
    replyFilter,
    sourceFilterParam,
    audienceSelection,
    audienceCount,
    audienceFilterLabel,
  ]);

  /** Responded leads page for the selection (or one campaign of it), keeping the Source filter. */
  const goToResponded = useCallback(
    ({ campaign = "", followUp = "" } = {}) => {
      // All selected: hand over the period ("scope=period"), not every campaign id.
      const q = new URLSearchParams();
      if (isAll || (!selectedCampaignIds.length && !campaign)) {
        if (!periodCampaignIds.length) return;
        q.set("scope", PERIOD_SCOPE);
        if (campaign) q.set("only", campaign);
      } else {
        const ids = selectedCampaignIds.length ? selectedCampaignIds : [campaign];
        q.set("campaign", ids.join(","));
        if (campaign && ids.length > 1) q.set("only", campaign);
      }
      if (followUp) q.set("follow_up", followUp);
      if (sourceFilterParam) q.set("source", sourceFilterParam);
      // Custom range has no preset here; Responded calls it "custom".
      q.set("preset", preset || "custom");
      if (dateFrom) q.set("date_from", dateFrom);
      if (dateTo) q.set("date_to", dateTo);
      router.push(`/wati/campaigns/responded?${q}`);
    },
    [router, isAll, periodCampaignIds, selectedCampaignIds, sourceFilterParam, preset, dateFrom, dateTo]
  );

  /** Excel of every person matching the current filters (all pages, not the table page). */
  const handleExportExcel = useCallback(() => {
    if (!showPeopleList || exporting || !recipientsCount) return;
    dispatch(
      exportRecipients({
        ids: isAll ? [] : selectedCampaignIds,
        scope: isAll ? PERIOD_SCOPE : "",
        search: appliedSearch,
        message_status: messageStatus,
        wa_response: waResponse,
        reply_choice: replyFilter,
        source: sourceFilterParam,
        date_from: dateFrom,
        date_to: dateTo,
      })
    );
  }, [
    dispatch,
    showPeopleList,
    exporting,
    recipientsCount,
    isAll,
    selectedCampaignIds,
    appliedSearch,
    messageStatus,
    waResponse,
    replyFilter,
    sourceFilterParam,
    dateFrom,
    dateTo,
  ]);

  const recipientsRef = useRef(null);
  const handleTileClick = useCallback(
    (key) => {
      if (key === "replied") return goToResponded();
      // Other tiles narrow the Students & contacts list below.
      if (key === "read") {
        setMessageStatus("read");
        setWaResponse("");
      } else if (key === "failed") {
        // Message status Failed = failed in every selected campaign (same as the tile).
        setMessageStatus("failed");
        setWaResponse("");
      } else if (key === "not_responded") {
        setMessageStatus("");
        setWaResponse("not_responded");
      }
      setWaReply("");
      setRecipientsPage(1);
      recipientsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return undefined;
    },
    [goToResponded]
  );

  const openDrawerFor = useCallback(
    (row) => {
      const phone = row.phone;
      const leadOrPhone = row.lead_id != null ? String(row.lead_id) : phone;
      // Combined rows carry the person's best campaign — open that campaign's chat.
      const broadcastId = row.broadcast_id || (!isAll && !isMulti ? selectedCampaign : null);
      if ((!phone && !leadOrPhone) || !broadcastId) return;
      const previewName =
        row.display_name || row.lead_name || (phone ? `Contact · ${phone}` : null);
      dispatch(openRecipientDrawer({ phone, leadOrPhone, previewName }));
      dispatch(
        fetchRecipientDrawer({
          broadcastId,
          leadOrPhone: leadOrPhone || phone,
          phone: phone || leadOrPhone,
          // Scope chat to the selected campaign(s); All Campaigns keeps the full thread.
          scopeCampaign: !isAll,
          // Several selected → every selected campaign this contact received, not just the latest.
          campaignIds: isMulti && Array.isArray(row.campaign_ids) ? row.campaign_ids : [],
        })
      );
    },
    [dispatch, isAll, isMulti, selectedCampaign]
  );

  return (
    <div className="flex w-full max-w-full flex-1 flex-col gap-6 p-4 sm:p-6 lg:p-8">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              {!isAll && !isNone ? (
                <button
                  type="button"
                  onClick={() => handleCampaignChange(periodCampaignIds)}
                  className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                  All campaigns in period
                  {isMulti ? (
                    <span className="text-muted-foreground/70">/ {selectedCampaignIds.length} selected</span>
                  ) : detail.data?.name ? (
                    <span className="max-w-[360px] truncate text-muted-foreground/70" title={detail.data.name}>
                      / {detail.data.name}
                    </span>
                  ) : null}
                </button>
              ) : null}
              <CardTitle className="text-2xl">WATI campaigns</CardTitle>
              <CardDescription>
                {isNone
                  ? "Select campaigns in the picker to see results for this period."
                  : isAll
                    ? "All campaigns in this period are selected. Untick any to narrow the view."
                    : isMulti
                      ? "Combined results of the selected campaigns."
                      : "Results and recipients of this campaign."}
              </CardDescription>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
              <Button
                type="button"
                size="sm"
                className="gap-2"
                disabled={
                  refreshing || showSyncing || overview.loading || (!isAll && recipients.loading)
                }
                onClick={handleRefresh}
              >
                {refreshing || showSyncing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                {showSyncing ? "Syncing…" : "Refresh"}
              </Button>
              {allViewSync?.total ? (
                <SyncNote sync={allViewSync} />
              ) : isMulti && !isAll && detail.data?.sync ? (
                <SyncNote sync={detail.data.sync} />
              ) : lastSyncedAt ? (
                <span className="text-xs text-muted-foreground">
                  Last synced {formatSyncedAgo(lastSyncedAt)}
                </span>
              ) : null}
            </div>
          </div>
        </CardHeader>
      </Card>

      <CampaignWorkspaceFilters
        campaignOptions={campaignOptions}
        selectedCampaigns={selectedCampaignIds}
        onCampaignsChange={handleCampaignChange}
        showRecipientFilters={!isNone}
        showCampaignChips={!isAll}
        preset={preset}
        onPresetChange={handlePresetChange}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={handleDateFromChange}
        onDateToChange={handleDateToChange}
        search={search}
        onSearchChange={setSearch}
        onSearchSubmit={() => setAppliedSearch(search.trim())}
        messageStatus={messageStatus}
        onMessageStatusChange={(value) => {
          setMessageStatus(value);
          setRecipientsPage(1);
        }}
        waResponse={waResponse}
        onWaResponseChange={(value) => {
          setWaResponse(value);
          if (value !== "responded") setWaReply("");
          setRecipientsPage(1);
        }}
        waReply={waReply}
        onWaReplyChange={(value) => {
          setWaReply(value);
          setRecipientsPage(1);
        }}
        waReplyOptions={replyOptions}
        filterSources={filterSources}
        onFilterSourcesChange={(values) => {
          setFilterSources(values);
          setRecipientsPage(1);
        }}
      />

      {isNone ? (
        <p className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
          {periodCampaignIds.length
            ? "Select at least one campaign and click Apply to see metrics and lists."
            : "No campaigns in this period. Widen the date range."}
        </p>
      ) : (
        <WatiMetricTiles
          metrics={tileMetrics}
          loading={tilesLoading}
          error={tilesError}
          scopeLabel={tilesScope}
          onTileClick={handleTileClick}
          listActions={!isAll}
        />
      )}

      {isNone ? null : isAll ? (
        <div className="space-y-2">
          {!allViewFiltered ? (
            <p className="text-xs text-muted-foreground">
              Search or use the filters above to list students &amp; contacts across all these
              campaigns.
            </p>
          ) : null}
          <h2 className="text-sm font-semibold text-foreground">
            Campaigns
            {overview.data?.total != null ? (
              <span className="ml-1 font-normal text-muted-foreground">({overview.data.total})</span>
            ) : null}
          </h2>
          <CampaignsTable
            results={overview.data?.results || []}
            loading={overview.loading}
            error={overview.error}
            onRowClick={(row) => handleCampaignChange(String(row.id))}
          />
        </div>
      ) : (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">
            {isMulti ? "In these campaigns" : "Campaign"}
          </h2>
          <CampaignsTable
            results={singleCampaignRows}
            loading={detail.loading && !singleCampaignRows.length}
            error={detail.error}
            selectionMode={isMulti}
            onRowClick={isMulti ? (row) => handleCampaignChange(String(row.id)) : undefined}
            onRespondedClick={(row) => goToResponded({ campaign: String(row.id) })}
            emptyMessage="No campaigns selected."
          />
        </div>
      )}

      {showPeopleList ? (
        <>
          {recipients.error ? <p className="text-sm text-destructive">{recipients.error}</p> : null}
          <div className="space-y-2" ref={recipientsRef}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-foreground">
                  Students &amp; contacts
                  {recipients.data ? (
                    <span className="ml-1 font-normal text-muted-foreground">
                      {filtersActive && uniquePeopleTotal != null
                        ? `· showing ${formatWatiCount(recipientsCount)} of ${formatWatiCount(uniquePeopleTotal)} people`
                        : `· ${formatWatiCount(recipientsCount)} people`}
                    </span>
                  ) : null}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Filters above narrow this list and the Excel export. Tick rows to choose who gets a
                  follow-up.
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-stretch gap-1 sm:items-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  disabled={exporting || recipients.loading || !recipientsCount}
                  onClick={handleExportExcel}
                >
                  {exporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Export Excel
                </Button>
                {exportError ? (
                  <span className="max-w-xs text-xs text-destructive">{exportError}</span>
                ) : null}
              </div>
            </div>
            <div className="flex flex-col gap-2 rounded-lg border border-orange-200 bg-orange-50/60 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-xs text-foreground">
                <span className="font-semibold">
                  {recipients.loading && !recipients.data ? "…" : audienceCount}
                </span>{" "}
                {audienceSelection.mode === "all"
                  ? `of ${recipientsCount} selected (all pages)`
                  : "picked"}
                {audienceFilterLabel ? (
                  <span className="text-muted-foreground"> · {audienceFilterLabel}</span>
                ) : null}
                <span className="ml-2 inline-flex gap-2">
                  {audienceSelection.mode === "all" && audienceSelection.excluded.size === 0 ? null : (
                    <button
                      type="button"
                      className="font-medium text-[#FF8000] hover:underline"
                      onClick={() => setAudienceSelection(ALL_SELECTION)}
                    >
                      Select all matching
                    </button>
                  )}
                  {audienceCount > 0 ? (
                    <button
                      type="button"
                      className="font-medium text-muted-foreground hover:text-foreground hover:underline"
                      onClick={() => setAudienceSelection(EMPTY_PICK)}
                    >
                      Clear selection
                    </button>
                  ) : null}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                className="shrink-0 gap-2"
                disabled={recipients.loading || audienceCount === 0}
                onClick={() => setFollowUpOpen(true)}
              >
                <Megaphone className="h-4 w-4" />
                Send campaign to {audienceCount} recipient{audienceCount === 1 ? "" : "s"}
              </Button>
            </div>
            <CampaignRecipientsTable
              results={recipients.data?.results || []}
              loading={recipients.loading}
              error={recipients.error}
              page={recipients.data?.page || recipientsPage}
              count={recipients.data?.count || 0}
              pageSize={recipients.data?.page_size || WATI_TABLE_PAGE_SIZE}
              onPageChange={setRecipientsPage}
              onRowClick={openDrawerFor}
              showSearch={false}
              showCampaign={isMulti}
              selectable
              isRowSelected={isRowSelected}
              onToggleRow={handleToggleRow}
              onTogglePage={setRowsSelected}
              ordering={recipientOrdering}
              onOrderingChange={(value) => {
                setRecipientOrdering(value);
                setRecipientsPage(1);
              }}
              showReplyColumn={showReplyColumn}
              emptyMessage="No students or contacts found for this campaign and filters."
            />
          </div>
        </>
      ) : null}

      <CreateCampaignDrawer
        open={followUpOpen}
        onClose={() => setFollowUpOpen(false)}
        audience={followUpAudience}
      />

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

function formatWatiCount(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString(WATI_LOCALE) : "…";
}

/** "28 of 30 campaigns up to date · last sync 10:42 · 2 partial" */
function SyncNote({ sync }) {
  const total = Number(sync?.total) || 0;
  const synced = Number(sync?.synced) || 0;
  const partial = Number(sync?.partial) || 0;
  const last = formatSyncedAgo(sync?.latest_synced_at);
  return (
    <span className="text-xs text-muted-foreground">
      {synced} of {total} campaigns up to date
      {last ? ` · last sync ${last}` : ""}
      {partial ? <span className="text-amber-600"> · {partial} partial</span> : null}
    </span>
  );
}

function WatiCampaignsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center p-8">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <WatiCampaignsPageInner />
    </Suspense>
  );
}

export default withPrivateAuth(WatiCampaignsPage);
