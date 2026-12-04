/**
 * Shared WATI constants for the Sales Dashboard.
 *
 * Values marked "backend" mirror 10k-sales-backend/sales/wati_constants.py (or settings.py)
 * and must change together with it.
 */

/** Timezone of the WATI account: campaigns are bucketed by this calendar day (backend WATI_TIMEZONE). */
export const WATI_TIME_ZONE = process.env.NEXT_PUBLIC_WATI_TIME_ZONE || "Asia/Kolkata";

/** Locale for WATI dates and numbers (en-IN → 1,00,000 grouping). */
export const WATI_LOCALE = process.env.NEXT_PUBLIC_WATI_LOCALE || "en-IN";

/** Most campaigns that can be combined at once (backend MAX_SELECTED_CAMPAIGNS). */
export const MAX_SELECTED_CAMPAIGNS = 100;

/** Reply filter value for "typed a message" (backend TEXT_REPLY_OPTION). */
export const TEXT_REPLY_OPTION = "__text__";

/** `scope=period`: every campaign in the date range (backend PERIOD_SCOPE). */
export const PERIOD_SCOPE = "period";

/**
 * Longest date range (calendar days, both ends counted) the WATI API accepts — backend
 * WATI_MAX_RANGE_DAYS. 31 covers WATI's "Last 30 days" (today−30..today) and any full month.
 */
export const WATI_MAX_RANGE_DAYS = 31;

function addDays(ymd, days) {
  const [y, m, d] = String(ymd).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Keep a YYYY-MM-DD range valid: from <= to, and at most WATI_MAX_RANGE_DAYS days.
 * The end the user just changed (`edited`: "from" | "to") wins; the other end follows.
 */
export function clampWatiRange(from, to, edited = "to") {
  if (!from || !to) return { from, to };
  let nextFrom = from;
  let nextTo = to;
  if (edited === "from") {
    if (nextTo < nextFrom) nextTo = nextFrom;
    const maxTo = addDays(nextFrom, WATI_MAX_RANGE_DAYS - 1);
    if (nextTo > maxTo) nextTo = maxTo;
  } else {
    if (nextFrom > nextTo) nextFrom = nextTo;
    const minFrom = addDays(nextTo, -(WATI_MAX_RANGE_DAYS - 1));
    if (nextFrom < minFrom) nextFrom = minFrom;
  }
  return { from: nextFrom, to: nextTo };
}

/** Campaign name rules (backend CAMPAIGN_NAME_MIN_LENGTH; enforced on both sides). */
export const CAMPAIGN_NAME_MIN_LENGTH = 3;

/**
 * Safety stop when paging the campaigns overview (100 per page). Matches the backend's
 * WATI_BROADCAST_MAX_PAGES default, so the dashboard never shows fewer campaigns than
 * the backend can return.
 */
export const WATI_OVERVIEW_MAX_PAGES = 10;

/** Roles allowed to use WATI campaigns (backend IsManagerOrSuperAdmin). */
export const WATI_ROLES = ["manager", "super_admin"];

export function canUseWati(role) {
  return WATI_ROLES.includes(role);
}

/** Display labels for the per-recipient WA response bucket (backend RESPONSE_BUCKETS). */
export const WA_RESPONSE_LABELS = {
  responded: "Responded",
  not_responded: "Not responded",
  failed: "Failed",
  not_delivered: "Not delivered",
};

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: WATI_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** YYYY-MM-DD calendar day of an instant in the WATI timezone (viewer's timezone ignored). */
export function watiDayKey(iso) {
  if (!iso) return "";
  const ms = Date.parse(String(iso));
  if (Number.isNaN(ms)) return String(iso).slice(0, 10);
  return dayKeyFormatter.format(ms);
}
