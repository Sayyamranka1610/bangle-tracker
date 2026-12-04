import type { AppData, Order, VendorDesign, VendorOrder, DesignVariety, DesignImage } from '../types';
import { uid } from './orderUtils';
import { DEFAULT_SIZES } from './designUtils';
import { isFlatVendorRow } from './vendorUtils';
import { findSourceHolder } from './vendorWhoUtils';

// ─── Editing the designs inside a vendor order (Phase 1: buildVendorDesignsPanel) ──
// Pure functions: each takes the vendor order / data and returns the changed copy.
// A vendor design is either ONE plain row (sizes live on the design; a lone blank or
// "Default" variety just mirrors it) or has REAL varieties (the design's own sizes are
// then always the sum of its varieties).

const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));

/** Phase 1 order: by the number after the slash (2/2, 2/4 ... 2/10), then alphabetical. */
export function sortSizeKeys(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const na = parseInt((a || '').split('/')[1]) || 0, nb = parseInt((b || '').split('/')[1]) || 0;
    return na !== nb ? na - nb : a.localeCompare(b);
  });
}

/** Every size column used anywhere in this vendor order. */
export function sizeColumns(vo: VendorOrder): string[] {
  const set = new Set<string>();
  (vo.designs ?? []).forEach(d => {
    Object.keys(d.sizes ?? {}).forEach(k => set.add(k));
    (d.varieties ?? []).forEach(v => Object.keys(v.sizes ?? {}).forEach(k => set.add(k)));
  });
  return sortSizeKeys(set.size ? [...set] : DEFAULT_SIZES);
}

export const isPooledRow = (d: VendorDesign) => (d.sources?.length ?? 0) > 0;

function withAggregate(d: VendorDesign, varieties: DesignVariety[]): VendorDesign {
  const keys = new Set<string>(Object.keys(d.sizes ?? {}));
  varieties.forEach(v => Object.keys(v.sizes ?? {}).forEach(k => keys.add(k)));
  const sizes: Record<string, number> = {};
  keys.forEach(k => { sizes[k] = varieties.reduce((a, v) => a + n(v.sizes?.[k]), 0); });
  return { ...d, varieties, sizes };
}

function mapDesign(vo: VendorOrder, designId: string, fn: (d: VendorDesign) => VendorDesign): VendorOrder {
  return { ...vo, designs: (vo.designs ?? []).map(d => d.id === designId ? fn(d) : d) };
}

export function setCode(vo: VendorOrder, designId: string, code: string): VendorOrder {
  return mapDesign(vo, designId, d => ({ ...d, code }));
}

export function setFlatSize(vo: VendorOrder, designId: string, size: string, val: number): VendorOrder {
  // The row's own sizes are the truth (every other screen reads them). A lone blank/Default variety is
  // only a mirror, so it gets the same number for this one size - nothing else on the row is recomputed.
  return mapDesign(vo, designId, d => {
    const next: VendorDesign = { ...d, sizes: { ...d.sizes, [size]: n(val) } };
    if ((d.varieties ?? []).length === 1) next.varieties = [{ ...d.varieties![0], sizes: { ...d.varieties![0].sizes, [size]: n(val) } }];
    return next;
  });
}

export function setVarietySize(vo: VendorOrder, designId: string, varietyId: string, size: string, val: number): VendorOrder {
  return mapDesign(vo, designId, d => withAggregate(d,
    (d.varieties ?? []).map(v => v.id === varietyId ? { ...v, sizes: { ...v.sizes, [size]: n(val) } } : v)));
}

export function setVarietyName(vo: VendorOrder, designId: string, varietyId: string, name: string): VendorOrder {
  return mapDesign(vo, designId, d => ({ ...d, varieties: (d.varieties ?? []).map(v => v.id === varietyId ? { ...v, name } : v) }));
}

