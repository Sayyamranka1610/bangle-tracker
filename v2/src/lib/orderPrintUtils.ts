import type { AppData, Order } from '../types';
import { catalogRowsOfOrder, computeOrderValue, formatMoney, type CatalogRow } from './familyUtils';
import { sortSizeKeys } from './vendorDesignEdit';

// ─── Customer-order printing (port of Phase 1's openPrintWindow) ─────────────
// Designs are grouped by design name; each code gets its own size table. Photos
// either sit in a gallery at the top of the group, or large beside each design.
// The layout rules below are the ones Phase 1 settled on after many print fixes:
// design blocks may break across pages (no forced blank first page), a heading is
// never stranded at the foot of a page, and photos are never cropped.

export interface PrintOpts {
  rate: boolean;
  notes: boolean;
  photos: 'top' | 'inline';
  /** Print only this design code (used by "Print design"). */
  onlyCode?: string;
}

const esc = (s: unknown) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const printable = (src: string) => src.startsWith('http') || src.startsWith('data:');

function photoSrcs(order: Order, designId: string): string[] {
  const d = order.designs.find(x => x.id === designId);
  if (!d) return [];
  const all = [...(d.images ?? []), ...(d.varieties ?? []).flatMap(v => v.images ?? [])];
  return [...new Set(all.map(i => i.hqData || i.data).filter(s => !!s && printable(s)))];
}

const img = (src: string, w: string, h: string) =>
  `<div style="width:${w};height:${h};border:1px solid #AFA9EC;border-radius:6px;background:#f6f5ff;display:flex;align-items:center;justify-content:center;overflow:hidden"><img src="${esc(src)}" style="max-width:100%;max-height:${h};display:block"></div>`;

function designBlock(order: Order, rows: CatalogRow[], sizes: string[], opts: PrintOpts): string {
  const code = rows[0].code || '—';
  const cell = 'padding:5px 7px;text-align:center';
  const cols = sizes.length + 2 + (opts.rate ? 1 : 0);
  const body = rows.map(r => {
    const label = r.isFlat ? '' : `<tr style="background:#F8F7FF"><td colspan="${cols}" style="padding:2px 8px;font-size:11px;color:#6C64CC">└ ${esc(r.varName)}</td></tr>`;
    return label + `<tr style="border-bottom:1px solid #E8E7E0">`
      + sizes.map(sz => `<td style="${cell};font-size:15px;font-weight:600">${Number(r.sizes[sz]) || 0}</td>`).join('')
      + `<td style="${cell};font-weight:800;color:#534AB7">${r.qty}</td><td style="${cell};font-size:11px;color:#666">${esc(r.unit)}</td>`
      + (opts.rate ? `<td style="${cell};font-size:12px">${r.rate ? '₹' + r.rate : '—'}</td>` : '')
      + `</tr>`;
  }).join('');
  const table = `<div style="flex:1;min-width:0">
    <div style="background:#EEEDFE;border:1px solid #D0CCF5;border-bottom:none;border-radius:6px 6px 0 0;padding:6px 10px;font-size:15px;font-weight:800;color:#3C3489">${esc(code)}</div>
    <table style="width:100%;border:1px solid #D0CCF5"><thead><tr style="background:#534AB7;color:#fff">
      ${sizes.map(sz => `<th style="${cell}">${esc(sz)}</th>`).join('')}<th style="${cell}">Total</th><th style="${cell}">Unit</th>${opts.rate ? `<th style="${cell}">Rate (₹)</th>` : ''}
    </tr></thead><tbody>${body}</tbody></table></div>`;
  let panel = '';
  if (opts.photos === 'inline') {
    const srcs = photoSrcs(order, rows[0].designId);
    if (srcs.length) {
      panel = `<div style="flex-shrink:0;width:60mm;margin-right:6mm">${img(srcs[0], '60mm', '78mm')}
        ${srcs.length > 1 ? `<div style="display:flex;flex-wrap:wrap;gap:2mm;margin-top:2mm">${srcs.slice(1, 5).map(s => img(s, '28mm', '28mm')).join('')}</div>` : ''}</div>`;
    }
  }
  return `<div style="display:flex;align-items:flex-start;padding:10px 0;break-inside:avoid">${panel}${table}</div>`;
}

