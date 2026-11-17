"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { LEAD_STATUS_STYLES } from "@/constants/leadStatus";

export const CHANNEL_LABEL = {
  instant_form: "Instant Form",
  whatsapp_ad: "WhatsApp Ad",
  whatsapp: "WhatsApp",
};

function formatWhen(value) {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CampaignsLeadTable({
  leads,
  loading,
  selectedIds,
  onToggle,
  onToggleAll,
  showAssignCheckbox,
  showOwnerColumn = true,
  emptyText,
}) {
  const assignable = leads.filter((l) => l.assignable);
  const allChecked =
    assignable.length > 0 && assignable.every((l) => selectedIds.has(l.id));

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }
  if (!leads.length) {
    return (
      <p className="px-2 py-16 text-center text-sm text-muted-foreground">{emptyText}</p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {showAssignCheckbox ? (
              <TableHead className="w-12">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-input"
                  checked={allChecked}
                  onChange={onToggleAll}
                  aria-label="Select all assignable"
                />
              </TableHead>
            ) : null}
            <TableHead>Name</TableHead>
            <TableHead>Mobile</TableHead>
            <TableHead>Type</TableHead>
            {showOwnerColumn ? <TableHead>Owner</TableHead> : null}
            <TableHead>Received</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.map((lead) => (
            <TableRow key={lead.id}>
              {showAssignCheckbox ? (
                <TableCell>
                  {lead.assignable ? (
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-input"
                      checked={selectedIds.has(lead.id)}
                      onChange={() => onToggle(lead.id)}
                    />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              ) : null}
              <TableCell>
                <div className="font-medium text-foreground">{lead.name}</div>
                {lead.status ? (
                  <span
                    className={cn(
                      "mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium",
                      LEAD_STATUS_STYLES?.[lead.status] || "bg-muted text-muted-foreground"
                    )}
                  >
                    {lead.status}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="tabular-nums text-muted-foreground">{lead.mobile}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {CHANNEL_LABEL[lead.meta_channel] || lead.meta_channel}
              </TableCell>
              {showOwnerColumn ? (
                <TableCell className="text-sm text-muted-foreground">
                  {lead.sales_person_name || "—"}
                  {lead.in_queue ? (
                    <span className="ml-2 text-[10px] font-medium text-amber-700">Waiting</span>
                  ) : null}
                </TableCell>
              ) : null}
              <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                {formatWhen(lead.meta_ingested_at || lead.created_at)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