/** unit / rate on the row itself (flat) or on one variety. */
export function setRowField(vo: VendorOrder, designId: string, varietyId: string | null, patch: { unit?: string; rate?: number | undefined }): VendorOrder {
  return mapDesign(vo, designId, d => {
    if (varietyId) return { ...d, varieties: (d.varieties ?? []).map(v => v.id === varietyId ? { ...v, ...patch } : v) };
    if ((d.varieties ?? []).length === 1) return { ...d, varieties: [{ ...d.varieties![0], ...patch }] }; // Default variety holds them
    return { ...d, ...patch };
  });
}

export function addImage(vo: VendorOrder, designId: string, varietyId: string | null, img: DesignImage): VendorOrder {
  return mapDesign(vo, designId, d => {
    if (varietyId) return { ...d, varieties: (d.varieties ?? []).map(v => v.id === varietyId ? { ...v, images: [...(v.images ?? []), img] } : v) };
    if ((d.varieties ?? []).length === 1) return { ...d, varieties: [{ ...d.varieties![0], images: [...(d.varieties![0].images ?? []), img] }] };
    return { ...d, images: [...(d.images ?? []), img] };
  });
}

export function removeImage(vo: VendorOrder, designId: string, varietyId: string | null, index: number): VendorOrder {
  const drop = (a?: DesignImage[]) => (a ?? []).filter((_, i) => i !== index);
  return mapDesign(vo, designId, d => {
    if (varietyId) return { ...d, varieties: (d.varieties ?? []).map(v => v.id === varietyId ? { ...v, images: drop(v.images) } : v) };
    if ((d.varieties ?? []).length === 1) return { ...d, varieties: [{ ...d.varieties![0], images: drop(d.varieties![0].images) }] };
    return { ...d, images: drop(d.images) };
  });
}

/** New blank design. Sizes = those with real quantities elsewhere in this order, else the defaults. */
export function addDesign(vo: VendorOrder): VendorOrder {
  const active = new Set<string>();
  (vo.designs ?? []).forEach(d => {
    Object.entries(d.sizes ?? {}).forEach(([k, q]) => { if (n(q) > 0) active.add(k); });
    (d.varieties ?? []).forEach(v => Object.entries(v.sizes ?? {}).forEach(([k, q]) => { if (n(q) > 0) active.add(k); }));
  });
  const keys = active.size ? sortSizeKeys([...active]) : DEFAULT_SIZES;
  const design: VendorDesign = { id: uid(), name: '', code: '', sizes: Object.fromEntries(keys.map(k => [k, 0])), varieties: [], images: [], unit: 'pcs' };
  return { ...vo, designs: [...(vo.designs ?? []), design] };
}

/** Adds a variety. A plain row that already has quantities keeps them: they move into a first variety
 *  so the design total (always the sum of its varieties) never silently drops to zero. */
export function addVariety(vo: VendorOrder, designId: string): VendorOrder {
  return mapDesign(vo, designId, d => {
    const keys = Object.keys(d.sizes ?? {});
    const blank = (): DesignVariety => ({ id: uid(), name: '', sizes: Object.fromEntries(keys.map(k => [k, 0])), images: [], unit: d.unit ?? 'pcs' });
    let existing = d.varieties ?? [];
    if (existing.length === 0 && keys.some(k => n(d.sizes?.[k]) > 0)) {
      existing = [{ id: uid(), name: '', sizes: { ...d.sizes }, images: d.images ?? [], unit: d.unit ?? 'pcs', rate: d.rate, received: d.received, receivedAt: d.receivedAt }];
      return withAggregate({ ...d, images: [], rate: undefined }, [...existing, blank()]);
    }
    // A new variety starts at zero, so the design total does not change - leave it exactly as stored.
    return { ...d, varieties: [...existing, blank()] };
  });
}

export function removeVariety(vo: VendorOrder, designId: string, varietyId: string): VendorOrder {
  return mapDesign(vo, designId, d => withAggregate(d, (d.varieties ?? []).filter(v => v.id !== varietyId)));
}

