import type { AppData, DesignImage, DesignVariety, Order, PoolSource, VendorDesign, VendorOrder } from '../types';
import { catalogRows, type CatalogRow } from './familyUtils';
import { coVendorField, findSourceHolder } from './vendorWhoUtils';
import { uid } from './orderUtils';

// ─── Import from Customer Orders (the current app's _openVOImportPicker) ──────
// Offers every customer-order line that names this vendor, and copies the chosen
// ones into the vendor order. Each copied line is linked back to its customer
// (sources[], plus the older sourceCoId the current app also reads).

export interface ImportRow {
  key: string;
  row: CatalogRow;
  /** Vendor order that already holds this line, if any. */
  lockedBy: VendorOrder | null;
}

const keyOf = (orderDbId: string, designId: string, varietyId: string | null) => `${orderDbId}|${designId}|${varietyId ?? ''}`;

export function importRows(data: AppData, vo: VendorOrder): ImportRow[] {
  const vendor = (vo.vendor || '').trim();
  if (!vendor) return [];
  const field = coVendorField(vo.type);
  const type = vo.type ?? 'karigar';
  const vos = data.vendorOrders ?? [];

  // Lines already linked to a vendor order of this same kind.
  const linked = new Map<string, VendorOrder>();
  vos.forEach(v => {
    if ((v.type ?? 'karigar') !== type) return;
    (v.designs ?? []).forEach(d => (d.sources ?? []).forEach(s => {
      if (s.designId) linked.set(keyOf(s.orderDbId, s.designId, s.varietyId), v);
    }));
  });

  const out: ImportRow[] = [];
  catalogRows(data).forEach(row => {
    if (row.qty <= 0) return;
    const found = findSourceHolder(data.orders ?? [], row);
    if (!found || (found.holder[field] || '') !== vendor) return;
    const key = keyOf(row.orderDbId, row.designId, row.varietyId);
    // Links made before sources[] existed are only recorded on the customer line.
    const old = vos.find(v => v.id === found.holder.importedToVOId && (v.type ?? 'karigar') === type
      && (v.designs ?? []).some(d => (d.code ?? '') === row.code || (d.code ?? '') === row.line));
    out.push({ key, row, lockedBy: linked.get(key) ?? old ?? null });
  });
  return out;
}

export function importIntoVendorOrder(data: AppData, voId: string, keys: Set<string>):
  { vendorOrders: VendorOrder[]; orders: Order[]; codes: string[] } | null {
  const vo = (data.vendorOrders ?? []).find(v => v.id === voId);
  if (!vo) return null;
  const chosen = importRows(data, vo).filter(r => !r.lockedBy && keys.has(r.key)).map(r => r.row);
  if (!chosen.length) return null;

  const designs: VendorDesign[] = chosen.map(r => {
    const images = (r.images ?? []).map(i => ({ ...i })) as DesignImage[];
    const unit = r.rawUnit || r.unit || 'pcs';
    const source: PoolSource = {
      orderDbId: r.orderDbId, orderLabel: r.orderLabel, client: r.client,
      designId: r.designId, varietyId: r.varietyId,
      sizes: { ...r.sizes }, origUnit: unit, origSizes: { ...r.sizes },
    };
    const design: VendorDesign = {
      id: uid(), name: r.name, code: r.code ? r.line : '', sizesLocked: false,
      sizes: { ...r.sizes }, images, varieties: [], unit,
      ...(r.rate !== undefined && { rate: r.rate }),
      sources: [source], sourceCoId: r.orderDbId, sourceCoNum: r.orderLabel,
    };
    if (r.varietyId === null) return design;

    // A line of an older variety order is stored the way the current app stores
    // it (design code + one named variety), so that app keeps the link too.
    const old = data.orders?.find(o => o.id === r.orderDbId)?.designs.find(d => d.id === r.designId)
      ?.varieties?.find(v => v.id === r.varietyId);
    const variety: DesignVariety = {
      id: uid(), name: old?.name ?? '', sizes: { ...r.sizes }, images, unit,
      ...(r.rate !== undefined && { rate: r.rate }), sourceCoId: r.orderDbId,
    };
    return { ...design, code: r.code, images: [], varieties: [variety] };
  });

  const vendorOrders = (data.vendorOrders ?? []).map(v => v.id === voId ? { ...v, designs: [...(v.designs ?? []), ...designs] } : v);

  const orders = (data.orders ?? []).map(o => {
    const mine = chosen.filter(r => r.orderDbId === o.id);
    if (!mine.length) return o;
    return {
      ...o,
      designs: o.designs.map(d => {
        const here = mine.filter(r => r.designId === d.id);
        if (!here.length) return d;
        return {
          ...d,
          ...(here.some(r => r.varietyId === null) && { importedToVOId: voId }),
          ...(d.varieties && { varieties: d.varieties.map(v => here.some(r => r.varietyId === v.id) ? { ...v, importedToVOId: voId } : v) }),
        };
      }),
    };
  });

  return { vendorOrders, orders, codes: chosen.map(r => r.line) };
}
