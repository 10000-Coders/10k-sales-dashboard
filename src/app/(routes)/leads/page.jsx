"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSelector } from "react-redux";
import axios from "@/axios";
import { useSalesPersons } from "@/hooks/useSalesData";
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
import { LeadFormDialog } from "@/components/LeadFormDialog";
import SearchableFilterDropdown from "@/components/SearchableFilterDropdown";
import { Loader2, UserPlus, Pencil, Phone, Search, ChevronDown, ChevronLeft, ChevronRight, Upload, ArrowRightLeft, BarChart3 } from "lucide-react";
import {
  LEAD_STATUS_FILTER_OPTIONS,
  LEAD_STATUS_STYLES,
  getCallOutcomeLabel,
} from "@/constants/leadStatus";
import { getInquirySourceLabel, LEAD_SOURCE_FILTER_OPTIONS, STAFF_REFERRAL_SOURCES } from "@/constants/leadInquirySource";
import {
  LEAD_COURSE_FILTER_OPTIONS,
  LEAD_IS_RELATED_FILTER_OPTIONS,
  LEAD_IS_AGENT_FILTER_OPTIONS,
  LEAD_IS_INTERESTED_FILTER_OPTIONS,
  getLeadCourseLabel,
  getLeadRelatedLabel,
  LEAD_RELATED_BADGE_STYLES,
  normalizeLeadRelatedValue,
} from "@/constants/leadCourse";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FollowUpTimer } from "@/components/FollowUpTimer";
import { useFollowUp } from "@/context/FollowUpProvider";
import { saveLeadsFiltersQuery } from "@/lib/leadsFiltersUrl";
import { uniqueStatusHistory } from "@/lib/leadStatusHistory";
import { fetchCollegeNames } from "@/lib/collegeApi";
import * as XLSX from "xlsx";
import useToast from "@/hooks/useToast";

/** Only Manager sees all leads; Admin and Counselor see only their own. */
import { getMentors } from "@/utils/referrialApis";
import withPrivateAuth from "@/components/withPrivateAuth";

