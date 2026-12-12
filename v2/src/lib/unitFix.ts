import type { AppData, Order } from '../types';
import { catalogRowsOfOrder, type CatalogRow } from './familyUtils';

// The current app's bulk unit fixer (btUnitList / btSetRowUnit): a rate is per
// unit, so every row needs one before an order can be valued.

/** Rows with a quantity. All orders skip archived ones; one chosen order does not. */
export function unitRows(data: AppData, orderId: string | null): CatalogRow[] {
  return (data.orders ?? [])
    .filter(o => (orderId ? o.id === orderId : !o.archived))
    .flatMap(o => catalogRowsOfOrder(data, o).filter(r => r.qty > 0));
}

export const hasNoUnit = (r: CatalogRow) => !String(r.rawUnit || '').trim();

export function setRowUnits(orders: Order[], rows: Pick<CatalogRow, 'orderDbId' | 'designId' | 'varietyId'>[], unit: string): Order[] {
  return orders.map(o => {
    const mine = rows.filter(r => r.orderDbId === o.id);
    if (!mine.length) return o;
    return {
      ...o,
      designs: o.designs.map(d => {
        const here = mine.filter(r => r.designId === d.id);
        if (!here.length) return d;
        let next = d;
        if (here.some(r => !r.varietyId)) next = { ...next, unit };
        if (here.some(r => r.varietyId)) {
          next = { ...next, varieties: next.varieties?.map(v => here.some(r => r.varietyId === v.id) ? { ...v, unit } : v) };
        }
        return next;
      }),
    };
  });
}
