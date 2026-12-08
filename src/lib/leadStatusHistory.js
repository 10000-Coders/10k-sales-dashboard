/**
 * Each status appears once; a repeated status keeps only its latest position,
 * so the journey always ends at the lead's current status. Also tidies older
 * leads whose saved history still contains repeats.
 */
export function uniqueStatusHistory(history) {
  const list = Array.isArray(history) ? history : [];
  return list.filter((status, index) => list.lastIndexOf(status) === index);
}
