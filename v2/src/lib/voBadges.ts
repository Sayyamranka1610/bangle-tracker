import type { DesignVariety, EmbeddedDesign, VendorOrder } from '../types';

/** Vendor order numbers that currently hold this customer row (current app: _buildVOPresenceMap). */
export function vendorOrdersHolding(vos: VendorOrder[], orderDbId: string, design: EmbeddedDesign, variety: DesignVariety | null): string[] {
  const code = (design.code ?? '').trim();
  const linked = (variety ?? design).importedToVOId ?? design.varieties?.[0]?.importedToVOId;
  const out = new Set<string>();
  vos.forEach(vo => (vo.designs ?? []).forEach(vd => {
    const sameCode = (vd.code ?? '').trim() === code;
    const pooled = (vd.sources ?? []).some(s => s.orderDbId === orderDbId && s.designId === design.id && (!variety || !s.varietyId || s.varietyId === variety.id));
    // A vendor design split into named rows holds only those rows, never every row of the code.
    const rows = vd.varieties ?? [];
    const single = sameCode && (variety && rows.length
      ? rows.some(v => (v.sourceCoId || vd.sourceCoId) === orderDbId && v.name === variety.name)
      : vd.sourceCoId === orderDbId || rows.some(v => v.sourceCoId === orderDbId));
    // older links recorded only on the customer row: trusted when that vendor order still has the code
    const fromRow = sameCode && !!code && linked === vo.id;
    if (pooled || single || fromRow) out.add(vo.orderId);
  }));
  return [...out];
}
