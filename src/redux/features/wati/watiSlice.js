import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axios from "@/axios";
import { WATI_OVERVIEW_MAX_PAGES } from "@/lib/watiConstants";

/** Backend max page size; fetchOverview pulls every page so the table shows the whole period. */
export const WATI_CAMPAIGNS_PAGE_SIZE = 100;
export const WATI_TABLE_PAGE_SIZE = 50;

function rejectPayload(err, fallback) {
  const payload = err.response?.data;
  return typeof payload === "object" && payload !== null
    ? payload
    : { detail: err.message || fallback };
}

/** Background auto-refresh requests pass `silent: true` — no spinners, keep current data. */
function isSilent(action) {
  return Boolean(action.meta?.arg && typeof action.meta.arg === "object" && action.meta.arg.silent);
}

function detailArgId(action) {
  const arg = action.meta?.arg;
  return String(typeof arg === "object" && arg ? arg.broadcastId : arg || "");
}

/** Period key shared by the overview reducers and the campaigns page ("from|to"). */
export function overviewRangeKey(arg) {
  return `${arg?.date_from || ""}|${arg?.date_to || ""}`;
}

export const fetchOverview = createAsyncThunk(
  "wati/fetchOverview",
  async (
    {
      date_from = "",
      date_to = "",
      page = 1,
      page_size = WATI_CAMPAIGNS_PAGE_SIZE,
      refresh = false,
      // `silent: true` is read by the pending/rejected reducers via action.meta.arg.
    } = {},
    { rejectWithValue }
  ) => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(page_size),
      });
      if (date_from) params.set("date_from", date_from);
      if (date_to) params.set("date_to", date_to);
      if (refresh) params.set("refresh", "1");
      const { data } = await axios.get(`/wati/campaigns/overview/?${params}`);
      // All campaigns in the period: fetch remaining pages and merge rows.
      // Totals / overview_metrics already cover the full range, so keep page 1's.
      const results = [...(data?.results || [])];
      const total = Number(data?.total) || 0;
      let nextPage = Number(page) + 1;
      while (results.length < total && nextPage <= WATI_OVERVIEW_MAX_PAGES) {
        params.set("page", String(nextPage));
        params.delete("refresh");
        const { data: more } = await axios.get(`/wati/campaigns/overview/?${params}`);
        const rows = more?.results || [];
        if (!rows.length) break;
        results.push(...rows);
        nextPage += 1;
      }
      return { ...data, page: 1, results, count: results.length };
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to load WATI campaigns."));
    }
  }
);

export const fetchCampaignDetail = createAsyncThunk(
  "wati/fetchCampaignDetail",
  /**
   * Accepts a broadcast id, or `{ broadcastId, refresh }` to recompute from WATI.
   * Several ids ("a,b,c") load the combined (summed) donuts for the selected campaigns.
   */
  async (arg, { rejectWithValue }) => {
    const broadcastId = typeof arg === "object" && arg ? arg.broadcastId : arg;
    const refresh = typeof arg === "object" && arg ? Boolean(arg.refresh) : false;
    try {
      if (String(broadcastId || "").includes(",")) {
        // Tiles describe the whole selection — list filters (incl. Source) never change them.
        const params = new URLSearchParams({ ids: String(broadcastId) });
        if (refresh) params.set("refresh", "1");
        const { data } = await axios.get(`/wati/campaigns/combined/?${params}`);
        return data;
      }
      const qs = refresh ? "?refresh=1" : "";
      const { data } = await axios.get(
        `/wati/campaigns/${encodeURIComponent(broadcastId)}/${qs}`
      );
      return data;
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to load campaign."));
    }
  }
);

/**
 * People metrics for the tiles row: one campaign (`ids: "a"`) or every campaign created in the
 * period (`ids: ""` + date_from/date_to). Several campaigns use the combined detail instead.
 */
