import * as XLSX from 'xlsx';
import type { AppData, Order, VendorOrder } from '../types';
import { csvEncode, downloadCSV } from './csvUtils';
import { isFlatVendorRow } from './vendorUtils';
import { orderPct, orderStatus } from './coStageUtils';
import { catalogRowsOfOrder, type CatalogRow } from './familyUtils';

// ─── Whole-dashboard Excel export ─────────────────────────────────────────────
// Ports Phase 1's exportExcelFull() (bangle_v19.html ~L13956) — the main
// "export everything" button CLAUDE.md's feature list refers to. Two sheets
// instead of Phase 1's three:
//   - Summary: one row per order.
//   - Design & Variety Breakdown: one row per flat design or per variety,
//     size columns exploded (built from catalogRowsOfOrder — the same
//     flat-vs-variety flattening already used everywhere else in Phase 2:
//     Dashboard, Pooling, order-value math).
// Phase 1's third sheet (Production Stages) is deliberately NOT ported — it
// reads `design.stages[]`, which this project already confirmed is dead
// code with no live trigger path in Phase 1 itself (see PHASE2_TRACKER.md
// items #19/#20/#22 — the same reasoning that removed the Inventory page
// and the stages[]-based Analytics sections). Phase 1's Summary sheet also
// used the dead 4-state `orderAlert()` (ok/warn/late/done, always 0 for
// warn/late — item #22); this uses the real 2-state `orderStatus()`/
// `orderPct()` Phase 2 already computes everywhere else instead.

const SIZE_ORDER = ['2/2', '2/4', '2/6', '2/8', '2/10', '2/12', '2/14', '2/16'];

function sortSizes(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a), ib = SIZE_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

