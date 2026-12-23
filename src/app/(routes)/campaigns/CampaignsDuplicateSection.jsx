"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import axios from "@/axios";
import useToast from "@/hooks/useToast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Loader2,
  MessageCircle,
  RotateCcw,
  Search,
} from "lucide-react";
import { CHANNEL_LABEL } from "./CampaignsLeadTable";
import CampaignsPager from "./CampaignsPager";
import CampaignsWhatsAppChat from "./CampaignsWhatsAppChat";

const PAGE_SIZE = 50;

const REVIEW_VIEWS = [
  { key: "repeat", label: "Repeat enquiries" },
  { key: "counselor", label: "Chats across counselors" },
  { key: "errors", label: "Import errors" },
];

const SOURCE_FILTERS = [
  { key: "all", label: "All sources", channel: "" },
  { key: "instant_form", label: "Instant Form", channel: "instant_form" },
  { key: "whatsapp_ad", label: "WhatsApp Ad", channel: "whatsapp_ad" },
  { key: "whatsapp", label: "WhatsApp", channel: "whatsapp" },
];

function formatWhen(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CampaignsDuplicateSection({
  dateFrom,
  dateTo,
  initialView = "repeat",
  onFindContact,
}) {
  const { showErrorToast, showSuccessToast } = useToast();
  const [view, setView] = useState(initialView);
  const [sourceFilter, setSourceFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [chatTarget, setChatTarget] = useState(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  useEffect(() => {
    const timeout = setTimeout(() => setSearchDebounced(search.trim()), 300);
    return () => clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [view, sourceFilter, searchDebounced, dateFrom, dateTo]);

  const fetchRows = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    const params = {
      page,
      page_size: PAGE_SIZE,
      ...(dateFrom ? { date_from: dateFrom } : {}),
      ...(dateTo ? { date_to: dateTo } : {}),
    };

    try {
      let data;
      if (view === "counselor") {
        ({ data } = await axios.get("/meta/attribution/duplicate-tree/", {
          params: { ...params, channel: "whatsapp" },
        }));
        if (requestId !== requestIdRef.current) return;
        setRows(data.leads || []);
        setCount(data.duplicate_count || 0);
      } else {
        params.outcome = view === "errors" ? "fetch_failed" : "matched_existing";
        if (view === "repeat") {
          const source = SOURCE_FILTERS.find((filter) => filter.key === sourceFilter);
          if (source?.channel) params.channel = source.channel;
          if (searchDebounced) params.search = searchDebounced;
        }
        ({ data } = await axios.get("/meta/ingest-proof/", { params }));
        if (requestId !== requestIdRef.current) return;
        setRows(data.results || []);
        setCount(data.count || 0);
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      showErrorToast(
        error.response?.data?.detail ||
          (view === "errors" ? "Could not load import errors." : "Could not load review records.")
      );
      setRows([]);
      setCount(0);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, sourceFilter, searchDebounced, page, dateFrom, dateTo]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const handleRetry = async (eventId) => {
    try {
      const { data } = await axios.post(`/meta/webhook-events/${eventId}/retry/`);
      await fetchRows();
      if (data.error) showErrorToast(`Still failing: ${data.error}`);
      else showSuccessToast("Import recovered.");
    } catch (error) {
      showErrorToast(error.response?.data?.detail || "Retry failed.");
    }
  };

  const visibleRows = view === "counselor" ? rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg border border-border bg-card p-0.5" role="tablist" aria-label="Review type">
          {REVIEW_VIEWS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={view === item.key}
              onClick={() => setView(item.key)}
              className={cn(
                "rounded-md px-3 py-2 text-sm font-medium transition-colors",
                view === item.key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="text-sm tabular-nums text-muted-foreground">
          {count.toLocaleString("en-IN")} {view === "counselor" ? "people" : view === "errors" ? "errors" : "enquiry events"}
        </span>
      </div>

      {view === "repeat" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl">
              <h2 className="text-base font-semibold text-foreground">Same phone came in again</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                These enquiries matched a phone number already in the system. The existing lead was kept; no second lead was created.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filter repeat enquiries"
                aria-label="Search repeat enquiries by name or mobile"
                className="h-9 pl-8"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" aria-label="Filter repeat enquiries by source">
            {SOURCE_FILTERS.map((source) => (
              <button
                key={source.key}
                type="button"
                onClick={() => setSourceFilter(source.key)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  sourceFilter === source.key
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {source.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="flex justify-center py-16 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : !rows.length ? (
            <p className="rounded-xl border border-border bg-card px-4 py-12 text-center text-sm text-muted-foreground">
              No repeat enquiries in this date range.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Lead</th>
                    <th className="px-4 py-3">Lead owner</th>
                    <th className="px-4 py-3">Came in again via</th>
                    <th className="px-4 py-3">When</th>
                    <th className="w-32 px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-b border-border/70 last:border-0">
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{row.lead_name || "Unnamed lead"}</div>
                        <div className="mt-0.5 tabular-nums text-xs text-muted-foreground">{row.mobile || "—"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-foreground">{row.current_owner_name || "Unassigned"}</div>
                        {row.owner_name && row.owner_name !== row.current_owner_name ? (
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            Owner when it came in: {row.owner_name}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-foreground">{CHANNEL_LABEL[row.channel] || row.channel || "Meta"}</div>
                        <div className="mt-0.5 max-w-sm truncate text-xs text-muted-foreground">
                          {[
                            row.meta_campaign_name || (row.meta_campaign_id ? `Campaign ID ${row.meta_campaign_id}` : null),
                            row.meta_adset_name || (row.meta_adset_id ? `Ad set ID ${row.meta_adset_id}` : null),
                            row.meta_ad_name || (row.meta_ad_id ? `Ad ID ${row.meta_ad_id}` : null),
                          ].filter(Boolean).join(" · ") || "Campaign details unavailable"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatWhen(row.occurred_at)}</td>
                      <td className="px-4 py-3 text-right">
                        {row.lead_id && onFindContact ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1.5"
                            onClick={() => onFindContact(row.mobile)}
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            View lead
                          </Button>
                        ) : <span className="text-xs text-muted-foreground">No lead linked</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <CampaignsPager page={page} pageSize={PAGE_SIZE} count={count} onPageChange={setPage} loading={loading} />
        </div>
      ) : null}

      {view === "counselor" ? (
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">People who messaged multiple counselors in this range</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Each person appears once. Open each counselor’s chat to compare the conversations and see who has replied.
            </p>
          </div>
          {loading ? (
            <div className="flex justify-center py-16 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : !rows.length ? (
            <p className="rounded-xl border border-border bg-card px-4 py-12 text-center text-sm text-muted-foreground">
              No people messaged multiple counselors in this date range.
            </p>
          ) : (
            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {visibleRows.map((lead) => (
                <article key={lead.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-medium text-foreground">{lead.name || "Unnamed lead"}</h3>
                      <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">{lead.mobile}</p>
                    </div>
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                      {lead.counselor_count || lead.counselors?.length || 0} counselors
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Current lead owner: <span className="font-medium text-foreground">{lead.current_owner?.name || "Unassigned"}</span>
                    <span className="mx-2">·</span>
                    First WhatsApp contact in this range: <span className="font-medium text-foreground">{lead.first_wa_contact?.name || "Unknown"}</span>
                  </p>
                  <div className="grid gap-2 lg:grid-cols-2">
                    {(lead.conversations || lead.counselors || []).map((conversation) => (
                      <div key={conversation.wa_number_id || conversation.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground">
                            {conversation.counselor_name || conversation.name}
                            {conversation.number ? (
                              <span className="ml-2 font-normal text-muted-foreground">{conversation.number}</span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {conversation.message_count} messages · Last activity {formatWhen(conversation.last_activity_at)}
                          </p>
                          <p className={cn("mt-1 text-xs font-medium", conversation.has_replied ? "text-emerald-700" : "text-amber-700")}>
                            {conversation.has_replied ? "Counselor replied" : "No counselor reply recorded"}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 shrink-0 gap-1.5"
                          onClick={() => setChatTarget({
                            lead: {
                              id: lead.id,
                              name: lead.name,
                              mobile: lead.mobile,
                              meta_channel: "whatsapp",
                              sales_person_name: lead.current_owner?.name || "",
                            },
                            counselorId: conversation.counselor_id || conversation.id,
                            waNumberId: conversation.wa_number_id,
                            counselorName: conversation.counselor_name || conversation.name,
                            number: conversation.number,
                          })}
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          View chat
                        </Button>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
          <CampaignsPager page={page} pageSize={PAGE_SIZE} count={count} onPageChange={setPage} loading={loading} />
        </div>
      ) : null}

      {view === "errors" ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>These Meta imports need attention. Retry after the connection or access issue is fixed.</p>
          </div>
          {loading ? (
            <div className="flex justify-center py-16 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : !rows.length ? (
            <p className="rounded-xl border border-border bg-card px-4 py-12 text-center text-sm text-muted-foreground">
              No import errors in this date range.
            </p>
          ) : (
            <div className="space-y-2">
              {rows.map((row) => (
                <article key={row.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {formatWhen(row.occurred_at)} <span className="mx-1 text-muted-foreground">·</span>
                      {CHANNEL_LABEL[row.channel] || row.channel || "Meta"}
                    </p>
                    <p className="mt-1 max-w-2xl break-words text-sm text-muted-foreground">
                      {row.error || "The enquiry could not be imported."}
                    </p>
                    {row.meta_campaign_name || row.meta_ad_name ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {[row.meta_campaign_name, row.meta_ad_name].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                  </div>
                  {row.raw_event_id ? (
                    <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => handleRetry(row.raw_event_id)}>
                      <RotateCcw className="h-3.5 w-3.5" /> Retry
                    </Button>
                  ) : null}
                </article>
              ))}
            </div>
          )}
          <CampaignsPager page={page} pageSize={PAGE_SIZE} count={count} onPageChange={setPage} loading={loading} />
        </div>
      ) : null}

      {chatTarget ? (
        <CampaignsWhatsAppChat
          lead={chatTarget.lead}
          counselorId={chatTarget.counselorId}
          waNumberId={chatTarget.waNumberId}
          counselorName={chatTarget.counselorName}
          number={chatTarget.number}
          onClose={() => setChatTarget(null)}
        />
      ) : null}
    </section>
  );
}
