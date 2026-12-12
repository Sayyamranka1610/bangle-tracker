import type { AppData, DesignImage, Order, VendorPipelineFields } from '../types';
import { coStage, hasOnlyDefault, isFlatDesign, orderPct, orderStatus, type CoStageKey } from './coStageUtils';
import { lineCode } from './lineCode';
import { csvEncode, downloadCSV } from './csvUtils';

// One line per design row, with what the current app's analytics drill-downs show
// (showStageDrilldown / showClientDrilldown) and the figures for its CSV export.

export interface AnalyticsRow {
  orderDbId: string;
  orderId: string;
  client: string;
  code: string;
  name: string;
  stage: CoStageKey;
  vendor: string;
  sizes: Record<string, number>;
  qty: number;
  unit: string;
  images: DesignImage[];
}

const sum = (s: Record<string, number> | undefined) => Object.values(s ?? {}).reduce((a, v) => a + (Number(v) || 0), 0);

function stageVendor(data: AppData, h: VendorPipelineFields & { pipeVoId?: string | null; platingVoId?: string | null }, stage: CoStageKey): string {
  const fromVo = (id?: string | null) => (id && id !== '__own__' ? (data.vendorOrders ?? []).find(v => v.id === id)?.vendor ?? '' : '');
  if (stage === 'karigar') return h.assignedVendor || '';
  if (stage === 'plating') return h.platingVendor || fromVo(h.platingVoId);
  if (stage === 'pipe') return h.pipeVendor || fromVo(h.pipeVoId);
  return '';
}

export function analyticsRows(data: AppData, orders: Order[]): AnalyticsRow[] {
  const out: AnalyticsRow[] = [];
  orders.forEach(o => (o.designs ?? []).forEach(d => {
    const push = (h: VendorPipelineFields & { done?: boolean }, code: string, sizes: Record<string, number>, unit: string | undefined, images: DesignImage[]) => {
      const stage = coStage(h);
      out.push({ orderDbId: o.id, orderId: o.orderId, client: o.client, code, name: d.name || '—', stage, vendor: stageVendor(data, h, stage), sizes, qty: sum(sizes), unit: unit || 'pcs', images });
    };
    if (isFlatDesign(o, d)) {
      const dv = hasOnlyDefault(d) ? d.varieties![0] : undefined;
      push(d, lineCode(d), (dv ? dv.sizes : d.sizes) ?? {}, d.unit || dv?.unit, [...(d.images ?? []), ...(dv?.images ?? [])]);
    } else {
      (d.varieties ?? []).forEach(v => push(v, lineCode(d, v), v.sizes ?? {}, v.unit, [...(d.images ?? []), ...(v.images ?? [])]));
    }
  }));
  return out;
}

export function quantityBySize(rows: AnalyticsRow[]): [string, number][] {
  const by: Record<string, number> = {};
  rows.forEach(r => Object.entries(r.sizes).forEach(([s, v]) => { by[s] = (by[s] ?? 0) + (Number(v) || 0); }));
  return Object.entries(by).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

export function exportAnalyticsCSV(data: AppData, orders: Order[]): void {
  const all = analyticsRows(data, orders);
  const orderQty = new Map<string, number>();
  all.forEach(r => orderQty.set(r.orderDbId, (orderQty.get(r.orderDbId) ?? 0) + r.qty));
  const done = orders.filter(o => orderStatus(o) === 'done').length;

  const rows: (string | number)[][] = [
    ['=== ANALYTICS EXPORT ==='], ['Exported', new Date().toLocaleString()], [],
    ['--- Key Metrics ---'],
    ['Total Orders', orders.length],
    ['Total Designs', orders.reduce((a, o) => a + o.designs.length, 0)],
    ['Total Pieces', all.reduce((a, r) => a + r.qty, 0)],
    ['Avg Completion %', `${Math.round(orders.reduce((a, o) => a + orderPct(o), 0) / (orders.length || 1))}%`],
    ['Pending', orders.length - done],
    ['Completed', done],
    [],
    ['--- Orders by Client ---'], ['Client', 'Order Count', 'Total Qty'],
  ];
  const byClient: Record<string, { count: number; qty: number }> = {};
  orders.forEach(o => {
    const c = (byClient[o.client] ??= { count: 0, qty: 0 });
    c.count++;
    c.qty += orderQty.get(o.id) ?? 0;
  });
  Object.entries(byClient).sort((a, b) => b[1].count - a[1].count).forEach(([c, v]) => rows.push([c, v.count, v.qty]));

  rows.push([], ['--- Quantity by Design Code ---'], ['Design Code', 'Design Name', 'Total Qty']);
  const byCode: Record<string, { name: string; qty: number }> = {};
  all.forEach(r => { (byCode[r.code || '?'] ??= { name: r.name, qty: 0 }).qty += r.qty; });
  Object.entries(byCode).sort((a, b) => b[1].qty - a[1].qty).forEach(([c, v]) => rows.push([c, v.name, v.qty]));

  rows.push([], ['--- Quantity by Size ---'], ['Size', 'Total Qty'], ...quantityBySize(all));
  downloadCSV(csvEncode(rows), `analytics_${new Date().toISOString().split('T')[0]}.csv`);
}
