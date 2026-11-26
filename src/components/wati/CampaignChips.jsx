"use client";

import { useMemo, useState } from "react";
import { Check, Link2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import useDropdown from "@/components/wati/useDropdown";
import { cn } from "@/lib/utils";

const CHIP_CLASS =
  "inline-flex max-w-[220px] items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-medium text-[#C2410C] dark:bg-orange-950/30";

function Chip({ label, onRemove }) {
  return (
    <span className={CHIP_CLASS} title={label}>
      <span className="truncate">{label}</span>
      {onRemove ? (
        <button
          type="button"
          className="rounded-full p-0.5 hover:bg-orange-100 dark:hover:bg-orange-900/40"
          aria-label={`Remove ${label}`}
          onClick={onRemove}
        >
          <X className="h-3 w-3" aria-hidden />
        </button>
      ) : null}
    </span>
  );
}

/** "+27 more" — a searchable list of every selected campaign, instead of a wall of chips. */
function MoreCampaigns({ campaigns, hiddenCount, onRemove }) {
  const [query, setQuery] = useState("");
  const { open, toggle, shown, rootRef } = useDropdown({ onOpen: () => setQuery("") });
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? campaigns.filter((c) => c.label.toLowerCase().includes(q)) : campaigns;
  }, [campaigns, query]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="rounded-full border border-orange-200 px-2.5 py-1 text-xs font-semibold text-[#C2410C] hover:bg-orange-50 dark:border-orange-900/60 dark:hover:bg-orange-950/30"
      >
        +{hiddenCount} more
      </button>
      {open ? (
        <div
          className={cn(
            "absolute left-0 top-full z-50 mt-1 w-[min(92vw,340px)] origin-top rounded-lg border border-input bg-white p-2 shadow-lg transition duration-150 ease-out dark:bg-slate-900",
            shown ? "scale-100 opacity-100" : "scale-95 opacity-0"
          )}
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${campaigns.length} campaigns…`}
              className="h-8 pl-8 text-sm"
              aria-label="Search selected campaigns"
              autoFocus
            />
          </div>
          <ul className="mt-2 max-h-[260px] space-y-0.5 overflow-auto">
            {visible.map((c) => (
              <li
                key={c.id}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60"
              >
                <span className="min-w-0 flex-1 truncate" title={c.label}>
                  {c.label}
                </span>
                {onRemove ? (
                  <button
                    type="button"
                    className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={`Remove ${c.label}`}
                    onClick={() => onRemove(c.id)}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                ) : null}
              </li>
            ))}
            {!visible.length ? (
              <li className="px-2 py-3 text-center text-xs text-muted-foreground">No campaigns match.</li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked (http / permissions) — the URL bar still has the link.
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      title="The link keeps this selection — share it and others see the same view."
      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Link2 className="h-3.5 w-3.5" aria-hidden />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

/**
 * Selected campaigns as at most `max` chips plus "+N more".
 * campaigns: [{ id, label }]; onRemove(id) / onClearAll optional (read-only when omitted).
 */
export default function CampaignChips({
  campaigns = [],
  onRemove,
  onClearAll,
  max = 3,
  showCopyLink = false,
  className,
}) {
  if (!campaigns.length) return null;
  const shownChips = campaigns.slice(0, max);
  const hiddenCount = campaigns.length - shownChips.length;
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {shownChips.map((c) => (
        <Chip key={c.id} label={c.label} onRemove={onRemove ? () => onRemove(c.id) : undefined} />
      ))}
      {hiddenCount > 0 ? (
        <MoreCampaigns campaigns={campaigns} hiddenCount={hiddenCount} onRemove={onRemove} />
      ) : null}
      {onClearAll && campaigns.length > 1 ? (
        <button
          type="button"
          className="text-xs font-semibold text-[#C2410C] underline-offset-2 hover:underline"
          onClick={onClearAll}
        >
          Clear all
        </button>
      ) : null}
      {showCopyLink ? (
        <span className="ml-auto">
          <CopyLinkButton />
        </span>
      ) : null}
    </div>
  );
}
