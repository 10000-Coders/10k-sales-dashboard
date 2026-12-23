"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useDispatch, useSelector } from "react-redux";
import * as XLSX from "xlsx";
import Select from "react-select";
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
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formSelectStyles, formSelectMenuPortalTarget } from "@/lib/reactSelectStyles";
import { toast } from "react-toastify";
import {
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Upload,
} from "lucide-react";
import {
  bulkCreateLeads,
  MAX_BULK_LEAD_IMPORT,
  selectLeadsBulkCreateLoading,
} from "@/redux/features/leads/leadsSlice";
import { INQUIRY_SOURCE_OPTIONS, getInquirySourceLabel, STAFF_REFERRAL_SOURCES } from "@/constants/leadInquirySource";
import { LEAD_RELATED_VALUES, getLeadRelatedLabel } from "@/constants/leadCourse";
import { parseLeadsWorkbook, prepareBulkLeadImportRows } from "@/utils/parseLeadsExcel";
import { formatApiError } from "@/utils/formatApiError";
import { getMentors } from "@/utils/referrialApis";
import { fetchCollegeNames } from "@/lib/collegeApi";

const SOURCE_OPTIONS = INQUIRY_SOURCE_OPTIONS.filter((o) => o.value);
const RELATED_OPTIONS = LEAD_RELATED_VALUES;

const AGENT_OPTIONS = [
  { value: "false", label: "Not agent" },
  { value: "true", label: "Agent" },
];

const initialDefaults = {
  source: "",
  relatedType: "none",
  isAgent: "false",
  collegeName: "",
  graduationYear: "",
};

function formatFailedErrors(errors) {
  if (!errors || typeof errors !== "object") return "Could not import";
  return Object.entries(errors)
    .flatMap(([field, msgs]) => {
      const list = Array.isArray(msgs) ? msgs : [msgs];
      return list.map((msg) => `${field}: ${msg}`);
    })
    .join("; ");
}

