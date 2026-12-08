/**
 * Safe handling of WATI media in the dashboard.
 *
 * WhatsApp media comes from outside contacts. A blob: URL runs in the dashboard's own
 * origin, so an HTML / SVG "attachment" opened from one could read the logged-in
 * session. Only the types below may ever be shown inline; everything else becomes a
 * plain binary download. Mirrors SAFE_INLINE_MEDIA_TYPES in
 * 10k-sales-backend/sales/wati_constants.py (the backend enforces it too).
 */

export const SAFE_INLINE_MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/3gpp",
  "audio/ogg",
  "audio/mpeg",
  "audio/aac",
  "audio/amr",
  "audio/mp4",
  "application/pdf",
]);

/** Relative /wati/... URLs go through our JWT media proxy. */
export function isProxiedMediaUrl(url) {
  return typeof url === "string" && url.startsWith("/wati/");
}

export function isSafeInlineType(type) {
  return SAFE_INLINE_MEDIA_TYPES.has(String(type || "").split(";")[0].trim().toLowerCase());
}

/**
 * Object URL for a downloaded media blob that can never render as a page.
 * Returns `inline: false` when the blob was re-labelled as a download — callers must then
 * offer it with the `download` attribute instead of displaying / opening it.
 */
export function createSafeObjectUrl(blob) {
  const inline = isSafeInlineType(blob?.type);
  const safeBlob = inline ? blob : new Blob([blob], { type: "application/octet-stream" });
  return { url: URL.createObjectURL(safeBlob), inline };
}
