const ACCESS_KEY = "sales_access_token";
const LEGACY_KEYS = ["sales_refresh_token"];

function purgeLegacy() {
  if (typeof window === "undefined") return;
  try {
    LEGACY_KEYS.forEach((k) => window.localStorage.removeItem(k));
  } catch (_) {}
}

export function setTokens({ access }) {
  if (typeof window === "undefined") return;
  try {
    if (access) {
      window.localStorage.setItem(ACCESS_KEY, access);
    } else {
      window.localStorage.removeItem(ACCESS_KEY);
    }
  } catch (_) {}
  purgeLegacy();
}

export function getAccessToken() {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(ACCESS_KEY) || "";
  } catch (_) {
    return "";
  }
}

export function clearTokens() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ACCESS_KEY);
  } catch (_) {}
  purgeLegacy();
}
