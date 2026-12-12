import type { DesignVariety, EmbeddedDesign } from '../types';
import { hasOnlyDefault } from './coStageUtils';

// A customer-order design with no real varieties (none at all, or one "Default")
// is ONE row, and its karigar / pipe / plating / done / hold data lives on the
// DESIGN itself (Phase 1's flat rows). These helpers let the designs table treat
// it like any other row without moving data around.

export const isSingleRow = (d: EmbeddedDesign) => !d.varieties?.length || hasOnlyDefault(d);

/** The design seen as a row. Unit / rate / note may only be on its "Default" variety. */
export function singleRow(d: EmbeddedDesign): DesignVariety {
  const dv = d.varieties?.[0];
  const view: EmbeddedDesign = { ...d };
  const unit = d.unit || dv?.unit;
  const rate = d.rate ?? dv?.rate;
  const note = d.note || dv?.note;
  if (unit !== undefined) view.unit = unit;
  if (rate !== undefined) view.rate = rate;
  if (note !== undefined) view.note = note;
  return view as unknown as DesignVariety;
}

export function singleRowSizes(d: EmbeddedDesign): Record<string, number> {
  return (hasOnlyDefault(d) ? d.varieties![0].sizes : d.sizes) ?? {};
}

export function singleRowDone(d: EmbeddedDesign): boolean {
  return !!d.done || (d.stages?.length > 0 && d.stages.every(s => s.status === 'done'));
}

/** `patch` is either a whole changed row (from a helper such as setHold) or a few fields. */
export function patchSingleRow(d: EmbeddedDesign, patch: Partial<DesignVariety>): EmbeddedDesign {
  const view = singleRow(d) as unknown as EmbeddedDesign;
  // A whole row replaces the design, so fields a helper deleted stay deleted.
  const next = ('id' in patch ? patch : { ...view, ...patch }) as unknown as EmbeddedDesign;
  if (!d.varieties?.length) return next;
  const varieties = d.varieties.map(v => {
    const m = { ...v };
    if (next.unit !== view.unit) m.unit = next.unit;
    if (next.rate !== view.rate) m.rate = next.rate;
    if (next.note !== view.note) m.note = next.note;
    return m;
  });
  return { ...next, varieties };
}

export function setSingleRowSize(d: EmbeddedDesign, size: string, qty: number): EmbeddedDesign {
  const sizes = { ...singleRowSizes(d), [size]: qty };
  return d.varieties?.length ? { ...d, sizes, varieties: d.varieties.map(v => ({ ...v, sizes: { ...sizes } })) } : { ...d, sizes };
}

const ROW_FIELDS = [
  'assignedVendor', 'assignedVendorAt', 'pipeVendor', 'pipeVendorAt', 'platingVendor', 'platingVendorAt',
  'pipeReceived', 'pipeReceivedAt', 'karigarReceived', 'karigarReceivedAt', 'platingReceived', 'platingReceivedAt',
  'receivedFromKarigar', 'dispatchedToClient', 'dispatchedAt', 'done', 'onHold', 'holdReason', 'recvQty', 'rejQty',
  'note', 'unit', 'rate',
] as const;

/** First "+ Add variety" on a single-row design: its quantities and marks move into Variety 1. */
export function splitIntoVarieties(d: EmbeddedDesign, newId: () => string): EmbeddedDesign {
  const view = singleRow(d) as unknown as Record<string, unknown>;
  const sizes = singleRowSizes(d);
  const dv = d.varieties?.[0];
  const first: Record<string, unknown> = { id: dv?.id ?? newId(), name: 'Variety 1', sizes: { ...sizes }, images: dv?.images ?? [] };
  ROW_FIELDS.forEach(k => { if (view[k] !== undefined) first[k] = view[k]; });
  const second: DesignVariety = {
    id: newId(), name: 'Variety 2', images: [], unit: (first.unit as string) || 'pcs',
    sizes: Object.fromEntries(Object.keys(sizes).map(s => [s, 0])),
  };
  return { ...d, sizes: { ...sizes }, varieties: [first as unknown as DesignVariety, second] };
}