export const fetchCampaignMetrics = createAsyncThunk(
  "wati/fetchCampaignMetrics",
  async ({ ids = "", date_from = "", date_to = "", refresh = false } = {}, { rejectWithValue }) => {
    try {
      const params = new URLSearchParams({ rows: "0" });
      if (ids) params.set("ids", String(ids));
      else {
        if (date_from) params.set("date_from", date_from);
        if (date_to) params.set("date_to", date_to);
      }
      if (refresh) params.set("refresh", "1");
      const { data } = await axios.get(`/wati/campaigns/combined/?${params}`);
      return data;
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to load campaign metrics."));
    }
  }
);

export const fetchRecipients = createAsyncThunk(
  "wati/fetchRecipients",
  async (
    {
      broadcastId = "",
      search = "",
      message_status = "",
      sales_outcome = "",
      wa_response = "",
      source = "",
      date_from = "",
      date_to = "",
      page = 1,
      page_size = WATI_TABLE_PAGE_SIZE,
      unique,
      refresh = false,
      // "-last_activity" (newest first) | "last_activity" (oldest first) | "" (WATI order)
      ordering = "",
      // Database-backed list (Responded leads page; multi-campaign lists use it anyway).
      db = false,
      // One campaign inside the selection, and "none" = replied with no CRM follow-up.
      campaign = "",
      follow_up = "",
      // "period" = every campaign in date_from..date_to (no ids in the URL).
      scope = "",
    } = {},
    { rejectWithValue }
  ) => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(page_size),
      });
      if (scope) params.set("scope", scope);
      else if (broadcastId && broadcastId !== "all") params.set("broadcast_id", broadcastId);
      if (db) params.set("db", "1");
      if (campaign) params.set("campaign", campaign);
      if (follow_up) params.set("follow_up", follow_up);
      if (search) params.set("search", search);
      if (message_status) params.set("message_status", message_status);
      if (sales_outcome) params.set("sales_outcome", sales_outcome);
      if (wa_response) params.set("wa_response", wa_response);
      if (source) params.set("source", source);
      if (date_from) params.set("date_from", date_from);
      if (date_to) params.set("date_to", date_to);
      if (ordering) params.set("ordering", ordering);
      // All campaigns → unique contacts; single campaign → full recipient list.
      if (unique === true || unique === false) {
        params.set("unique", String(unique));
      } else if (scope) {
        params.set("unique", "false"); // a period behaves like a multi-campaign selection
      } else if (!broadcastId || broadcastId === "all") {
        params.set("unique", "true");
      } else {
        params.set("unique", "false");
      }
      if (refresh) params.set("refresh", "1");
      const { data } = await axios.get(`/wati/recipients/?${params}`);
      return data;
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to load students and contacts."));
    }
  }
);

/** Shared query string for recipients summary, list, and Excel export. */
export function responsesQuery({
  ids = [],
  // "period" (with no ids) = every campaign in date_from..date_to, resolved by the backend —
  // keeps "all campaigns selected" URLs short however many campaigns the period holds.
  scope = "",
  campaign = "",
  source = "",
  message_status = "",
  wa_response = "",
  reply_choice = "",
  follow_up = "",
  search = "",
  date_from = "",
  date_to = "",
} = {}) {
  const params = new URLSearchParams();
  if (ids.length) params.set("ids", ids.join(","));
  else if (scope) params.set("scope", scope);
  if (campaign) params.set("campaign", campaign);
  if (source) params.set("source", source);
  if (message_status) params.set("message_status", message_status);
  if (wa_response) params.set("wa_response", wa_response);
  if (reply_choice) params.set("reply_choice", reply_choice);
  if (follow_up) params.set("follow_up", follow_up);
  if (search) params.set("search", search);
  if (date_from) params.set("date_from", date_from);
  if (date_to) params.set("date_to", date_to);
  return params;
}

/** Responded leads page cards + per-campaign table (ignores the response / reply filters). */
export const fetchResponsesSummary = createAsyncThunk(
  "wati/fetchResponsesSummary",
  async ({ refresh = false, ...filters } = {}, { rejectWithValue }) => {
    try {
      const params = responsesQuery(filters);
      if (refresh) params.set("refresh", "1");
      const { data } = await axios.get(`/wati/responses/summary/?${params}`);
      return data;
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to load responses."));
    }
  }
);

