import {
  ACTIVITY_FOLLOW_UP_MAX_DAYS,
  STUDENT_ACTIVITY_FOLLOW_UP_EXEMPT_OUTCOMES,
} from "@/constants/studentActivity";

export {
  ACTIVITY_FOLLOW_UP_MAX_DAYS,
  STUDENT_ACTIVITY_FOLLOW_UP_EXEMPT_OUTCOMES,
};

/** Proof screenshot is optional for cash; required for UPI, bank, and card. */
export function isProofScreenshotRequired(paymentMode) {
  return paymentMode !== "cash";
}

function toCents(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100);
}

/** Amounts in the database/API are stored divided by 10. Forms still accept the full rupee amount. */
export const STORED_AMOUNT_DIVISOR = 10;

/** Convert a typed full rupee amount to the stored scale (20000 → 2000). */
export function toStoredAmount(entered) {
  const num = Number(entered);
  if (!Number.isFinite(num)) return null;
  return Math.round((num / STORED_AMOUNT_DIVISOR) * 100) / 100;
}

/** Convert a stored amount back to the full rupee amount used in forms (3000 → 30000). */
export function toFullAmount(saved) {
  const num = Number(saved);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * STORED_AMOUNT_DIVISOR * 100) / 100;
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

let studentActivityFollowUpConfig = {
  maxDays: ACTIVITY_FOLLOW_UP_MAX_DAYS,
  exemptOutcomes: [...STUDENT_ACTIVITY_FOLLOW_UP_EXEMPT_OUTCOMES],
};

function applyStudentActivityFollowUpConfig(data) {
  const maxDays = Number(data?.student_activity_follow_up_max_days);
  if (Number.isInteger(maxDays) && maxDays > 0) {
    studentActivityFollowUpConfig.maxDays = maxDays;
  }
  if (Array.isArray(data?.student_activity_follow_up_exempt_outcomes)) {
    studentActivityFollowUpConfig.exemptOutcomes = data.student_activity_follow_up_exempt_outcomes
      .map((value) => String(value || "").trim())
      .filter(Boolean);
  }
}

export function getActivityFollowUpMaxDays() {
  return studentActivityFollowUpConfig.maxDays;
}

/** Current sales-server calendar date (YYYY-MM-DD). Also applies student follow-up rules from the same response. */
export async function fetchServerDate() {
  if (!serverDatePromise) {
    serverDatePromise = import("@/axios")
      .then(({ default: axios }) => axios.get("/server-date/"))
      .then(({ data }) => {
        applyStudentActivityFollowUpConfig(data);
        applyServerClock(data);
        const date = dateOnly(data?.date);
        if (!date) throw new Error("Server date missing");
        return date;
      })
      .catch((error) => {
        serverDatePromise = null;
        throw error;
      });
  }
  const fetchedDate = await serverDatePromise;
  // The response is cached, so read today from the running clock, not from the cached date.
  return currentServerDate() ?? fetchedDate;
}

/** True when the typed amount is greater than 0 and less than remaining due. */
export function isPaymentFollowUpRequired(amount, remainingDue) {
  const paidCents = toCents(amount);
  const remainingCents = toCents(remainingDue);
  if (paidCents == null || paidCents <= 0) return false;
  if (remainingCents == null || remainingCents <= 0) return false;
  return paidCents < remainingCents;
}

/**
 * Divide a typed payment by 10, then compare it with remaining due already stored on that scale.
 * Example: entered 20000 → 2000, pending 3000 → follow-up is required.
 */
export function isEnteredPaymentFollowUpRequired(enteredAmount, storedRemainingDue) {
  return isPaymentFollowUpRequired(toStoredAmount(enteredAmount), storedRemainingDue);
}

/** True when a typed payment, after divide-by-10, is greater than a stored remaining amount. */
export function enteredAmountExceedsStored(enteredAmount, storedAmount) {
  const storedEntered = toStoredAmount(enteredAmount);
  const stored = Number(storedAmount);
  if (storedEntered == null || !Number.isFinite(stored)) return false;
  return storedEntered > stored;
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
const SERVER_TIME_ZONE = "Asia/Kolkata";
const SERVER_UTC_OFFSET = "+05:30";
const MINUTE_MS = 60 * 1000;

let serverClock = {
  nowMs: null,
  fetchedAtMs: null,
};

function applyServerClock(data) {
  const parsed = Date.parse(data?.datetime);
  if (!Number.isFinite(parsed)) return;
  serverClock = {
    nowMs: parsed,
    fetchedAtMs: Date.now(),
  };
}

function currentServerNowMs() {
  if (serverClock.nowMs == null || serverClock.fetchedAtMs == null) return null;
  return serverClock.nowMs + (Date.now() - serverClock.fetchedAtMs);
}

function kolkataDateTimeLocalFromMs(ms) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SERVER_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(ms));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = values.hour === "24" ? "00" : values.hour;
  return `${values.year}-${values.month}-${values.day}T${hour}:${values.minute}`;
}

