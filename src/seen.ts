/** Keeps it for this visit when the storage of the browser is blocked. */
const visit = new Set<string>();

/** Whether the player already knows something that is only offered once. */
export function seen(key: string) {
  if (visit.has(key)) return true;
  try {
    return localStorage.getItem(key) === 'seen';
  } catch {
    return false;
  }
}
export function remember(key: string) {
  visit.add(key);
  try {
    localStorage.setItem(key, 'seen');
  } catch {
    // Storage is blocked: it is then offered again on the next visit.
  }
}
