"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ArrowLeft, ChevronRight, Loader2, Search } from "lucide-react";
import CampaignsLeadTable from "./CampaignsLeadTable";

const CHANNEL_FILTERS = [
  { key: "", label: "All" },
  { key: "instant_form", label: "Instant Form" },
  { key: "whatsapp_ad", label: "WhatsApp Ads" },
  { key: "whatsapp_organic", label: "WhatsApp (organic)" },
];

export default function CampaignsBrowseSection({
  tree,
  treeLoading,
  leads,
  leadsLoading,
  leadsCount,
  path,
  setPath,
  channel,
  setChannel,
  showLeadsAtLevel,
  setShowLeadsAtLevel,
  showLeadsInBrowse,
  search,
  setSearch,
  selectedIds,
  onToggle,
  onToggleAll,
  assignableSelected,
  assignableLeads,
  transferCountInput,
  setTransferCountInput,
  onOpenAssignDialog,
}) {
  const camp = path[0];
  const adset = path[1];
  const ad = path[2];

  let browseRows = [];
  let browseLevel = "campaign";
  if (!camp) {
    browseLevel = "campaign";
    browseRows = tree.campaigns || [];
  } else if (!adset) {
    browseLevel = "adset";
    browseRows = camp.adsets || [];
  } else if (!ad) {
    browseLevel = "ad";
    browseRows = adset.ads || [];
  } else {
    browseLevel = "leads";
  }

  const drillInto = (row) => {
    setShowLeadsAtLevel(false);
    if (browseLevel === "campaign") {
      setPath([{ id: row.id, name: row.name, adsets: row.adsets }]);
    } else if (browseLevel === "adset") {
      setPath([camp, { id: row.id, name: row.name, ads: row.ads }]);
    } else if (browseLevel === "ad") {
      setPath([camp, adset, { id: row.id, name: row.name }]);
    }
  };

  const goBack = () => {
    setPath((p) => p.slice(0, -1));
  };

  const emptyMessage = "No campaigns with Meta leads yet.";

  return (
    <section className="space-y-4">
      {/* Channel filter */}
      <div className="inline-flex flex-wrap rounded-lg border border-border bg-card p-0.5">
        {CHANNEL_FILTERS.map((f) => (
          <button
            key={f.key || "all"}
            type="button"
            onClick={() => setChannel(f.key)}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium transition-colors",
              channel === f.key
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Breadcrumb */}
      <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label="Campaign path">
        <button
          type="button"
          className={cn(
            "rounded px-1.5 py-0.5 font-medium",
            path.length === 0 ? "text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
          onClick={() => setPath([])}
        >
          All campaigns
        </button>
        {path.map((node, i) => (
          <span key={`${node.id}-${i}`} className="flex items-center gap-1">
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            <button
              type="button"
              className={cn(
                "max-w-[200px] truncate rounded px-1.5 py-0.5 font-medium",
                i === path.length - 1
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
              onClick={() => setPath(path.slice(0, i + 1))}
            >
              {node.name}
            </button>
          </span>
        ))}
      </nav>

      {path.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" className="gap-1 -ml-2" onClick={goBack}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          {path.length < 3 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setShowLeadsAtLevel(true)}>
              View leads at this level
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Organic WhatsApp has no campaign/ad attribution at all, so its leads
          land under "Unattributed / unknown" in the tree below rather than
          producing an empty tree — explain that every time this filter is
          active, not only when the tree happens to be empty. */}
      {channel === "whatsapp_organic" ? (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Organic WhatsApp chats aren't linked to an ad — see the WhatsApp tab for the full organic
          list. Any shown below are grouped under "Unattributed / unknown".
        </p>
      ) : null}

      {/* Hierarchy list */}
      {browseLevel !== "leads" && browseLevel !== "ad" ? (
        treeLoading ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : !browseRows.length ? (
          <p className="py-16 text-center text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3">
                    {browseLevel === "campaign" ? "Campaign" : browseLevel === "adset" ? "Ad set" : "Ad"}
                  </th>
                  <th className="px-4 py-3 text-right tabular-nums">Leads</th>
                  <th className="w-10 px-2" />
                </tr>
              </thead>
              <tbody>
                {browseRows.map((row) => (
                  <tr
                    key={row.id || row.name}
                    className="cursor-pointer border-b border-border/70 last:border-0 hover:bg-muted/40"
                    onClick={() => drillInto(row)}
                  >
                    <td className="px-4 py-3.5 font-medium text-foreground">{row.name}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-muted-foreground">
                      {row.lead_count}
                    </td>
                    <td className="px-2 text-muted-foreground">
                      <ChevronRight className="h-4 w-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {/* At ad-set level also allow opening ads; at ad level show leads. */}
      {browseLevel === "ad" ? (
        !browseRows.length ? (
          <p className="py-12 text-center text-sm text-muted-foreground">No ads in this ad set.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3">Ad</th>
                  <th className="px-4 py-3 text-right">Leads</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {browseRows.map((row) => (
                  <tr
                    key={row.id || row.name}
                    className="cursor-pointer border-b border-border/70 last:border-0 hover:bg-muted/40"
                    onClick={() => drillInto(row)}
                  >
                    <td className="px-4 py-3.5 font-medium">{row.name}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-muted-foreground">
                      {row.lead_count}
                    </td>
                    <td className="px-2 text-muted-foreground">
                      <ChevronRight className="h-4 w-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {/* Leads at current drill (campaign / adset / ad) — show when path has selection */}
      {showLeadsInBrowse ? (
        <div className="space-y-3 pt-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-semibold text-foreground">
              Leads here
              <span className="ml-2 font-normal text-muted-foreground">({leadsCount})</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search"
                  className="h-9 pl-8"
                />
              </div>
              {assignableSelected.length > 0 ? (
                <Button type="button" size="sm" onClick={onOpenAssignDialog}>
                  Assign ({assignableSelected.length})
                </Button>
              ) : null}
            </div>
          </div>

          {assignableLeads.length > 0 ? (
            <div className="flex flex-col gap-1">
              <label htmlFor="browse-transfer-count" className="text-xs font-medium text-muted-foreground">
                Select first N on this page
              </label>
              <input
                id="browse-transfer-count"
                type="number"
                min="1"
                max={assignableLeads.length}
                value={transferCountInput}
                onChange={(e) => setTransferCountInput(e.target.value)}
                className="h-9 w-40 rounded-md border border-input bg-background px-3 py-1 text-sm"
                placeholder={`Max ${assignableLeads.length}`}
              />
            </div>
          ) : null}

          <CampaignsLeadTable
            leads={leads}
            loading={leadsLoading}
            selectedIds={selectedIds}
            onToggle={onToggle}
            onToggleAll={onToggleAll}
            showAssignCheckbox={assignableLeads.length > 0}
            emptyText="No leads under this selection."
          />
        </div>
      ) : null}
    </section>
  );
}
