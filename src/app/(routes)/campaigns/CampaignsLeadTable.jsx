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
import { FaWhatsapp } from "react-icons/fa";
import { Button } from "@/components/ui/button";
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
  onOpenChat = null,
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
            {onOpenChat ? <TableHead className="w-24">Message</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.map((lead) => {
            return (
              <TableRow key={lead.id}>
                {showAssignCheckbox ? (
                  <TableCell>
                    {lead.assignable ? (
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-input"
                        checked={selectedIds.has(lead.id)}
                        onChange={() => onToggle(lead.id)}
                        onClick={(e) => e.stopPropagation()}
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
                  <div>{CHANNEL_LABEL[lead.meta_channel] || lead.meta_channel || lead.source || "CRM lead"}</div>
                  {lead.meta_campaign_name || lead.meta_campaign_id || lead.meta_ad_name || lead.meta_ad_id ? (
                    <div className="mt-0.5 max-w-[240px] truncate text-xs text-muted-foreground/80">
                      {[
                        lead.meta_campaign_name ||
                          (lead.meta_campaign_id ? `Campaign ID ${lead.meta_campaign_id}` : null),
                        lead.meta_ad_name || (lead.meta_ad_id ? `Ad ID ${lead.meta_ad_id}` : null),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  ) : null}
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
                {onOpenChat ? (
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="View WhatsApp chat"
                      className="h-11 w-11 text-[#00a884] hover:bg-[#00a884]/10 hover:text-[#00a884] [&_svg]:size-7"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenChat(lead);
                      }}
                    >
                      <FaWhatsapp />
                      <span className="sr-only">View WhatsApp chat</span>
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