function parseCsvParam(value) {
  if (!value) return [];
  return String(value)
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function parsePageParam(value) {
  const n = Number.parseInt(String(value || "1"), 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Only Manager sees all leads; Admin, Counselor and Super Admin see only their own. */
function isManager(role) {
  return role === "manager";
}

/** Module-level dedup: prevent double leads fetch when React Strict Mode remounts */
let leadsCache = { key: null, data: null, pagination: null, at: 0 };
let leadsFetchPromise = null;
let leadsFetchCacheKey = null;
const LEADS_CACHE_MS = 5000;
const LEADS_PAGE_SIZE = 40;
/** Same delay for text/number filters (search, graduation year) before refetching leads. */
const LEADS_FILTER_DEBOUNCE_MS = 3000;
/** Shorter delay only for the college autocomplete API while typing in the dropdown. */
const COLLEGE_OPTIONS_DEBOUNCE_MS = 300;

const STATUS_OPTIONS = LEAD_STATUS_FILTER_OPTIONS;
const HISTORY_STATUS_OPTIONS = LEAD_STATUS_FILTER_OPTIONS.map((o) =>
  o.value ? { value: o.value, label: `Ever: ${o.label}` } : { value: "", label: "All status history" }
);
const SOURCE_OPTIONS = LEAD_SOURCE_FILTER_OPTIONS.filter((o) => o.value);
const COURSE_OPTIONS = LEAD_COURSE_FILTER_OPTIONS.filter((o) => o.value);
const IS_RELATED_OPTIONS = LEAD_IS_RELATED_FILTER_OPTIONS;
const IS_AGENT_OPTIONS = LEAD_IS_AGENT_FILTER_OPTIONS;
const IS_INTERESTED_OPTIONS = LEAD_IS_INTERESTED_FILTER_OPTIONS;
const IS_TRANSFERRED_OPTIONS = [
  { value: "", label: "All transfers" },
  { value: "true", label: "Transferred" },
  { value: "false", label: "Not transferred" },
];

function formatDate(d) {
  const dt = d ? new Date(d) : new Date();
  const safeDate = isNaN(dt.getTime()) ? new Date() : dt;
  return safeDate.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function formatDateTime(d) {
  if (!d) return "—";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return "—";
  return dt.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const FILTER_SELECT_CLASS =
  "h-9 rounded-md border border-input bg-background px-3 py-1 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function CounselorFilterDropdown({
  label,
  allLabel,
  value,
  onChange,
  persons,
  open,
  onOpenChange,
  dropdownRef,
  search,
  onSearchChange,
  minWidth = "min-w-[180px]",
}) {
  const selectedPerson = persons.find((p) => String(p.id) === value);
  const filteredPersons = search.trim()
    ? persons.filter((p) =>
        (p.name || "").toLowerCase().includes(search.toLowerCase())
      )
    : persons;

  return (
    <div className={cn("relative", minWidth)} ref={dropdownRef}>
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2",
          FILTER_SELECT_CLASS
        )}
        aria-label={label}
        aria-expanded={open}
      >
        <span className="truncate text-left">
          {selectedPerson ? selectedPerson.name : allLabel}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground", open && "rotate-180")} />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-full min-w-[220px] rounded-md border border-input bg-white shadow-md dark:bg-slate-900">
          <div className="p-2 border-b border-input">
            <Input
              type="search"
              placeholder="Search counselor..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="h-8 text-sm"
              autoFocus
            />
          </div>
          <ul className="max-h-[240px] overflow-auto py-1">
            <li>
              <button
                type="button"
                className={cn(
                  "w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800",
                  !value && "bg-slate-100 dark:bg-slate-800 font-medium"
                )}
                onClick={() => {
                  onChange("");
                  onOpenChange(false);
                  onSearchChange("");
                }}
              >
                {allLabel}
              </button>
            </li>
            {filteredPersons.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={cn(
                    "w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800",
                    value === String(p.id) && "bg-slate-100 dark:bg-slate-800 font-medium"
                  )}
                  onClick={() => {
                    onChange(String(p.id));
                    onOpenChange(false);
                    onSearchChange("");
                  }}
                >
                  {p.name}
                </button>
              </li>
            ))}
            {filteredPersons.length === 0 && (
              <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                No match
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function LeadMultiSelectFilter({
  id,
  label,
  options,
  selected,
  onChange,
  open,
  onOpenChange,
  dropdownRef,
  allLabel,
  minWidth = "min-w-[150px]",
}) {
  const displayLabel = useMemo(() => {
    if (!selected.length) return allLabel;
    if (selected.length === 1) {
      return options.find((o) => o.value === selected[0])?.label ?? selected[0];
    }
    return `${selected.length} selected`;
  }, [selected, options, allLabel]);

  const toggle = (value) => {
    onChange(
      selected.includes(value)
        ? selected.filter((v) => v !== value)
        : [...selected, value]
    );
  };

  return (
    <div className={cn("relative", minWidth)} ref={dropdownRef}>
      <button
        type="button"
        id={id}
        onClick={() => onOpenChange(!open)}
        className={cn("flex h-9 w-full items-center justify-between gap-2", FILTER_SELECT_CLASS)}
        aria-label={label}
        aria-expanded={open}
      >
        <span className="truncate text-left">{displayLabel}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground", open && "rotate-180")} />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-full min-w-[220px] rounded-md border border-input bg-white shadow-md dark:bg-slate-900">
          <ul className="max-h-[240px] overflow-auto py-1">
            <li>
              <button
                type="button"
                className={cn(
                  "w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800",
                  selected.length === 0 && "bg-slate-100 dark:bg-slate-800 font-medium"
                )}
                onClick={() => onChange([])}
              >
                {allLabel}
              </button>
            </li>
            {options.map((o) => (
              <li key={o.value}>
                <button
                  type="button"
                  className={cn(
                    "w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800",
                    selected.includes(o.value) && "bg-slate-100 dark:bg-slate-800 font-medium"
                  )}
                  onClick={() => toggle(o.value)}
                >
                  {o.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function LeadsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const user = useSelector((state) => state.userAuth?.user);
  const isManagerRole = isManager(user?.role);
  const { persons: managerPersons, refetch: refetchPersons } = useSalesPersons({
    enabled: isManagerRole,
  });
  const { setUpcomingFollowUpsFromLeads } = useFollowUp();
  const { showSuccessToast, showErrorToast, showWarningToast } = useToast();
  const [dropdownPersons, setDropdownPersons] = useState([]);
  const [leads, setLeads] = useState([]);
  const unreadToastShownForUserRef = useRef(null);
  // Managers use full persons list; counselors use slim dropdown for "Transfer from"
  const persons = isManagerRole ? managerPersons : dropdownPersons;
  const [loading, setLoading] = useState(true);
  const [downloadLoading, setDownloadLoading] = useState(false);
  const [error, setError] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [filterStatus, setFilterStatus] = useState(() => searchParams.get("status") || "");
  const [filterHistoryStatus, setFilterHistoryStatus] = useState(
    () => searchParams.get("history_status") || ""
  );
  const [filterSources, setFilterSources] = useState(() => parseCsvParam(searchParams.get("source")));
  const [filterCourses, setFilterCourses] = useState(() => parseCsvParam(searchParams.get("course")));
  const [filterReferrer, setFilterReferrer] = useState(() => searchParams.get("referred_by") || "");
  const [referrerOptions, setReferrerOptions] = useState([]);
  // The referrer filter appears when every selected source is a staff referral source.
  const referralSource =
    filterSources.length && filterSources.every((source) => STAFF_REFERRAL_SOURCES.includes(source))
      ? filterSources.join(",")
      : "";
  const showReferrerFilter = Boolean(referralSource);
  const activeReferrer = showReferrerFilter ? filterReferrer : "";

  useEffect(() => {
    if (!referralSource) return;
    let cancelled = false;
    setReferrerOptions([]);
    (async () => {
      try {
        const mentors = await getMentors({ source: referralSource, referred_only: true });
        // The filter matches on the saved name, so list each name once with its role(s).
        const rolesByName = new Map();
        for (const m of mentors) {
          rolesByName.set(m.name, [...(rolesByName.get(m.name) || []), m.role]);
        }
        const options = [...rolesByName].map(([name, roles]) => ({
          id: name,
          name: `${name} (${roles.join(", ")})`,
        }));
        if (!cancelled) setReferrerOptions(options);
      } catch {
        if (!cancelled) setReferrerOptions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [referralSource]);
  const [filterIsRelated, setFilterIsRelated] = useState(() => searchParams.get("is_related") || "");
  const [filterIsAgent, setFilterIsAgent] = useState(() => searchParams.get("is_agent") || "");
  const [filterIsInterested, setFilterIsInterested] = useState(
    () => searchParams.get("is_interested") || "",
  );
  const [filterPerson, setFilterPerson] = useState(() => searchParams.get("person") || "");
  const [filterIsTransferred, setFilterIsTransferred] = useState(
    () => searchParams.get("is_transferred") || "",
  );
  const [filterTransferredFrom, setFilterTransferredFrom] = useState(
    () => searchParams.get("transferred_from") || "",
  );
  const [filterTransferredTo, setFilterTransferredTo] = useState(
    () => searchParams.get("transferred_to") || "",
  );
  const [filterTransferBatch, setFilterTransferBatch] = useState(
    () => searchParams.get("transfer_batch") || "",
  );
  const [filterDateFrom, setFilterDateFrom] = useState(() => searchParams.get("date_from") || "");
  const [filterDateTo, setFilterDateTo] = useState(() => searchParams.get("date_to") || "");
  const [filterCollegeName, setFilterCollegeName] = useState(
    () => searchParams.get("college_name") || ""
  );
  const [graduationYearQuery, setGraduationYearQuery] = useState(
    () => searchParams.get("graduation_year") || ""
  );
  const [filterGraduationYear, setFilterGraduationYear] = useState(
    () => searchParams.get("graduation_year") || ""
  );
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") || "");
  const [searchDebounce, setSearchDebounce] = useState(() => searchParams.get("q") || "");
  const [counselorDropdownOpen, setCounselorDropdownOpen] = useState(false);
  const [transferredFromDropdownOpen, setTransferredFromDropdownOpen] = useState(false);
  const [transferredToDropdownOpen, setTransferredToDropdownOpen] = useState(false);
  const [sourceDropdownOpen, setSourceDropdownOpen] = useState(false);
  const [courseDropdownOpen, setCourseDropdownOpen] = useState(false);
  const [counselorSearch, setCounselorSearch] = useState("");
  const [transferredFromSearch, setTransferredFromSearch] = useState("");
  const [transferredToSearch, setTransferredToSearch] = useState("");
  const [collegeQuery, setCollegeQuery] = useState(() => searchParams.get("college_name") || "");
  const [collegeOptions, setCollegeOptions] = useState([]);
  const [collegeOpen, setCollegeOpen] = useState(false);
  const [collegeLoading, setCollegeLoading] = useState(false);
  const [collegeFetchError, setCollegeFetchError] = useState("");
  const [page, setPage] = useState(() => parsePageParam(searchParams.get("page")));
  const [pagination, setPagination] = useState({
    count: 0,
    page: 1,
    page_size: LEADS_PAGE_SIZE,
    total_pages: 0,
  });
  const counselorDropdownRef = useRef(null);
  const transferredFromDropdownRef = useRef(null);
  const transferredToDropdownRef = useRef(null);
  const sourceDropdownRef = useRef(null);
  const courseDropdownRef = useRef(null);
  const collegeFilterRef = useRef(null);
  const skipPageResetRef = useRef(true);
  const skipUrlSyncRef = useRef(true);
  /** Tracks last query applied from URL so notification clicks refresh filters while on /leads. */
  const lastAppliedSearchParamsRef = useRef(searchParams.toString());

  const getSalesPersonName = useCallback(
    (lead) => {
      if (lead.sales_person_name) return lead.sales_person_name;
      const person = persons.find((p) => String(p.id) === String(lead.sales_person));
      return person?.name ?? "—";
    },
    [persons]
  );

  useEffect(() => {
    if (isManagerRole || !user?.id) {
      setDropdownPersons([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await axios.get("/persons/dropdown/");
        if (!cancelled) {
          setDropdownPersons(Array.isArray(data) ? data : []);
        }
      } catch {
        if (!cancelled) setDropdownPersons([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isManagerRole, user?.id]);

  // Counselor: toast once per leads-page visit if unread notifications exist
  useEffect(() => {
    if (isManagerRole || !user?.id) return;
    if (unreadToastShownForUserRef.current === user.id) return;
    unreadToastShownForUserRef.current = user.id;

    let cancelled = false;
    (async () => {
      try {
        const { data } = await axios.get("/notifications/unread-count/");
        const count = Number(data?.unread_count) || 0;
        if (cancelled || count <= 0) return;
        showWarningToast(
          count === 1
            ? "You have 1 unread notification. Open the bell to review."
            : `You have ${count} unread notifications. Open the bell to review.`,
          "top-right",
          "light"
        );
      } catch {
        /* ignore — leads page still works */
      }
    })();

    return () => {
      cancelled = true;
    };
    // showWarningToast is stable enough for this one-shot visit toast
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isManagerRole, user?.id]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (counselorDropdownRef.current && !counselorDropdownRef.current.contains(e.target)) {
        setCounselorDropdownOpen(false);
      }
      if (
        transferredFromDropdownRef.current &&
        !transferredFromDropdownRef.current.contains(e.target)
      ) {
        setTransferredFromDropdownOpen(false);
      }
      if (
        transferredToDropdownRef.current &&
        !transferredToDropdownRef.current.contains(e.target)
      ) {
        setTransferredToDropdownOpen(false);
      }
      if (sourceDropdownRef.current && !sourceDropdownRef.current.contains(e.target)) {
        setSourceDropdownOpen(false);
      }
      if (courseDropdownRef.current && !courseDropdownRef.current.contains(e.target)) {
        setCourseDropdownOpen(false);
      }
      if (collegeFilterRef.current && !collegeFilterRef.current.contains(e.target)) {
        setCollegeOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!collegeOpen) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setCollegeLoading(true);
      setCollegeFetchError("");
      try {
        const { colleges } = await fetchCollegeNames({
          search: collegeQuery.trim(),
          page: 1,
          pageSize: 50,
        });
        if (!cancelled) setCollegeOptions(colleges);
      } catch {
        if (!cancelled) {
          setCollegeOptions([]);
          setCollegeFetchError("Could not load colleges.");
        }
      } finally {
        if (!cancelled) setCollegeLoading(false);
      }
    }, COLLEGE_OPTIONS_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [collegeOpen, collegeQuery]);

  const fetchLeads = useCallback(async (forceRefresh = false, pageOverride) => {
    const effectivePage = pageOverride ?? page;
    const cacheKey = `${filterStatus}|${filterHistoryStatus}|${filterSources.join(",")}|${filterCourses.join(",")}|${filterIsRelated}|${filterIsAgent}|${filterIsInterested}|${filterPerson}|${filterIsTransferred}|${filterTransferredFrom}|${filterTransferredTo}|${filterCollegeName}|${filterGraduationYear}|${filterDateFrom}|${filterDateTo}|${searchDebounce}|${activeReferrer}|${effectivePage}|${user?.id}`;

    if (forceRefresh) {
      leadsCache = { key: null, data: null, pagination: null, at: 0 };
      leadsFetchPromise = null;
      leadsFetchCacheKey = null;
    }

    if (!forceRefresh && leadsCache.key === cacheKey && Date.now() - leadsCache.at < LEADS_CACHE_MS) {
      setLeads(leadsCache.data);
      setPagination(leadsCache.pagination);
      const myLeadsForNotification = leadsCache.data.filter((l) => String(l.sales_person) === String(user?.id));
      setUpcomingFollowUpsFromLeads(myLeadsForNotification);
      setLoading(false);
      return;
    }

    if (!forceRefresh && leadsFetchPromise && leadsFetchCacheKey === cacheKey) {
      setLoading(true);
      try {
        await leadsFetchPromise;
        if (leadsCache.key === cacheKey) {
          setLeads(leadsCache.data);
          setPagination(leadsCache.pagination);
          const myLeadsForNotification = leadsCache.data.filter((l) => String(l.sales_person) === String(user?.id));
          setUpcomingFollowUpsFromLeads(myLeadsForNotification);
        }
      } catch {
        /* first fetch will handle error state */
      } finally {
        setLoading(false);
      }
      return;
    }

    leadsFetchCacheKey = cacheKey;
    leadsFetchPromise = (async () => {
      try {
        setLoading(true);
        setError(null);
        const params = new URLSearchParams();
        params.set("page", String(effectivePage));
        params.set("page_size", String(LEADS_PAGE_SIZE));
        if (filterStatus) params.set("status", filterStatus);
        if (isManagerRole && filterHistoryStatus) params.set("history_status", filterHistoryStatus);
        if (filterSources.length) params.set("source", filterSources.join(","));
        if (filterCourses.length) params.set("course", filterCourses.join(","));
        if (activeReferrer) params.set("referred_by_name", activeReferrer);
        if (filterIsRelated) params.set("is_related", filterIsRelated);
        if (isManagerRole && filterIsAgent) params.set("is_agent", filterIsAgent);
        if (isManagerRole && filterIsInterested) params.set("is_interested", filterIsInterested);
        if (filterIsTransferred) params.set("is_transferred", filterIsTransferred);
        if (filterTransferredFrom) params.set("transferred_from", filterTransferredFrom);
        if (filterTransferredTo) params.set("transferred_to", filterTransferredTo);
        if (filterTransferBatch) params.set("transfer_batch", filterTransferBatch);
        if (filterCollegeName.trim()) params.set("college_name", filterCollegeName.trim());
        if (filterGraduationYear.trim()) params.set("graduation_year", filterGraduationYear.trim());
        if (filterDateFrom) params.set("created_after", filterDateFrom);
        if (filterDateTo) params.set("created_before", filterDateTo);
        if (searchDebounce.trim()) params.set("search", searchDebounce.trim());
        if (isManagerRole && filterPerson) {
          params.set("sales_person", filterPerson);
        }
        const { data } = await axios.get(`/leads/?${params.toString()}`);
        const list = data?.results ?? (Array.isArray(data) ? data : []);
        const meta = {
          count: data?.count ?? list.length,
          page: data?.page ?? effectivePage,
          page_size: data?.page_size ?? LEADS_PAGE_SIZE,
          total_pages: data?.total_pages ?? (list.length ? 1 : 0),
        };
        leadsCache = { key: cacheKey, data: list, pagination: meta, at: Date.now() };
        setLeads(list);
        setPagination(meta);
        const myLeadsForNotification = list.filter((l) => String(l.sales_person) === String(user?.id));
        setUpcomingFollowUpsFromLeads(myLeadsForNotification);
      } catch (err) {
        setError(err.response?.data?.detail || "Failed to load leads.");
        setLeads([]);
        setPagination({ count: 0, page: 1, page_size: LEADS_PAGE_SIZE, total_pages: 0 });
      } finally {
        setLoading(false);
        leadsFetchPromise = null;
        leadsFetchCacheKey = null;
      }
    })();
    await leadsFetchPromise;
  }, [filterStatus, filterHistoryStatus, filterSources, filterCourses, filterIsRelated, filterIsAgent, filterIsInterested, filterPerson, filterIsTransferred, filterTransferredFrom, filterTransferredTo, filterTransferBatch, filterCollegeName, filterGraduationYear, filterDateFrom, filterDateTo, searchDebounce, activeReferrer, page, isManagerRole, user?.id, setUpcomingFollowUpsFromLeads]);

  const clearFilters = useCallback(() => {
    setFilterStatus("");
    setFilterHistoryStatus("");
    setFilterSources([]);
    setFilterCourses([]);
    setFilterReferrer("");
    setFilterIsRelated("");
    setFilterIsAgent("");
    setFilterIsInterested("");
    setFilterPerson("");
    setFilterIsTransferred("");
    setFilterTransferredFrom("");
    setFilterTransferredTo("");
    setFilterCollegeName("");
    setGraduationYearQuery("");
    setFilterGraduationYear("");
    setCollegeQuery("");
    setCollegeOpen(false);
    setFilterDateFrom("");
    setFilterDateTo("");
    setSearchQuery("");
    setSearchDebounce("");
    setCounselorSearch("");
    setTransferredFromSearch("");
    setTransferredToSearch("");
    setCounselorDropdownOpen(false);
    setTransferredFromDropdownOpen(false);
    setTransferredToDropdownOpen(false);
    setSourceDropdownOpen(false);
    setCourseDropdownOpen(false);
    setPage(1);
    setError(null);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setSearchDebounce(searchQuery), LEADS_FILTER_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    const t = setTimeout(
      () => setFilterGraduationYear(graduationYearQuery.trim()),
      LEADS_FILTER_DEBOUNCE_MS
    );
    return () => clearTimeout(t);
  }, [graduationYearQuery]);

  // When already on /leads, notification click only changes query string — sync URL → filter UI/state.
  useEffect(() => {
    const key = searchParams.toString();
    if (key === lastAppliedSearchParamsRef.current) return;
    lastAppliedSearchParamsRef.current = key;

    skipUrlSyncRef.current = true;
    skipPageResetRef.current = true;

    setFilterStatus(searchParams.get("status") || "");
    setFilterHistoryStatus(searchParams.get("history_status") || "");
    setFilterSources(parseCsvParam(searchParams.get("source")));
    setFilterCourses(parseCsvParam(searchParams.get("course")));
    setFilterReferrer(searchParams.get("referred_by") || "");
    setFilterIsRelated(searchParams.get("is_related") || "");
    setFilterIsAgent(searchParams.get("is_agent") || "");
    setFilterIsInterested(searchParams.get("is_interested") || "");
    setFilterPerson(searchParams.get("person") || "");
    setFilterIsTransferred(searchParams.get("is_transferred") || "");
    setFilterTransferredFrom(searchParams.get("transferred_from") || "");
    setFilterTransferredTo(searchParams.get("transferred_to") || "");
    setFilterTransferBatch(searchParams.get("transfer_batch") || "");
    const collegeFromUrl = searchParams.get("college_name") || "";
    setFilterCollegeName(collegeFromUrl);
    setCollegeQuery(collegeFromUrl);
    const gradFromUrl = searchParams.get("graduation_year") || "";
    setGraduationYearQuery(gradFromUrl);
    setFilterGraduationYear(gradFromUrl);
    setFilterDateFrom(searchParams.get("date_from") || "");
    setFilterDateTo(searchParams.get("date_to") || "");
    const q = searchParams.get("q") || "";
    setSearchQuery(q);
    setSearchDebounce(q);
    setPage(parsePageParam(searchParams.get("page")));
  }, [searchParams]);

  useEffect(() => {
    if (skipPageResetRef.current) {
      skipPageResetRef.current = false;
      return;
    }
    setPage(1);
  }, [filterStatus, filterHistoryStatus, filterSources, filterCourses, filterIsRelated, filterIsAgent, filterIsInterested, filterPerson, filterIsTransferred, filterTransferredFrom, filterTransferredTo, filterTransferBatch, filterCollegeName, filterGraduationYear, filterDateFrom, filterDateTo, searchDebounce, activeReferrer]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (filterStatus) params.set("status", filterStatus);
    if (isManagerRole && filterHistoryStatus) params.set("history_status", filterHistoryStatus);
    if (filterSources.length) params.set("source", filterSources.join(","));
    if (filterCourses.length) params.set("course", filterCourses.join(","));
    if (activeReferrer) params.set("referred_by", activeReferrer);
    if (filterIsRelated) params.set("is_related", filterIsRelated);
    if (isManagerRole && filterIsAgent) params.set("is_agent", filterIsAgent);
    if (isManagerRole && filterIsInterested) params.set("is_interested", filterIsInterested);
    if (isManagerRole && filterPerson) params.set("person", filterPerson);
    if (filterIsTransferred) params.set("is_transferred", filterIsTransferred);
    if (filterTransferredFrom) params.set("transferred_from", filterTransferredFrom);
    if (filterTransferredTo) params.set("transferred_to", filterTransferredTo);
    if (filterTransferBatch) params.set("transfer_batch", filterTransferBatch);
    if (filterCollegeName.trim()) params.set("college_name", filterCollegeName.trim());
    if (filterGraduationYear.trim()) params.set("graduation_year", filterGraduationYear.trim());
    if (filterDateFrom) params.set("date_from", filterDateFrom);
    if (filterDateTo) params.set("date_to", filterDateTo);
    if (searchDebounce.trim()) params.set("q", searchDebounce.trim());
    if (page > 1) params.set("page", String(page));
    const qs = params.toString();

    if (skipUrlSyncRef.current) {
      skipUrlSyncRef.current = false;
      lastAppliedSearchParamsRef.current = searchParams.toString();
      // Keep sidebar restore working when landing via Back (URL already has filters).
      if (qs) saveLeadsFiltersQuery(qs);
      return;
    }
    lastAppliedSearchParamsRef.current = qs;
    saveLeadsFiltersQuery(qs);
    router.replace(qs ? `/leads?${qs}` : "/leads", { scroll: false });
  }, [
    filterStatus,
    filterHistoryStatus,
    filterSources,
    filterCourses,
    activeReferrer,
    filterIsRelated,
    filterIsAgent,
    filterIsInterested,
    filterPerson,
    filterIsTransferred,
    filterTransferredFrom,
    filterTransferredTo,
    filterCollegeName,
    filterGraduationYear,
    filterDateFrom,
    filterDateTo,
    searchDebounce,
    page,
    isManagerRole,
    router,
  ]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  const totalPages = Math.max(1, pagination.total_pages || 1);
  const totalCount = pagination.count ?? 0;
  const currentPage = pagination.page ?? page;
  const rangeFrom = totalCount === 0 ? 0 : (currentPage - 1) * LEADS_PAGE_SIZE + 1;
  const rangeTo = Math.min(currentPage * LEADS_PAGE_SIZE, totalCount);

  const openAdd = () => {
    setEditingLead(null);
    setDialogOpen(true);
  };

  const openEdit = (lead) => {
    setEditingLead(lead);
    setDialogOpen(true);
  };

  const goToDetail = (lead) => {
    router.push(`/leads/${lead.id}`);
  };
  const headerRow = [
    "Name",
    "Phone",
    "Email",
    "Source",
    "Course",
    "College",
    "Graduation Year",
    "Status",
    "Status History",
    "Sales Person",
    "Activity Count",
  ];
  const isExcelDateRangeValid = useMemo(() => {
    if (!filterDateFrom || !filterDateTo) return false;
    const start = new Date(`${filterDateFrom}T00:00:00`);
    const end = new Date(`${filterDateTo}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
    if (start > end) return false;
    const dayMs = 24 * 60 * 60 * 1000;
    const inclusiveDays = Math.floor((end - start) / dayMs) + 1;
    return inclusiveDays <= 31;
  }, [filterDateFrom, filterDateTo]);

  const canDownloadExcel = isExcelDateRangeValid;
  const excelDownloadDisabledReason = !filterDateFrom || !filterDateTo
    ? "Select Created from and Created to dates to enable Excel download"
    : !isExcelDateRangeValid
      ? "Date range cannot exceed one month (max 31 days)"
      : "";

  const handleExcelsheetDownload = async () => {
    if (downloadLoading || !canDownloadExcel) return;
    setDownloadLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterStatus) params.set("status", filterStatus);
      if (isManagerRole && filterHistoryStatus) params.set("history_status", filterHistoryStatus);
      if (filterSources.length) params.set("source", filterSources.join(","));
      if (filterCourses.length) params.set("course", filterCourses.join(","));
      if (activeReferrer) params.set("referred_by_name", activeReferrer);
      if (filterIsRelated) params.set("is_related", filterIsRelated);
      if (isManagerRole && filterIsAgent) params.set("is_agent", filterIsAgent);
      if (isManagerRole && filterIsInterested) params.set("is_interested", filterIsInterested);
      if (filterIsTransferred) params.set("is_transferred", filterIsTransferred);
      if (filterTransferredFrom) params.set("transferred_from", filterTransferredFrom);
      if (filterTransferredTo) params.set("transferred_to", filterTransferredTo);
      if (filterTransferBatch) params.set("transfer_batch", filterTransferBatch);
      if (filterCollegeName.trim()) params.set("college_name", filterCollegeName.trim());
      if (filterGraduationYear.trim()) params.set("graduation_year", filterGraduationYear.trim());
      params.set("created_after", filterDateFrom);
      params.set("created_before", filterDateTo);
      if (searchDebounce.trim()) params.set("search", searchDebounce.trim());
      if (isManagerRole && filterPerson) {
        params.set("sales_person", filterPerson);
      }

      const { data } = await axios.get(`/leads/excel-sheet-download/?${params.toString()}`);
      const rows = Array.isArray(data) ? data : data?.results ?? [];
      const sheetRows = rows.map((lead) => ({
        Name: lead.name || "",
        Phone: lead.mobile || "",
        Email: lead.email || "",
        Source: getInquirySourceLabel(lead.source) || lead.source || "",
        Course: getLeadCourseLabel(lead.course) || lead.course || "",
        College: lead.college_name || "",
        "Graduation Year": lead.graduation_year ?? "",
        Status: lead.status || "",
        "Status History": uniqueStatusHistory(lead.status_history).join(" → "),
        "Sales Person": lead.sales_person_name || "",
        "Activity Count": lead.activities_count ?? 0,
      }));
      const excelSheetData = XLSX.utils.json_to_sheet(sheetRows, { header: headerRow });
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, excelSheetData, "Leads");
      XLSX.writeFile(workbook, "leads.xlsx");
      showSuccessToast("Excel sheet downloaded successfully", "top-right", "light");
    } catch (error) {
      showErrorToast(error.response?.data?.detail || "Failed to download excel sheet", "top-right", "light");
    } finally {
      setDownloadLoading(false);
    }
  };

  return (
    <div className="flex w-full max-w-full flex-1 flex-col">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/bulk-upload"
                className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-muted/50"
              >
                <Upload className="h-4 w-4 text-muted-foreground" />
                Bulk upload
              </Link>
              {isManagerRole && (
                <Link
                  href="/leaddemo/reassign"
                  className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-muted/50"
                >
                  <ArrowRightLeft className="h-4 w-4 text-muted-foreground" />
                  Transfer leads
                </Link>
              )}
              <Link
                href="/leaddemo/analytics"
                className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-muted/50"
              >
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
                Source analytics
              </Link>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleExcelsheetDownload}
                disabled={downloadLoading || !canDownloadExcel}
                title={
                  canDownloadExcel
                    ? "Download leads for the selected date range (max 1 month)"
                    : excelDownloadDisabledReason
                }
                className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-muted/50 disabled:opacity-50"
              >
                {downloadLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                excel sheet download
              </button>
              <Button onClick={openAdd}>
                <UserPlus className="h-4 w-4" />
                Add lead
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, mobile, or email..."
                className="h-9 pl-9"
              />
            </div>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className={cn(FILTER_SELECT_CLASS, "min-w-[130px]")}
              aria-label="Filter by status"
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value || "all-status"} value={o.value}>{o.label}</option>
              ))}
            </select>
            {isManagerRole && (
              <select
                value={filterHistoryStatus}
                onChange={(e) => setFilterHistoryStatus(e.target.value)}
                className={cn(FILTER_SELECT_CLASS, "min-w-[170px]")}
                aria-label="Filter by status history"
              >
                {HISTORY_STATUS_OPTIONS.map((o) => (
                  <option key={o.value || "all-history"} value={o.value}>{o.label}</option>
                ))}
              </select>
            )}
            <LeadMultiSelectFilter
              id="filter-source"
              label="Filter by inquiry source"
              options={SOURCE_OPTIONS}
              selected={filterSources}
              onChange={(sources) => {
                setFilterSources(sources);
                setFilterReferrer("");
              }}
              open={sourceDropdownOpen}
              onOpenChange={(open) => {
                setSourceDropdownOpen(open);
                if (open) {
                  setCourseDropdownOpen(false);
                  setCounselorDropdownOpen(false);
                  setTransferredFromDropdownOpen(false);
                  setTransferredToDropdownOpen(false);
                }
              }}
              dropdownRef={sourceDropdownRef}
              allLabel="All sources"
              minWidth="min-w-[160px]"
            />
            {showReferrerFilter && (
              <SearchableFilterDropdown
                label="Filter by referrer"
                searchPlaceholder="Search name or role..."
                allLabel="All referrers"
                value={filterReferrer}
                options={referrerOptions}
                onChange={setFilterReferrer}
                className="w-[220px]"
              />
            )}
            <LeadMultiSelectFilter
              id="filter-course"
              label="Filter by course"
              options={COURSE_OPTIONS}
              selected={filterCourses}
              onChange={setFilterCourses}
              open={courseDropdownOpen}
              onOpenChange={(open) => {
                setCourseDropdownOpen(open);
                if (open) {
                  setSourceDropdownOpen(false);
                  setCounselorDropdownOpen(false);
                  setTransferredFromDropdownOpen(false);
                  setTransferredToDropdownOpen(false);
                }
              }}
              dropdownRef={courseDropdownRef}
              allLabel="All courses"
              minWidth="min-w-[150px]"
            />
            <select
              value={filterIsRelated}
              onChange={(e) => setFilterIsRelated(e.target.value)}
              className={cn(FILTER_SELECT_CLASS, "min-w-[140px]")}
              aria-label="Filter by related status"
            >
              {IS_RELATED_OPTIONS.map((o) => (
                <option key={o.value || "all-related"} value={o.value}>{o.label}</option>
              ))}
            </select>
            {isManagerRole && (
              <select
                value={filterIsAgent}
                onChange={(e) => setFilterIsAgent(e.target.value)}
                className={cn(FILTER_SELECT_CLASS, "min-w-[130px]")}
                aria-label="Filter by agent"
              >
                {IS_AGENT_OPTIONS.map((o) => (
                  <option key={o.value || "all-agent"} value={o.value}>{o.label}</option>
                ))}
              </select>
            )}
            {isManagerRole && (
              <select
                value={filterIsInterested}
                onChange={(e) => setFilterIsInterested(e.target.value)}
                className={cn(FILTER_SELECT_CLASS, "min-w-[150px]")}
                aria-label="Filter by interested"
              >
                {IS_INTERESTED_OPTIONS.map((o) => (
                  <option key={o.value || "all-interested"} value={o.value}>{o.label}</option>
                ))}
              </select>
            )}
            {isManagerRole && (
              <CounselorFilterDropdown
                label="Filter by counselor"
                allLabel="All counselors"
                value={filterPerson}
                onChange={setFilterPerson}
                persons={persons}
                open={counselorDropdownOpen}
                onOpenChange={(open) => {
                  setCounselorDropdownOpen(open);
                  if (open) {
                    setSourceDropdownOpen(false);
                    setCourseDropdownOpen(false);
                    setTransferredFromDropdownOpen(false);
                    setTransferredToDropdownOpen(false);
                  }
                }}
                dropdownRef={counselorDropdownRef}
                search={counselorSearch}
                onSearchChange={setCounselorSearch}
              />
            )}
            <select
              value={filterIsTransferred}
              onChange={(e) => setFilterIsTransferred(e.target.value)}
              className={cn(FILTER_SELECT_CLASS, "min-w-[150px]")}
              aria-label="Filter by transfer status"
            >
              {IS_TRANSFERRED_OPTIONS.map((o) => (
                <option key={o.value || "all-transferred"} value={o.value}>{o.label}</option>
              ))}
            </select>
            <CounselorFilterDropdown
              label="Filter by latest transfer from"
              allLabel="Transfer from (any)"
              value={filterTransferredFrom}
              onChange={setFilterTransferredFrom}
              persons={persons}
              open={transferredFromDropdownOpen}
              onOpenChange={(open) => {
                setTransferredFromDropdownOpen(open);
                if (open) {
                  setSourceDropdownOpen(false);
                  setCourseDropdownOpen(false);
                  setCounselorDropdownOpen(false);
                  setTransferredToDropdownOpen(false);
                }
              }}
              dropdownRef={transferredFromDropdownRef}
              search={transferredFromSearch}
              onSearchChange={setTransferredFromSearch}
              minWidth="min-w-[190px]"
            />
            {isManagerRole && (
              <CounselorFilterDropdown
                label="Filter by latest transfer to"
                allLabel="Transfer to (any)"
                value={filterTransferredTo}
                onChange={setFilterTransferredTo}
                persons={persons}
                open={transferredToDropdownOpen}
                onOpenChange={(open) => {
                  setTransferredToDropdownOpen(open);
                  if (open) {
                    setSourceDropdownOpen(false);
                    setCourseDropdownOpen(false);
                    setCounselorDropdownOpen(false);
                    setTransferredFromDropdownOpen(false);
                  }
                }}
                dropdownRef={transferredToDropdownRef}
                search={transferredToSearch}
                onSearchChange={setTransferredToSearch}
                minWidth="min-w-[180px]"
              />
            )}
            <div className="relative min-w-[200px] max-w-[260px]" ref={collegeFilterRef}>
              <Input
                type="search"
                value={collegeQuery}
                onChange={(e) => {
                  const v = e.target.value;
                  setCollegeQuery(v);
                  if (!v.trim()) setFilterCollegeName("");
                  else if (v.trim() !== filterCollegeName) setFilterCollegeName("");
                  setCollegeOpen(true);
                  setSourceDropdownOpen(false);
                  setCourseDropdownOpen(false);
                  setCounselorDropdownOpen(false);
                  setTransferredFromDropdownOpen(false);
                  setTransferredToDropdownOpen(false);
                }}
                onFocus={() => {
                  setCollegeOpen(true);
                  setSourceDropdownOpen(false);
                  setCourseDropdownOpen(false);
                  setCounselorDropdownOpen(false);
                  setTransferredFromDropdownOpen(false);
                  setTransferredToDropdownOpen(false);
                }}
                placeholder="College name..."
                autoComplete="off"
                className="h-9"
                aria-label="Filter by college name"
                title={filterCollegeName || "Filter by college name"}
              />
              {collegeOpen && (
                <div className="absolute left-0 top-full z-50 mt-1 w-full min-w-[260px] max-h-56 overflow-auto rounded-md border border-input bg-white shadow-md">
                  {collegeLoading ? (
                    <div className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading colleges…
                    </div>
                  ) : collegeFetchError ? (
                    <p className="px-3 py-2 text-sm text-destructive">{collegeFetchError}</p>
                  ) : collegeOptions.length === 0 ? (
                    <p className="px-3 py-2 text-sm text-muted-foreground">No colleges found</p>
                  ) : (
                    <>
                      {filterCollegeName ? (
                        <button
                          type="button"
                          className="block w-full border-b border-input px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
                          onClick={() => {
                            setCollegeQuery("");
                            setFilterCollegeName("");
                            setCollegeOpen(false);
                          }}
                        >
                          Clear college filter
                        </button>
                      ) : null}
                      {collegeOptions.map((college) => (
                        <button
                          key={college.id}
                          type="button"
                          className={cn(
                            "block w-full px-3 py-2 text-left text-sm hover:bg-muted",
                            filterCollegeName === (college.college_name || "") && "bg-muted font-medium"
                          )}
                          onClick={() => {
                            const name = college.college_name || "";
                            setCollegeQuery(name);
                            setFilterCollegeName(name);
                            setCollegeOpen(false);
                          }}
                        >
                          <span className="font-medium">{college.college_name}</span>
                          {college.college_code ? (
                            <span className="ml-2 text-xs text-muted-foreground">
                              {college.college_code}
                            </span>
                          ) : null}
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
            <Input
              type="number"
              inputMode="numeric"
              min={1990}
              max={2035}
              value={graduationYearQuery}
              onChange={(e) => setGraduationYearQuery(e.target.value)}
              placeholder="Grad year"
              className="h-9 w-[110px]"
              aria-label="Filter by graduation year"
              title="Filter by graduation year (applies after you stop typing)"
            />
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="shrink-0 font-medium">From</span>
              <input
                type="date"
                value={filterDateFrom}
                onChange={(e) => setFilterDateFrom(e.target.value)}
                className={FILTER_SELECT_CLASS}
                title="Created from (one date alone = that day only)"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="shrink-0 font-medium">To</span>
              <input
                type="date"
                value={filterDateTo}
                onChange={(e) => setFilterDateTo(e.target.value)}
                className={FILTER_SELECT_CLASS}
                title="Created to (inclusive)"
              />
            </label>
            <Button
              type="button"
              onClick={clearFilters}
              disabled={loading}
              className="h-9 bg-[#FF8000] text-white hover:bg-[#e67300] focus-visible:ring-[#FF8000]/40"
            >
              Clear Filter
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <p className="py-6 text-center text-destructive">{error}</p>
          ) : leads.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">No leads yet. Add one to get started.</p>
          ) : (
            <div className="w-full min-w-0 overflow-x-auto">
              <Table className="min-w-[1100px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="sticky left-0 z-20 min-w-[140px] w-[140px] bg-card">
                      Name
                    </TableHead>
                    <TableHead className="sticky left-[140px] z-20 min-w-[140px] w-[140px] bg-card">
                      Mobile
                    </TableHead>
                    {isManagerRole && (
                      <TableHead className="min-w-[100px]">Counselor</TableHead>
                    )}
                    <TableHead className="min-w-[130px]">Status / Related</TableHead>
                    {isManagerRole && (
                      <TableHead className="min-w-[220px]">Status history</TableHead>
                    )}
                    {isManagerRole && (
                      <TableHead className="min-w-[120px]">At least once interested</TableHead>
                    )}
                    <TableHead className="min-w-[140px]">Course / Source</TableHead>
                    <TableHead className="min-w-[160px]">College / Grad year</TableHead>
                    <TableHead className="min-w-[130px]">Next follow-up</TableHead>
                    <TableHead className="min-w-[140px]">Last activity</TableHead>
                    <TableHead className="min-w-[200px]">Last transfer</TableHead>
                    <TableHead className="w-12 text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leads.map((lead) => {
                    const rawTransferHistory = lead.transferred_reason;
                    const transferHistory = Array.isArray(rawTransferHistory)
                      ? rawTransferHistory.filter((entry) => entry && typeof entry === "object")
                      : rawTransferHistory && typeof rawTransferHistory === "object"
                        ? [rawTransferHistory]
                        : [];
                    const latestTransfer = transferHistory.length
                      ? transferHistory[transferHistory.length - 1]
                      : null;
                    const latestTransferLabel = latestTransfer
                      ? `${latestTransfer.from_sales_person_name || "Unassigned"} → ${latestTransfer.to_sales_person_name || "—"}`
                      : null;
                    const courseValue = lead.enrolled_student_course || lead.course;
                    const courseLabel = courseValue ? getLeadCourseLabel(courseValue) : null;
                    const sourceLabel = lead.source ? getInquirySourceLabel(lead.source) : null;
                    return (
                    <TableRow
                      key={lead.id}
                      className="group cursor-pointer hover:bg-muted/50"
                      onClick={() => goToDetail(lead)}
                    >
                      <TableCell className="sticky left-0 z-10 min-w-[140px] w-[140px] bg-card font-medium group-hover:bg-muted">
                        <span className="block truncate" title={lead.name}>
                          {lead.name || "—"}
                        </span>
                      </TableCell>
                      <TableCell className="sticky left-[140px] z-10 min-w-[140px] w-[140px] bg-card text-sm text-muted-foreground group-hover:bg-muted">

                        {lead.mobile ? (
                          <span className="flex items-center gap-1" title={lead.mobile}>
                            <Phone className="h-3 w-3 shrink-0" />
                            <span className="truncate">{lead.mobile}</span>
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      {isManagerRole && (
                        <TableCell className="text-sm text-muted-foreground">
                          <span
                            className="block max-w-[120px] truncate"
                            title={getSalesPersonName(lead)}
                          >
                            {getSalesPersonName(lead)}
                          </span>
                        </TableCell>
                      )}
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-xs font-medium capitalize",
                              LEAD_STATUS_STYLES[lead.status] ?? "bg-muted text-muted-foreground"
                            )}
                          >
                            {lead.status?.replace(/_/g, " ") ?? "—"}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-xs font-medium",
                              LEAD_RELATED_BADGE_STYLES[normalizeLeadRelatedValue(lead.is_related)]
                            )}
                          >
                            {getLeadRelatedLabel(lead.is_related)}
                          </span>
                        </div>
                      </TableCell>
                      {isManagerRole && (
                        <TableCell>
                          {lead.status_history?.length ? (
                            <div className="flex max-w-[260px] flex-wrap items-center gap-1">
                              {uniqueStatusHistory(lead.status_history).map((status, index) => (
                                <span key={`${status}-${index}`} className="flex items-center gap-1">
                                  {index > 0 && <span className="text-xs text-muted-foreground">→</span>}
                                  <span
                                    className={cn(
                                      "whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium capitalize",
                                      LEAD_STATUS_STYLES[status] ?? "bg-muted text-muted-foreground"
                                    )}
                                  >
                                    {status.replace(/_/g, " ")}
                                  </span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      )}
                      {isManagerRole && (
                        <TableCell>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-xs font-medium",
                              lead.is_interested
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-muted text-muted-foreground"
                            )}
                          >
                            {lead.is_interested ? "Yes" : "No"}
                          </span>
                        </TableCell>
                      )}
                      <TableCell className="text-muted-foreground">
                        {!courseLabel && !sourceLabel ? (
                          "—"
                        ) : (
                          <div className="flex flex-col gap-1">
                            <span className={cn("whitespace-nowrap", courseLabel && "font-medium text-foreground")}>
                              {courseLabel ?? "—"}
                            </span>
                            {sourceLabel ? (
                              <span className="w-fit rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                                {sourceLabel}
                              </span>
                            ) : null}
                            {lead.referred_by_name?.trim() ? (
                              <span className="text-[11px] text-muted-foreground">
                                By: <span className="font-medium text-foreground">{lead.referred_by_name.trim()}</span>
                                {lead.referred_by_batch?.trim() ? ` (${lead.referred_by_batch.trim()})` : ""}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="block max-w-[180px] truncate" title={lead.college_name || undefined}>
                            {lead.college_name?.trim() || "—"}
                          </span>
                          {lead.graduation_year ? (
                            <span className="text-[11px] text-muted-foreground">
                              Grad: {lead.graduation_year}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {lead.next_follow_up_at ? (
                          <FollowUpTimer followUpAt={lead.next_follow_up_at} className="text-[11px]" />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        <div className="flex flex-col gap-0.5">
                          <span className="whitespace-nowrap">
                            {formatDateTime(lead.last_activity_at)}
                          </span>
                          {lead.last_activity_outcome ? (
                            <span
                              className="w-fit max-w-[140px] truncate rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium capitalize text-slate-700"
                              title={getCallOutcomeLabel(lead.last_activity_outcome)}
                            >
                              {getCallOutcomeLabel(lead.last_activity_outcome)}
                            </span>
                          ) : null}
                          <span className="text-xs" title="Logged calls and WhatsApp contacts">
                            {(lead.activities_count ?? 0) === 1
                              ? "1 activity"
                              : `${lead.activities_count ?? 0} activities`}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {latestTransferLabel ? (
                          <div
                            className="flex max-w-[220px] flex-col gap-0.5 rounded-md bg-amber-50 px-2 py-1"
                            title={
                              [
                                latestTransferLabel,
                                latestTransfer.transferred_at
                                  ? formatDateTime(latestTransfer.transferred_at)
                                  : null,
                                latestTransfer.reason ? `Reason: ${latestTransfer.reason}` : null,
                                transferHistory.length > 1
                                  ? `${transferHistory.length} transfers total`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")
                            }
                          >
                            <span className="truncate text-xs font-medium text-amber-900">
                              {latestTransferLabel}
                            </span>
                            <span className="truncate text-[11px] text-amber-800/80">
                              {formatDateTime(latestTransfer.transferred_at)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell
                        className="text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => openEdit(lead)}
                          aria-label={`Edit ${lead.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {!loading && !error && totalCount > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
              <p className="text-sm text-muted-foreground">
                Showing {rangeFrom}–{rangeTo} of {totalCount}
                {totalPages > 1 ? ` · Page ${currentPage} of ${totalPages}` : ""}
              </p>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="gap-1"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <LeadFormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        lead={editingLead}
        currentUserId={user?.id}
        onSuccess={() => { fetchLeads(true); if (isManagerRole) refetchPersons(); }}
      />
    </div>
  );
}

function LeadsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center p-8">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <LeadsPageInner />
    </Suspense>
  );
}

export default withPrivateAuth(LeadsPage);