export default function BulkLeadUploadClient() {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.userAuth?.user);
  const bulkCreateLoading = useSelector(selectLeadsBulkCreateLoading);
  const fileInputRef = useRef(null);

  const [fileName, setFileName] = useState("");
  const [parsedRows, setParsedRows] = useState([]);
  const [defaults, setDefaults] = useState(initialDefaults);
  const [importResult, setImportResult] = useState(null);

  const isStaffReferral = STAFF_REFERRAL_SOURCES.includes(defaults.source);
  const [mentors, setMentors] = useState([]);
  const [defaultReferrer, setDefaultReferrer] = useState(null);

  const collegeWrapRef = useRef(null);
  const [collegeQuery, setCollegeQuery] = useState("");
  const [collegeOptions, setCollegeOptions] = useState([]);
  const [collegeOpen, setCollegeOpen] = useState(false);
  const [collegeLoading, setCollegeLoading] = useState(false);
  const [collegeFetchError, setCollegeFetchError] = useState("");
  const [graduationYearError, setGraduationYearError] = useState("");

  useEffect(() => {
    if (!isStaffReferral) return;
    let cancelled = false;
    setMentors([]);
    (async () => {
      try {
        const data = await getMentors({ source: defaults.source });
        if (!cancelled) setMentors(data);
      } catch {
        if (!cancelled) toast.error("Could not load the mentor list.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isStaffReferral, defaults.source]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (!collegeWrapRef.current?.contains(e.target)) setCollegeOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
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
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [collegeOpen, collegeQuery]);

  const importOptions = useMemo(
    () => ({
      selectedSource: defaults.source,
      relatedType: defaults.relatedType,
      isAgent: defaults.isAgent === "true",
      mentors,
      defaultReferrer,
    }),
    [defaults.source, defaults.relatedType, defaults.isAgent, mentors, defaultReferrer]
  );

  const previewRows = useMemo(
    () => prepareBulkLeadImportRows(parsedRows, user?.id, importOptions),
    [parsedRows, user?.id, importOptions]
  );

  const validCount = previewRows.filter((row) => row.payload).length;
  const rowDataIssuesCount = previewRows.filter((row) => !row.validation.isValid).length;

  const handleUploadClick = () => {
    if (!defaults.source) {
      toast.warn("Select an inquiry source from the dropdown before uploading Excel.");
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!defaults.source) {
      toast.warn("Select an inquiry source from the dropdown before uploading Excel.");
      e.target.value = "";
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "xlsx" && ext !== "xls") {
      toast.warn("Only .xlsx and .xls files are allowed.");
      e.target.value = "";
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const rows = parseLeadsWorkbook(workbook);
      if (rows.length === 0) {
        toast.warn("No data rows found. Ensure the sheet has Name and Phone columns.");
        setParsedRows([]);
        setFileName("");
        setImportResult(null);
        return;
      }
      setParsedRows(rows);
      setFileName(file.name);
      setImportResult(null);
      toast.success(`Loaded ${rows.length} row${rows.length === 1 ? "" : "s"} from Excel.`);
    } catch {
      toast.error("Could not read the Excel file.");
      setParsedRows([]);
      setFileName("");
    } finally {
      e.target.value = "";
    }
  };

  const handleImport = useCallback(async () => {
    if (!user?.id) {
      toast.error("You must be logged in to import leads.");
      return;
    }
    if (!defaults.source) {
      toast.warn("Select an inquiry source before importing.");
      return;
    }
    if (parsedRows.length === 0) {
      toast.warn("Upload an Excel file first.");
      return;
    }

    const graduationYearRaw = String(defaults.graduationYear ?? "").trim();
    let graduationYear = null;
    if (graduationYearRaw) {
      const year = Number(graduationYearRaw);
      if (!Number.isInteger(year) || year < 1990 || year > 2035) {
        setGraduationYearError("Year must be between 1990 and 2035.");
        toast.warn("Enter a valid graduation year (1990–2035), or leave it blank.");
        return;
      }
      graduationYear = year;
    }
    setGraduationYearError("");

    const collegeName = (defaults.collegeName || "").trim();
    const leads = previewRows
      .filter((row) => row.payload)
      .map((row) => ({
        ...row.payload,
        source: defaults.source,
        is_related: defaults.relatedType || "none",
        is_agent: defaults.isAgent === "true",
        college_name: collegeName,
        graduation_year: graduationYear,
      }));
    if (leads.length === 0) {
      toast.warn("No valid rows to import. Fix missing data shown in the preview.");
      return;
    }
    if (leads.length > MAX_BULK_LEAD_IMPORT) {
      toast.error(
        `You have ${leads.length} valid rows. Maximum ${MAX_BULK_LEAD_IMPORT} leads per import.`
      );
      return;
    }

    try {
      const result = await dispatch(bulkCreateLeads({ leads })).unwrap();
      setImportResult(result);
      const message = result.detail || "Import completed.";
      if (result.created_count > 0) {
        toast[result.failed_count > 0 ? "warn" : "success"](message);
      } else {
        toast.warn(message);
      }
    } catch (err) {
      setImportResult(err?.detail || err?.failed ? err : null);
      toast.error(formatApiError(err, "Bulk import failed."));
    }
  }, [
    defaults.source,
    defaults.relatedType,
    defaults.isAgent,
    defaults.collegeName,
    defaults.graduationYear,
    dispatch,
    parsedRows.length,
    previewRows,
    user?.id,
  ]);

  const failedFromApi = importResult?.failed || [];

  return (
    <div className="flex w-full max-w-full flex-1 flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 border-b border-border/60 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="text-2xl">Bulk lead upload</CardTitle>
            <CardDescription>
              Set defaults for the import, then upload your Excel file. Inquiry source is required and
              is never read from the sheet.
            </CardDescription>
          </div>
          <Link
            href="/leads"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to leads
          </Link>
        </CardHeader>
        <CardContent className="space-y-6 pt-5">
          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Import defaults</h3>
                <p className="text-xs text-muted-foreground">
                  Applied to every lead in this import. Status is set to New.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  Inquiry source <span className="text-destructive">*</span>
                </Label>
                <Select
                  options={SOURCE_OPTIONS}
                  value={SOURCE_OPTIONS.find((o) => o.value === defaults.source) || null}
                  onChange={(opt) => {
                    setDefaults((prev) => ({ ...prev, source: opt?.value || "" }));
                    setDefaultReferrer(null);
                    setImportResult(null);
                  }}
                  styles={formSelectStyles}
                  menuPortalTarget={formSelectMenuPortalTarget}
                  placeholder="Select source..."
                  isClearable
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Related type</Label>
                <Select
                  options={RELATED_OPTIONS}
                  value={RELATED_OPTIONS.find((o) => o.value === defaults.relatedType) || RELATED_OPTIONS[0]}
                  onChange={(opt) =>
                    setDefaults((prev) => ({ ...prev, relatedType: opt?.value || "none" }))
                  }
                  styles={formSelectStyles}
                  menuPortalTarget={formSelectMenuPortalTarget}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">AI calling agent</Label>
                <Select
                  options={AGENT_OPTIONS}
                  value={AGENT_OPTIONS.find((o) => o.value === defaults.isAgent) || AGENT_OPTIONS[0]}
                  onChange={(opt) =>
                    setDefaults((prev) => ({ ...prev, isAgent: opt?.value || "false" }))
                  }
                  styles={formSelectStyles}
                  menuPortalTarget={formSelectMenuPortalTarget}
                />
              </div>

              <div className="relative space-y-1.5 sm:col-span-2" ref={collegeWrapRef}>
                <Label htmlFor="bulk-college-name" className="text-xs font-medium text-muted-foreground">
                  College name
                </Label>
                <Input
                  id="bulk-college-name"
                  value={collegeQuery}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCollegeQuery(v);
                    setDefaults((prev) => ({ ...prev, collegeName: "" }));
                    setCollegeOpen(true);
                    setImportResult(null);
                  }}
                  onFocus={() => setCollegeOpen(true)}
                  placeholder="Search and select college name"
                  autoComplete="off"
                  className="h-11"
                />
                {collegeOpen && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-auto rounded-md border bg-background shadow-md">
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
                      collegeOptions.map((college) => (
                        <button
                          key={college.id}
                          type="button"
                          className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                          onClick={() => {
                            const name = college.college_name || "";
                            setCollegeQuery(name);
                            setDefaults((prev) => ({ ...prev, collegeName: name }));
                            setCollegeOpen(false);
                            setImportResult(null);
                          }}
                        >
                          <span className="font-medium">{college.college_name}</span>
                          {college.college_code ? (
                            <span className="ml-2 text-xs text-muted-foreground">
                              {college.college_code}
                            </span>
                          ) : null}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bulk-graduation-year" className="text-xs font-medium text-muted-foreground">
                  Graduation year
                </Label>
                <Input
                  id="bulk-graduation-year"
                  type="number"
                  inputMode="numeric"
                  min={1990}
                  max={2035}
                  placeholder="e.g. 2024"
                  value={defaults.graduationYear}
                  onChange={(e) => {
                    setDefaults((prev) => ({ ...prev, graduationYear: e.target.value }));
                    setGraduationYearError("");
                    setImportResult(null);
                  }}
                  className={cn("h-11", graduationYearError && "border-destructive")}
                />
                {graduationYearError ? (
                  <p className="text-xs text-destructive">{graduationYearError}</p>
                ) : null}
              </div>

              {isStaffReferral ? (
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-3 lg:max-w-md">
                  <Label className="text-xs font-medium text-muted-foreground">Referred by</Label>
                  <Select
                    options={mentors}
                    value={defaultReferrer}
                    getOptionValue={(m) => String(m.id)}
                    getOptionLabel={(m) => `${m.name} (${m.role})`}
                    onChange={(mentor) => {
                      setDefaultReferrer(mentor);
                      setImportResult(null);
                    }}
                    styles={formSelectStyles}
                    menuPortalTarget={formSelectMenuPortalTarget}
                    placeholder="Select name..."
                    isClearable
                  />
                  <p className="text-xs text-muted-foreground">
                    Fallback when a row has no Referred By value in the sheet.
                  </p>
                </div>
              ) : null}
            </div>
          </section>

          <section className="rounded-xl border border-dashed border-border/80 bg-muted/20 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-semibold text-foreground">Excel file</h3>
                <p className="text-xs text-muted-foreground">
                  Columns: Name, Phone, Email (optional), Added Time (optional), Referred By (optional).
                  Max {MAX_BULK_LEAD_IMPORT} leads.
                </p>
                {fileName ? (
                  <p className="truncate text-sm font-medium text-foreground" title={fileName}>
                    {fileName}
                  </p>
                ) : !defaults.source ? (
                  <p className="text-xs font-medium text-amber-700">Select inquiry source before uploading.</p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-10 shrink-0"
                disabled={bulkCreateLoading || !defaults.source}
                onClick={handleUploadClick}
              >
                {bulkCreateLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                {fileName ? "Change file" : "Upload Excel"}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="sr-only"
                disabled={bulkCreateLoading || !defaults.source}
                onChange={handleFileChange}
              />
            </div>
          </section>
        </CardContent>
      </Card>

      {parsedRows.length > 0 ? (
        <>
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-lg">Preview</CardTitle>
                <CardDescription>
                  Source:{" "}
                  <span className="font-medium text-foreground">
                    {getInquirySourceLabel(defaults.source) || "—"}
                  </span>
                  {" · "}
                  Related:{" "}
                  <span className="font-medium text-foreground">
                    {getLeadRelatedLabel(defaults.relatedType)}
                  </span>
                  {" · "}
                  Agent:{" "}
                  <span className="font-medium text-foreground">
                    {defaults.isAgent === "true" ? "Yes" : "No"}
                  </span>
                  {" · "}
                  College:{" "}
                  <span className="font-medium text-foreground">
                    {defaults.collegeName?.trim() || "—"}
                  </span>
                  {" · "}
                  Grad year:{" "}
                  <span className="font-medium text-foreground">
                    {String(defaults.graduationYear || "").trim() || "—"}
                  </span>
                  {" · "}
                  {previewRows.length} row{previewRows.length === 1 ? "" : "s"} — {validCount} ready,{" "}
                  {rowDataIssuesCount} with missing data
                </CardDescription>
              </div>
              <Button
                onClick={handleImport}
                disabled={bulkCreateLoading || validCount === 0 || !defaults.source}
              >
                {bulkCreateLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Importing…
                  </>
                ) : (
                  `Import ${validCount} lead${validCount === 1 ? "" : "s"}`
                )}
              </Button>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">#</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Source</TableHead>
                    {isStaffReferral ? <TableHead>Referred by</TableHead> : null}
                    <TableHead>Related</TableHead>
                    <TableHead>Agent</TableHead>
                    <TableHead>College</TableHead>
                    <TableHead>Grad year</TableHead>
                    <TableHead>Row</TableHead>
                    <TableHead>Missing / issues</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {previewRows.map((row) => (
                    <TableRow
                      key={row.rowNumber}
                      className={cn(!row.validation.isValid && "bg-red-50/60")}
                    >
                      <TableCell className="text-xs text-muted-foreground">{row.rowNumber}</TableCell>
                      <TableCell className="text-sm">{row.validation.name}</TableCell>
                      <TableCell className="text-sm">{row.validation.mobile}</TableCell>
                      <TableCell className="text-sm">{row.validation.email}</TableCell>
                      <TableCell className="text-sm">
                        {getInquirySourceLabel(defaults.source) || "—"}
                      </TableCell>
                      {isStaffReferral ? (
                        <TableCell className="text-sm">
                          {row.referrer ? `${row.referrer.name} (${row.referrer.role})` : "—"}
                        </TableCell>
                      ) : null}
                      <TableCell className="text-sm">
                        {getLeadRelatedLabel(defaults.relatedType)}
                      </TableCell>
                      <TableCell className="text-sm">
                        {defaults.isAgent === "true" ? "Yes" : "No"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {defaults.collegeName?.trim() || "—"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {String(defaults.graduationYear || "").trim() || "—"}
                      </TableCell>
                      <TableCell>
                        {row.validation.isValid ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Ready
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                            <AlertCircle className="h-3.5 w-3.5" />
                            Missing data
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-red-700">
                        {row.validation.missing.length
                          ? row.validation.missing.join(", ")
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      ) : null}

      {importResult ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Import result</CardTitle>
            <CardDescription>{importResult.detail}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-4 text-sm">
              <span className="text-emerald-700">
                Created: {importResult.created_count ?? 0}
              </span>
              <span className="text-red-700">Failed: {importResult.failed_count ?? 0}</span>
              {rowDataIssuesCount > 0 ? (
                <span className="text-amber-700">
                  Skipped (missing data): {rowDataIssuesCount}
                </span>
              ) : null}
            </div>
            {failedFromApi.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Row</TableHead>
                      <TableHead>Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {failedFromApi.map((item) => {
                      const preview = previewRows[item.index];
                      return (
                        <TableRow key={`failed-${item.index}`}>
                          <TableCell className="text-sm">
                            {(preview?.rowNumber ?? item.index + 1)}
                            {preview?.validation?.name ? ` — ${preview.validation.name}` : ""}
                          </TableCell>
                          <TableCell className="text-xs text-red-700">
                            {formatFailedErrors(item.errors)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
