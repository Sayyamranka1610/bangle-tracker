// Display order for order lists (Phase 1 `_newestFirst`, 1a207df): latest order
// date first; same date -> higher order number first. Display only — stored data
// and order numbers are never reordered by this.
export function newestFirst(
  a: { startDate?: string; orderId?: string },
  b: { startDate?: string; orderId?: string },
): number {
  const n = (o: { orderId?: string }) => parseInt(String(o.orderId || '').replace(/[^0-9]/g, ''), 10) || 0;
  return String(b.startDate || '').localeCompare(String(a.startDate || '')) || (n(b) - n(a));
}
