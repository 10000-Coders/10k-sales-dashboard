"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LEAD_SOURCE_VALUES, getInquirySourceLabel } from "@/constants/leadInquirySource";
import { useSalesPersons } from "@/hooks/useSalesData";
import {
  fetchWatiResendLeads,
  fetchWatiSourceTemplates,
  fetchWatiTemplates,
  postWatiResend,
} from "@/lib/watiApi";
import {
  WATI_RESPONSE_FILTERS,
  WATI_STATUS_FILTERS,
  formatClock,
  formatWatiTime,
  quietHoursActive,
  watiReasonLabel,
  watiReplyLabel,
  watiStatusClass,
  watiStatusLabel,
} from "@/lib/watiLabels";
import WatiFilterSelect from "@/components/wati/WatiFilterSelect";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronLeft, ChevronRight, Loader2, Phone } from "lucide-react";

const SELECT_CLASS =
  "h-8 min-w-0 rounded-md border border-input bg-background px-2 py-1 text-sm";

export default function WatiResendTab({ settings }) {
  const { persons } = useSalesPersons({ enabled: true });
  const [watiStatus, setWatiStatus] = useState("");
  const [watiResponse, setWatiResponse] = useState("");
  const [source, setSource] = useState("");
  const [template, setTemplate] = useState("");
  const [salesPerson, setSalesPerson] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [selected, setSelected] = useState([]);
  const [selectAll, setSelectAll] = useState(false);
  const [excluded, setExcluded] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [mappings, setMappings] = useState([]);
  const [chosenTemplate, setChosenTemplate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  const personName = (id) => persons.find((person) => String(person.id) === String(id))?.name || "—";

  const filters = useMemo(
    () => ({
      ...(watiStatus ? { wati_status: watiStatus } : {}),
      ...(watiResponse ? { wati_response: watiResponse } : {}),
      ...(source ? { source } : {}),
      ...(template ? { template } : {}),
      ...(salesPerson ? { sales_person: salesPerson } : {}),
      ...(dateFrom ? { date_from: dateFrom } : {}),
      ...(dateTo ? { date_to: dateTo } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
    }),
    [watiStatus, watiResponse, source, template, salesPerson, dateFrom, dateTo, search]
  );

  const load = async (nextPage = page) => {
    setLoading(true);
    setError("");
    try {
      const leadRes = await fetchWatiResendLeads({ ...filters, page: nextPage, page_size: 50 });
      setRows(leadRes.data?.results || []);
      setCount(leadRes.data?.count || 0);
      setTotalPages(leadRes.data?.total_pages || 0);
    } catch (err) {
      setError(err.response?.data?.detail || "Could not load resend leads.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWatiTemplates()
      .then((res) => setTemplates(Array.isArray(res.data) ? res.data : []))
      .catch(() => setTemplates([]));
    fetchWatiSourceTemplates()
      .then((res) => setMappings(Array.isArray(res.data) ? res.data : []))
      .catch(() => setMappings([]));
  }, []);

  useEffect(() => {
    setPage(1);
    setSelected([]);
    setSelectAll(false);
    setExcluded([]);
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  useEffect(() => {
    if (!source) return;
    const mapped = mappings.find(
      (row) => String(row.source).toLowerCase() === source.toLowerCase() && row.is_active && row.template_name
    );
    if (mapped?.template_name) setChosenTemplate(mapped.template_name);
  }, [source, mappings]);

  const selectedCount = selectAll ? Math.max(count - excluded.length, 0) : selected.length;
  const allMatchingSelected = count > 0 && ((selectAll && excluded.length === 0) || selected.length === count);
  const batchSize = Number(settings?.batch_size || 5000);
  const estimatedCalls = selectedCount ? Math.ceil(selectedCount / batchSize) : 0;
  const quiet = quietHoursActive(settings);
  const pageSize = 50;
  const rangeFrom = count ? (page - 1) * pageSize + 1 : 0;
  const rangeTo = Math.min(page * pageSize, count);

  const clearSelection = () => {
    setSelectAll(false);
    setSelected([]);
    setExcluded([]);
  };

  const toggleSelectAll = () => {
    if (allMatchingSelected) {
      clearSelection();
      return;
    }
    setSelectAll(true);
    setSelected([]);
    setExcluded([]);
  };

  const rowSelected = (id) => (selectAll ? !excluded.includes(id) : selected.includes(id));

  const toggleRow = (id) => {
    if (selectAll) {
      const next = excluded.includes(id) ? excluded.filter((item) => item !== id) : [...excluded, id];
      if (next.length >= count) {
        clearSelection();
        return;
      }
      setExcluded(next);
      return;
    }
    const next = selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id];
    if (count > 0 && next.length === count) {
      setSelectAll(true);
      setSelected([]);
      setExcluded([]);
      return;
    }
    setSelected(next);
  };

  const send = async () => {
    setSending(true);
    setError("");
    try {
      const payload = selectAll
        ? { template_name: chosenTemplate, select_all: true, filters, excluded_ids: excluded }
        : { template_name: chosenTemplate, lead_ids: selected };
      const { data } = await postWatiResend(payload);
      setResult(data);
      setConfirmOpen(false);
      clearSelection();
      await load(page);
    } catch (err) {
      const data = err.response?.data;
      setError(data?.detail || data?.template_name || "Could not queue the resend.");
      setConfirmOpen(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid w-full grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-9">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Name, mobile, or email"
          className={`${SELECT_CLASS} col-span-2 w-full md:col-span-4 xl:col-span-2`}
          aria-label="Search leads"
        />
        <WatiFilterSelect
          value={watiStatus}
          onChange={setWatiStatus}
          options={WATI_STATUS_FILTERS.map((item) => ({ value: item.value, label: item.label }))}
          ariaLabel="WATI status"
          placeholder="All WATI statuses"
        />
        <WatiFilterSelect
          value={watiResponse}
          onChange={setWatiResponse}
          options={WATI_RESPONSE_FILTERS.map((item) => ({ value: item.value, label: item.label }))}
          ariaLabel="WATI response"
          placeholder="All replies"
        />
        <WatiFilterSelect
          value={source}
          onChange={setSource}
          options={[
            { value: "", label: "All sources" },
            ...LEAD_SOURCE_VALUES.map((item) => ({ value: item.value, label: item.label })),
          ]}
          ariaLabel="Source"
          placeholder="All sources"
        />
        <WatiFilterSelect
          value={template}
          onChange={setTemplate}
          options={[
            { value: "", label: "All templates" },
            ...templates
              .map((item) => String(item?.name || item?.template_name || "").trim())
              .filter(Boolean)
              .map((name) => ({ value: name, label: name })),
          ]}
          ariaLabel="Last template"
          placeholder="All templates"
        />
        <WatiFilterSelect
          value={salesPerson}
          onChange={setSalesPerson}
          options={[
            { value: "", label: "All counselors" },
            ...persons.map((person) => ({ value: String(person.id), label: person.name })),
          ]}
          ariaLabel="Counselor"
          placeholder="All counselors"
        />
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={`${SELECT_CLASS} w-full`} aria-label="From date" />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={`${SELECT_CLASS} w-full`} aria-label="To date" />
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-lg">Leads to message again</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={allMatchingSelected ? "default" : "outline"}
              aria-pressed={allMatchingSelected}
              onClick={toggleSelectAll}
              disabled={!count}
            >
              {allMatchingSelected ? `Deselect all ${count}` : `Select all ${count} matching`}
            </Button>
            <WatiFilterSelect
              value={chosenTemplate}
              onChange={setChosenTemplate}
              options={[
                { value: "", label: "Choose template" },
                ...templates
                  .map((item) => String(item?.name || item?.template_name || "").trim())
                  .filter(Boolean)
                  .map((name) => ({ value: name, label: name })),
              ]}
              ariaLabel="Resend template"
              placeholder="Choose template"
              className="min-w-[180px]"
            />
            <Button
              type="button"
              disabled={!chosenTemplate || selectedCount === 0}
              onClick={() => setConfirmOpen(true)}
            >
              Resend
            </Button>
          </div>
        </CardHeader>
        <CardContent className="w-full max-w-full overflow-x-auto">
          {error ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}
          {result ? (
            <p className="mb-3 text-sm">
              Queued {result.queued ?? 0}. Skipped {result.skipped ?? 0}. Estimated WATI calls{" "}
              {result.estimated_api_calls ?? 0}. Rows move to Sent after the next refresh.
            </p>
          ) : null}
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading leads…
            </p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No leads match these filters.</p>
          ) : (
            <Table className="min-w-[1100px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-20 w-12 bg-card">
                    <input
                      type="checkbox"
                      checked={allMatchingSelected}
                      onChange={toggleSelectAll}
                      aria-label={allMatchingSelected ? "Deselect all matching leads" : "Select all matching leads"}
                    />
                  </TableHead>
                  <TableHead className="sticky left-12 z-20 min-w-[140px] w-[140px] bg-card">Name</TableHead>
                  <TableHead className="sticky left-[188px] z-20 min-w-[140px] w-[140px] bg-card">Mobile</TableHead>
                  <TableHead className="min-w-[140px]">Source</TableHead>
                  <TableHead className="min-w-[120px]">Counselor</TableHead>
                  <TableHead className="min-w-[160px]">Template</TableHead>
                  <TableHead className="min-w-[160px]">Date & time</TableHead>
                  <TableHead className="min-w-[160px]">WATI status</TableHead>
                  <TableHead className="min-w-[180px]">WATI response</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const checked = rowSelected(row.id);
                  const sourceLabel = getInquirySourceLabel(row.source) || row.source || "";
                  return (
                    <TableRow
                      key={row.id}
                      data-state={checked ? "selected" : undefined}
                      className="group hover:bg-muted/50"
                    >
                      <TableCell className="sticky left-0 z-10 w-12 bg-card group-hover:bg-muted">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(row.id)}
                          aria-label={`Select ${row.name}`}
                        />
                      </TableCell>
                      <TableCell className="sticky left-12 z-10 min-w-[140px] w-[140px] bg-card font-medium group-hover:bg-muted">
                        <span className="block truncate" title={row.name}>
                          {row.name || "—"}
                        </span>
                      </TableCell>
                      <TableCell className="sticky left-[188px] z-10 min-w-[140px] w-[140px] bg-card text-sm text-muted-foreground group-hover:bg-muted">
                        {row.mobile ? (
                          <span className="flex items-center gap-1" title={row.mobile}>
                            <Phone className="h-3 w-3 shrink-0" />
                            <span className="truncate">{row.mobile}</span>
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        {sourceLabel ? (
                          <span className="w-fit rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                            {sourceLabel}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        <span className="block max-w-[120px] truncate" title={personName(row.sales_person)}>
                          {personName(row.sales_person)}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[160px] truncate text-sm text-muted-foreground" title={row.wati?.template_name || ""}>
                        {row.wati?.template_name || "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {formatWatiTime(row.wati?.sent_at || row.wati?.status_at || row.created_at)}
                      </TableCell>
                      <TableCell>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${watiStatusClass(row.wati?.status)}`}>
                          {watiStatusLabel(row.wati?.status)}
                        </span>
                        {row.wati?.reason ? (
                          <p className="mt-1 max-w-[160px] text-xs text-muted-foreground">{watiReasonLabel(row.wati.reason)}</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-[180px] text-sm text-muted-foreground">
                        <span title={row.wati?.response_text || ""}>{watiReplyLabel(row.wati, { short: true })}</span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          {!loading && count > 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
              <p className="text-sm text-muted-foreground">
                Showing {rangeFrom}–{rangeTo} of {count}
                {totalPages > 1 ? ` · Page ${page} of ${totalPages}` : ""}
              </p>
              {totalPages > 1 ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => {
                      setPage(page - 1);
                      load(page - 1);
                    }}
                    className="gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => {
                      setPage(page + 1);
                      load(page + 1);
                    }}
                    className="gap-1"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {confirmOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-card p-5 shadow-xl">
            <h2 className="text-lg font-semibold">Queue this resend?</h2>
            <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
              <li>{selectedCount} leads selected</li>
              <li>Template: {chosenTemplate}</li>
              <li>Leads messaged in the last 24 hours, or with an invalid mobile, will be skipped.</li>
              <li>Estimated WATI calls: {estimatedCalls}</li>
              {quiet ? (
                <li>Quiet hours are on. These messages wait until {formatClock(settings?.quiet_end || "08:30")}.</li>
              ) : null}
            </ul>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={send} disabled={sending}>
                {sending ? "Queueing…" : "Queue resend"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
