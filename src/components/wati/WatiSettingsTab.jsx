"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LEAD_SOURCE_VALUES, getInquirySourceLabel } from "@/constants/leadInquirySource";
import {
  fetchWatiSourceTemplates,
  fetchWatiTemplates,
  saveWatiSettings,
  saveWatiSourceTemplates,
} from "@/lib/watiApi";
import { templateParamNames } from "@/lib/watiLabels";
import WatiFilterSelect from "@/components/wati/WatiFilterSelect";
import { Loader2 } from "lucide-react";

const SELECT_CLASS =
  "h-9 rounded-md border border-input bg-background px-3 py-1 text-sm";
const DEFAULT_TEMPLATE_SOURCE = "__default__";

const KIND_LABELS = {
  auto: "Auto-send",
  retry: "Retry",
  resend: "Resend",
  templates: "Template checks",
};

function fieldLabel(name) {
  const text = String(name || "").replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

function formatCount(value) {
  return Number(value || 0).toLocaleString("en-IN");
}

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-primary" : "bg-slate-300"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function SettingRow({ title, detail, checked, onChange, label }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border/70 px-3 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {detail ? <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">{checked ? "On" : "Off"}</span>
        <Toggle checked={checked} onChange={onChange} label={label} />
      </div>
    </div>
  );
}

