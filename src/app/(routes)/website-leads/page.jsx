"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import * as XLSX from "xlsx";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  Globe,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import axios from "@/axios";
import useToast from "@/hooks/useToast";
import withPrivateAuth from "@/components/withPrivateAuth";
import AssignWebsiteLeadsDialog from "@/components/websiteLeads/AssignWebsiteLeadsDialog";
import { isManager, isManagerOrSuperAdmin } from "@/lib/dashboardConstants";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const STATUS_COLORS = {
  "New Leads": "bg-amber-100 text-amber-800",
  "Un Available": "bg-orange-100 text-orange-800",
  Interested: "bg-blue-100 text-blue-800",
  "Will join later": "bg-purple-100 text-purple-800",
  Enrolled: "bg-green-100 text-green-800",
  "will join immediately": "bg-green-100 text-green-800",
  "Not Interested": "bg-gray-100 text-gray-700",
  Irrelevant: "bg-gray-100 text-gray-700",
};

const COURSE_BADGES = [
  { name: "MERN Stack", color: "bg-red-50 text-red-700 border-red-100", match: ["mern"] },
  { name: "Java Full Stack", color: "bg-orange-50 text-orange-700 border-orange-100", match: ["java"] },
  { name: "UI UX Design", color: "bg-purple-50 text-purple-700 border-purple-100", match: ["ui ux", "uiux", "ux"] },
  { name: "Data Science", color: "bg-blue-50 text-blue-700 border-blue-100", match: ["data science", "datascience"] },
  { name: "DevOps With AWS", color: "bg-emerald-50 text-emerald-700 border-emerald-100", match: ["devops", "aws"] },
  { name: "Python Full Stack", color: "bg-yellow-50 text-yellow-800 border-yellow-100", match: ["python"] },
];

const FILTER_SELECT_CLASS =
  "h-8 w-full rounded-md border border-input bg-background px-2.5 py-1 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const TH = "h-9 px-2 text-xs font-medium text-muted-foreground";
const TD = "px-2 py-2 text-sm align-middle";

function getCourseBadge(interestedIn) {
  if (!interestedIn || typeof interestedIn !== "string" || !interestedIn.trim()) return null;
  const text = interestedIn.toLowerCase().trim();
  return (
    COURSE_BADGES.find((b) => b.match.some((m) => text.includes(m))) || {
      name: interestedIn.trim(),
      color: "bg-muted text-muted-foreground border-border",
    }
  );
}

/** visitedOn entries are {timestamp, datetime} objects from the backend; return epoch-ms numbers. */
function visitTimestamps(student) {
  const raw = Array.isArray(student?.visitedOn) ? student.visitedOn : [];
  return raw
    .map((v) => {
      if (typeof v === "number") return v;
      if (typeof v === "string") return new Date(v).getTime() || 0;
      if (v && typeof v === "object") return Number(v.timestamp) || new Date(v.datetime).getTime() || 0;
      return 0;
    })
    .filter((t) => t > 0);
}

function lastVisitOf(student) {
  const stamps = visitTimestamps(student);
  if (stamps.length) return Math.max(...stamps);
  const fallback = student?.last_visited_on ? new Date(student.last_visited_on).getTime() : 0;
  return fallback || null;
}

function formatVisitDate(timestamp) {
  if (!timestamp) return "No visits";
  const date = new Date(timestamp);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true });
  return `${date.getDate()}${months[date.getMonth()]} ${date.getFullYear()} | ${days[date.getDay()]} | ${time}`;
}

const EMPTY_FILTERS = { startDate: "", endDate: "", passoutYear: "", searchQuery: "" };
const FILTER_DEBOUNCE_MS = 400;

function useDebouncedFilter(value, onDebouncedChange) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = value.trim();
      setDebounced((prev) => {
        if (prev !== next) onDebouncedChange();
        return next;
      });
    }, FILTER_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value, onDebouncedChange]);
  return [debounced, setDebounced];
}

