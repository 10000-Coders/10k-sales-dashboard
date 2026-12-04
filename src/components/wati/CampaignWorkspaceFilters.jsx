"use client";

import { useMemo } from "react";
import { ChevronDown, Search } from "lucide-react";
import useDropdown from "@/components/wati/useDropdown";
import CampaignChips from "@/components/wati/CampaignChips";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { LEAD_SOURCE_FILTER_OPTIONS } from "@/constants/leadInquirySource";
import { TEXT_REPLY_OPTION, WATI_MAX_RANGE_DAYS, WA_RESPONSE_LABELS } from "@/lib/watiConstants";
import { todayStr } from "@/lib/dateUtils";
import CampaignPickerDropdown, {
  MAX_SELECTED_CAMPAIGNS,
} from "@/components/wati/CampaignPickerDropdown";

export { MAX_SELECTED_CAMPAIGNS };

export const WATI_DATE_PRESETS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "this_month", label: "This month" },
];

/**
 * Message status (inclusive match): Sent = every recipient the message was sent to
 * successfully (incl. later delivered/read), Delivered = every delivered one, etc.
 * Responded / Not responded live in the WA response filter.
 */
export const MESSAGE_STATUS_FILTER_OPTIONS = [
  { value: "", label: "All message statuses" },
  { value: "sent", label: "Sent" },
  { value: "delivered", label: "Delivered" },
  { value: "read", label: "Read" },
  { value: "failed", label: "Failed" },
];

/** WA response buckets (one per recipient) — match the Response donut + table badge. */
export const WA_RESPONSE_FILTER_OPTIONS = [
  { value: "", label: "All responses" },
  { value: "responded", label: WA_RESPONSE_LABELS.responded },
  { value: "not_responded", label: WA_RESPONSE_LABELS.not_responded },
];

// WA status filter value for "typed a message" (backend TEXT_REPLY_OPTION).
export { TEXT_REPLY_OPTION };

/** Same control look as the Leads page filters (src/app/(routes)/leads/page.jsx). */
const FILTER_SELECT_CLASS =
  "h-9 rounded-md border border-input bg-background px-3 py-1 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const OPTION_CLASS =
  "w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800";
const OPTION_SELECTED_CLASS = "bg-slate-100 font-medium dark:bg-slate-800";

function FilterChevron({ open }) {
  return (
    <ChevronDown
      className={cn(
        "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
        open && "rotate-180"
      )}
      aria-hidden
    />
  );
}

/**
 * Shared dropdown shell: bordered h-9 trigger + rotating chevron + panel that fades/scales in.
 * Closes on outside click and Escape.
 */
function FilterDropdown({ id, label, displayLabel, className, panelClassName, header, children }) {
  const { open, setOpen, shown, rootRef } = useDropdown();

  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <div className="relative" ref={rootRef}>
        <button
          type="button"
          id={id}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "flex w-full items-center justify-between gap-2 hover:bg-muted/40",
            FILTER_SELECT_CLASS
          )}
          aria-haspopup="listbox"
          aria-expanded={open}
        >
          <span className="truncate text-left">{displayLabel}</span>
          <FilterChevron open={open} />
        </button>
        {open ? (
          <div
            className={cn(
              "absolute left-0 top-full z-50 mt-1 w-full min-w-[200px] origin-top rounded-md border border-input bg-white shadow-md transition duration-150 ease-out dark:bg-slate-900",
              shown ? "scale-100 opacity-100" : "scale-95 opacity-0",
              panelClassName
            )}
          >
            {header}
            <ul className="max-h-[240px] overflow-auto py-1" role="listbox">
              {children({ close: () => setOpen(false) })}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function FilterSingleSelect({ id, label, options, value, onChange, className }) {
  const current = options.find((o) => o.value === (value ?? "")) || options[0];
  return (
    <FilterDropdown id={id} label={label} displayLabel={current?.label} className={className}>
      {({ close }) =>
        options.map((o) => (
          <li key={o.value || "all"}>
            <button
              type="button"
              role="option"
              aria-selected={o.value === current?.value}
              className={cn(OPTION_CLASS, o.value === current?.value && OPTION_SELECTED_CLASS)}
              onClick={() => {
                onChange?.(o.value);
                close();
              }}
            >
              {o.label}
            </button>
          </li>
        ))
      }
    </FilterDropdown>
  );
}

const SOURCE_FILTER_OPTIONS = LEAD_SOURCE_FILTER_OPTIONS.filter((o) => o.value);

export function SourceMultiSelect({ selected = [], onChange, className, label = "Source" }) {
  const displayLabel = useMemo(() => {
    if (!selected.length) return "All sources";
    if (selected.length === 1) {
      return SOURCE_FILTER_OPTIONS.find((o) => o.value === selected[0])?.label ?? selected[0];
    }
    return `${selected.length} selected`;
  }, [selected]);

  const toggle = (value) => {
    onChange?.(
      selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]
    );
  };

  return (
    <FilterDropdown
      id="wati-source-filter"
      label={label}
      displayLabel={displayLabel}
      className={className}
    >
      {() => (
        <>
          <li>
            <button
              type="button"
              className={cn(OPTION_CLASS, selected.length === 0 && OPTION_SELECTED_CLASS)}
              onClick={() => onChange?.([])}
            >
              All sources
            </button>
          </li>
          {SOURCE_FILTER_OPTIONS.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                className={cn(OPTION_CLASS, selected.includes(o.value) && OPTION_SELECTED_CLASS)}
                onClick={() => toggle(o.value)}
              >
                {o.label}
              </button>
            </li>
          ))}
        </>
      )}
    </FilterDropdown>
  );
}

