import type { AppData, Order, PoolSource, VendorDesign, VendorOrder } from '../types';
import { findSourceHolder } from './vendorWhoUtils';

// Ticking "received" on a customer row, as the current app does it
// (toggleCOStageRcvd): ask about other customers sharing the same vendor row,
// then mark the vendor row received only when all of its customers are.

export type Stage = 'pipe' | 'karigar' | 'plating';

export interface RowRef { orderDbId: string; designId: string; varietyId: string | null }

const FIELD = { pipe: 'pipeReceived', karigar: 'karigarReceived', plating: 'platingReceived' } as const;

type Holder = { received?: boolean; receivedAt?: number; sourceCoId?: string; sources?: PoolSource[] };
type Flags = Record<string, unknown>;

const same = (a: RowRef, b: RowRef) => a.orderDbId === b.orderDbId && a.designId === b.designId && (a.varietyId || null) === (b.varietyId || null);

/** Vendor rows (of this stage) that carry this customer row. */
function vendorRows(data: AppData, ref: RowRef, stage: Stage): { vo: VendorOrder; design: VendorDesign; varietyId: string | null; holder: Holder }[] {
  const out: { vo: VendorOrder; design: VendorDesign; varietyId: string | null; holder: Holder }[] = [];
  (data.vendorOrders ?? []).forEach(vo => {
    if ((vo.type || 'karigar') !== stage) return;
    (vo.designs ?? []).forEach(d => {
      if (!d.varieties?.length) {
        const linked = (d.sources ?? []).some(s => same(s, ref));
        const legacy = !d.sources?.length && d.sourceCoId === ref.orderDbId;
        if (linked || legacy) out.push({ vo, design: d, varietyId: null, holder: d });
      } else {
        d.varieties.forEach(v => { if (v.sourceCoId === ref.orderDbId) out.push({ vo, design: d, varietyId: v.id, holder: v }); });
      }
    });
  });
  return out;
}

export interface Sibling { ref: RowRef; client: string; orderLabel: string; qty: number; unit: string; vendor: string; vo: string }

const sum = (s?: Record<string, number>) => Object.values(s ?? {}).reduce((a, v) => a + (Number(v) || 0), 0);

/** Other customers on the same shared vendor row who are not yet marked received. */
export function siblingsNotReceived(data: AppData, ref: RowRef, stage: Stage): Sibling[] {
  const out: Sibling[] = [];
  vendorRows(data, ref, stage).forEach(({ vo, design }) => {
    const sources = design.sources ?? [];
    if (sources.length < 2) return;
    sources.forEach(s => {
      if (same(s, ref)) return;
      const found = findSourceHolder(data.orders ?? [], s);
      if (!found || (found.holder as unknown as Flags)[FIELD[stage]]) return;
      out.push({ ref: s, client: found.order.client, orderLabel: s.orderLabel || found.order.orderId, qty: sum(s.sizes), unit: s.origUnit || '', vendor: vo.vendor, vo: vo.orderId });
    });
  });
  return out;
}

export function siblingQuestion(list: Sibling[]): string {
  const { vendor, vo } = list[0];
  if (list.length === 1) {
    const s = list[0];
    return `Iss design ka ${s.qty}${s.unit ? ` ${s.unit}` : ''} ka order ${s.client} (${s.orderLabel}) ka bhi tha, kya woh bhi ${vendor || 'vendor'} se (${vo || 'VO'}) aa gaya hai?`;
  }
  const lines = list.map(s => `• ${s.qty}${s.unit ? ` ${s.unit}` : ''} — ${s.client} (${s.orderLabel})`).join('\n');
  return `Iss design ka in customer order(s) ka bhi hissa tha:\n${lines}\n\nKya yeh sab bhi ${vendor || 'vendor'} se (${vo || 'VO'}) aa gaya hai?`;
}

export function setReceivedOnOrders(orders: Order[], refs: RowRef[], stage: Stage, on: boolean): Order[] {
  const field = FIELD[stage];
  const apply = <T extends object>(h: T): T => {
    const c = { ...h } as Record<string, unknown>;
    c[field] = on;
    if (on) c[`${field}At`] = Date.now(); else delete c[`${field}At`];
    return c as T;
  };
  return orders.map(o => {
    const mine = refs.filter(r => r.orderDbId === o.id);
    if (!mine.length) return o;
    return {
      ...o,
      designs: o.designs.map(d => {
        const here = mine.filter(r => r.designId === d.id);
        if (!here.length) return d;
        let next = here.some(r => !r.varietyId) ? apply(d) : d;
        if (here.some(r => r.varietyId)) next = { ...next, varieties: next.varieties?.map(v => here.some(r => r.varietyId === v.id) ? apply(v) : v) };
        return next;
      }),
    };
  });
}

/** Vendor rows follow their customers: received only when every linked customer row is. */
export function syncVendorReceived(data: AppData, ref: RowRef, stage: Stage): VendorOrder[] {
  let vendorOrders = data.vendorOrders ?? [];
  vendorRows(data, ref, stage).forEach(({ vo, design, varietyId, holder }) => {
    const refs: RowRef[] = holder.sources?.length
      ? holder.sources
      : holder.sourceCoId ? [{ orderDbId: holder.sourceCoId, designId: ref.designId, varietyId: ref.varietyId }] : [];
    const found = refs.map(r => findSourceHolder(data.orders ?? [], r)).filter(f => !!f);
    if (!found.length) return;
    const should = found.every(f => !!(f.holder as unknown as Flags)[FIELD[stage]]);
    if (!!holder.received === should) return;
    const stamp = <T extends Holder>(h: T): T => {
      const c = { ...h, received: should };
      if (should) c.receivedAt = Date.now(); else delete c.receivedAt;
      return c;
    };
    vendorOrders = vendorOrders.map(v => v.id !== vo.id ? v : {
      ...v,
      designs: (v.designs ?? []).map(d => d.id !== design.id ? d
        : varietyId ? { ...d, varieties: d.varieties?.map(x => x.id === varietyId ? stamp(x) : x) } : stamp(d)),
    });
  });
  return vendorOrders;
}
