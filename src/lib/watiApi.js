import axios from "@/axios";

export function fetchWatiHealth() {
  return axios.get("/wati/health/");
}

export function fetchWatiSettings() {
  return axios.get("/wati/settings/");
}

export function saveWatiSettings(payload) {
  return axios.put("/wati/settings/", payload);
}

export function fetchWatiOverview(params) {
  return axios.get("/wati/overview/", { params });
}

export function fetchWatiTemplatesReport(params) {
  return axios.get("/wati/templates-report/", { params });
}

export function fetchWatiMonthlyReport(months = 6) {
  return axios.get("/wati/monthly-report/", { params: { months } });
}

export function downloadWatiMonthlyCsv(month) {
  return axios.get("/wati/monthly-report/export/", {
    params: month ? { month } : {},
    responseType: "blob",
  });
}

export function fetchWatiSourceTemplates() {
  return axios.get("/wati/source-templates/");
}

export function saveWatiSourceTemplates(rows) {
  return axios.put("/wati/source-templates/", rows);
}

export function fetchWatiTemplates(refresh = false) {
  return axios.get("/wati/templates/", { params: refresh ? { refresh: 1 } : {} });
}

export function fetchWatiResendSegments() {
  return axios.get("/wati/resend/segments/");
}

export function fetchWatiResendLeads(params) {
  return axios.get("/wati/resend/leads/", { params });
}

export function postWatiResend(payload) {
  return axios.post("/wati/resend/", payload);
}
