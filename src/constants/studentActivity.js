/** Student activity outcomes and follow-up defaults. Backend `/server-date/` is the live source of follow-up rules. */

export const STUDENT_ACTIVITY_OUTCOMES = [
  { value: "not_answered", label: "Not Answered" },
  { value: "callback", label: "Callback Scheduled" },
  { value: "pending_reminder", label: "Pending Amount — Reminded" },
  { value: "payment_promised", label: "Promised to Pay" },
  { value: "partial_discussed", label: "Partial Payment Discussed" },
  { value: "payment_submitted", label: "Payment Submitted (Proof Pending)" },
  { value: "cannot_pay_now", label: "Cannot Pay Now" },
  { value: "refused_payment", label: "Refused to Pay" },
  { value: "wrong_number", label: "Wrong Number" },
  { value: "completed", label: "Completed" },
  { value: "dropout", label: "Drop Out" },
  { value: "other", label: "Other" },
];

export const STUDENT_OUTCOME_LABELS = Object.fromEntries(
  STUDENT_ACTIVITY_OUTCOMES.map((outcome) => [outcome.value, outcome.label])
);

/** Fallback only. Prefer the list returned by `/server-date/`. */
export const STUDENT_ACTIVITY_FOLLOW_UP_EXEMPT_OUTCOMES = [
  "completed",
  "dropout",
];

/** Fallback only. Prefer `student_activity_follow_up_max_days` from `/server-date/`. */
export const ACTIVITY_FOLLOW_UP_MAX_DAYS = 4;

export const STUDENT_ACTIVITY_NOTES_MAX_LENGTH = 200;

/** Emails allowed to edit enrolled student details. */
export const STUDENT_DETAILS_EDIT_EMAILS = [
  "varshini10kcoders@gmail.com",
  "sridhar10kcoders@gmail.com",
  "subbareddyarikatla8@gmail.com",
];

export function formatStudentOutcome(outcome, outcomeLabel) {
  if (outcomeLabel) return outcomeLabel;
  if (outcome && STUDENT_OUTCOME_LABELS[outcome]) return STUDENT_OUTCOME_LABELS[outcome];
  return outcome ? outcome.replace(/_/g, " ") : "—";
}

export function canEditStudentDetails(email) {
  return STUDENT_DETAILS_EDIT_EMAILS.includes((email || "").toLowerCase());
}