function parseKolkataDateTimeLocal(value) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec((value || "").trim());
  if (!match) return null;
  const parsed = new Date(`${match[1]}T${match[2]}:${match[3]}:00${SERVER_UTC_OFFSET}`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Today in the server time zone (YYYY-MM-DD), or null before the server clock is known. */
export function currentServerDate() {
  const serverNowMs = currentServerNowMs();
  return serverNowMs == null ? null : dateOnly(kolkataDateTimeLocalFromMs(serverNowMs));
}

function nextMinuteMs(ms) {
  return Math.floor(ms / MINUTE_MS) * MINUTE_MS + MINUTE_MS;
}

function laterDateTimeLocal(first, second) {
  if (!first) return second;
  if (!second) return first;
  return first > second ? first : second;
}

function futureFollowUpMinDateTime() {
  const serverNowMs = currentServerNowMs();
  if (serverNowMs == null) return undefined;
  return kolkataDateTimeLocalFromMs(nextMinuteMs(serverNowMs));
}

export function validateFutureFollowUpDateTime(followUpValue) {
  const trimmed = (followUpValue || "").trim();
  if (!trimmed) return null;
  const followUpAt = parseKolkataDateTimeLocal(trimmed);
  if (!followUpAt) {
    return "Enter a valid follow-up date and time.";
  }
  const serverNowMs = currentServerNowMs();
  if (serverNowMs != null && followUpAt.getTime() <= serverNowMs) {
    return "Next payment follow-up must be in the future.";
  }
  return null;
}

export function followUpMinDateTime(dateStr) {
  return dateStr ? `${dateStr}${FOLLOW_UP_DAY_START}` : undefined;
}

export function followUpMaxDateTime(dateStr) {
  return dateStr ? `${dateStr}${FOLLOW_UP_DAY_END}` : undefined;
}

export function paymentFollowUpMinDateTime(paymentDate) {
  return laterDateTimeLocal(followUpMinDateTime(dateOnly(paymentDate)), futureFollowUpMinDateTime());
}

/** Last allowed follow-up day: one month from the payment date or today, whichever is later. */
function paymentFollowUpMaxDate(paymentDate) {
  const paymentDay = dateOnly(paymentDate);
  if (!paymentDay) return null;
  return addOneCalendarMonthDate(laterDateTimeLocal(paymentDay, currentServerDate()));
}

export function paymentFollowUpMaxDateTime(paymentDate) {
  return followUpMaxDateTime(paymentFollowUpMaxDate(paymentDate));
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
 * Validate a required payment follow-up datetime. Matches the backend create and update rules.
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

  const maxDate = paymentFollowUpMaxDate(paymentDay);
  if (maxDate && parsed.followUpDay > maxDate) {
    return "Next payment follow-up must be within one month of the payment date or today, whichever is later.";
  }
  return validateFutureFollowUpDateTime(followUpValue);
}

export function studentActivityRequiresFollowUp(outcome) {
  return Boolean(outcome) && !studentActivityFollowUpConfig.exemptOutcomes.includes(outcome);
}

export function activityFollowUpMinDateTime(serverDate) {
  return futureFollowUpMinDateTime() ?? followUpMinDateTime(serverDate);
}

export function activityFollowUpMaxDateTime(serverDate) {
  return followUpMaxDateTime(addCalendarDaysDate(serverDate, getActivityFollowUpMaxDays()));
}

/**
 * Validate a required student-activity follow-up datetime.
 * @returns {string | null} error message, or null when valid
 */
export function validateRequiredActivityFollowUp(followUpValue, serverDate) {
  const parsed = requiredFollowUpDay(followUpValue);
  if (parsed.error) return parsed.error;

  const followUpAt = parseKolkataDateTimeLocal(followUpValue);
  if (!followUpAt) {
    return "Enter a valid follow-up date and time.";
  }

  const serverNowMs = currentServerNowMs();
  if (serverNowMs != null && followUpAt.getTime() <= serverNowMs) {
    return "Next payment follow-up must be in the future.";
  }

  if (!serverDate) return null;

  const serverDay = dateOnly(serverDate);
  if (!serverDay || !parseDateOnly(serverDay)) return null;
  if (parsed.followUpDay < serverDay) {
    return "Next payment follow-up must be on or after the server date.";
  }

  const maxDays = getActivityFollowUpMaxDays();
  const maxDate = addCalendarDaysDate(serverDay, maxDays);
  if (maxDate && parsed.followUpDay > maxDate) {
    return `Next payment follow-up must be within ${maxDays} days.`;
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