/** Responded leads list (database-backed, one row per person). */
export const fetchResponsesList = createAsyncThunk(
  "wati/fetchResponsesList",
  async (
    { page = 1, page_size = 25, ordering = "-last_activity", ...filters } = {},
    { rejectWithValue }
  ) => {
    try {
      const params = responsesQuery(filters);
      // The recipients endpoint reads the selection as broadcast_id + sales_outcome.
      params.delete("ids");
      params.delete("reply_choice");
      if (filters.ids?.length) params.set("broadcast_id", filters.ids.join(","));
      if (filters.reply_choice) params.set("sales_outcome", filters.reply_choice);
      params.set("db", "1");
      // Students & contacts list: one row per person (unique). Charts above use campaign-sum.
      params.set("unique", "true");
      params.set("page", String(page));
      params.set("page_size", String(page_size));
      if (ordering) params.set("ordering", ordering);
      const { data } = await axios.get(`/wati/recipients/?${params}`);
      return data;
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to load responded leads."));
    }
  }
);

function filenameFromDisposition(header, fallback) {
  const match = /filename="?([^";]+)"?/i.exec(header || "");
  return match ? match[1] : fallback;
}

/** Excel of every lead matching the filters (server-built .xlsx). */
export const exportRecipients = createAsyncThunk(
  "wati/exportRecipients",
  async (filters = {}, { rejectWithValue }) => {
    try {
      const params = responsesQuery(filters);
      const body = Object.fromEntries(params.entries());
      const response = await axios.post(`/wati/recipients/export/`, body, { responseType: "blob" });
      const name = filenameFromDisposition(
        response.headers?.["content-disposition"],
        "wati-recipients.xlsx"
      );
      const url = window.URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      return { rows: Number(response.headers?.["x-row-count"]) || null, name };
    } catch (err) {
      // Error bodies arrive as a Blob because of responseType: "blob".
      let payload = err.response?.data;
      if (payload instanceof Blob) {
        try {
          payload = JSON.parse(await payload.text());
        } catch {
          payload = null;
        }
      }
      return rejectWithValue(
        payload && typeof payload === "object" ? payload : { detail: err.message || "Export failed." }
      );
    }
  }
);

export const fetchRecipientDrawer = createAsyncThunk(
  "wati/fetchRecipientDrawer",
  async (
    { broadcastId, leadOrPhone, phone, scopeCampaign = false, campaignIds = [] },
    { rejectWithValue }
  ) => {
    try {
      const key = encodeURIComponent(leadOrPhone || phone);
      const phoneKey = encodeURIComponent(phone || leadOrPhone);
      // Several selected campaigns → keep every one of their sends + replies in the chat.
      const extraIds = (campaignIds || []).map(String).filter((id) => id && id !== String(broadcastId));
      const historyParams = scopeCampaign
        ? { scope_campaign: 1, ...(extraIds.length ? { campaign_ids: extraIds.join(",") } : {}) }
        : undefined;
      const [activityRes, historyRes] = await Promise.all([
        axios.get(`/wati/campaigns/${encodeURIComponent(broadcastId)}/leads/${key}/activity/`),
        axios.get(
          `/wati/campaigns/${encodeURIComponent(broadcastId)}/recipients/${phoneKey}/history/`,
          // Selected campaign(s) only — All Campaigns keeps the full WhatsApp thread.
          { params: historyParams }
        ),
      ]);
      return {
        activity: activityRes.data,
        history: historyRes.data,
      };
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to load recipient details."));
    }
  }
);

/**
 * Leads table → phone popup: every WATI campaign sent to a lead plus the full WhatsApp thread.
 * Lead activity (local, fast) gives the campaign list + latest campaign id; the unscoped
 * history endpoint then returns the whole conversation (all campaign templates + replies).
 */
