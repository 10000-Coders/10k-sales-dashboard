/**
 * Access token lives in memory only (never localStorage/sessionStorage).
 * Refresh token is an HttpOnly cookie set by the API — never stored in JS.
 * After a page reload the token is gone; the app restores it with a silent
 * refresh (see withPrivateAuth).
 */

const LEGACY_KEYS = ["sales_access_token", "sales_refresh_token"];

let memoryAccess = "";

function purgeLegacyStorage() {
  if (typeof window === "undefined") return;
  try {
    LEGACY_KEYS.forEach((k) => window.localStorage.removeItem(k));
  } catch (_) {
    /* ignore */
  }
}

/** @deprecated refresh arg ignored — kept for call-site compatibility */
export function setTokens({ access }) {
  memoryAccess = access || "";
  purgeLegacyStorage();
}

export function getAccessToken() {
  return memoryAccess;
}

export function clearTokens() {
  memoryAccess = "";
  purgeLegacyStorage();
}