function WebsiteLeadsPage() {
  const user = useSelector((state) => state.userAuth?.user);
  const { showSuccessToast, showErrorToast } = useToast();
  const canView = isManagerOrSuperAdmin(user?.role);
  const canAssign = isManager(user?.role);
  const [students, setStudents] = useState([]);
  const [assignedFilter, setAssignedFilter] = useState("");
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [selectCount, setSelectCount] = useState("");
  const [assignTargets, setAssignTargets] = useState(null);
  const [total, setTotal] = useState(0);
  const [unassignedTotal, setUnassignedTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [downloadLoading, setDownloadLoading] = useState(false);
  const [error, setError] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const resetPage = useCallback(() => setCurrentPage(1), []);
  const [debouncedSearch, setDebouncedSearch] = useDebouncedFilter(filters.searchQuery, resetPage);
  const [debouncedPassoutYear, setDebouncedPassoutYear] = useDebouncedFilter(filters.passoutYear, resetPage);
  const [sortConfig, setSortConfig] = useState({ field: "visitedOn", direction: "desc" });

  const buildFilterParams = useCallback(() => {
    const params = {};
    if (assignedFilter) params.assigned = assignedFilter;
    if (debouncedSearch) params.search = debouncedSearch;
    if (debouncedPassoutYear) params.year_of_passing = debouncedPassoutYear;
    if (filters.startDate) params.start_date = filters.startDate;
    if (filters.endDate) params.end_date = filters.endDate;
    return params;
  }, [assignedFilter, debouncedSearch, debouncedPassoutYear, filters.startDate, filters.endDate]);

  const fetchList = useCallback(async () => {
    if (!canView) return;
    try {
      setLoading(true);
      setError(null);
      const params = { page: currentPage, page_size: itemsPerPage, ...buildFilterParams() };
      const { data } = await axios.get("/website-leads/", { params });
      const payload = data?.data || {};
      setStudents(Array.isArray(payload.items) ? payload.items : []);
      setSelectedIds(new Set());
      setSelectCount("");
      setTotal(Number(payload.total) || 0);
      setUnassignedTotal(Number(payload.unassigned_total) || 0);
    } catch (err) {
      setError(err.response?.data?.detail || err.response?.data?.message || "Failed to load website leads.");
      setStudents([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [canView, currentPage, itemsPerPage, buildFilterParams]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleRefresh = () => {
    fetchList();
  };

  const hasDateRange = Boolean(filters.startDate && filters.endDate);
  const downloadDisabledReason = !hasDateRange
    ? "Select Start Date and End Date to enable Excel download"
    : total === 0
      ? "No website leads match the current filters"
      : "";

  const handleDownloadExcel = async () => {
    if (downloadLoading || !canView) return;
    if (!hasDateRange) {
      showErrorToast("Please select both Start Date and End Date to download the data.", "top-right", "light");
      return;
    }
    setDownloadLoading(true);
    try {
      const params = { ...buildFilterParams(), export: "true" };
      const { data } = await axios.get("/website-leads/", { params });
      const rows = Array.isArray(data?.data?.items) ? data.data.items : [];
      if (rows.length === 0) {
        showErrorToast("No website leads found to download for the current filters.", "top-right", "light");
        return;
      }

      const sheetRows = rows.map((s, index) => {
        const badge = getCourseBadge(s.intrested_in);
        return {
          Sno: index + 1,
          Student: s.name || "",
          Email: s.email || "",
          Course: badge ? badge.name : s.intrested_in || "",
          "Assigned To": s.assigned_to_name || "Unassigned",
          "Mobile Number": s.mobile || "",
          "Visited On": formatVisitDate(lastVisitOf(s)),
          State: s.state || "",
          Status: s.status || "New Leads",
          Degree: s.qualification || "",
          "Year of Passing": s.year_of_passing || "",
          "Present Status": s.present_status || "",
          "Consent to Contact": s.consent_to_contact ? "Yes" : "No",
          Questions: s.queries || "",
          "UTM Source": s.utm_src || "",
          "UTM Medium": s.utmMedium || "",
          "UTM Term": s.utmTerm || "",
          "UTM Campaign": s.utm_campaign || "",
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(sheetRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Website Leads");
      const dateStamp = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(workbook, `website-leads-${dateStamp}.xlsx`);
      showSuccessToast(`Downloaded ${rows.length} website leads to Excel.`, "top-right", "light");
    } catch (err) {
      showErrorToast(
        err.response?.data?.detail || err.response?.data?.message || "Failed to download Excel sheet.",
        "top-right",
        "light"
      );
    } finally {
      setDownloadLoading(false);
    }
  };

  const updateFilter = (patch) => {
    setFilters((f) => ({ ...f, ...patch }));
  };

  const handleDateChange = (field, value) => {
    if (field === "startDate") {
      setFilters((f) => ({ ...f, startDate: value, endDate: f.endDate && value > f.endDate ? "" : f.endDate }));
      setCurrentPage(1);
    } else if (!filters.startDate || value >= filters.startDate) {
      setFilters((f) => ({ ...f, endDate: value }));
      setCurrentPage(1);
    }
  };

  const sortedStudents = useMemo(() => {
    const dir = sortConfig.direction === "asc" ? 1 : -1;
    return [...students].sort((a, b) => {
      let av;
      let bv;
      if (sortConfig.field === "visitedOn") {
        av = lastVisitOf(a) || 0;
        bv = lastVisitOf(b) || 0;
      } else {
        av = String(a[sortConfig.field] ?? "").toLowerCase();
        bv = String(b[sortConfig.field] ?? "").toLowerCase();
      }
      if (av === bv) return 0;
      return av > bv ? dir : -dir;
    });
  }, [students, sortConfig]);

  const handleSort = (field) => {
    setSortConfig((prev) =>
      prev.field === field ? { field, direction: prev.direction === "asc" ? "desc" : "asc" } : { field, direction: "desc" }
    );
  };
  const sortArrow = (field) => (sortConfig.field === field ? (sortConfig.direction === "asc" ? " ↑" : " ↓") : "");

  const assignableStudents = sortedStudents.filter((s) => !s.assigned_to_id);
  const allVisibleSelected = assignableStudents.length > 0 && assignableStudents.every((s) => selectedIds.has(s.id));
  const maxSelectable = assignableStudents.length;
  const handleSelectCount = (value) => {
    setSelectCount(value);
    const n = Math.min(Number.parseInt(value, 10) || 0, maxSelectable);
    setSelectedIds(new Set(n > 0 ? assignableStudents.slice(0, n).map((s) => s.id) : []));
  };
  const toggleSelected = (id) => {
    setSelectCount("");
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleAllVisible = () => {
    setSelectCount("");
    setSelectedIds((prev) => {
      const next = new Set(prev);
      assignableStudents.forEach((s) => (allVisibleSelected ? next.delete(s.id) : next.add(s.id)));
      return next;
    });
  };
  const openAssignSelected = () => {
    setAssignTargets(students.filter((s) => selectedIds.has(s.id) && !s.assigned_to_id));
  };

  const totalPages = Math.max(1, Math.ceil(total / itemsPerPage) || 1);
  const startIndex = total === 0 ? 0 : (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + students.length, total);
  const hasFilters = Object.values(filters).some(Boolean);

  const pageNumbers = useMemo(() => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
    if (currentPage <= 3) return [1, 2, 3, 4, "...", totalPages];
    if (currentPage >= totalPages - 2) return [1, "...", totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages];
  }, [currentPage, totalPages]);

  if (!canView) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-3 sm:p-4">
        <Card className="max-w-md">
          <CardHeader className="p-4 text-center">
            <CardTitle className="text-lg">Access restricted</CardTitle>
            <CardDescription>Only manager and super admin can view website leads.</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-full flex-1 flex-col gap-3 p-3 sm:p-4 lg:p-5">
      {error && (
        <Card>
          <CardContent className="p-3">
            <p className="text-sm text-destructive">Error: {error}</p>
          </CardContent>
        </Card>
      )}

      <Card className="min-w-0">
        <CardHeader className="space-y-3 p-4 pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-xl">
                <Globe className="h-5 w-5" />
                Interested Students Dashboard
              </CardTitle>
              <CardDescription className="mt-1">
                Students who filled the interest form on the website
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 shrink-0 gap-1.5"
                onClick={handleDownloadExcel}
                disabled={downloadLoading || loading || total === 0}
                title={downloadDisabledReason || "Download all website leads matching the current filters"}
              >
                {downloadLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Download Excel
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-8 shrink-0" onClick={handleRefresh} disabled={loading}>
                <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                Refresh
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Filter className="h-4 w-4 text-muted-foreground" />
              Filters & Data
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Total: <span className="font-semibold text-foreground">{total}</span>
              <span className="mx-2 text-border">|</span>
              Unassigned: <span className="font-semibold text-foreground">{unassignedTotal}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Search Student</label>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  placeholder="Search by name or mobile..."
                  value={filters.searchQuery}
                  onChange={(e) => updateFilter({ searchQuery: e.target.value })}
                  className="h-8 pl-8"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Start Date</label>
              <Input
                type="date"
                value={filters.startDate}
                onChange={(e) => handleDateChange("startDate", e.target.value)}
                className="h-8"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">End Date</label>
              <Input
                type="date"
                value={filters.endDate}
                min={filters.startDate || undefined}
                disabled={!filters.startDate}
                onChange={(e) => handleDateChange("endDate", e.target.value)}
                className="h-8"
              />
              {!filters.startDate && (
                <p className="text-[11px] text-muted-foreground">Select start date first</p>
              )}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Passout Year</label>
              <Input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="e.g. 2026"
                value={filters.passoutYear}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 4);
                  updateFilter({ passoutYear: digitsOnly });
                }}
                className="h-8"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Assignment</label>
              <select
                value={assignedFilter}
                onChange={(e) => {
                  setAssignedFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className={FILTER_SELECT_CLASS}
              >
                <option value="">All</option>
                <option value="false">Unassigned</option>
                <option value="true">Assigned</option>
              </select>
            </div>
          </div>

          {hasFilters && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => {
                  setFilters(EMPTY_FILTERS);
                  setDebouncedSearch("");
                  setDebouncedPassoutYear("");
                  setCurrentPage(1);
                }}
              >
                Clear All Filters
              </Button>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <label className="text-sm text-muted-foreground">Show</label>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className={cn(FILTER_SELECT_CLASS, "w-auto min-w-[72px]")}
              >
                {[10, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <span className="text-sm text-muted-foreground">entries per page</span>
            </div>

            {canAssign && (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="select-count" className="text-sm text-muted-foreground">
                  Select
                </label>
                <Input
                  id="select-count"
                  type="number"
                  min={0}
                  max={maxSelectable}
                  value={selectCount}
                  onChange={(e) => handleSelectCount(e.target.value)}
                  disabled={maxSelectable === 0}
                  placeholder="0"
                  className="h-8 w-20"
                />
                <span className="text-sm text-muted-foreground">
                  of {maxSelectable} unassigned on this page
                </span>
                <Button
                  type="button"
                  size="sm"
                  className="h-8"
                  onClick={openAssignSelected}
                  disabled={selectedIds.size === 0}
                >
                  {`Assign selected (${selectedIds.size})`}
                </Button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="min-w-0 p-4 pt-0">
          {loading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading students…
            </div>
          ) : sortedStudents.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1 py-8 text-center">
              <p className="text-sm font-medium text-foreground">
                {error
                  ? "Failed to load students"
                  : hasFilters
                    ? "No students found matching the current filters"
                    : "No interested students found"}
              </p>
              {error ? (
                <p className="text-xs text-muted-foreground">
                  Check your connection or click Refresh to try again.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="w-full min-w-0 overflow-x-auto rounded-md border border-border/60">
              <Table className="min-w-[1400px]">
                <TableHeader>
                  <TableRow className="border-b bg-muted/30 hover:bg-transparent">
                    {canAssign && (
                      <TableHead className={cn(TH, "w-10")}>
                        {assignableStudents.length > 0 && (
                          <input
                            type="checkbox"
                            aria-label="Select all unassigned on this page"
                            checked={allVisibleSelected}
                            onChange={toggleAllVisible}
                          />
                        )}
                      </TableHead>
                    )}
                    <TableHead className={cn(TH, "min-w-[48px]")}>Sno</TableHead>
                    <TableHead
                      className={cn(TH, "min-w-[150px] cursor-pointer select-none")}
                      onClick={() => handleSort("name")}
                    >
                      Student{sortArrow("name")}
                    </TableHead>
                    <TableHead className={cn(TH, "min-w-[110px]")}>Assigned to</TableHead>
                    <TableHead className={cn(TH, "min-w-[130px]")}>Mobile Number</TableHead>
                    <TableHead
                      className={cn(TH, "min-w-[170px] cursor-pointer select-none")}
                      onClick={() => handleSort("visitedOn")}
                    >
                      Visited on{sortArrow("visitedOn")}
                    </TableHead>
                    <TableHead
                      className={cn(TH, "min-w-[90px] cursor-pointer select-none")}
                      onClick={() => handleSort("state")}
                    >
                      State{sortArrow("state")}
                    </TableHead>
                    <TableHead className={cn(TH, "min-w-[100px]")}>Status</TableHead>
                    <TableHead className={cn(TH, "min-w-[110px]")}>Degree</TableHead>
                    <TableHead className={cn(TH, "min-w-[100px]")}>Year of passing</TableHead>
                    <TableHead className={cn(TH, "min-w-[110px]")}>Present Status</TableHead>
                    <TableHead className={cn(TH, "min-w-[110px]")}>Consent to Contact</TableHead>
                    <TableHead className={cn(TH, "min-w-[140px]")}>Questions</TableHead>
                    <TableHead className={cn(TH, "min-w-[90px]")}>UTM Source</TableHead>
                    <TableHead className={cn(TH, "min-w-[90px]")}>UTM Medium</TableHead>
                    <TableHead className={cn(TH, "min-w-[90px]")}>UTM Term</TableHead>
                    <TableHead className={cn(TH, "min-w-[110px]")}>UTM Campaign</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedStudents.map((s, index) => {
                    const badge = getCourseBadge(s.intrested_in);
                    const status = s.status || "New Leads";
                    const queries = s.queries || "";
                    return (
                      <TableRow key={s.id} className="group hover:bg-muted/50">
                        {canAssign && (
                          <TableCell className={TD}>
                            {!s.assigned_to_id && (
                              <input
                                type="checkbox"
                                aria-label={`Select ${s.name}`}
                                checked={selectedIds.has(s.id)}
                                onChange={() => toggleSelected(s.id)}
                              />
                            )}
                          </TableCell>
                        )}
                        <TableCell className={cn(TD, "text-muted-foreground")}>
                          {startIndex + index + 1}
                        </TableCell>
                        <TableCell className={TD}>
                          <div className="font-medium text-foreground">{s.name || "—"}</div>
                          <div className="truncate text-xs text-muted-foreground" title={s.email || ""}>
                            {s.email || "—"}
                          </div>
                        </TableCell>
                        <TableCell className={TD}>
                          <div className={s.assigned_to_name ? "font-medium text-foreground" : "text-muted-foreground"}>
                            {s.assigned_to_name || "Unassigned"}
                          </div>
                          {canAssign && !s.assigned_to_id && (
                            <button
                              type="button"
                              onClick={() => setAssignTargets([s])}
                              className="mt-0.5 text-xs font-medium text-primary hover:underline"
                            >
                              Assign
                            </button>
                          )}
                        </TableCell>
                        <TableCell className={TD}>
                          <div className="text-foreground">{s.mobile || "—"}</div>
                          {badge && (
                            <span
                              className={cn(
                                "mt-0.5 inline-flex w-fit rounded-full border px-2 py-0.5 text-[10px] font-medium",
                                badge.color
                              )}
                            >
                              {badge.name}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className={cn(TD, "whitespace-nowrap text-muted-foreground")}>
                          {formatVisitDate(lastVisitOf(s))}
                        </TableCell>
                        <TableCell className={cn(TD, "text-muted-foreground")}>{s.state || "—"}</TableCell>
                        <TableCell className={TD}>
                          <span
                            className={cn(
                              "inline-flex w-fit rounded-full px-2 py-0.5 text-xs font-medium",
                              STATUS_COLORS[status] || "bg-muted text-muted-foreground"
                            )}
                          >
                            {status}
                          </span>
                        </TableCell>
                        <TableCell className={cn(TD, "max-w-[140px] truncate text-muted-foreground")} title={s.qualification || ""}>
                          {s.qualification || "—"}
                        </TableCell>
                        <TableCell className={cn(TD, "text-muted-foreground")}>
                          {s.year_of_passing || "—"}
                        </TableCell>
                        <TableCell className={cn(TD, "text-muted-foreground")}>
                          {s.present_status || "—"}
                        </TableCell>
                        <TableCell className={TD}>
                          <span
                            className={cn(
                              "font-medium",
                              s.consent_to_contact ? "text-green-700" : "text-destructive"
                            )}
                          >
                            {s.consent_to_contact ? "Yes" : "No"}
                          </span>
                        </TableCell>
                        <TableCell className={cn(TD, "max-w-[180px] truncate text-muted-foreground")} title={queries}>
                          {queries || "—"}
                        </TableCell>
                        <TableCell className={cn(TD, "text-muted-foreground")}>{s.utm_src || "—"}</TableCell>
                        <TableCell className={cn(TD, "text-muted-foreground")}>{s.utmMedium || "—"}</TableCell>
                        <TableCell className={cn(TD, "text-muted-foreground")}>{s.utmTerm || "—"}</TableCell>
                        <TableCell className={cn(TD, "text-muted-foreground")}>{s.utm_campaign || "—"}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {!loading && !error && total > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
              <p className="text-sm text-muted-foreground">
                Showing {startIndex + 1}–{endIndex} of {total}
                {totalPages > 1 ? ` · Page ${currentPage} of ${totalPages}` : ""}
              </p>
              {totalPages > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </Button>
                  <div className="flex items-center gap-1">
                    {pageNumbers.map((p, i) =>
                      p === "..." ? (
                        <span key={`ellipsis-${i}`} className="px-1.5 text-sm text-muted-foreground">
                          …
                        </span>
                      ) : (
                        <Button
                          key={p}
                          type="button"
                          variant={p === currentPage ? "default" : "outline"}
                          size="sm"
                          className="h-8 min-w-8 px-2"
                          onClick={() => setCurrentPage(p)}
                        >
                          {p}
                        </Button>
                      )
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {assignTargets && (
        <AssignWebsiteLeadsDialog
          students={assignTargets}
          onClose={() => setAssignTargets(null)}
          onAssigned={fetchList}
        />
      )}
    </div>
  );
}

export default withPrivateAuth(WebsiteLeadsPage);
