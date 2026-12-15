"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import SearchableFilterDropdown from "@/components/SearchableFilterDropdown";
import { LEAD_SOURCE_FILTER_OPTIONS, getInquirySourceLabel } from "@/constants/leadInquirySource";
import {
  fetchWatiMonthlyReport,
  fetchWatiOverview,
  fetchWatiTemplates,
  fetchWatiTemplatesReport,
} from "@/lib/watiApi";
import { periodRange } from "@/lib/watiLabels";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2 } from "lucide-react";

const PRESETS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "last_month", label: "Last month" },
];

const FILTER_SELECT_CLASS =
  "h-9 rounded-md border border-input bg-background px-3 py-1 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Stat({ label, value, detail }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card px-3 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-xl font-semibold">{value ?? 0}</p>
      {detail ? <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

function templateName(item) {
  return String(item?.name || item?.template_name || "").trim();
}

function monthHasActivity(row) {
  return [
    row?.leads_created,
    row?.auto_sent,
    row?.not_sent,
    row?.failed,
    row?.delivered,
    row?.read,
    row?.responded,
  ].some((value) => Number(value) > 0);
}

function visibleMonthlyRows(rows) {
  const ordered = [...rows].sort((a, b) => String(a.month).localeCompare(String(b.month)));
  const start = ordered.findIndex(monthHasActivity);
  if (start < 0) return [];
  return ordered.slice(start).reverse();
}

function monthLabel(value) {
  const [year, month] = String(value || "").split("-").map(Number);
  if (!year || !month) return value;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function WatiOverviewTab({ settings }) {
  const initial = periodRange("month");
  const [preset, setPreset] = useState("month");
  const [dateFrom, setDateFrom] = useState(initial.date_from);
  const [dateTo, setDateTo] = useState(initial.date_to);
  const [source, setSource] = useState("");
  const [template, setTemplate] = useState("");
  const [templates, setTemplates] = useState([]);
  const [overview, setOverview] = useState(null);
  const [report, setReport] = useState([]);
  const [monthly, setMonthly] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reportError, setReportError] = useState("");

  const params = useMemo(
    () => ({
      date_from: dateFrom,
      date_to: dateTo,
      ...(source ? { source } : {}),
      ...(template ? { template } : {}),
    }),
    [dateFrom, dateTo, source, template]
  );

  useEffect(() => {
    fetchWatiTemplates()
      .then((res) => setTemplates(Array.isArray(res.data) ? res.data : []))
      .catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setReportError("");
    Promise.all([
      fetchWatiOverview(params),
      fetchWatiTemplatesReport(params).catch((err) => {
        if (!cancelled) {
          setReportError(err.response?.data?.detail || "Could not load the template report.");
        }
        return { data: [] };
      }),
      fetchWatiMonthlyReport(6),
    ])
      .then(([overviewRes, reportRes, monthlyRes]) => {
        if (cancelled) return;
        setOverview(overviewRes.data);
        setReport(Array.isArray(reportRes.data) ? reportRes.data : []);
        setMonthly(visibleMonthlyRows(Array.isArray(monthlyRes.data) ? monthlyRes.data : []));
      })
      .catch((err) => {
        if (!cancelled) setError(err.response?.data?.detail || "Could not load the overview.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params]);

  const applyPreset = (id) => {
    const range = periodRange(id);
    setPreset(id);
    setDateFrom(range.date_from);
    setDateTo(range.date_to);
  };

  const templateOptions = templates
    .map((item) => templateName(item))
    .filter(Boolean)
    .map((name) => ({ id: name, name }));

  if (loading && !overview) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading overview…
      </p>
    );
  }

  if (error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {PRESETS.map((item) => (
          <Button
            key={item.id}
            type="button"
            variant={preset === item.id ? "default" : "outline"}
            className="h-9 px-3 text-sm"
            onClick={() => applyPreset(item.id)}
          >
            {item.label}
          </Button>
        ))}
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setPreset("");
            setDateFrom(e.target.value);
          }}
          className={FILTER_SELECT_CLASS}
          aria-label="From date"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setPreset("");
            setDateTo(e.target.value);
          }}
          className={FILTER_SELECT_CLASS}
          aria-label="To date"
        />
        <SearchableFilterDropdown
          label="Template"
          searchPlaceholder="Search templates..."
          allLabel="All templates"
          value={template}
          options={templateOptions}
          onChange={setTemplate}
          className="w-full sm:w-[220px]"
        />
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className={`${FILTER_SELECT_CLASS} min-w-[150px]`}
          aria-label="Source"
        >
          {LEAD_SOURCE_FILTER_OPTIONS.map((item) => (
            <option key={item.value || "all-sources"} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Stat label="Sent" value={overview?.range?.sent} />
        <Stat label="Delivered" value={overview?.range?.delivered} />
        <Stat label="Read" value={overview?.range?.read} />
        <Stat
          label="Responded"
          value={overview?.range?.responded}
          detail={`${overview?.range?.responded_button ?? 0} button · ${overview?.range?.responded_text ?? 0} typed`}
        />
        <Stat label="Failed" value={overview?.range?.failed} />
        <Stat label="Not sent" value={overview?.range?.not_sent} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Responses by template</CardTitle>
        </CardHeader>
        <CardContent className="w-full max-w-full overflow-x-auto">
          <p className="mb-3 text-sm text-muted-foreground">
            Click a template to show its numbers in the cards above.
          </p>
          {reportError ? <p className="text-sm text-destructive">{reportError}</p> : null}
          {!reportError && report.length === 0 ? (
            <p className="text-sm text-muted-foreground">No template sends in this range.</p>
          ) : null}
          {report.length > 0 ? (
            <Table className="min-w-[720px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-20 min-w-[160px] bg-card">Template</TableHead>
                  <TableHead className="min-w-[180px]">Sources</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead>Delivered</TableHead>
                  <TableHead>Read</TableHead>
                  <TableHead>Responded</TableHead>
                  <TableHead>No reply</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.map((row) => {
                  const active = template === row.template;
                  return (
                    <TableRow
                      key={row.template}
                      data-state={active ? "selected" : undefined}
                      className="group cursor-pointer hover:bg-muted/50"
                      onClick={() => setTemplate(active ? "" : row.template)}
                    >
                      <TableCell className="sticky left-0 z-10 bg-card font-medium group-hover:bg-muted">{row.template}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {(row.sources || []).length
                            ? (row.sources || []).map((item) => (
                                <span
                                  key={item}
                                  className="w-fit rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700"
                                >
                                  {getInquirySourceLabel(item) || item}
                                </span>
                              ))
                            : <span className="text-muted-foreground">—</span>}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{row.sent}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{row.delivered}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{row.read}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{row.responded}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{row.not_responded}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Monthly report</CardTitle>
        </CardHeader>
        <CardContent className="w-full max-w-full overflow-x-auto">
          {monthly.length === 0 ? (
            <p className="text-sm text-muted-foreground">No monthly rows yet.</p>
          ) : (
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-20 min-w-[140px] bg-card">Month</TableHead>
                  <TableHead>Leads created</TableHead>
                  <TableHead>Auto sent</TableHead>
                  <TableHead>Not sent</TableHead>
                  <TableHead>Failed</TableHead>
                  <TableHead>Delivered</TableHead>
                  <TableHead>Read</TableHead>
                  <TableHead>Responded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {monthly.map((row) => (
                  <TableRow key={row.month} className="group hover:bg-muted/50">
                    <TableCell className="sticky left-0 z-10 bg-card font-medium group-hover:bg-muted">{monthLabel(row.month)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{row.leads_created}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{row.auto_sent}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{row.not_sent}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{row.failed}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{row.delivered}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{row.read}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{row.responded}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

    </div>
  );
}
