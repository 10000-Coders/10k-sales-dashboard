/** All students table status and follow-up filter options. Values match GET /students/. */

export const STUDENT_DISPLAY_STATUS_FILTER_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "due", label: "Due" },
  { value: "verification_pending", label: "Verification Pending" },
  { value: "paid", label: "Paid" },
];

export const STUDENT_FOLLOW_UP_FILTER_OPTIONS = [
  { value: "", label: "All follow-ups" },
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "upcoming", label: "Upcoming" },
  { value: "none", label: "No follow-up" },
];