/** New size column on EVERY design of the order (so the table stays aligned). */
export function addSizeColumn(vo: VendorOrder, label: string): { vo: VendorOrder; error?: string } {
  const s = label.trim();
  if (!s) return { vo };
  if (sizeColumns(vo).includes(s)) return { vo, error: 'That size already exists.' };
  return { vo: { ...vo, designs: (vo.designs ?? []).map(d => ({
    ...d,
    sizes: { ...d.sizes, [s]: 0 },
    varieties: d.varieties?.map(v => ({ ...v, sizes: { ...v.sizes, [s]: 0 } })),
  })) } };
}

/** Deletes a design. Customer rows that were sent to this vendor order under that code are un-linked
 *  (Phase 1 _pruneVODesignLinks) unless the same code still exists elsewhere in the order. */
export function removeDesign(data: AppData, voId: string, designId: string): { vendorOrders: VendorOrder[]; orders: Order[] } {
  const vos = data.vendorOrders ?? [];
  const vo = vos.find(v => v.id === voId);
  const gone = vo?.designs?.find(d => d.id === designId);
  const nextVo = vo ? { ...vo, designs: (vo.designs ?? []).filter(d => d.id !== designId) } : undefined;
  const vendorOrders = vos.map(v => v.id === voId && nextVo ? nextVo : v);
  const code = (gone?.code ?? '').trim();
  const stillThere = (nextVo?.designs ?? []).some(d => (d.code ?? '').trim() === code);
  if (!gone || stillThere) return { vendorOrders, orders: data.orders ?? [] };
  const orders = (data.orders ?? []).map(o => ({
    ...o,
    designs: o.designs.map(d => {
      const sameCode = (d.code ?? '').trim() === code;
      if (!sameCode) return d;
      return {
        ...d,
        importedToVOId: d.importedToVOId === voId ? null : d.importedToVOId,
        varieties: d.varieties?.map(v => v.importedToVOId === voId ? { ...v, importedToVOId: null } : v),
      };
    }),
  }));
  return { vendorOrders, orders };
}

/** Ticks / unticks "received" on one vendor row, and mirrors it onto the customer rows it was pooled from
 *  (Phase 1 _syncCOReceivedForVORow). */
export function toggleRowReceived(data: AppData, voId: string, designId: string, varietyId: string | null):
  { vendorOrders: VendorOrder[]; orders: Order[]; received: boolean } | null {
  const vos = data.vendorOrders ?? [];
  const vo = vos.find(v => v.id === voId);
  const d = vo?.designs?.find(x => x.id === designId);
  if (!vo || !d) return null;
  const cur = varietyId ? d.varieties?.find(v => v.id === varietyId) : d;
  if (!cur) return null;
  const received = !cur.received;
  const stamp = <T extends { received?: boolean; receivedAt?: number }>(h: T): T => {
    const c = { ...h, received };
    if (received) c.receivedAt = Date.now(); else delete c.receivedAt;
    return c;
  };
  const nextVo = mapDesign(vo, designId, dd => varietyId
    ? { ...dd, varieties: (dd.varieties ?? []).map(v => v.id === varietyId ? stamp(v) : v) }
    : stamp(dd));
  const vendorOrders = vos.map(v => v.id === voId ? nextVo : v);

  const field = vo.type === 'pipe' ? 'pipeReceived' : vo.type === 'plating' ? 'platingReceived' : 'karigarReceived';
  const at = `${field}At` as const;
  let orders = data.orders ?? [];
  (d.sources ?? []).forEach(src => {
    const found = findSourceHolder(orders, src);
    if (!found || !!found.holder[field] === received) return;
    orders = orders.map(o => o.id !== src.orderDbId ? o : {
      ...o,
      designs: o.designs.map(dd => {
        if (dd.id !== src.designId) return dd;
        const apply = <T extends object>(h: T): T => {
          const c = { ...h, [field]: received } as Record<string, unknown>;
          if (received) c[at] = Date.now(); else delete c[at];
          return c as T;
        };
        return src.varietyId
          ? { ...dd, varieties: dd.varieties?.map(v => v.id === src.varietyId ? apply(v) : v) }
          : apply(dd);
      }),
    });
  });
  return { vendorOrders, orders, received };
}

export { isFlatVendorRow };
