"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const OPTION_CLASS =
  "w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800";
const ACTIVE_OPTION_CLASS = "bg-slate-100 font-medium dark:bg-slate-800";

/**
 * Filter dropdown with a search box in the menu.
 * options: [{ id, name }]. value / onChange use the id as a string; "" means allLabel.
 */
export default function SearchableFilterDropdown({
  label,
  searchPlaceholder = "Search...",
  allLabel = "All",
  value,
  options = [],
  onChange,
  disabled = false,
  className,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef(null);
  const current = String(value ?? "");

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const selected = options.find((o) => String(o.id) === current);
  const query = search.trim().toLowerCase();
  const filtered = query
    ? options.filter((o) => (o.name || "").toLowerCase().includes(query))
    : options;

  const choose = (id) => {
    onChange(id);
    setOpen(false);
    setSearch("");
  };

  return (
    <div className={cn("relative w-full", className)} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-label={label}
        aria-expanded={open}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-1 text-left text-sm",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "disabled:cursor-not-allowed disabled:opacity-60"
        )}
      >
        <span className="truncate">{selected ? selected.name : allLabel}</span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted-foreground", open && "rotate-180")}
        />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-full min-w-[220px] rounded-md border border-input bg-white shadow-md dark:bg-slate-900">
          <div className="border-b border-input p-2">
            <Input
              type="search"
              placeholder={searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 text-sm"
              autoFocus
            />
          </div>
          <ul className="max-h-[240px] overflow-auto py-1">
            <li>
              <button
                type="button"
                onClick={() => choose("")}
                className={cn(OPTION_CLASS, !current && ACTIVE_OPTION_CLASS)}
              >
                {allLabel}
              </button>
            </li>
            {filtered.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => choose(String(o.id))}
                  className={cn(OPTION_CLASS, current === String(o.id) && ACTIVE_OPTION_CLASS)}
                >
                  {o.name}
                </button>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-muted-foreground">No matches</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