export function buildOrderHtml(data: AppData, order: Order, opts: PrintOpts): string {
  let rows = catalogRowsOfOrder(data, order);
  if (opts.onlyCode) rows = rows.filter(r => r.code === opts.onlyCode);
  const sizeSet = new Set<string>();
  rows.forEach(r => Object.keys(r.sizes).forEach(k => sizeSet.add(k)));
  const sizes = sortSizeKeys([...sizeSet]);
  // Drop size columns that are zero everywhere in this order, so paper isn't wasted.
  const used = sizes.filter(sz => rows.some(r => (Number(r.sizes[sz]) || 0) > 0));
  const cols = used.length ? used : sizes;

  const groups = new Map<string, Map<string, CatalogRow[]>>();
  rows.forEach(r => {
    const g = r.name || '(unnamed)';
    if (!groups.has(g)) groups.set(g, new Map());
    const byDesign = groups.get(g)!;
    if (!byDesign.has(r.designId)) byDesign.set(r.designId, []);
    byDesign.get(r.designId)!.push(r);
  });

  const blocks = [...groups.entries()].map(([name, byDesign]) => {
    let gallery = '';
    if (opts.photos === 'top') {
      const items = [...byDesign.values()].flatMap(rs => photoSrcs(order, rs[0].designId).map(src => ({ src, code: rs[0].code })));
      if (items.length) {
        gallery = `<div style="display:flex;flex-wrap:wrap;gap:3mm;margin:6px 0">${items.map(i =>
          `<div style="text-align:center;break-inside:avoid">${img(i.src, '44mm', '55mm')}<div style="font-size:11px;font-weight:700;color:#3C3489">${esc(i.code)}</div></div>`).join('')}</div>`;
      }
    }
    const list = [...byDesign.values()];
    const total = list.flat().reduce((a, r) => a + r.qty, 0);
    const units = [...new Set(list.flat().filter(r => r.qty > 0).map(r => r.unit))];
    return `<div style="margin-bottom:14px">
      <h3 style="font-size:15px;margin:8px 0 2px;color:#000;break-after:avoid">${esc(name)}</h3>
      ${gallery}${list.map(rs => designBlock(order, rs, cols, opts)).join('')}
      <div style="text-align:right;font-weight:800;color:#3C3489;font-size:13px">Group total: ${total}${units.length === 1 ? ' ' + esc(units[0]) : ''}</div>
    </div>`;
  }).join('');

  let valueLine = '';
  if (opts.rate && !opts.onlyCode) {
    const v = computeOrderValue(data, order);
    if (v.state === 'ok') valueLine = ` · <strong>Order value:</strong> <span style="color:#0F6E56;font-weight:700">${formatMoney(v.total)}</span>`;
    else if (v.state === 'pending') valueLine = ` · <span style="color:#8A5100">Order value: rates filled on ${v.priced} of ${v.rows} rows</span>`;
    else if (v.state === 'nounit') valueLine = ` · <span style="color:#A32D2D">Order value: unit missing on ${v.noUnit} row(s)</span>`;
  }
  let notesBlock = '';
  if (opts.notes) {
    const noted = rows.filter(r => r.note && r.note.trim());
    if (noted.length) {
      notesBlock = `<div style="border:1.5px solid #FFCC80;border-radius:8px;background:#FFFBF2;padding:8px 12px;break-inside:avoid"><div style="font-weight:700;color:#B25000">📌 Special requests</div>${noted.map(r =>
        `<div style="font-size:12px;color:#6B4A00"><strong>${esc(r.code || r.name || 'Row')}</strong>${r.varName ? ' · ' + esc(r.varName) : ''} — ${esc(r.note)}</div>`).join('')}</div>`;
    }
  }
  return `<div style="border:1.5px solid #534AB7;border-radius:8px;padding:10px 12px;margin-bottom:14px">
    <h2 style="font-size:17px;margin:0 0 3px;color:#3C3489">${esc(order.orderId)} · <span style="color:#534AB7">${esc(order.client)}</span></h2>
    <p style="font-size:12px;color:#555;margin:0 0 6px"><strong>Start:</strong> ${esc(order.startDate)} · <strong>Priority:</strong> ${esc(order.priority)}${order.notes ? ` · <strong>Notes:</strong> ${esc(order.notes)}` : ''}${valueLine}</p>
    ${blocks}${notesBlock}
  </div>`;
}

export function buildPrintDocument(data: AppData, title: string, orders: Order[], opts: PrintOpts): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page{margin:5mm;size:A4 portrait}
    html{zoom:0.85}
    body{font-family:system-ui;margin:0;padding:4mm 6mm;color:#1a1916;font-size:12px;line-height:1.4}
    table{border-collapse:collapse} img{max-width:100%}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    @media print{.print-toolbar{display:none!important}}
  </style></head><body>
    <div style="display:flex;justify-content:space-between;border-bottom:2px solid #534AB7;padding-bottom:6px;margin-bottom:10px">
      <h1 style="font-size:19px;color:#3C3489;margin:0">Siddhi Bangles Order Details</h1>
      <div style="text-align:right;font-size:12px"><strong>${esc(title)}</strong><br><span style="color:#888">Printed: ${esc(new Date().toLocaleDateString('en-IN'))}</span></div>
    </div>
    <div class="print-toolbar" style="margin-bottom:10px"><button onclick="window.print()" style="padding:7px 14px;background:#534AB7;color:#fff;border:none;border-radius:6px;cursor:pointer">🖨️ Print</button></div>
    ${orders.map(o => buildOrderHtml(data, o, opts)).join('')}
    <script>window.addEventListener('load',function(){setTimeout(function(){window.print();},400);});</script>
  </body></html>`;
}

export function printOrders(data: AppData, title: string, orders: Order[], opts: PrintOpts): void {
  if (!orders.length) { alert('Nothing to print.'); return; }
  const w = window.open('', '_blank', 'width=980,height=780');
  if (!w) { alert('Pop-up blocked — please allow pop-ups for this page.'); return; }
  w.document.write(buildPrintDocument(data, title, orders, opts));
  w.document.close();
}