export const fetchLeadChat = createAsyncThunk(
  "wati/fetchLeadChat",
  async ({ leadId, phone }, { rejectWithValue }) => {
    try {
      const { data: activity } = await axios.get(`/wati/leads/${leadId}/activity/`);
      const campaigns = Array.isArray(activity?.campaigns) ? activity.campaigns : [];
      const broadcastId =
        activity?.summary?.latest_broadcast_id || campaigns[0]?.broadcast_id || "";
      const chatPhone = phone || activity?.phone || "";
      let history = null;
      if (broadcastId && chatPhone) {
        const { data } = await axios.get(
          `/wati/campaigns/${encodeURIComponent(broadcastId)}/recipients/${encodeURIComponent(
            chatPhone
          )}/history/`
        );
        history = data;
      }
      return {
        activity: {
          lead_id: activity?.lead_id ?? leadId,
          lead_name: activity?.lead_name || "",
          phone: activity?.phone || chatPhone,
          sales_outcome_label: activity?.sales_outcome_label || "",
          events: [],
        },
        history,
        campaigns,
      };
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to load WhatsApp chat."));
    }
  }
);

export const fetchWatiTemplates = createAsyncThunk(
  "wati/fetchWatiTemplates",
  // `{ refresh: true }` = "Reload templates": the server re-reads WATI (throttled);
  // otherwise it answers from its shared 1-hour template cache.
  async ({ refresh = false } = {}, { rejectWithValue }) => {
    try {
      const { data } = await axios.get(`/wati/templates/${refresh ? "?refresh=1" : ""}`);
      return data;
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to load templates."));
    }
  }
);

export const estimateOutboundCampaign = createAsyncThunk(
  "wati/estimateOutboundCampaign",
  async (body, { rejectWithValue }) => {
    try {
      const { data } = await axios.post(`/wati/outbound-campaigns/estimate/`, body);
      return data;
    } catch (err) {
      return rejectWithValue(rejectPayload(err, "Failed to estimate campaign."));
    }
  }
);

export const createOutboundCampaign = createAsyncThunk(
  "wati/createOutboundCampaign",
  async (body, { rejectWithValue }) => {
    try {
      const { data } = await axios.post(`/wati/outbound-campaigns/`, body);
      return data;
    } catch (err) {
      const payload = rejectPayload(err, "Failed to create campaign.");
      // No response (network drop / timeout) or a 5xx (incl. gateway timeouts): WATI may
      // already have sent the messages, so the drawer must not offer a plain retry.
      if (!err.response || err.response.status >= 500) {
        return rejectWithValue({
          ...payload,
          code: "outcome_unknown",
          detail:
            payload.code === "outcome_unknown" && payload.detail
              ? payload.detail
              : "The send did not complete normally. It may have been sent — check the campaigns list before trying again.",
        });
      }
      return rejectWithValue(payload);
    }
  }
);

const initialState = {
  overview: {
    loading: false,
    error: null,
    data: null,
    // "date_from|date_to" of the latest request, and of the data currently held.
    requestedRange: "",
    range: "",
  },
  detail: {
    loading: false,
    error: null,
    data: null,
  },
  recipients: {
    loading: false,
    error: null,
    data: null,
  },
  // Tiles row (single campaign / All view). `data` is kept while a new request loads.
  metrics: { loading: false, error: null, data: null, requestId: null },
  responses: {
    summary: { loading: false, error: null, data: null, requestId: null },
    list: { loading: false, error: null, data: null, requestId: null },
    exporting: false,
    exportError: null,
  },
  drawer: {
    open: false,
    loading: false,
    error: null,
    phone: null,
    leadOrPhone: null,
    previewName: null,
    data: null,
  },
  outbound: {
    templates: [],
    templatesFetchedAt: null,
    templatesLoading: false,
    templatesError: null,
    createLoading: false,
    createError: null,
  },
};

