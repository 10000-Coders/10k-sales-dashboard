/** Proof screenshot is optional for cash; required for UPI, bank, and card. */
export function isProofScreenshotRequired(paymentMode) {
  return paymentMode !== "cash";
}

function toCents(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100);
}

function parseDateOnly(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || "").trim());
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dateOnly(value) {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec((value || "").trim());
  return match ? match[1] : null;
}

let serverDatePromise = null;

/** Current sales-server calendar date (YYYY-MM-DD). */
export async function fetchServerDate() {
  if (!serverDatePromise) {
    serverDatePromise = import("@/axios")
      .then(({ default: axios }) => axios.get("/server-date/"))
      .then(({ data }) => {
        const date = dateOnly(data?.date);
        if (!date) throw new Error("Server date missing");
        return date;
      })
      .catch((error) => {
        serverDatePromise = null;
        throw error;
      });
  }
  return serverDatePromise;
}

/** True when the typed amount is greater than 0 and less than remaining due. */
export function isPaymentFollowUpRequired(amount, remainingDue) {
  const paidCents = toCents(amount);
  const remainingCents = toCents(remainingDue);
  if (paidCents == null || paidCents <= 0) return false;
  if (remainingCents == null || remainingCents <= 0) return false;
  return paidCents < remainingCents;
}

/** Add calendar days to a YYYY-MM-DD date. Returns YYYY-MM-DD. */
export function addCalendarDaysDate(dateStr, days) {
  const parsed = parseDateOnly(dateStr);
  if (!parsed || !Number.isInteger(days)) return null;
  const utc = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days));
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`;
}

/** Same calendar date next month, clamped for month-end. Returns YYYY-MM-DD. */
export function addOneCalendarMonthDate(dateStr) {
  const parsed = parseDateOnly(dateStr);
  if (!parsed) return null;
  let month = parsed.month + 1;
  let year = parsed.year;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  const lastDay = daysInMonth(year, month);
  const day = Math.min(parsed.day, lastDay);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

const FOLLOW_UP_DAY_START = "T00:00";
const FOLLOW_UP_DAY_END = "T23:59";
const API_MIDNIGHT_SUFFIX = "T00:00:00";
const DATETIME_LOCAL_LENGTH = 16;
const DATE_ONLY_LENGTH = 10;

export function followUpMinDateTime(dateStr) {
  return dateStr ? `${dateStr}${FOLLOW_UP_DAY_START}` : undefined;
}

export function followUpMaxDateTime(dateStr) {
  return dateStr ? `${dateStr}${FOLLOW_UP_DAY_END}` : undefined;
}

export function paymentFollowUpMinDateTime(paymentDate) {
  return followUpMinDateTime(paymentDate);
}

export function paymentFollowUpMaxDateTime(paymentDate) {
  return followUpMaxDateTime(addOneCalendarMonthDate(paymentDate));
}

/** API payload from date (YYYY-MM-DD) or datetime-local. */
export function toApiDateTime(value) {
  if (!value) return null;
  if (value.length === DATE_ONLY_LENGTH) return `${value}${API_MIDNIGHT_SUFFIX}`;
  if (value.length === DATETIME_LOCAL_LENGTH) return `${value}:00`;
  return value;
}

function requiredFollowUpDay(followUpValue) {
  const followUpStr = (followUpValue || "").trim();
  if (!followUpStr) {
    return { error: "Next payment follow-up is required." };
  }
  const followUpDay = dateOnly(followUpStr);
  if (!followUpDay || !parseDateOnly(followUpDay)) {
    return { error: "Enter a valid follow-up date and time." };
  }
  return { followUpDay };
}

/**
 * Validate a required Add payment follow-up datetime.
 * @returns {string | null} error message, or null when valid
 */
export function validateRequiredPaymentFollowUp(followUpValue, paymentDate) {
  const parsed = requiredFollowUpDay(followUpValue);
  if (parsed.error) return parsed.error;
  if (!paymentDate) return null;

  const paymentDay = dateOnly(paymentDate);
  if (!paymentDay || !parseDateOnly(paymentDay)) return null;
  if (parsed.followUpDay < paymentDay) {
    return "Next payment follow-up must be on or after the payment date.";
  }

  const maxDate = addOneCalendarMonthDate(paymentDay);
  if (maxDate && parsed.followUpDay > maxDate) {
    return "Next payment follow-up must be within one month of the payment date.";
  }
  return null;
}

export const STUDENT_ACTIVITY_FOLLOW_UP_EXEMPT_OUTCOMES = [
  "wrong_number",
  "completed",
  "dropout",
  "payment_submitted",
];

export const ACTIVITY_FOLLOW_UP_MAX_DAYS = 4;

export function studentActivityRequiresFollowUp(outcome) {
  return Boolean(outcome) && !STUDENT_ACTIVITY_FOLLOW_UP_EXEMPT_OUTCOMES.includes(outcome);
}

export function activityFollowUpMinDateTime(serverDate) {
  return followUpMinDateTime(serverDate);
}

export function activityFollowUpMaxDateTime(serverDate) {
  return followUpMaxDateTime(addCalendarDaysDate(serverDate, ACTIVITY_FOLLOW_UP_MAX_DAYS));
}

/**
 * Validate a required student-activity follow-up datetime.
 * @returns {string | null} error message, or null when valid
 */
export function validateRequiredActivityFollowUp(followUpValue, serverDate) {
  const parsed = requiredFollowUpDay(followUpValue);
  if (parsed.error) return parsed.error;
  if (!serverDate) return null;

  const serverDay = dateOnly(serverDate);
  if (!serverDay || !parseDateOnly(serverDay)) return null;
  if (parsed.followUpDay < serverDay) {
    return "Next payment follow-up must be on or after the server date.";
  }

  const maxDate = addCalendarDaysDate(serverDay, ACTIVITY_FOLLOW_UP_MAX_DAYS);
  if (maxDate && parsed.followUpDay > maxDate) {
    return `Next payment follow-up must be within ${ACTIVITY_FOLLOW_UP_MAX_DAYS} days.`;
  }
  return null;
}

/** UPI payments must include a transaction / reference ID. */
export function isTransactionIdRequired(paymentMode) {
  return paymentMode === "upi";
}

/** UPI mode → receivers with upi_id; bank/card → receivers with account number. */
export function paymentReceiversForMode(receivers, paymentMode) {
  if (!Array.isArray(receivers)) return [];
  if (paymentMode === "upi") {
    return receivers.filter((r) => (r.upi_id || "").trim());
  }
  // if (paymentMode === "bank" || paymentMode === "card") {
  //   return receivers.filter((r) => (r.account || "").trim());
  // }
  return receivers;
}
