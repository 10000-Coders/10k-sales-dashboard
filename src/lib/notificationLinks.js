/** Build leads-list href with transfer filters from a SalesNotification payload. */
export function hrefForTransferNotification(item) {
  const payload = item?.payload || {};
  const filters = payload.filters && typeof payload.filters === "object" ? payload.filters : {};
  const fromGroups = Array.isArray(payload.from_groups) ? payload.from_groups : [];
  const params = new URLSearchParams();

  // When a transfer_batch id is available, use it as the primary filter.
  // This shows exactly the leads from this transfer, no overdue leads from earlier transfers.
  const transferBatch = filters.transfer_batch || payload.transfer_batch || "";
  if (transferBatch) {
    params.set("transfer_batch", transferBatch);
  }

  params.set("is_transferred", filters.is_transferred || "true");

  const fallbackFromId =
    payload.from_sales_person_id != null
      ? String(payload.from_sales_person_id)
      : fromGroups.length === 1 && fromGroups[0]?.from_sales_person_id != null
        ? String(fromGroups[0].from_sales_person_id)
        : "";

  const transferredFrom = filters.transferred_from || fallbackFromId;
  const transferredTo =
    filters.transferred_to ||
    (payload.to_sales_person_id != null ? String(payload.to_sales_person_id) : "");
  const person =
    filters.person ||
    (payload.to_sales_person_id != null ? String(payload.to_sales_person_id) : "");

  if (transferredFrom) params.set("transferred_from", transferredFrom);
  if (transferredTo) params.set("transferred_to", transferredTo);
  if (person) params.set("person", person);

  const qs = params.toString();
  return qs ? `/leads?${qs}` : "/leads";
}

export function formatNotificationTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
