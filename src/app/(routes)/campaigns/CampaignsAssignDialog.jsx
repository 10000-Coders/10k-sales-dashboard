"use client";

import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { LEAD_SOURCE_VALUES } from "@/constants/leadInquirySource";

const SELECT_CLASS =
  "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const SMM_OPTIONS = [
  { value: "", label: "Who ran these ads? (SMM)" },
  ...LEAD_SOURCE_VALUES.filter((o) => String(o.value).startsWith("meta_")),
];

export default function CampaignsAssignDialog({
  open,
  count,
  counselors,
  toPersonId,
  setToPersonId,
  smmSource,
  setSmmSource,
  transferring,
  onClose,
  onConfirm,
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-dialog-title"
        className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg"
      >
        <h2 id="assign-dialog-title" className="text-lg font-semibold text-foreground">
          Assign {count} lead{count === 1 ? "" : "s"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Send Instant Form leads to a counselor and tag which SMM person ran the ads.
        </p>
        <div className="mt-5 space-y-4">
          <label className="block space-y-1.5 text-sm font-medium text-foreground">
            Counselor
            <select
              className={SELECT_CLASS}
              value={toPersonId}
              onChange={(e) => setToPersonId(e.target.value)}
            >
              <option value="">Select counselor</option>
              {counselors.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5 text-sm font-medium text-foreground">
            SMM source
            <select
              className={SELECT_CLASS}
              value={smmSource}
              onChange={(e) => setSmmSource(e.target.value)}
            >
              {SMM_OPTIONS.map((o) => (
                <option key={o.value || "blank"} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={transferring}>
            Cancel
          </Button>
          <Button type="button" onClick={onConfirm} disabled={transferring} className="gap-2">
            {transferring ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Confirm assign
          </Button>
        </div>
      </div>
    </div>
  );
}