/**
 * Multi-select campaign filter with checkboxes.
 * `selected` is the explicit checked id list (empty = none selected).
 */
export function CampaignMultiSelect({
  options = [],
  selected = [],
  onChange,
  className,
  label = "Campaign",
  allLabel,
}) {
  const allIds = useMemo(() => options.map((o) => o.value), [options]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const isAll = allIds.length > 0 && selected.length === allIds.length;

  const displayLabel = useMemo(() => {
    if (!selected.length) return "No campaigns selected";
    if (isAll) {
      return allLabel || (allIds.length ? `All ${allIds.length} selected campaigns` : "All campaigns");
    }
    if (selected.length === 1) {
      return options.find((o) => o.value === selected[0])?.label || selected[0];
    }
    return `${selected.length} campaigns`;
  }, [selected, isAll, allLabel, allIds.length, options]);

  const toggleAll = () => onChange?.(isAll ? [] : [...allIds]);

  const toggle = (value) => {
    onChange?.(
      selectedSet.has(value) ? selected.filter((v) => v !== value) : [...selected, value]
    );
  };

  return (
    <FilterDropdown
      id="responded-campaign-filter"
      label={label}
      displayLabel={displayLabel}
      className={className}
      panelClassName="min-w-[280px]"
    >
      {() => (
        <>
          <li>
            <label
              className={cn(
                "flex cursor-pointer items-center gap-3 px-3 py-2 text-sm transition-colors",
                isAll ? "bg-orange-50 dark:bg-orange-950/30" : "hover:bg-muted/60"
              )}
            >
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 cursor-pointer accent-[#C2410C]"
                checked={isAll}
                onChange={toggleAll}
              />
              <span className="font-medium">
                {allLabel || (allIds.length ? `All ${allIds.length} selected campaigns` : "All campaigns")}
              </span>
            </label>
          </li>
          {options.map((o) => {
            const checked = selectedSet.has(o.value);
            return (
              <li key={o.value}>
                <label
                  title={o.label}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 px-3 py-2 text-sm transition-colors",
                    checked ? "bg-orange-50 dark:bg-orange-950/30" : "hover:bg-muted/60"
                  )}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 cursor-pointer accent-[#C2410C]"
                    checked={checked}
                    onChange={() => toggle(o.value)}
                  />
                  <span className="truncate">{o.label}</span>
                </label>
              </li>
            );
          })}
          {!options.length ? (
            <li className="px-3 py-4 text-center text-sm text-muted-foreground">No campaigns.</li>
          ) : null}
        </>
      )}
    </FilterDropdown>
  );
}

export default function CampaignWorkspaceFilters({
  campaignOptions = [],
  // [] = none selected; [id] = one; [id, id, …] = combined. Default is all in the period.
  selectedCampaigns = [],
  onCampaignsChange,
  /** When true, hide recipient filters (period overview of every campaign in range). */
  showRecipientFilters = true,
  /** Removable chips per selected campaign (off when every campaign in the period is ticked). */
  showCampaignChips = true,
  preset,
  onPresetChange,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  search,
  onSearchChange,
  onSearchSubmit,
  messageStatus = "",
  onMessageStatusChange,
  waResponse = "",
  onWaResponseChange,
  // WA status (what a Responded recipient answered) — only when WA response = Responded.
  waReply = "",
  onWaReplyChange,
  waReplyOptions = [],
  filterSources = [],
  onFilterSourcesChange,
}) {
  const showReplyFilter = waResponse === "responded";
  const replySelectOptions = useMemo(() => {
    const opts = [
      { value: "", label: "All replies" },
      ...(waReplyOptions || []).map((o) => ({
        value: o.value,
        label: o.count != null ? `${o.label} (${o.count})` : o.label,
      })),
    ];
    // Keep the picked reply visible while its options reload.
    if (waReply && !opts.some((o) => o.value === waReply)) {
      opts.push({ value: waReply, label: waReply === TEXT_REPLY_OPTION ? "Text reply" : waReply });
    }
    return opts;
  }, [waReplyOptions, waReply]);

  const campaignLabel = (id) => campaignOptions.find((o) => o.value === id)?.label || id;

  return (
    <div className="space-y-3 rounded-xl border border-border/60 bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-end gap-3">
        <CampaignPickerDropdown
          options={campaignOptions}
          selected={selectedCampaigns}
          onApply={onCampaignsChange}
          className="w-full sm:w-[300px]"
        />
        <div className="space-y-1.5">
          <span className="block text-xs text-muted-foreground"></span>
          <div
            className="flex flex-wrap items-center gap-2"
            role="tablist"
            aria-label="Date range preset"
          >
            {WATI_DATE_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                role="tab"
                aria-selected={preset === p.value}
                onClick={() => onPresetChange?.(p.value)}
                className={cn(
                  "h-9 rounded-md border px-3 text-sm font-medium transition-colors",
                  preset === p.value
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input bg-background hover:bg-muted"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <span className="block text-xs text-muted-foreground">
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={dateFrom}
              max={todayStr()}
              onChange={(e) => onDateFromChange?.(e.target.value)}
              className="h-9 w-auto"
              aria-label="Start date"
            />
            <span className="text-sm text-muted-foreground">to</span>
            <Input
              type="date"
              value={dateTo}
              max={todayStr()}
              onChange={(e) => onDateToChange?.(e.target.value)}
              className="h-9 w-auto"
              aria-label="End date"
            />
          </div>
        </div>
      </div>

      {showRecipientFilters && selectedCampaigns.length > 0 ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1 space-y-1.5">
            <Label htmlFor="wati-recipient-search" className="text-xs text-muted-foreground">
              Search student or contact
            </Label>
            <form
              className="relative"
              onSubmit={(e) => {
                e.preventDefault();
                onSearchSubmit?.();
              }}
            >
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                id="wati-recipient-search"
                type="search"
                placeholder="Search by name or phone…"
                value={search}
                onChange={(e) => onSearchChange?.(e.target.value)}
                className="h-9 pl-9"
              />
            </form>
          </div>
          <FilterSingleSelect
            id="wati-status-filter"
            label="Message status"
            options={MESSAGE_STATUS_FILTER_OPTIONS}
            value={messageStatus}
            onChange={onMessageStatusChange}
            className="w-[calc(50%-6px)] sm:w-[170px]"
          />
          <FilterSingleSelect
            id="wati-response-filter"
            label="WA response"
            options={WA_RESPONSE_FILTER_OPTIONS}
            value={waResponse}
            onChange={onWaResponseChange}
            className="w-[calc(50%-6px)] sm:w-[170px]"
          />
          {showReplyFilter ? (
            <FilterSingleSelect
              id="wati-reply-filter"
              label="WA status"
              options={replySelectOptions}
              value={waReply}
              onChange={onWaReplyChange}
              className="w-[calc(50%-6px)] sm:w-[190px]"
            />
          ) : null}
          <SourceMultiSelect
            selected={filterSources}
            onChange={onFilterSourcesChange}
            className="w-full sm:w-[170px]"
          />
        </div>
      ) : null}

      {showRecipientFilters && showCampaignChips && selectedCampaigns.length > 1 ? (
        <CampaignChips
          campaigns={selectedCampaigns.map((id) => ({ id, label: campaignLabel(id) }))}
          onRemove={(id) => onCampaignsChange?.(selectedCampaigns.filter((v) => v !== id))}
          onClearAll={() => onCampaignsChange?.([])}
          showCopyLink
        />
      ) : null}
    </div>
  );
}
