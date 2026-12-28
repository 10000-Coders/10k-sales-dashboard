"use client";

import { Button } from "@/components/ui/button";

/** Same "Showing X–Y of Z" + Previous/Next shape as LeadReassignClient's pager. */
export default function CampaignsPager({ page, pageSize, count, onPageChange, loading = false }) {
  const totalPages = Math.max(1, Math.ceil(count / pageSize));
  const rangeFrom = count === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeTo = Math.min(page * pageSize, count);

  return (
    <div className="flex items-center justify-between text-sm text-muted-foreground">
      <span>
        Showing {rangeFrom}–{rangeTo} of {count}
      </span>
      {totalPages > 1 ? (
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page <= 1 || loading}
            onClick={() => onPageChange(Math.max(1, page - 1))}
          >
            Previous
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page >= totalPages || loading}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}
