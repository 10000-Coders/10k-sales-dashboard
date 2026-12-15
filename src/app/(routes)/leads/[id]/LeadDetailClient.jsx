"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSelector } from "react-redux";
import axios from "@/axios";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, ArrowLeft, Phone, Mail, User, Calendar, Activity, MessageCircle, Circle, Clock, UserPlus, ArrowRightLeft, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { uniqueStatusHistory } from "@/lib/leadStatusHistory";
import { canSeeWati } from "@/lib/watiAccess";
import {
  formatWatiTime,
  watiReasonLabel,
  watiReplyLabel,
  watiStatusClass,
  watiStatusLabel,
} from "@/lib/watiLabels";
import { FollowUpTimer } from "@/components/FollowUpTimer";
import { useFollowUp } from "@/context/FollowUpProvider";
import { getInquirySourceLabel } from "@/constants/leadInquirySource";
import { LEAD_COURSE_VALUES } from "@/constants/leadCourse";
import {
  LEAD_STATUS_FILTER_OPTIONS,
  LEAD_STATUS_STYLES,
  LEAD_CALL_OUTCOME_OPTIONS,
  statusRequiresFollowUp,
} from "@/constants/leadStatus";
import useToast from "@/hooks/useToast";

function getActivityIcon(type) {
  switch (type) {
    case "call": return Phone;
    case "whatsapp": return MessageCircle;
    default: return Circle;
  }
}