export default function WatiSettingsTab({ settings, usage, onSettingsSaved }) {
  const [form, setForm] = useState(null);
  const [advanced, setAdvanced] = useState(false);
  const [rows, setRows] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [templateError, setTemplateError] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingRows, setSavingRows] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newSource, setNewSource] = useState("");
  const [newTemplate, setNewTemplate] = useState("");
  const [addError, setAddError] = useState("");
  const [refreshLockedUntil, setRefreshLockedUntil] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (settings) setForm({ ...settings });
  }, [settings]);

  useEffect(() => {
    if (Date.now() >= refreshLockedUntil) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [refreshLockedUntil]);

  const loadMappings = async () => {
    setLoading(true);
    setError("");
    try {
      const [sourceRes, templateRes] = await Promise.all([
        fetchWatiSourceTemplates(),
        fetchWatiTemplates().catch((err) => {
          setTemplateError(err.response?.data?.detail || "Could not load WATI templates.");
          return { data: [] };
        }),
      ]);
      setRows(Array.isArray(sourceRes.data) ? sourceRes.data : []);
      if (Array.isArray(templateRes.data)) {
        setTemplates(templateRes.data);
        if (templateRes.data.length) setTemplateError("");
      }
    } catch (err) {
      setError(err.response?.data?.detail || "Could not load source templates.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMappings();
  }, []);

  const defaultRow = rows.find((row) => String(row.source).toLowerCase() === DEFAULT_TEMPLATE_SOURCE) || {
    source: DEFAULT_TEMPLATE_SOURCE,
    template_name: "",
    param_mapping: {},
    is_active: false,
    leads_this_month: 0,
    sent_this_month: 0,
  };

  const sortedRows = useMemo(() => {
    return [...rows]
      .filter((row) => String(row.source).toLowerCase() !== DEFAULT_TEMPLATE_SOURCE && row.template_name)
      .sort((a, b) => String(a.source).localeCompare(String(b.source)));
  }, [rows]);

  const sourceChoices = useMemo(() => {
    const known = new Set(LEAD_SOURCE_VALUES.map((item) => item.value.toLowerCase()));
    const extra = rows
      .map((row) => String(row.source || "").trim())
      .filter((source) => source && source.toLowerCase() !== DEFAULT_TEMPLATE_SOURCE && !known.has(source.toLowerCase()))
      .map((source) => ({ value: source, label: getInquirySourceLabel(source) || source }));
    return [...LEAD_SOURCE_VALUES, ...extra];
  }, [rows]);

  const templateOptions = [
    { value: "", label: "Choose template" },
    ...templates
      .map((item) => String(item?.name || item?.template_name || "").trim())
      .filter(Boolean)
      .map((name) => ({ value: name, label: name })),
  ];

  const activeTemplateCount = rows.filter((row) => row.template_name && row.is_active).length;

  const updateRow = (source, patch) => {
    setRows((current) =>
      current.map((row) => (row.source === source ? { ...row, ...patch } : row))
    );
  };

  const saveSettings = async (nextForm) => {
    setSavingSettings(true);
    setError("");
    setMessage("");
    try {
      const { data } = await saveWatiSettings({
        auto_send_enabled: Boolean(nextForm.auto_send_enabled),
        auto_retry_enabled: Boolean(nextForm.auto_retry_enabled),
        quiet_hours_enabled: Boolean(nextForm.quiet_hours_enabled),
        quiet_start: nextForm.quiet_start,
        quiet_end: nextForm.quiet_end,
        batch_size: Number(nextForm.batch_size),
        monthly_api_limit: Number(nextForm.monthly_api_limit),
        warn_at_percent: Number(nextForm.warn_at_percent),
        pause_on_limit: Boolean(nextForm.pause_on_limit),
      });
      setForm(data);
      onSettingsSaved?.(data);
      setMessage("Sending rules saved.");
    } catch (err) {
      setError(err.response?.data?.detail || "Could not save sending rules.");
    } finally {
      setSavingSettings(false);
      setConfirmOpen(false);
    }
  };

  const onSaveSettings = () => {
    if (!form) return;
    if (form.auto_send_enabled && !settings?.auto_send_enabled) {
      setConfirmOpen(true);
      return;
    }
    saveSettings(form);
  };

  const refreshTemplates = async () => {
    if (Date.now() < refreshLockedUntil) return;
    setTemplateError("");
    try {
      const { data } = await fetchWatiTemplates(true);
      setTemplates(Array.isArray(data) ? data : []);
    } catch (err) {
      setTemplateError(err.response?.data?.detail || "Could not load WATI templates.");
    } finally {
      setRefreshLockedUntil(Date.now() + 60000);
      setNow(Date.now());
    }
  };

  const saveMappings = async () => {
    setSavingRows(true);
    setError("");
    setMessage("");
    try {
      const payload = [...rows, defaultRow]
        .filter((row, index, list) => row.template_name && list.findIndex((item) => item.source === row.source) === index)
        .map((row) => ({
          source: row.source,
          template_name: row.template_name,
          param_mapping: row.param_mapping || {},
          is_active: Boolean(row.is_active),
        }));
      await saveWatiSourceTemplates(payload);
      setMessage("Source templates saved. A new template applies to the next auto-send only.");
      await loadMappings();
    } catch (err) {
      const data = err.response?.data;
      setError(data?.detail || data?.template_name || "Could not save source templates.");
    } finally {
      setSavingRows(false);
    }
  };

  const saveNewSourceTemplate = async () => {
    if (!newSource || !newTemplate) {
      setAddError("Source and template are both required.");
      return;
    }
    setSavingRows(true);
    setAddError("");
    setError("");
    setMessage("");
    try {
      await saveWatiSourceTemplates([
        {
          source: newSource,
          template_name: newTemplate,
          param_mapping: {},
          is_active: true,
        },
      ]);
      setAddOpen(false);
      setNewSource("");
      setNewTemplate("");
      setMessage("Source template saved. The next new lead from this source uses it.");
      await loadMappings();
    } catch (err) {
      const data = err.response?.data;
      setAddError(data?.detail || data?.template_name || "Could not save this source template.");
    } finally {
      setSavingRows(false);
    }
  };

  if (loading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading sending rules…
      </p>
    );
  }

  if (!form) {
    return <p className="text-sm text-destructive">Could not load sending rules.</p>;
  }

  const refreshWait = Math.max(0, Math.ceil((refreshLockedUntil - now) / 1000));
  const warnAt = Number(form?.warn_at_percent || settings?.warn_at_percent || 80);
  const usagePercent = Number(usage?.percent || 0);
  const limit = Number(usage?.limit || form?.monthly_api_limit || settings?.monthly_api_limit || 200000);
  const used = Number(usage?.used || 0);
  const remaining = Math.max(limit - used, 0);
  const byKind = usage?.by_kind || {};
  const paused = Boolean(form?.pause_on_limit ?? settings?.pause_on_limit) && limit > 0 && used >= limit;
  const monthLabel = usage?.month
    ? new Date(`${usage.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
    : "This month";

  return (
    <div className="flex flex-col gap-4">
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-700">{message}</p> : null}

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="text-lg">Sending rules</CardTitle>
          <p className="text-sm text-muted-foreground">Turn each rule on or off, then save.</p>
        </CardHeader>
        <CardContent className="space-y-3">
          <SettingRow
            title="Auto-send new leads"
            detail="Send the template mapped to each lead’s source."
            checked={Boolean(form.auto_send_enabled)}
            onChange={(next) => setForm({ ...form, auto_send_enabled: next })}
            label="Auto-send new leads"
          />
          <SettingRow
            title="Auto-retry"
            detail="One retry, 30 minutes after a temporary failure."
            checked={Boolean(form.auto_retry_enabled)}
            onChange={(next) => setForm({ ...form, auto_retry_enabled: next })}
            label="Auto-retry"
          />
          <SettingRow
            title="Quiet hours"
            detail="Hold messages during the IST window below."
            checked={Boolean(form.quiet_hours_enabled)}
            onChange={(next) => setForm({ ...form, quiet_hours_enabled: next })}
            label="Quiet hours"
          />
          <div className="flex flex-wrap gap-3 rounded-lg bg-muted/40 px-3 py-3">
            <label className="text-sm">
              Start
              <input
                type="time"
                value={form.quiet_start || "21:00"}
                onChange={(e) => setForm({ ...form, quiet_start: e.target.value })}
                className={`${SELECT_CLASS} mt-1 block`}
              />
            </label>
            <label className="text-sm">
              End
              <input
                type="time"
                value={form.quiet_end || "08:30"}
                onChange={(e) => setForm({ ...form, quiet_end: e.target.value })}
                className={`${SELECT_CLASS} mt-1 block`}
              />
            </label>
            <p className="w-full text-xs text-muted-foreground">Times are IST. Default window is 9:00 PM to 8:30 AM.</p>
          </div>
          <div className="flex flex-col items-start gap-3">
          <button
            type="button"
            className="text-sm font-medium text-primary"
            onClick={() => setAdvanced((value) => !value)}
          >
            {advanced ? "Hide advanced" : "Advanced"}
          </button>
          {advanced ? (
            <div className="grid w-full gap-3 sm:grid-cols-2">
              <label className="text-sm">
                Batch size
                <input
                  type="number"
                  min="1"
                  value={form.batch_size ?? 5000}
                  onChange={(e) => setForm({ ...form, batch_size: e.target.value })}
                  className={`${SELECT_CLASS} mt-1 block w-full`}
                />
              </label>
              <label className="text-sm">
                Monthly API limit
                <input
                  type="number"
                  min="1"
                  value={form.monthly_api_limit ?? 200000}
                  onChange={(e) => setForm({ ...form, monthly_api_limit: e.target.value })}
                  className={`${SELECT_CLASS} mt-1 block w-full`}
                />
              </label>
              <label className="text-sm">
                Warning percent
                <input
                  type="number"
                  min="1"
                  value={form.warn_at_percent ?? 80}
                  onChange={(e) => setForm({ ...form, warn_at_percent: e.target.value })}
                  className={`${SELECT_CLASS} mt-1 block w-full`}
                />
              </label>
              <SettingRow
                title="Pause at the limit"
                detail="Stop sending when this month’s API limit is reached."
                checked={Boolean(form.pause_on_limit)}
                onChange={(next) => setForm({ ...form, pause_on_limit: next })}
                label="Pause sending when the limit is reached"
              />
            </div>
          ) : null}
          <Button type="button" onClick={onSaveSettings} disabled={savingSettings}>
            {savingSettings ? "Saving…" : "Save sending rules"}
          </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="flex h-full flex-col">
        <CardHeader>
          <CardTitle className="text-lg">API usage this month</CardTitle>
          <p className="text-sm text-muted-foreground">{monthLabel}</p>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col gap-4 text-sm">
          <div>
            <p className="text-3xl font-semibold tracking-tight">{formatCount(used)}</p>
            <p className="mt-1 text-muted-foreground">calls used of {formatCount(limit)}</p>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
              <span>{usagePercent}% used</span>
              <span>Limit {formatCount(limit)}</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full ${usagePercent >= warnAt ? "bg-amber-500" : "bg-primary"}`}
                style={{ width: `${Math.min(100, Math.max(usagePercent, used > 0 ? 2 : 0))}%` }}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-border/70 px-3 py-2">
              <p className="text-xs text-muted-foreground">Remaining</p>
              <p className="mt-1 text-base font-semibold">{formatCount(remaining)}</p>
            </div>
            <div className="rounded-lg border border-border/70 px-3 py-2">
              <p className="text-xs text-muted-foreground">Warning at</p>
              <p className="mt-1 text-base font-semibold">{warnAt}%</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(KIND_LABELS).map(([key, label]) => (
              <div key={key} className="rounded-lg bg-muted/50 px-3 py-2">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1 font-medium">{formatCount(byKind[key])}</p>
              </div>
            ))}
          </div>
          {usagePercent >= warnAt ? (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
              WhatsApp API usage is at {usagePercent}%, above the {warnAt}% warning.
            </p>
          ) : (
            <p className="mt-auto rounded-md bg-emerald-50 px-3 py-2 text-emerald-800">
              Usage is within the monthly limit.
            </p>
          )}
          {paused ? (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
              Sending is paused because the monthly WhatsApp limit is reached.
            </p>
          ) : null}
        </CardContent>
      </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-lg">Source and templates</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={refreshTemplates} disabled={refreshWait > 0}>
              {refreshWait > 0 ? `Refresh in ${refreshWait}s` : "Refresh templates"}
            </Button>
            <Button
              type="button"
              onClick={() => {
                setAddError("");
                setNewSource("");
                setNewTemplate("");
                setAddOpen(true);
              }}
            >
              Add source template
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            New leads and bulk uploads use the source template when one is set. Every other source uses the default template.
          </p>
          {templateError ? <p className="text-sm text-destructive">{templateError}</p> : null}
          <div className="rounded-xl border border-border/80 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Default template</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Used when a lead is added or uploaded and that source has no template of its own.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">{defaultRow.is_active ? "On" : "Off"}</span>
                <Toggle
                  checked={Boolean(defaultRow.is_active)}
                  onChange={(next) => {
                    setRows((current) => {
                      const exists = current.some((row) => String(row.source).toLowerCase() === DEFAULT_TEMPLATE_SOURCE);
                      if (!exists) {
                        return [...current, { ...defaultRow, is_active: next }];
                      }
                      return current.map((row) =>
                        String(row.source).toLowerCase() === DEFAULT_TEMPLATE_SOURCE ? { ...row, is_active: next } : row
                      );
                    });
                  }}
                  label="Default template"
                />
              </div>
            </div>
            <div className="mt-3">
              <WatiFilterSelect
                value={defaultRow.template_name || ""}
                onChange={(next) => {
                  setRows((current) => {
                    const exists = current.some((row) => String(row.source).toLowerCase() === DEFAULT_TEMPLATE_SOURCE);
                    if (!exists) {
                      return [...current, { ...defaultRow, template_name: next, param_mapping: {}, is_active: Boolean(next) }];
                    }
                    return current.map((row) =>
                      String(row.source).toLowerCase() === DEFAULT_TEMPLATE_SOURCE
                        ? { ...row, template_name: next, param_mapping: {}, is_active: next ? true : row.is_active }
                        : row
                    );
                  });
                }}
                options={templateOptions}
                ariaLabel="Default template"
                placeholder="Choose template"
                className="w-full max-w-md"
              />
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sortedRows.map((row) => {
              const needsTemplate = row.leads_this_month > 0 && (!row.template_name || !row.is_active);
              const selected = templates.find((item) => item.name === row.template_name);
              const paramNames = templateParamNames(selected);
              const sourceLabel = getInquirySourceLabel(row.source) || row.source || "—";
              return (
                <div key={row.source} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/80 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="w-fit rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                        {sourceLabel}
                      </span>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {row.is_active && row.template_name ? "Sending is on for this source." : "Sending is off for this source."}
                      </p>
                      {needsTemplate ? (
                        <p className="mt-1 text-xs font-medium text-amber-700">Needs a template</p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">{row.is_active ? "On" : "Off"}</span>
                      <Toggle
                        checked={Boolean(row.is_active)}
                        onChange={(next) => updateRow(row.source, { is_active: next })}
                        label={`Active ${sourceLabel}`}
                      />
                    </div>
                  </div>
                  <WatiFilterSelect
                    value={row.template_name || ""}
                    onChange={(next) =>
                      updateRow(row.source, {
                        template_name: next,
                        param_mapping: {},
                      })
                    }
                    options={templateOptions}
                    ariaLabel={`Template for ${row.source}`}
                    placeholder="Choose template"
                    className="w-full"
                  />
                  {paramNames.length ? (
                    <div className="space-y-1 text-xs text-muted-foreground">
                      {paramNames.map((name) => (
                        <label key={name} className="flex items-center gap-2">
                          <span>{fieldLabel(name)} fills {name}</span>
                          <select
                            value={row.param_mapping?.[name] || name}
                            onChange={(e) =>
                              updateRow(row.source, {
                                param_mapping: {
                                  ...(row.param_mapping || {}),
                                  [name]: e.target.value,
                                },
                              })
                            }
                            className={SELECT_CLASS}
                          >
                            <option value="name">Name</option>
                            <option value="course">Course</option>
                            <option value="mobile">Mobile</option>
                            <option value={name}>{fieldLabel(name)}</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  ) : row.template_name ? (
                    <p className="text-xs text-muted-foreground">This template has no fields to fill.</p>
                  ) : null}
                  <div className="mt-auto grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-muted/50 px-3 py-2">
                      <p className="text-xs text-muted-foreground">Leads this month</p>
                      <p className="mt-1 text-sm font-medium">{formatCount(row.leads_this_month)}</p>
                    </div>
                    <div className="rounded-lg bg-muted/50 px-3 py-2">
                      <p className="text-xs text-muted-foreground">Sent this month</p>
                      <p className="mt-1 text-sm font-medium">{formatCount(row.sent_this_month)}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {sortedRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No source templates yet. Add one, or save a default template for every source.</p>
          ) : null}
          <Button type="button" onClick={saveMappings} disabled={savingRows}>
            {savingRows ? "Saving…" : "Save source templates"}
          </Button>
        </CardContent>
      </Card>

      {addOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-card p-5 shadow-xl">
            <h2 className="text-lg font-semibold">Add source template</h2>
            <p className="mt-2 text-sm text-muted-foreground">Choose the source and the template. Both are required.</p>
            <div className="mt-4 space-y-3">
              <WatiFilterSelect
                value={newSource}
                onChange={setNewSource}
                options={[{ value: "", label: "Choose source" }, ...sourceChoices]}
                ariaLabel="Source"
                placeholder="Choose source"
                className="w-full"
              />
              <WatiFilterSelect
                value={newTemplate}
                onChange={setNewTemplate}
                options={templateOptions}
                ariaLabel="Template"
                placeholder="Choose template"
                className="w-full"
              />
              {addError ? <p className="text-sm text-destructive">{addError}</p> : null}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={saveNewSourceTemplate} disabled={savingRows}>
                {savingRows ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-card p-5 shadow-xl">
            <h2 className="text-lg font-semibold">Turn on Auto-send?</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {activeTemplateCount} source{activeTemplateCount === 1 ? "" : "s"} have an active template.
              Other sources use the default template when it is on.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={() => saveSettings(form)} disabled={savingSettings}>
                Turn on Auto-send
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
