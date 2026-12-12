"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { FaFilter, FaChevronLeft, FaChevronRight, FaSync } from "react-icons/fa";
import axios from "@/axios";
import withPrivateAuth from "@/components/withPrivateAuth";
import AssignWebsiteLeadsDialog from "@/components/websiteLeads/AssignWebsiteLeadsDialog";
import { isManager, isManagerOrSuperAdmin } from "@/lib/dashboardConstants";

const STATUS_COLORS = {
  "New Leads": "bg-red-500 text-white",
  "Un Available": "bg-red-500 text-white",
  Interested: "bg-yellow-500 text-white",
  "Will join later": "bg-yellow-500 text-white",
  Enrolled: "bg-green-500 text-white",
  "will join immediately": "bg-green-500 text-white",
  "Not Interested": "bg-black text-white",
  Irrelevant: "bg-black text-white",
};

const COURSE_BADGES = [
  { name: "MERN Stack", color: "bg-red-500", match: ["mern"] },
  { name: "Java Full Stack", color: "bg-orange-500", match: ["java"] },
  { name: "UI UX Design", color: "bg-purple-500", match: ["ui ux", "uiux", "ux"] },
  { name: "Data Science", color: "bg-blue-500", match: ["data science", "datascience"] },
  { name: "DevOps With AWS", color: "bg-green-500", match: ["devops", "aws"] },
  { name: "Python Full Stack", color: "bg-yellow-500", match: ["python"] },
];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function getCourseBadge(interestedIn) {
  if (!interestedIn || typeof interestedIn !== "string") return COURSE_BADGES[0];
  const text = interestedIn.toLowerCase().trim();
  return COURSE_BADGES.find((b) => b.match.some((m) => text.includes(m))) || COURSE_BADGES[0];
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

const EMPTY_FILTERS = { startDate: "", endDate: "", month: "", year: "", searchQuery: "" };

const TH = "px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-r border-gray-200";
const INPUT = "w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500";

function WebsiteLeadsPage() {
  const user = useSelector((state) => state.userAuth?.user);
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
  const [error, setError] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sortConfig, setSortConfig] = useState({ field: "visitedOn", direction: "desc" });

  const fetchList = useCallback(async () => {
    if (!canView) return;
    try {
      setLoading(true);
      setError(null);
      const params = { page: currentPage, page_size: itemsPerPage };
      if (assignedFilter) params.assigned = assignedFilter;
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
  }, [canView, currentPage, itemsPerPage, assignedFilter]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleRefresh = () => {
    fetchList();
  };

  const updateFilter = (patch) => {
    setFilters((f) => ({ ...f, ...patch }));
  };

  const handleDateChange = (field, value) => {
    if (field === "startDate") {
      setFilters((f) => ({ ...f, startDate: value, endDate: f.endDate && value > f.endDate ? "" : f.endDate }));
    } else if (!filters.startDate || value >= filters.startDate) {
      setFilters((f) => ({ ...f, endDate: value }));
    }
  };

  // Filters apply to the rows of the page currently loaded (the API is paginated).
  const filteredStudents = useMemo(() => {
    const term = filters.searchQuery.toLowerCase().trim();
    const start = filters.startDate ? new Date(filters.startDate) : null;
    const end = filters.endDate ? new Date(filters.endDate) : null;
    if (end) end.setHours(23, 59, 59, 999);
    const month = filters.month ? Number.parseInt(filters.month, 10) - 1 : null;
    const year = filters.year ? Number.parseInt(filters.year, 10) : null;

    return students.filter((s) => {
      if (term && !(s.name?.toLowerCase().includes(term) || s.email?.toLowerCase().includes(term))) return false;
      if (start || end) {
        const last = lastVisitOf(s);
        if (!last) return false;
        const d = new Date(last);
        if (start && d < start) return false;
        if (end && d > end) return false;
      }
      if (month !== null || year !== null) {
        const stamps = visitTimestamps(s);
        const ok = stamps.some((t) => {
          const d = new Date(t);
          return (month === null || d.getMonth() === month) && (year === null || d.getFullYear() === year);
        });
        if (!ok) return false;
      }
      return true;
    });
  }, [students, filters]);

  const sortedStudents = useMemo(() => {
    const dir = sortConfig.direction === "asc" ? 1 : -1;
    return [...filteredStudents].sort((a, b) => {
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
  }, [filteredStudents, sortConfig]);

  const handleSort = (field) => {
    setSortConfig((prev) =>
      prev.field === field ? { field, direction: prev.direction === "asc" ? "desc" : "asc" } : { field, direction: "desc" }
    );
  };
  const sortArrow = (field) => (sortConfig.field === field ? (sortConfig.direction === "asc" ? "↑" : "↓") : "");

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
  const columnCount = canAssign ? 17 : 16;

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

  const years = useMemo(() => {
    const y = new Date().getFullYear();
    return [y, y - 1, y - 2];
  }, []);

  if (!canView) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-8">
        <div className="max-w-md rounded-xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-gray-900">Access restricted</h1>
          <p className="mt-2 text-sm text-gray-600">Only manager and super admin can view website leads.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50 p-6">
      <div className="mx-auto max-w-full space-y-6">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-3xl font-bold text-transparent">
              Interested Students Dashboard
            </h1>
            <p className="mt-1 text-gray-600">
              Students who filled the interest form on the website
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-500 to-indigo-500 px-4 py-2 text-white shadow hover:from-blue-600 hover:to-indigo-600 disabled:opacity-60"
          >
            <FaSync className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4">
            <p className="text-sm text-red-700">Error: {error}</p>
          </div>
        )}

        <div className="rounded-lg bg-white p-6 shadow-md">
          <div className="mb-6 flex flex-col items-start gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <FaFilter className="h-5 w-5" />
              <h2 className="text-xl font-semibold">Filters & Data</h2>
            </div>
            <div className="flex items-center gap-3 text-sm font-medium">
              <span className="text-gray-900">Total : {total}</span>
              <span className="text-purple-600">Unassigned : {unassignedTotal}</span>
            </div>
          </div>

          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Search Student</label>
              <input
                type="text"
                placeholder="Search by name or email..."
                value={filters.searchQuery}
                onChange={(e) => updateFilter({ searchQuery: e.target.value })}
                className={INPUT}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Start Date</label>
              <input type="date" value={filters.startDate} onChange={(e) => handleDateChange("startDate", e.target.value)} className={INPUT} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">End Date</label>
              <input
                type="date"
                value={filters.endDate}
                min={filters.startDate || undefined}
                disabled={!filters.startDate}
                onChange={(e) => handleDateChange("endDate", e.target.value)}
                className={`${INPUT} disabled:bg-gray-100`}
              />
              {!filters.startDate && <p className="mt-1 text-xs text-gray-500">Select start date first</p>}
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Month</label>
              <select value={filters.month} onChange={(e) => updateFilter({ month: e.target.value })} className={INPUT}>
                <option value="">All Months</option>
                {MONTHS.map((m, i) => (
                  <option key={m} value={String(i + 1)}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Year</label>
              <select value={filters.year} onChange={(e) => updateFilter({ year: e.target.value })} className={INPUT}>
                <option value="">All Years</option>
                {years.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Assignment</label>
              <select
                value={assignedFilter}
                onChange={(e) => {
                  setAssignedFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className={INPUT}
              >
                <option value="">All</option>
                <option value="false">Unassigned</option>
                <option value="true">Assigned</option>
              </select>
            </div>
          </div>

          {hasFilters && (
            <div className="mb-4 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setFilters(EMPTY_FILTERS)}
                className="rounded-lg bg-gray-500 px-4 py-2 text-sm text-white hover:bg-gray-600"
              >
                Clear All Filters
              </button>
              <span className="text-xs text-gray-500">Filters apply to the {students.length} rows on this page.</span>
            </div>
          )}

          <div className="mb-4 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium text-gray-700">Show:</label>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="rounded-md border border-gray-300 px-3 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {[10, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <span className="text-sm text-gray-600">entries per page</span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              {canAssign && (
                <div className="flex items-center gap-2">
                  <label htmlFor="select-count" className="text-sm font-medium text-gray-700">
                    Select
                  </label>
                  <input
                    id="select-count"
                    type="number"
                    min={0}
                    max={maxSelectable}
                    value={selectCount}
                    onChange={(e) => handleSelectCount(e.target.value)}
                    disabled={maxSelectable === 0}
                    placeholder="0"
                    className="w-20 rounded-md border border-gray-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                  />
                  <span className="text-sm text-gray-600">
                    of {maxSelectable} unassigned on this page
                  </span>
                </div>
              )}
              {canAssign && (
                <button
                  type="button"
                  onClick={openAssignSelected}
                  disabled={selectedIds.size === 0}
                  className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {`Assign selected (${selectedIds.size})`}
                </button>
              )}
              <div className="text-sm text-gray-600">
                Showing {total === 0 ? 0 : startIndex + 1} to {endIndex} of {total} entries
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border bg-white">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="sticky top-0 z-10 bg-gray-50">
                  <tr>
                    {canAssign && (
                      <th scope="col" className={TH}>
                        {assignableStudents.length > 0 && (
                          <input
                            type="checkbox"
                            aria-label="Select all unassigned on this page"
                            checked={allVisibleSelected}
                            onChange={toggleAllVisible}
                          />
                        )}
                      </th>
                    )}
                    <th scope="col" className={TH}>Sno</th>
                    <th scope="col" className={`${TH} cursor-pointer`} onClick={() => handleSort("name")}>
                      Student {sortArrow("name")}
                    </th>
                    <th scope="col" className={TH}>Assigned to</th>
                    <th scope="col" className={TH}>Mobile Number</th>
                    <th scope="col" className={`${TH} cursor-pointer`} onClick={() => handleSort("visitedOn")}>
                      Visited on {sortArrow("visitedOn")}
                    </th>
                    <th scope="col" className={`${TH} cursor-pointer`} onClick={() => handleSort("state")}>
                      State {sortArrow("state")}
                    </th>
                    <th scope="col" className={TH}>Status</th>
                    <th scope="col" className={TH}>Degree</th>
                    <th scope="col" className={TH}>Year of passing</th>
                    <th scope="col" className={TH}>Present Status</th>
                    <th scope="col" className={TH}>Consent to Contact</th>
                    <th scope="col" className={TH}>Questions</th>
                    <th scope="col" className={TH}>UTM Source</th>
                    <th scope="col" className={TH}>UTM Medium</th>
                    <th scope="col" className={TH}>UTM Term</th>
                    <th scope="col" className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                      UTM Campaign
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white">
                  {loading ? (
                    <tr>
                      <td colSpan={columnCount} className="px-4 py-8 text-center">
                        <div className="flex flex-col items-center gap-4">
                          <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-blue-500" />
                          <div className="text-lg font-semibold text-gray-700">Loading students</div>
                          <div className="text-sm text-gray-500">Please wait while we fetch your data...</div>
                        </div>
                      </td>
                    </tr>
                  ) : sortedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={columnCount} className="px-4 py-8 text-center">
                        <div className="text-lg font-semibold text-gray-700">
                          {error ? "Failed to load students" : hasFilters ? "No students found matching the current filters" : "No interested students found"}
                        </div>
                        {error ? <div className="text-sm text-gray-500">Check your connection or click Refresh to try again.</div> : null}
                      </td>
                    </tr>
                  ) : (
                    sortedStudents.map((s, index) => {
                      const badge = getCourseBadge(s.intrested_in);
                      const status = s.status || "New Leads";
                      const queries = s.queries || "";
                      const cell = "px-3 py-3 whitespace-nowrap border-r border-gray-200";
                      return (
                        <tr key={s.id} className="border-b border-gray-200 transition-colors hover:bg-gray-50">
                          {canAssign && (
                            <td className={cell}>
                              {!s.assigned_to_id && (
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${s.name}`}
                                  checked={selectedIds.has(s.id)}
                                  onChange={() => toggleSelected(s.id)}
                                />
                              )}
                            </td>
                          )}
                          <td className={cell}>
                            <div className="text-sm font-medium text-gray-900">{startIndex + index + 1}</div>
                          </td>
                          <td className={cell}>
                            <div className="text-sm font-medium text-gray-900">{s.name}</div>
                            <div className="truncate text-xs text-gray-500">{s.email}</div>
                          </td>
                          <td className={cell}>
                            <div className={`text-sm ${s.assigned_to_name ? "font-medium text-gray-900" : "text-gray-400"}`}>
                              {s.assigned_to_name || "Unassigned"}
                            </div>
                            {canAssign && !s.assigned_to_id && (
                              <button
                                type="button"
                                onClick={() => setAssignTargets([s])}
                                className="mt-1 text-xs font-medium text-blue-600 hover:underline"
                              >
                                Assign
                              </button>
                            )}
                          </td>
                          <td className={cell}>
                            <div className="mb-1 text-sm text-gray-900">{s.mobile}</div>
                            <span className={`inline-flex items-center rounded px-2 py-1 text-xs font-medium text-white ${badge.color}`}>
                              {badge.name}
                            </span>
                          </td>
                          <td className={cell}>
                            <div className="text-sm text-gray-900">{formatVisitDate(lastVisitOf(s))}</div>
                          </td>
                          <td className={cell}>
                            <div className="text-sm text-gray-900">{s.state}</div>
                          </td>
                          <td className={cell}>
                            <span className={`inline-flex items-center rounded px-2.5 py-0.5 text-xs font-medium ${STATUS_COLORS[status] || "bg-gray-300 text-black"}`}>
                              {status}
                            </span>
                          </td>
                          <td className={cell}>
                            <div className="truncate text-sm text-gray-900" title={s.qualification || ""}>
                              {s.qualification || "-"}
                            </div>
                          </td>
                          <td className={cell}>
                            <div className="text-sm text-gray-900">{s.year_of_passing}</div>
                          </td>
                          <td className={cell}>
                            <div className="text-sm text-gray-900">{s.present_status}</div>
                          </td>
                          <td className={cell}>
                            <div className={`text-sm font-medium ${s.consent_to_contact ? "text-green-600" : "text-red-600"}`}>
                              {s.consent_to_contact ? "Yes" : "No"}
                            </div>
                          </td>
                          <td className={cell}>
                            <div className="truncate text-sm text-gray-900" title={queries}>
                              {queries.length > 40 ? `${queries.substring(0, 40)}...` : queries || "-"}
                            </div>
                          </td>
                          <td className={cell}>
                            <div className="text-sm text-gray-900">{s.utm_src}</div>
                          </td>
                          <td className={cell}>
                            <div className="text-sm text-gray-900">{s.utmMedium}</div>
                          </td>
                          <td className={cell}>
                            <div className="text-sm text-gray-900">{s.utmTerm}</div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <div className="text-sm text-gray-900">{s.utm_campaign}</div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {totalPages > 1 && (
            <div className="mt-6 flex flex-col items-center justify-between gap-4 sm:flex-row">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FaChevronLeft className="h-3 w-3" />
                  Previous
                </button>
                <div className="flex items-center gap-1">
                  {pageNumbers.map((p, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={p === "..."}
                      onClick={() => typeof p === "number" && setCurrentPage(p)}
                      className={`rounded-lg px-3 py-2 text-sm font-medium ${
                        p === currentPage
                          ? "bg-blue-500 text-white"
                          : p === "..."
                          ? "cursor-default text-gray-400"
                          : "border border-gray-300 bg-white text-gray-500 hover:bg-gray-50"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                  <FaChevronRight className="h-3 w-3" />
                </button>
              </div>
              <div className="text-sm text-gray-600">
                Page {currentPage} of {totalPages}
              </div>
            </div>
          )}
        </div>
      </div>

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