function formatActivityDate(d) {
  const dt = d ? new Date(d) : new Date();
  const safeDate = isNaN(dt.getTime()) ? new Date() : dt;
  const now = new Date();
  const isToday = safeDate.toDateString() === now.toDateString();
  if (isToday) return safeDate.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  return safeDate.toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const ACTIVITY_TYPES = [
  { value: "call", label: "Call" },
  { value: "whatsapp", label: "WhatsApp" },
];

const OUTCOMES = LEAD_CALL_OUTCOME_OPTIONS;

function formatDateTime(d) {
  const dt = d ? new Date(d) : new Date();
  const safeDate = isNaN(dt.getTime()) ? new Date() : dt;
  return safeDate.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function isManagerOrAdmin(role) {
  return role === "manager" || role === "super_admin";
}

export default function LeadDetailClient() {
  const params = useParams();
  const router = useRouter();
  const user = useSelector((state) => state.userAuth?.user);
  const { updateLeadInFollowUpList } = useFollowUp() || {};
  const { showSuccessToast } = useToast();
  const id = params?.id;
  const [lead, setLead] = useState(null);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activityForm, setActivityForm] = useState({
    activity_type: "call",
    outcome: "",
    course: "",
    notes: "",
    next_follow_up_at: "",
  });
  const [activitySubmitting, setActivitySubmitting] = useState(false);
  const [activityError, setActivityError] = useState(null);

  const fetchLead = useCallback(async () => {
    if (!id) return;
    try {
      const { data } = await axios.get(`/leads/${id}/`);
      setLead(data);
    } catch (err) {
      setLead(null);
      setError(err.response?.data?.detail || "Lead not found.");
    }
  }, [id]);

  const fetchActivities = useCallback(async () => {
    if (!id) return;
    try {
      const { data } = await axios.get(`/leads/${id}/activities/`);
      setActivities(Array.isArray(data) ? data : []);
    } catch {
      setActivities([]);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    Promise.all([fetchLead(), fetchActivities()]).finally(() => setLoading(false));
  }, [id, fetchLead, fetchActivities]);

  useEffect(() => {
    if (loading || !lead || !user) return;
    if (!isManagerOrAdmin(user.role) && lead.sales_person !== user.id) {
      router.replace("/leads");
    }
  }, [loading, lead, user, router]);

  const handleLogActivity = async (e) => {
    e.preventDefault();
    if (!id) return;
    const trimmedNotes = (activityForm.notes || "").trim();
    if (!trimmedNotes) {
      setActivityError("Notes are required.");
      return;
    }
    if (trimmedNotes.length > 200) {
      setActivityError("Notes must be 200 characters or less.");
      return;
    }
    if (!activityForm.outcome) {
      setActivityError("Select an outcome before logging the activity.");
      return;
    }
    if (activityForm.outcome === "demo_class" && !activityForm.course) {
      setActivityError("Select a course when outcome is Demo Class.");
      return;
    }
    if (statusRequiresFollowUp(activityForm.outcome) && !activityForm.next_follow_up_at) {
      setActivityError("Next follow-up date is required for this outcome.");
      return;
    }
    setActivitySubmitting(true);
    setActivityError(null);
    try {
      const payload = {
        activity_type: activityForm.activity_type,
        outcome: activityForm.outcome,
        notes: trimmedNotes,
      };
      if (activityForm.outcome === "demo_class") {
        payload.course = activityForm.course;
      }
      if (activityForm.next_follow_up_at) {
        payload.next_follow_up_at = activityForm.next_follow_up_at;
      }
      const nextFollowUp = activityForm.next_follow_up_at;
      const loggedOutcome = activityForm.outcome;
      const { data } = await axios.post(`/leads/${id}/activities/`, payload);
      if (data?.lead) {
        setLead(data.lead);
      } else {
        await fetchLead();
      }
      setActivityForm({
        activity_type: "call",
        outcome: "",
        course: "",
        notes: "",
        next_follow_up_at: "",
      });
      fetchActivities();
      if (updateLeadInFollowUpList && lead?.id) {
        updateLeadInFollowUpList(lead.id, {
          next_follow_up_at: nextFollowUp || null,
          ...(data?.lead?.status ? { status: data.lead.status } : {}),
        });
      }
      if (loggedOutcome === "demo_class") {
        showSuccessToast(
          data?.demo?.created
            ? "Activity logged. Lead added to demo class."
            : "Activity logged. Today's demo class updated.",
          "top-right",
          "light"
        );
      }
    } catch (err) {
      const data = err.response?.data;
      const fieldError =
        data?.outcome?.[0] ||
        data?.course?.[0] ||
        data?.next_follow_up_at?.[0] ||
        data?.notes?.[0] ||
        data?.activity_type?.[0] ||
        data?.detail;
      setActivityError(fieldError || "Failed to log activity.");
    } finally {
      setActivitySubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !lead) {
    return (
      <div className="flex flex-1 flex-col gap-4 p-8">
        <Button variant="ghost" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" /> Back to leads
        </Button>
        <p className="text-destructive">{error || "Lead not found."}</p>
      </div>
    );
  }

  const rawHistory = lead.transferred_reason;
  const transferHistory = Array.isArray(rawHistory)
    ? rawHistory.filter((entry) => entry && typeof entry === "object")
    : rawHistory && typeof rawHistory === "object"
      ? [rawHistory]
      : [];

  return (
    <div className="flex w-full max-w-full flex-1 flex-col gap-6 p-4 sm:p-6 lg:p-8">
      <Button variant="ghost" className="w-fit" onClick={() => router.back()}>
        <ArrowLeft className="h-4 w-4" /> Back to leads
      </Button>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="text-2xl flex items-center gap-2">
                <User className="h-6 w-6" />
                {lead.name}
              </CardTitle>
              <CardDescription>Assigned to {lead.sales_person_name ?? "—"}</CardDescription>
            </div>
            <div className="flex min-w-0 flex-col items-end gap-1">
              <div className="flex flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap">
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm text-muted-foreground">Status</span>
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-sm font-medium",
                      LEAD_STATUS_STYLES[lead.status] ?? "bg-muted text-muted-foreground"
                    )}
                  >
                    {LEAD_STATUS_FILTER_OPTIONS.find((o) => o.value && o.value === lead.status)?.label ??
                      (lead.status?.replace(/_/g, " ") || "—")}
                  </span>
                </div>
                {lead.status !== "enrolled" && (
                  <>
                    {lead.status === "demo_class" && lead.mobile ? (
                      <Button
                        variant="outline"
                        type="button"
                        className="shrink-0"
                        onClick={() => {
                          const phone = String(lead.mobile).replace(/\D/g, "");
                          router.push(
                            `/demo-students?search=${encodeURIComponent(phone || lead.mobile)}`
                          );
                        }}
                      >
                        <ExternalLink className="h-4 w-4" />
                        View demo class
                      </Button>
                    ) : null}
                    <Button
                      className="shrink-0"
                      onClick={() =>
                        router.push(
                          `/students/new?lead=${lead.id}${lead.referral ? `&referral=${lead.referral}` : ""}`
                        )
                      }
                    >
                      <UserPlus className="h-4 w-4" />
                      Enroll student
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4" />
              <span>{lead.mobile || "—"}</span>
            </div>
            {lead.email ? (
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4" />
                <span>{lead.email}</span>
              </div>
            ) : null}
            {lead.source ? (
              <span>Source: {getInquirySourceLabel(lead.source)}</span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <span>Interested: {lead.is_interested ? "Yes" : "No"}</span>
            <span>Agent: {lead.is_agent ? "Yes" : "No"}</span>
            <span className="inline-flex items-center gap-1">
              Referral:{" "}
              {lead.referral ? (
                <Link
                  href={`/referrals/${lead.referral}`}
                  className="text-primary underline underline-offset-2"
                >
                  #{lead.referral}
                </Link>
              ) : (
                "—"
              )}
            </span>
            <span>
              Referred by:{" "}
              {lead.referred_by_name?.trim() || lead.referrer_name?.trim() || "—"}
              {(lead.referred_by_batch?.trim() || lead.referrer_batch_name?.trim())
                ? ` (${lead.referred_by_batch?.trim() || lead.referrer_batch_name?.trim()})`
                : ""}
            </span>
            <span>
              Created: {lead.created_at ? formatDateTime(lead.created_at) : "—"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <span className="flex items-center gap-2">
              <Calendar className="h-4 w-4" />
              Next follow-up: <FollowUpTimer followUpAt={lead.next_follow_up_at} />
            </span>
            <span>Last activity: {formatDateTime(lead.last_activity_at)}</span>
          </div>

          {lead.status_history?.length ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>Status history:</span>
              {uniqueStatusHistory(lead.status_history).map((status, index) => (
                <span key={`${status}-${index}`} className="flex items-center gap-2">
                  {index > 0 && <span>→</span>}
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium capitalize text-foreground">
                    {status.replace(/_/g, " ")}
                  </span>
                </span>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {canSeeWati(user?.role) && lead.wati ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <MessageCircle className="h-5 w-5" />
              WhatsApp
            </CardTitle>
            <CardDescription>Latest WhatsApp message for this lead.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", watiStatusClass(lead.wati.status))}>
                {watiStatusLabel(lead.wati.status)}
              </span>
              <span className="text-muted-foreground">{formatWatiTime(lead.wati.status_at)}</span>
            </div>
            {lead.wati.template_name ? <p>Template: {lead.wati.template_name}</p> : null}
            {lead.wati.reason ? <p>Reason: {watiReasonLabel(lead.wati.reason)}</p> : null}
            <p>Reply: {watiReplyLabel(lead.wati)}</p>
            {lead.wati.response_kind ? (
              <p className="text-muted-foreground">Reply type: {lead.wati.response_kind}</p>
            ) : null}
            {lead.wati.responded_at ? (
              <p className="text-muted-foreground">Replied: {formatWatiTime(lead.wati.responded_at)}</p>
            ) : null}
            {lead.wati.response_url ? (
              <a
                href={lead.wati.response_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary underline underline-offset-2"
              >
                Open clicked link
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : null}
            <p className="text-muted-foreground">This reply does not change the lead status.</p>
          </CardContent>
        </Card>
      ) : null}

      {user?.role === "manager" && transferHistory.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowRightLeft className="h-5 w-5" />
                Transfer history
              </CardTitle>
              <CardDescription>
                {transferHistory.length === 1
                  ? "This lead has been transferred once."
                  : `This lead has been transferred ${transferHistory.length} times.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3">
                {transferHistory.map((entry, index) => (
                  <li key={`${entry.transferred_at || "transfer"}-${index}`} className="rounded-md border p-3 text-sm">
                    <p className="font-medium">
                      {(entry.from_sales_person_name || "Unassigned") + " → " + (entry.to_sales_person_name || "—")}
                    </p>
                    <p className="mt-1 text-muted-foreground">{entry.reason || "No reason recorded."}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(entry.transferred_at)}
                      {entry.transferred_by_name ? ` · by ${entry.transferred_by_name}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            Log activity
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogActivity} className="space-y-4">
            {activityError && <p className="text-sm text-destructive">{activityError}</p>}
            <div
              className={cn(
                "grid grid-cols-1 gap-3 sm:grid-cols-2",
                activityForm.outcome === "demo_class" ? "lg:grid-cols-4" : "lg:grid-cols-3"
              )}
            >
              <div className="grid gap-1 min-w-0">
                <Label className="text-xs text-muted-foreground">Type</Label>
                <select
                  value={activityForm.activity_type}
                  onChange={(e) => setActivityForm((p) => ({ ...p, activity_type: e.target.value }))}
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs"
                >
                  {ACTIVITY_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1 min-w-0">
                <Label className="text-xs text-muted-foreground">Outcome</Label>
                <select
                  value={activityForm.outcome}
                  onChange={(e) => {
                    const outcome = e.target.value;
                    setActivityForm((p) => ({
                      ...p,
                      outcome,
                      course:
                        outcome === "demo_class" ? p.course || lead?.course || "" : "",
                    }));
                  }}
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs"
                >
                  <option value="" disabled>Select outcome</option>
                  {OUTCOMES.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              {activityForm.outcome === "demo_class" ? (
                <div className="grid gap-1 min-w-0">
                  <Label className="text-xs text-muted-foreground">
                    Course <span className="text-destructive">*</span>
                  </Label>
                  <select
                    value={activityForm.course}
                    onChange={(e) => setActivityForm((p) => ({ ...p, course: e.target.value }))}
                    className="flex h-8 w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs"
                    required
                  >
                    <option value="">Select course…</option>
                    {LEAD_COURSE_VALUES.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="grid gap-1 min-w-0">
                <Label className="text-xs text-muted-foreground">
                  {statusRequiresFollowUp(activityForm.outcome) ? (
                    <>Next follow-up <span className="text-destructive">*</span></>
                  ) : (
                    "Next follow-up (optional)"
                  )}
                </Label>
                <Input
                  type="datetime-local"
                  value={activityForm.next_follow_up_at}
                  onChange={(e) => setActivityForm((p) => ({ ...p, next_follow_up_at: e.target.value }))}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            {activityForm.outcome === "demo_class" ? (
              <p className="text-xs text-muted-foreground">
                Demo Class outcome also adds this lead to today&apos;s demo class with the selected
                course.
              </p>
            ) : null}
            <div className="grid gap-2">
              <Label>
                Notes <span className="text-destructive">*</span>
              </Label>
              <textarea
                value={activityForm.notes}
                onChange={(e) => setActivityForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Add notes (max 200 chars)"
                rows={3}
                required
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                maxLength={200}
              />
            </div>
            <Button type="submit" disabled={activitySubmitting}>
              {activitySubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Log activity
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            Activity history
          </CardTitle>
          <CardDescription>All contacts and follow-ups for this lead, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {activities.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/30 py-12 text-center">
              <Activity className="mx-auto h-10 w-10 text-muted-foreground/50" />
              <p className="mt-2 text-sm font-medium text-foreground">No activities yet</p>
              <p className="text-xs text-muted-foreground">Log a call or message above to start the timeline.</p>
            </div>
          ) : (
            <div className="relative">
              {/* Timeline line */}
              <div className="absolute left-5 top-2 bottom-2 w-px bg-border" aria-hidden />
              <ul className="space-y-0">
                {activities.map((a) => {
                  const Icon = getActivityIcon(a.activity_type);
                  return (
                    <li key={a.id} className="relative flex gap-4 pb-6 last:pb-0">
                      <div className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-background bg-primary/10 text-primary shadow-sm">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1 rounded-lg border border-border bg-card p-4 shadow-sm">
                        <div className="flex flex-wrap items-center gap-2 gap-y-1">
                          <span className="rounded-md bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                            {a.activity_type?.replace(/_/g, " ") ?? "—"}
                          </span>
                          <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                            {a.outcome?.replace(/_/g, " ") ?? "—"}
                          </span>
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Clock className="h-3 w-3" />
                            {formatActivityDate(a.activity_at)}
                          </span>
                          {a.sales_person_name && (
                            <span className="text-xs text-muted-foreground">· {a.sales_person_name}</span>
                          )}
                        </div>
                        {a.notes ? (
                          <div className="mt-2 max-h-32 overflow-y-auto rounded-md bg-muted/20 px-3 py-2 text-sm text-foreground/90 leading-relaxed whitespace-pre-wrap break-words">
                            {a.notes}
                          </div>
                        ) : null}
                        {a.next_follow_up_at ? (
                          <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Calendar className="h-3.5 w-3.5" />
                            Next follow-up: {formatDateTime(a.next_follow_up_at)}
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