export function exportOrdersToExcel(data: AppData, list?: Order[], filePrefix = 'bangle_dashboard'): void {
  const orders = list ?? (data.orders ?? []).filter(o => !o.archived);
  const wb = XLSX.utils.book_new();

  const rowsByOrder = new Map<string, CatalogRow[]>();
  const allSizeSet = new Set<string>();
  orders.forEach(o => {
    const rows = catalogRowsOfOrder(data, o);
    rowsByOrder.set(o.id, rows);
    rows.forEach(r => Object.entries(r.sizes ?? {}).forEach(([sz, n]) => { if ((Number(n) || 0) > 0) allSizeSet.add(sz); }));
  });
  const allSizes = sortSizes([...allSizeSet]);

  const summaryRows: (string | number)[][] = [
    ['Order ID', 'Client', 'Start Date', 'Priority', 'Status', '% Done', 'Total Qty', 'Designs', 'Notes'],
  ];
  const dvRows: (string | number)[][] = [];

  orders.forEach(o => {
    const rows = rowsByOrder.get(o.id) ?? [];
    const totalQty = rows.reduce((a, r) => a + r.qty, 0);
    const statusLabel = orderStatus(o) === 'done' ? 'Completed' : 'Pending';
    summaryRows.push([
      o.orderId, o.client, o.startDate, o.priority, statusLabel,
      `${orderPct(o)}%`, totalQty, o.designs.length, o.notes ?? '',
    ]);

    rows.forEach(r => {
      const sizeVals = allSizes.map(sz => Number(r.sizes[sz]) || 0);
      dvRows.push([
        o.orderId, o.client, o.priority, statusLabel,
        r.name, r.code, r.varName ?? '—',
        ...sizeVals, r.qty, r.unit,
      ]);
    });
  });

  const ws1 = XLSX.utils.aoa_to_sheet(summaryRows);
  ws1['!cols'] = [{ wch: 12 }, { wch: 20 }, { wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 8 }, { wch: 10 }, { wch: 8 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Summary');

  const dvHeader = ['Order ID', 'Client', 'Priority', 'Status', 'Design Name', 'Design Code', 'Variety', ...allSizes, 'Total Qty', 'Unit'];
  const ws2 = XLSX.utils.aoa_to_sheet([dvHeader, ...dvRows]);
  ws2['!cols'] = [
    { wch: 12 }, { wch: 20 }, { wch: 10 }, { wch: 12 }, { wch: 20 }, { wch: 12 }, { wch: 18 },
    ...allSizes.map(() => ({ wch: 7 })), { wch: 10 }, { wch: 8 },
  ];
  XLSX.utils.book_append_sheet(wb, ws2, 'Design & Variety Breakdown');

  XLSX.writeFile(wb, `${filePrefix}_${new Date().toISOString().split('T')[0]}.xlsx`);
}

// ─── CSV exports (Phase 1's exportCSV / exportOrderCSV / exportClientCSV) ─────

const today = () => new Date().toISOString().split('T')[0];
const safeName = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'export';

export function ordersCsvRows(data: AppData, orders: Order[]): (string | number)[][] {
  const rowsByOrder = orders.map(o => ({ o, rows: catalogRowsOfOrder(data, o) }));
  const sizeSet = new Set<string>();
  rowsByOrder.forEach(({ rows }) => rows.forEach(r => Object.entries(r.sizes).forEach(([sz, n]) => { if (Number(n) > 0) sizeSet.add(sz); })));
  const sizes = sortSizes([...sizeSet]);
  const out: (string | number)[][] = [['Order ID', 'Client', 'Start Date', 'Priority', 'Status', 'Design Name', 'Design Code', 'Variety', ...sizes, 'Total Qty', 'Unit', 'Rate', 'Note', 'Order Notes']];
  rowsByOrder.forEach(({ o, rows }) => {
    const status = orderStatus(o) === 'done' ? 'Completed' : 'Pending';
    rows.forEach(r => out.push([o.orderId, o.client, o.startDate, o.priority, status, r.name, r.code, r.varName ?? '—',
      ...sizes.map(sz => Number(r.sizes[sz]) || 0), r.qty, r.unit, r.rate ?? '', r.note ?? '', o.notes ?? '']));
  });
  return out;
}

export function exportOrdersCSV(data: AppData, orders: Order[], label: string): void {
  downloadCSV(csvEncode(ordersCsvRows(data, orders)), `${safeName(label)}_${today()}.csv`);
}

export function vendorCsvRows(vos: VendorOrder[]): (string | number)[][] {
  const sizeSet = new Set<string>();
  vos.forEach(vo => (vo.designs ?? []).forEach(d => {
    Object.keys(d.sizes ?? {}).forEach(k => sizeSet.add(k));
    (d.varieties ?? []).forEach(v => Object.keys(v.sizes ?? {}).forEach(k => sizeSet.add(k)));
  }));
  const sizes = sortSizes([...sizeSet]);
  const out: (string | number)[][] = [['Vendor Order', 'Vendor', 'Order Date', 'Delivery', 'Design Name', 'Design Code', 'Variety', ...sizes, 'Total Qty', 'Unit', 'Rate', 'Received']];
  vos.forEach(vo => (vo.designs ?? []).forEach(d => {
    const flat = isFlatVendorRow(d);
    const rows = flat
      ? [{ name: '—', sizes: d.sizes ?? {}, unit: d.varieties?.[0]?.unit || d.unit, rate: d.varieties?.[0]?.rate ?? d.rate, received: d.received }]
      : (d.varieties ?? []).map(v => ({ name: v.name || 'Variety', sizes: v.sizes ?? {}, unit: v.unit || d.unit, rate: v.rate, received: v.received }));
    rows.forEach(r => {
      const vals = sizes.map(sz => Number((r.sizes as Record<string, number>)[sz]) || 0);
      out.push([vo.orderId, vo.vendor, vo.startDate, vo.deliveryDate ?? '', d.name ?? '', d.code ?? '', r.name,
        ...vals, vals.reduce((a, b) => a + b, 0), r.unit || 'pcs', r.rate ?? '', r.received ? 'Yes' : 'No']);
    });
  }));
  return out;
}

export function exportVendorCSV(vos: VendorOrder[], label: string): void {
  downloadCSV(csvEncode(vendorCsvRows(vos)), `${safeName(label)}_${today()}.csv`);
}
