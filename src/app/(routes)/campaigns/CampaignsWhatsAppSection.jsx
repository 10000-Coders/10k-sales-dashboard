"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import axios from "@/axios";
import useToast from "@/hooks/useToast";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ArrowLeft, ChevronRight, Loader2, MessageCircle } from "lucide-react";
import CampaignsLeadTable, { CHANNEL_LABEL } from "./CampaignsLeadTable";
import CampaignsWhatsAppChat from "./CampaignsWhatsAppChat";
import CampaignsPager from "./CampaignsPager";

const PAGE_SIZE = 50;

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

function sourceName(channel, source) {
  return CHANNEL_LABEL[channel] || source || "Existing CRM lead";
}

function sourceDetail(name, id, label) {
  if (name) return name;
  if (id) return `${label} ID ${id}`;
  return `${label} name unavailable`;
}

export default function CampaignsWhatsAppSection({
  dateFrom,
  dateTo,
  searchValue = "",
}) {
  const { showErrorToast } = useToast();
  const [counselor, setCounselor] = useState(null);
  const [counselors, setCounselors] = useState([]);
  const [counselorsLoading, setCounselorsLoading] = useState(false);

  const [leads, setLeads] = useState([]);
  const [leadsCount, setLeadsCount] = useState(0);
  const [leadsPage, setLeadsPage] = useState(1);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [searchDebounced, setSearchDebounced] = useState("");
  const [chatTarget, setChatTarget] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(searchValue.trim()), 300);
    return () => clearTimeout(t);
  }, [searchValue]);

  useEffect(() => {
    if (searchValue.trim()) setCounselor(null);
  }, [searchValue]);

  useEffect(() => {
    setCounselor(null);
    setChatTarget(null);
    setLeadsPage(1);
  }, [dateFrom, dateTo]);

  useEffect(() => {
    setLeadsPage(1);
    setChatTarget(null);
  }, [counselor?.id, searchDebounced]);

  const counselorsRequestId = useRef(0);
  const fetchCounselors = useCallback(async () => {
    const requestId = ++counselorsRequestId.current;
    setCounselorsLoading(true);
    try {
      const params = { channel: "whatsapp_any", group_by: "counselor" };
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      const { data } = await axios.get("/meta/attribution/leads/", { params });
      if (requestId !== counselorsRequestId.current) return;
      setCounselors(data.counselors || []);
    } catch (err) {
      if (requestId !== counselorsRequestId.current) return;
      showErrorToast(err.response?.data?.detail || "Could not load counselors.");
      setCounselors([]);
    } finally {
      if (requestId === counselorsRequestId.current) setCounselorsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFrom, dateTo]);

  useEffect(() => {
    fetchCounselors();
  }, [fetchCounselors]);

  const leadsRequestId = useRef(0);
  const fetchLeads = useCallback(async () => {
    if (!counselor?.id && !searchDebounced) {
      setLeads([]);
      setLeadsCount(0);
      return;
    }
    const requestId = ++leadsRequestId.current;
    setLeadsLoading(true);
    try {
      const params = {
        channel: "whatsapp_any",
        page: leadsPage,
        page_size: PAGE_SIZE,
      };
      if (counselor?.id && !searchDebounced) params.sales_person = counselor.id;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      if (searchDebounced) params.search = searchDebounced;
      const { data } = await axios.get("/meta/attribution/leads/", { params });
      if (requestId !== leadsRequestId.current) return;
      setLeads(data.results || []);
      setLeadsCount(data.count || 0);
    } catch (err) {
      if (requestId !== leadsRequestId.current) return;
      showErrorToast(err.response?.data?.detail || "Could not load WhatsApp leads.");
      setLeads([]);
      setLeadsCount(0);
    } finally {
      if (requestId === leadsRequestId.current) setLeadsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counselor?.id, dateFrom, dateTo, leadsPage, searchDebounced]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  return (
    <section className="space-y-4">
      <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label="WhatsApp path">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 gap-1 px-2"
          disabled={!counselor}
          onClick={() => {
            setCounselor(null);
            setChatTarget(null);
          }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <button
          type="button"
          className={cn(
            "rounded px-1.5 py-0.5 font-medium",
            !counselor ? "text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
          onClick={() => {
            setCounselor(null);
            setChatTarget(null);
          }}
        >
          All counselors
        </button>
        {counselor ? (
          <span className="flex items-center gap-1">
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="max-w-[280px] truncate font-medium text-foreground">
              {counselor.name}
              {counselor.wa_numbers?.length ? ` · ${counselor.wa_numbers.join(", ")}` : ""}
            </span>
          </span>
        ) : null}
      </nav>

      {!counselor ? (
        searchDebounced ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Search results</h2>
                <p className="text-xs text-muted-foreground">
                  All counselors · all dates · source and conversation history
                </p>
              </div>
              {!leadsLoading ? (
                <span className="text-sm tabular-nums text-muted-foreground">
                  {leadsCount} lead{leadsCount === 1 ? "" : "s"}
                </span>
              ) : null}
            </div>

            {leadsLoading ? (
              <div className="flex justify-center py-16 text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : !leads.length ? (
              <p className="rounded-xl border border-border bg-card px-4 py-12 text-center text-sm text-muted-foreground">
                No matching leads. Try the mobile number with or without its country code.
              </p>
            ) : (
              <div className="space-y-3">
                {leads.map((lead) => {
                  const acquisition = lead.acquisition || {};
                  const conversations = lead.wa_conversations || [];
                  const touchpoints = lead.source_touchpoints || [];
                  return (
                    <article
                      key={lead.id}
                      className="overflow-hidden rounded-xl border border-border bg-card"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-foreground">
                            {lead.name || "Unnamed lead"}
                          </h3>
                          <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">
                            {lead.mobile}
                          </p>
                        </div>
                        <div className="text-right text-xs text-muted-foreground">
                          <div>
                            Current CRM owner: {lead.sales_person_name || "Unassigned"}
                          </div>
                          <div className="mt-1">
                            {conversations.length} WhatsApp conversation
                            {conversations.length === 1 ? "" : "s"}
                          </div>
                        </div>
                      </div>

                      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(15rem,0.8fr)_minmax(0,1.2fr)]">
                        <div className="space-y-3">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                              How this lead came in
                            </p>
                            <p className="mt-1 text-sm font-medium text-foreground">
                              {sourceName(acquisition.channel, acquisition.source)}
                            </p>
                            {acquisition.channel || acquisition.campaign_id || acquisition.ad_id ? (
                              <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                                <p>
                                  Campaign: {sourceDetail(
                                    acquisition.campaign_name,
                                    acquisition.campaign_id,
                                    "Campaign"
                                  )}
                                </p>
                                <p>
                                  Ad set: {sourceDetail(
                                    acquisition.adset_name,
                                    acquisition.adset_id,
                                    "Ad set"
                                  )}
                                </p>
                                <p>
                                  Ad: {sourceDetail(
                                    acquisition.ad_name,
                                    acquisition.ad_id,
                                    "Ad"
                                  )}
                                </p>
                              </div>
                            ) : null}
                            <p className="mt-1 text-xs text-muted-foreground">
                              First received: {formatWhen(acquisition.received_at)}
                            </p>
                          </div>

                          {touchpoints.length ? (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                Other source activity
                              </p>
                              <div className="mt-1 space-y-1.5">
                                {touchpoints.slice(0, 4).map((touchpoint, index) => (
                                  <div
                                    key={`${touchpoint.channel}-${touchpoint.ad_id}-${index}`}
                                    className="rounded-md bg-muted/50 px-2.5 py-2 text-xs"
                                  >
                                    <p className="font-medium text-foreground">
                                      {CHANNEL_LABEL[touchpoint.channel] || touchpoint.channel}
                                      {touchpoint.campaign_name
                                        ? ` · ${touchpoint.campaign_name}`
                                        : touchpoint.campaign_id
                                          ? ` · Campaign ID ${touchpoint.campaign_id}`
                                          : ""}
                                    </p>
                                    <p className="mt-0.5 text-muted-foreground">
                                      {touchpoint.ad_name ||
                                        (touchpoint.ad_id ? `Ad ID ${touchpoint.ad_id}` : "Source recorded")}
                                      {` · ${formatWhen(touchpoint.first_seen_at)}`}
                                      {touchpoint.event_count > 1
                                        ? ` · ${touchpoint.event_count} events`
                                        : ""}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </div>

                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            WhatsApp conversations
                          </p>
                          {!conversations.length ? (
                            <p className="mt-2 rounded-lg bg-muted/40 px-3 py-4 text-sm text-muted-foreground">
                              No saved WhatsApp messages for this lead.
                            </p>
                          ) : (
                            <div className="mt-2 space-y-2">
                              {conversations.map((conversation) => (
                                <div
                                  key={conversation.wa_number_id}
                                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5"
                                >
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-foreground">
                                      {conversation.counselor_name || "Unknown counselor"}
                                      <span className="ml-2 font-normal text-muted-foreground">
                                        {conversation.number}
                                      </span>
                                    </p>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                      {conversation.message_count} message
                                      {conversation.message_count === 1 ? "" : "s"}
                                      {` · Last activity ${formatWhen(conversation.last_activity_at)}`}
                                      {` · ${conversation.has_replied ? "Counselor replied" : "No counselor reply recorded"}`}
                                    </p>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-8 shrink-0 gap-1.5"
                                    onClick={() =>
                                      setChatTarget({
                                        lead,
                                        counselorId: conversation.counselor_id,
                                        waNumberId: conversation.wa_number_id,
                                        counselorName: conversation.counselor_name,
                                        number: conversation.number,
                                      })
                                    }
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                    Open chat
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <CampaignsPager
              page={leadsPage}
              pageSize={PAGE_SIZE}
              count={leadsCount}
              onPageChange={setLeadsPage}
              loading={leadsLoading}
            />
          </div>
        ) : counselorsLoading ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : !counselors.length ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            No WhatsApp conversations in this date range.
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3">Counselor</th>
                  <th className="px-4 py-3">WhatsApp number</th>
                  <th className="px-4 py-3 text-right tabular-nums">Leads</th>
                  <th className="w-10 px-2" />
                </tr>
              </thead>
              <tbody>
                {counselors.map((row) => (
                  <tr
                    key={row.id || row.name}
                    className="cursor-pointer border-b border-border/70 last:border-0 hover:bg-muted/40"
                    onClick={() => setCounselor(row)}
                  >
                    <td className="px-4 py-3.5 font-medium text-foreground">{row.name}</td>
                    <td className="px-4 py-3.5 text-muted-foreground">
                      {(row.wa_numbers || []).join(", ") || "—"}
                    </td>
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
      ) : (
        counselorsLoading ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <CampaignsLeadTable
              leads={leads}
              loading={leadsLoading}
              selectedIds={new Set()}
              onToggle={() => {}}
              onToggleAll={() => {}}
              showAssignCheckbox={false}
              showOwnerColumn={false}
              onOpenChat={(lead) => {
                const thread = (lead.wa_conversations || []).find(
                  (item) => item.counselor_id === counselor.id
                );
                setChatTarget({
                  lead,
                  counselorId: counselor.id,
                  waNumberId: thread?.wa_number_id,
                  counselorName: counselor.name,
                  number: thread?.number,
                });
              }}
              emptyText="No WhatsApp conversations for this counselor in this date range."
            />

            <CampaignsPager
              page={leadsPage}
              pageSize={PAGE_SIZE}
              count={leadsCount}
              onPageChange={setLeadsPage}
              loading={leadsLoading}
            />
          </div>
        )
      )}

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
