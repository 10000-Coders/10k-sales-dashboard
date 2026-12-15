const STATUS_LABELS = {
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
  failed: "Failed",
  not_sent: "Not sent",
  new: "Waiting to send",
  pending: "Waiting to send",
  sending: "Waiting to send",
  retrying: "Retrying",
  unknown: "Could not confirm",
};

const REASON_LABELS = {
  auto_send_off: "Auto-send is off",
  no_template: "No template for this source",
  invalid_phone: "Invalid mobile number",
  excluded_status: "Lead is already closed",
  limit_reached: "Monthly WhatsApp limit reached",
};

export const WATI_STATUS_FILTERS = [
  { value: "", label: "All WATI statuses" },
  { value: "sent", label: "Sent" },
  { value: "delivered", label: "Delivered" },
  { value: "read", label: "Read" },
  { value: "failed", label: "Failed" },
  { value: "not_sent", label: "Not sent" },
  { value: "new,pending,sending", label: "Waiting" },
  { value: "retrying", label: "Retrying" },
  { value: "unknown", label: "Could not confirm" },
];

export const WATI_RESPONSE_FILTERS = [
  { value: "", label: "All replies" },
  { value: "button", label: "Button reply" },
  { value: "text", label: "Typed reply" },
  { value: "none", label: "No reply" },
];

export function watiStatusLabel(status) {
  if (!status || status === "not_sent") return "Not sent";
  return STATUS_LABELS[status] || status.replace(/_/g, " ");
}

export function watiReasonLabel(reason) {
  if (!reason) return "";
  return REASON_LABELS[reason] || reason;
}

export function watiReplyLabel(wati, { short = false } = {}) {
  if (!wati) return "—";
  const text = (wati.response_text || "").trim();
  if (!text && !wati.response_kind) return "—";
  if (!short || text.length <= 42) return text || "—";
  return `${text.slice(0, 42)}…`;
}

export function watiStatusClass(status) {
  if (status === "sent" || status === "delivered" || status === "read") {
    return "bg-emerald-100 text-emerald-800";
  }
  if (!status || status === "failed" || status === "not_sent") {
    return "bg-red-100 text-red-800";
  }
  if (status === "retrying") return "bg-amber-100 text-amber-800";
  if (status === "new" || status === "pending" || status === "sending") {
    return "bg-sky-100 text-sky-800";
  }
  return "bg-muted text-muted-foreground";
}

export function formatWatiTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function templateParamNames(template) {
  const params = Array.isArray(template?.params) ? template.params : [];
  return params
    .map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object") {
        return String(item.name || item.paramName || item.key || "").trim();
      }
      return "";
    })
    .filter(Boolean);
}

function istParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

export function istToday() {
  return istParts().date;
}

export function shiftIstDate(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return utc.toISOString().slice(0, 10);
}

export function periodRange(preset) {
  const today = istToday();
  if (preset === "today") return { date_from: today, date_to: today };
  if (preset === "yesterday") {
    const yesterday = shiftIstDate(today, -1);
    return { date_from: yesterday, date_to: yesterday };
  }
  if (preset === "week") {
    const [year, month, day] = today.split("-").map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const mondayOffset = weekday === 0 ? 6 : weekday - 1;
    return { date_from: shiftIstDate(today, -mondayOffset), date_to: today };
  }
  if (preset === "last_month") {
    const [year, month] = today.split("-").map(Number);
    const start = new Date(Date.UTC(year, month - 2, 1));
    const end = new Date(Date.UTC(year, month - 1, 0));
    return {
      date_from: start.toISOString().slice(0, 10),
      date_to: end.toISOString().slice(0, 10),
    };
  }
  return { date_from: `${today.slice(0, 8)}01`, date_to: today };
}

function timeToMinutes(value) {
  const [hour, minute] = String(value || "00:00").split(":").map(Number);
  return (hour || 0) * 60 + (minute || 0);
}

export function quietHoursActive(settings) {
  if (!settings?.quiet_hours_enabled) return false;
  const start = timeToMinutes(settings.quiet_start || "21:00");
  const end = timeToMinutes(settings.quiet_end || "08:30");
  const current = istParts().minutes;
  if (start > end) return current >= start || current < end;
  return current >= start && current < end;
}

export function formatClock(value) {
  const [hourText, minuteText] = String(value || "").split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return value || "";
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}
