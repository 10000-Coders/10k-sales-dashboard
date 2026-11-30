"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import useDropdown from "@/components/wati/useDropdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Most campaigns that can be combined at once (backend MAX_SELECTED_CAMPAIGNS). */
export const MAX_SELECTED_CAMPAIGNS = 100;

const HIDE_TEST_KEY = "wati.hideTestCampaigns";
const TEST_NAME = /^test/i;

export function isTestCampaign(label) {
  return TEST_NAME.test(String(label || "").trim());
}

// Off by default: the picker should list the same campaigns the table counts.
function readHideTest() {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(HIDE_TEST_KEY) === "1";
}

/**
 * Campaign picker with checkboxes. Ticks are a draft until Apply, so picking 5 campaigns
 * loads the combined view once instead of five times.
 *
 * options:  [{ value, label }]
 * selected: ids currently applied ([] = none selected)
 * onApply:  (ids[]) => void
 */
export default function CampaignPickerDropdown({
  options = [],
  selected = [],
  onApply,
  className,
  label = "Campaigns",
}) {
  const [draft, setDraft] = useState(selected);
  const [query, setQuery] = useState("");
  const [hideTest, setHideTest] = useState(false);
  // Reset the draft to the applied selection each time the panel opens.
  const { open, setOpen, shown, rootRef } = useDropdown({ onOpen: () => setDraft(selected) });

  useEffect(() => {
    setHideTest(readHideTest());
  }, []);

  const displayLabel = useMemo(() => {
    if (!selected.length) return <span className="text-muted-foreground">Select campaigns</span>;
    if (selected.length === 1) {
      return <span>{options.find((o) => o.value === selected[0])?.label ?? selected[0]}</span>;
    }
    return (
      <span>
        <span className="font-semibold">{selected.length} campaigns</span> selected
      </span>
    );
  }, [selected, options]);

  const draftSet = useMemo(() => new Set(draft), [draft]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter((o) => {
      if (hideTest && isTestCampaign(o.label) && !draftSet.has(o.value)) return false;
      return !q || String(o.label || "").toLowerCase().includes(q);
    });
  }, [options, query, hideTest, draftSet]);

  const testCount = useMemo(() => options.filter((o) => isTestCampaign(o.label)).length, [options]);
  const hiddenCount = hideTest
    ? options.filter((o) => isTestCampaign(o.label) && !draftSet.has(o.value)).length
    : 0;
  const atMax = draft.length >= MAX_SELECTED_CAMPAIGNS;
  const allVisibleSelected = visible.length > 0 && visible.every((o) => draftSet.has(o.value));

  const toggle = (value) => {
    if (draftSet.has(value)) setDraft(draft.filter((v) => v !== value));
    else if (!atMax) setDraft([...draft, value]);
  };

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      const drop = new Set(visible.map((o) => o.value));
      setDraft(draft.filter((v) => !drop.has(v)));
      return;
    }
    const next = [...draft];
    for (const o of visible) {
      if (next.length >= MAX_SELECTED_CAMPAIGNS) break;
      if (!draftSet.has(o.value)) next.push(o.value);
    }
    setDraft(next);
  };

  const setHide = (value) => {
    setHideTest(value);
    if (typeof window !== "undefined") window.localStorage.setItem(HIDE_TEST_KEY, value ? "1" : "0");
  };

  const apply = () => {
    onApply?.(draft);
    setOpen(false);
  };

  return (
    <div className={cn("space-y-1.5", className)} ref={rootRef}>
      <Label htmlFor="wati-campaign-picker" className="text-xs text-muted-foreground">
        {label}
      </Label>
      <div className="relative">
        <button
          type="button"
          id="wati-campaign-picker"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-background px-3 text-sm hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            open || selected.length ? "border-[#FF8000]/70" : "border-input"
          )}
        >
          <span className="truncate text-left">{displayLabel}</span>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
              open && "rotate-180"
            )}
            aria-hidden
          />
        </button>
        {open ? (
          <div
            className={cn(
              "absolute left-0 top-full z-50 mt-1 w-[min(92vw,420px)] origin-top rounded-lg border border-input bg-white p-3 shadow-lg transition duration-150 ease-out dark:bg-slate-900",
              shown ? "scale-100 opacity-100" : "scale-95 opacity-0"
            )}
          >
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search campaigns…"
                className="h-9 pl-9 focus-visible:ring-[#FF8000]/40"
                aria-label="Search campaigns"
                autoFocus
              />
            </div>

            <div className="mt-2 flex items-center justify-between gap-2 px-1 text-xs">
              <button
                type="button"
                className="font-semibold text-[#C2410C] underline-offset-2 hover:underline disabled:opacity-50"
                disabled={!visible.length}
                onClick={toggleAllVisible}
              >
                {allVisibleSelected ? `Unselect all ${visible.length}` : `Select all ${visible.length}`}
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground">
                Hide test campaigns{testCount ? ` (${testCount})` : ""}
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 cursor-pointer accent-[#C2410C]"
                  checked={hideTest}
                  onChange={(e) => setHide(e.target.checked)}
                />
              </label>
            </div>

            <ul className="mt-2 max-h-[300px] space-y-1 overflow-auto" role="listbox" aria-multiselectable>
              {visible.map((o) => {
                const checked = draftSet.has(o.value);
                const disabled = !checked && atMax;
                return (
                  <li key={o.value}>
                    <label
                      title={o.label}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors",
                        checked ? "bg-orange-50 dark:bg-orange-950/30" : "hover:bg-muted/60",
                        disabled && "cursor-not-allowed opacity-50"
                      )}
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 cursor-pointer accent-[#C2410C]"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggle(o.value)}
                      />
                      <span className="truncate">{o.label}</span>
                    </label>
                  </li>
                );
              })}
              {!visible.length ? (
                <li className="px-3 py-4 text-center text-sm text-muted-foreground">No campaigns match.</li>
              ) : null}
            </ul>

            {hiddenCount ? (
              <p className="mt-2 px-1 text-xs text-muted-foreground">
                Showing {visible.length} of {options.length} ·{" "}
                <button
                  type="button"
                  className="font-medium text-[#C2410C] hover:underline"
                  onClick={() => setHide(false)}
                >
                  show {hiddenCount} test campaign{hiddenCount === 1 ? "" : "s"}
                </button>
              </p>
            ) : null}

            {atMax ? (
              <p className="mt-2 px-1 text-xs text-muted-foreground">
                Up to {MAX_SELECTED_CAMPAIGNS} campaigns can be combined.
              </p>
            ) : null}

            <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3">
              <span className="text-xs text-muted-foreground">{draft.length} selected</span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setDraft([])}>
                  Clear
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-[#C2410C] text-white hover:bg-[#9A3412]"
                  onClick={apply}
                >
                  Apply
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