const watiSlice = createSlice({
  name: "wati",
  initialState,
  reducers: {
    openRecipientDrawer(state, action) {
      state.drawer.open = true;
      state.drawer.phone = action.payload?.phone ?? null;
      state.drawer.leadOrPhone = action.payload?.leadOrPhone ?? action.payload?.phone ?? null;
      state.drawer.previewName = action.payload?.previewName ?? null;
      state.drawer.error = null;
      // Never flash the previous contact's chat while the next one loads.
      state.drawer.data = null;
      state.drawer.loading = true;
    },
    closeRecipientDrawer(state) {
      state.drawer.open = false;
      state.drawer.loading = false;
      state.drawer.error = null;
      state.drawer.data = null;
      state.drawer.phone = null;
      state.drawer.leadOrPhone = null;
      state.drawer.previewName = null;
      state.drawer.requestId = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchOverview.pending, (state, action) => {
        // Silent polls (while snapshots sync) keep the table visible — no skeleton flash.
        if (action.meta.arg?.silent) return;
        state.overview.requestedRange = overviewRangeKey(action.meta.arg);
        state.overview.loading = true;
        state.overview.error = null;
      })
      .addCase(fetchOverview.fulfilled, (state, action) => {
        // A slower response for a period the user has already left must not replace it.
        const range = overviewRangeKey(action.meta.arg);
        if (state.overview.requestedRange && range !== state.overview.requestedRange) return;
        state.overview.loading = false;
        state.overview.data = action.payload;
        state.overview.range = range;
      })
      .addCase(fetchOverview.rejected, (state, action) => {
        // A failed background poll keeps the last good table instead of an error state.
        if (action.meta.arg?.silent) return;
        if (overviewRangeKey(action.meta.arg) !== state.overview.requestedRange) return;
        state.overview.loading = false;
        state.overview.error = action.payload?.detail || "Failed to load WATI campaigns.";
      })
      .addCase(fetchCampaignDetail.pending, (state, action) => {
        // Silent = background auto-refresh on page load: keep the current view on screen.
        if (isSilent(action)) return;
        state.detail.loading = true;
        state.detail.error = null;
        state.detail.broadcastId = detailArgId(action);
      })
      .addCase(fetchCampaignDetail.fulfilled, (state, action) => {
        // A slow response for a campaign the user has already left must not replace it.
        if (state.detail.broadcastId && detailArgId(action) !== state.detail.broadcastId) return;
        if (!isSilent(action)) state.detail.loading = false;
        state.detail.data = action.payload;
      })
      .addCase(fetchCampaignDetail.rejected, (state, action) => {
        if (isSilent(action)) return; // keep the last good numbers
        if (state.detail.broadcastId && detailArgId(action) !== state.detail.broadcastId) return;
        state.detail.loading = false;
        state.detail.error = action.payload?.detail || "Failed to load campaign.";
      })
      .addCase(fetchCampaignMetrics.pending, (state, action) => {
        state.metrics.requestId = action.meta.requestId;
        state.metrics.loading = true;
        state.metrics.error = null;
      })
      .addCase(fetchCampaignMetrics.fulfilled, (state, action) => {
        if (state.metrics.requestId !== action.meta.requestId) return;
        state.metrics.loading = false;
        state.metrics.data = action.payload;
      })
      .addCase(fetchCampaignMetrics.rejected, (state, action) => {
        if (state.metrics.requestId !== action.meta.requestId) return;
        state.metrics.loading = false;
        state.metrics.error = action.payload?.detail || "Failed to load campaign metrics.";
      })
      .addCase(fetchRecipients.pending, (state, action) => {
        // Newest request wins (filters changed, or a background refresh finished later).
        state.recipients.requestId = action.meta.requestId;
        if (isSilent(action)) return;
        state.recipients.loading = true;
        state.recipients.error = null;
        // Drop prior filter snapshot so All Campaigns tiles don't keep overall totals
        // while a search/status request is in flight.
        if (state.recipients.data) {
          state.recipients.data = {
            ...state.recipients.data,
            filter_metrics: undefined,
          };
        }
      })
      .addCase(fetchRecipients.fulfilled, (state, action) => {
        if (state.recipients.requestId && action.meta.requestId !== state.recipients.requestId) return;
        state.recipients.loading = false;
        state.recipients.data = action.payload;
      })
      .addCase(fetchRecipients.rejected, (state, action) => {
        if (state.recipients.requestId && action.meta.requestId !== state.recipients.requestId) return;
        state.recipients.loading = false;
        if (isSilent(action)) return; // keep the last good table
        state.recipients.error = action.payload?.detail || "Failed to load students and contacts.";
      })
      .addCase(fetchResponsesSummary.pending, (state, action) => {
        state.responses.summary.requestId = action.meta.requestId;
        state.responses.summary.loading = true;
        state.responses.summary.error = null;
      })
      .addCase(fetchResponsesSummary.fulfilled, (state, action) => {
        if (state.responses.summary.requestId !== action.meta.requestId) return;
        state.responses.summary.loading = false;
        state.responses.summary.data = action.payload;
      })
      .addCase(fetchResponsesSummary.rejected, (state, action) => {
        if (state.responses.summary.requestId !== action.meta.requestId) return;
        state.responses.summary.loading = false;
        state.responses.summary.error = action.payload?.detail || "Failed to load responses.";
      })
      .addCase(fetchResponsesList.pending, (state, action) => {
        state.responses.list.requestId = action.meta.requestId;
        state.responses.list.loading = true;
        state.responses.list.error = null;
      })
      .addCase(fetchResponsesList.fulfilled, (state, action) => {
        if (state.responses.list.requestId !== action.meta.requestId) return;
        state.responses.list.loading = false;
        state.responses.list.data = action.payload;
      })
      .addCase(fetchResponsesList.rejected, (state, action) => {
        if (state.responses.list.requestId !== action.meta.requestId) return;
        state.responses.list.loading = false;
        state.responses.list.error = action.payload?.detail || "Failed to load responded leads.";
      })
      .addCase(exportRecipients.pending, (state) => {
        state.responses.exporting = true;
        state.responses.exportError = null;
      })
      .addCase(exportRecipients.fulfilled, (state) => {
        state.responses.exporting = false;
      })
      .addCase(exportRecipients.rejected, (state, action) => {
        state.responses.exporting = false;
        state.responses.exportError = action.payload?.detail || "Export failed.";
      })
      .addCase(fetchRecipientDrawer.pending, (state) => {
        state.drawer.loading = true;
        state.drawer.error = null;
      })
      .addCase(fetchRecipientDrawer.fulfilled, (state, action) => {
        state.drawer.loading = false;
        state.drawer.data = action.payload;
      })
      .addCase(fetchRecipientDrawer.rejected, (state, action) => {
        state.drawer.loading = false;
        state.drawer.error = action.payload?.detail || "Failed to load recipient.";
      })
      .addCase(fetchLeadChat.pending, (state, action) => {
        state.drawer.loading = true;
        state.drawer.error = null;
        state.drawer.requestId = action.meta.requestId;
      })
      .addCase(fetchLeadChat.fulfilled, (state, action) => {
        // Ignore a slow response for a lead the user already closed / switched away from.
        if (!state.drawer.open || state.drawer.requestId !== action.meta.requestId) return;
        state.drawer.loading = false;
        state.drawer.data = action.payload;
      })
      .addCase(fetchLeadChat.rejected, (state, action) => {
        if (!state.drawer.open || state.drawer.requestId !== action.meta.requestId) return;
        state.drawer.loading = false;
        state.drawer.error = action.payload?.detail || "Failed to load WhatsApp chat.";
      })
      .addCase(fetchWatiTemplates.pending, (state) => {
        state.outbound.templatesLoading = true;
        state.outbound.templatesError = null;
      })
      .addCase(fetchWatiTemplates.fulfilled, (state, action) => {
        state.outbound.templatesLoading = false;
        state.outbound.templates = action.payload?.results || [];
        state.outbound.templatesFetchedAt = action.payload?.fetched_at || null;
      })
      .addCase(fetchWatiTemplates.rejected, (state, action) => {
        state.outbound.templatesLoading = false;
        state.outbound.templatesError = action.payload?.detail || "Failed to load templates.";
      })
      .addCase(createOutboundCampaign.pending, (state) => {
        state.outbound.createLoading = true;
        state.outbound.createError = null;
      })
      .addCase(createOutboundCampaign.fulfilled, (state) => {
        state.outbound.createLoading = false;
      })
      .addCase(createOutboundCampaign.rejected, (state, action) => {
        state.outbound.createLoading = false;
        state.outbound.createError = action.payload?.detail || "Failed to create campaign.";
      });
  },
});

export const { openRecipientDrawer, closeRecipientDrawer } = watiSlice.actions;
export default watiSlice.reducer;
