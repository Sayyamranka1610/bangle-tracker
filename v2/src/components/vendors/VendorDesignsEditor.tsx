import { lineCode } from '../../lib/lineCode';
import { useState } from 'react';
import type { AppData, Order, VendorDesign, VendorOrder, DesignImage } from '../../types';
import PhotoStrip from '../PhotoStrip';
import PhotoPickerModal from '../designs/PhotoPickerModal';
import ImportFromOrdersModal from './ImportFromOrdersModal';
import { qtyTab } from '../../lib/qtyTab';
import { voQty } from '../../lib/vendorWhoUtils';
import { isFlatVendorRow } from '../../lib/vendorUtils';
import {
  sizeColumns, isPooledRow, setCode, setFlatSize, setVarietySize, setRowField,
  addImage, removeImage, addDesign, removeVariety, addSizeColumn, removeDesign, toggleRowReceived,
} from '../../lib/vendorDesignEdit';

// Phase 1's editable "Designs & Varieties" table for a vendor order.
// Field edits (typing) save after a short pause; structural edits (add/remove a
// design, variety or size column; ticking received) save immediately.

interface Props {
  order: VendorOrder;
  data: AppData;
  units: string[];
  canEdit: boolean;
  onEdit: (next: VendorOrder, detail: string, immediate: boolean) => void;
  onPatch: (patch: { vendorOrders: VendorOrder[]; orders?: Order[] }, detail: string) => void;
  onWho: (designId: string) => void;
  onHold: (designId: string) => void;
}

const inp = 'bg-white border border-black/10 rounded px-1 py-0.5 text-[#1a1916] text-xs focus:outline-none focus:border-[#534AB7]';

export default function VendorDesignsEditor({ order, data, units, canEdit, onEdit, onPatch, onWho, onHold }: Props) {
  const [picker, setPicker] = useState<{ designId: string; varietyId: string | null; code: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const designs = order.designs ?? [];
  const cols = sizeColumns(order);
  const unitOptions = (cur?: string) => (cur && !units.includes(cur) ? [...units, cur] : units);

  const sizeCell = (d: VendorDesign, sz: string, value: number, onChange: (n: number) => void) => {
    const pooled = isPooledRow(d);
    if (!canEdit) return <span className="text-[#1a1916]/80">{value || 0}</span>;
    return (
      <input type="number" min="0" value={value || ''} placeholder="0" data-qty="1" onKeyDown={qtyTab}
        disabled={pooled} title={pooled ? 'Shared by several customers - change it with the 👥 customers button' : undefined}
        onChange={e => onChange(Number(e.target.value))}
        className={`w-12 text-center ${inp} ${pooled ? 'opacity-50 cursor-not-allowed' : ''}`} aria-label={`quantity ${sz}`} />
    );
  };

  function confirmRemove(d: VendorDesign) {
    const label = d.code || d.name || 'this design';
    const pooled = isPooledRow(d) ? `\n\nIt is shared by ${d.sources!.length} customer order(s) - they will be un-linked and can be sent again.` : '';
    if (!confirm(`Remove "${label}" from ${order.orderId}?${pooled}`)) return;
    const r = removeDesign(data, order.id, d.id);
    onPatch(r, `Removed design ${label} from ${order.orderId}`);
  }

  function tickReceived(d: VendorDesign, varietyId: string | null) {
    const r = toggleRowReceived(data, order.id, d.id, varietyId);
    if (r) onPatch(r, `${order.orderId} ${d.code || d.name || 'row'} marked ${r.received ? 'received' : 'pending'}`);
  }

  function askAddSize() {
    const label = prompt('Enter size label (e.g. 2/16):');
    if (!label) return;
    const r = addSizeColumn(order, label);
    if (r.error) { alert(r.error); return; }
    onEdit(r.vo, `Added size ${label.trim()} to ${order.orderId}`, true);
  }

  const rowClass = (received?: boolean, onHold?: boolean) =>
    `border-b border-black/[0.07] ${onHold ? 'border-l-4 border-l-amber-400' : received ? 'border-l-4 border-l-green-500 bg-green-50/40' : ''}`;

  return (
    <div className="mb-3">
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <span className="text-xs font-semibold text-[#1a1916]/70">Designs ({designs.length})</span>
        <span className="flex-1" />
        {canEdit && (
          <button onClick={() => setImporting(true)} title="Copy rows from customer orders assigned to this vendor into this vendor order"
            className="text-xs px-2.5 py-1 rounded-md bg-[#E8F5E9] text-[#1B5E20] border border-[#A5D6A7] font-bold">📥 Import from Customer Orders</button>
        )}
        {canEdit && (
          <button onClick={() => onEdit(addDesign(order), `Added a design to ${order.orderId}`, true)}
            className="text-xs px-2.5 py-1 rounded-md bg-[#534AB7] text-white">+ Add manually</button>
        )}
      </div>
      {designs.length === 0 && <p className="text-xs text-[#1a1916]/40 text-center py-3">No designs yet.</p>}
      {designs.length > 0 && (
        <div className="overflow-x-auto border border-black/10 rounded-lg">
          <table className="variety-table !text-xs">
            <thead>
              <tr className="bg-[#fafaff] text-[#1a1916]/55">
                <th className="text-left px-2 py-1.5 font-medium min-w-[110px]">Design code</th>
                <th className="px-2 py-1.5 font-medium">Photos</th>
                {cols.map(sz => <th key={sz} className="px-1 py-1.5 font-medium">{sz}</th>)}
                <th className="px-2 py-1.5 font-medium text-[#534AB7]">Total</th>
                <th className="px-1 py-1.5 font-medium">Unit</th>
                <th className="px-1 py-1.5 font-medium">Rate (₹)</th>
                <th className="px-1 py-1.5 font-medium">Received</th>
                {canEdit && <th className="px-1 py-1.5" />}
              </tr>
            </thead>
            <tbody>
              {designs.map(d => {
                const flat = isFlatVendorRow(d);
                const dv = flat && (d.varieties ?? []).length === 1 ? d.varieties![0] : null; // blank/Default variety holds the row's data
                const holder = dv ?? d;
                const sizes = d.sizes; // the row's own sizes are the truth; a lone blank/Default variety only mirrors them
                const imgs: DesignImage[] = dv ? (dv.images ?? []) : (d.images ?? []);
                const received = !!d.received || (dv ? !!dv.received : false);
                const pooled = isPooledRow(d);
                const codeCell = (
                  <td className="px-2 py-1">
                    {canEdit
                      ? <input value={d.code ?? ''} placeholder="Code" onChange={e => onEdit(setCode(order, d.id, e.target.value), `Edited code in ${order.orderId}`, false)} className={`w-24 ${inp}`} />
                      : <span>{d.code || d.name || '—'}</span>}
                    {pooled && (
                      <button onClick={() => onWho(d.id)} title="Which customers is this row for?"
                        className="ml-1 text-[10px] font-semibold bg-[#534AB7]/20 text-[#3C3489] rounded-full px-1.5 py-0.5">👥 {d.sources!.length}</button>
                    )}
                    {!pooled && flat && canEdit && (d.code ?? '').trim() && (
                      <button onClick={() => onWho(d.id)} title="Link this row to customer orders"
                        className="ml-1 text-[10px] font-semibold bg-[#FFF3E0] text-[#E65100] border border-[#FFB74D] rounded-full px-1.5 py-0.5">👥 +</button>
                    )}
                    {d.onHold
                      ? <button onClick={() => canEdit && onHold(d.id)} className="ml-1 text-[9px] font-bold bg-amber-400/15 text-amber-700 border border-amber-400/40 rounded-full px-1.5 py-0.5" title={`On hold - ${d.holdReason || '(no reason given)'}. Click to edit or take off hold.`}>⏸ hold</button>
                      : canEdit && <button onClick={() => onHold(d.id)} title="Put this row on hold" className="ml-1 text-[10px] text-[#1a1916]/40 hover:text-amber-700">⏸</button>}
                  </td>
                );
                if (flat) {
                  return (
                    <tr key={d.id} className={rowClass(received, d.onHold)}>
                      {codeCell}
                      <td className="px-2 py-1">
                        <PhotoStrip images={imgs} label={d.code || d.name} canEdit={canEdit}
                          onAdd={() => setPicker({ designId: d.id, varietyId: dv?.id ?? null, code: d.code ?? '' })}
                          onRemove={i => onEdit(removeImage(order, d.id, dv?.id ?? null, i), `Removed a photo in ${order.orderId}`, true)} />
                      </td>
                      {cols.map(sz => (
                        <td key={sz} className="text-center px-1 py-1">
                          {sizeCell(d, sz, Number(sizes?.[sz]) || 0, v => onEdit(setFlatSize(order, d.id, sz, v), `Edited quantity in ${order.orderId}`, false))}
                        </td>
                      ))}
                      <td className="text-center font-semibold text-[#534AB7]">{voQty(sizes)}</td>
                      <td className="px-1 py-1">{unitCell(holder.unit, d.id, null)}</td>
                      <td className="px-1 py-1">{rateCell(holder.rate, d.id, null)}</td>
                      <td className="text-center">{recvCell(received, () => tickReceived(d, null))}</td>
                      {canEdit && (
                        <td className="px-1 py-1 whitespace-nowrap">
                          <button onClick={() => confirmRemove(d)} className="text-[10px] text-red-700">Remove</button>
                        </td>
                      )}
                    </tr>
                  );
                }
                // An older order with several lines: a total row, then one row per line
                return [
                  <tr key={d.id} className={rowClass(false, d.onHold)}>
                    {codeCell}
                    <td className="px-2 py-1">
                      <PhotoStrip images={d.images ?? []} label={d.code || d.name} canEdit={canEdit}
                        onAdd={() => setPicker({ designId: d.id, varietyId: null, code: d.code ?? '' })}
                        onRemove={i => onEdit(removeImage(order, d.id, null, i), `Removed a photo in ${order.orderId}`, true)} />
                    </td>
                    {cols.map(sz => <td key={sz} className="text-center text-[#1a1916]/50">{Number(d.sizes?.[sz]) || 0}</td>)}
                    <td className="text-center font-semibold text-[#534AB7]">{voQty(d.sizes)}</td>
                    <td /><td /><td />
                    {canEdit && (
                      <td className="px-1 py-1 whitespace-nowrap">
                        <button onClick={() => confirmRemove(d)} className="text-[10px] text-red-700">Remove</button>
                      </td>
                    )}
                  </tr>,
                  ...(d.varieties ?? []).map(v => (
                    <tr key={v.id} className={rowClass(v.received, v.onHold)}>
                      <td className="pl-5 pr-2 py-1">
                        <span className="text-[#AFA9EC] mr-1">└</span>
                        <span className="font-mono font-semibold text-[#3C3489]">{lineCode(d, v)}</span>
                      </td>
                      <td className="px-2 py-1">
                        <PhotoStrip images={v.images ?? []} label={lineCode(d, v)} canEdit={canEdit}
                          onAdd={() => setPicker({ designId: d.id, varietyId: v.id, code: d.code ?? '' })}
                          onRemove={i => onEdit(removeImage(order, d.id, v.id, i), `Removed a photo in ${order.orderId}`, true)} />
                      </td>
                      {cols.map(sz => (
                        <td key={sz} className="text-center px-1 py-1">
                          {sizeCell(d, sz, Number(v.sizes?.[sz]) || 0, n => onEdit(setVarietySize(order, d.id, v.id, sz, n), `Edited quantity in ${order.orderId}`, false))}
                        </td>
                      ))}
                      <td className="text-center">{voQty(v.sizes)}</td>
                      <td className="px-1 py-1">{unitCell(v.unit, d.id, v.id)}</td>
                      <td className="px-1 py-1">{rateCell(v.rate, d.id, v.id)}</td>
                      <td className="text-center">{recvCell(!!v.received, () => tickReceived(d, v.id))}</td>
                      {canEdit && <td className="px-1"><button onClick={() => { if (confirm(`Remove line ${lineCode(d, v)} and its quantities?`)) onEdit(removeVariety(order, d.id, v.id), `Removed ${lineCode(d, v)} from ${order.orderId}`, true); }} className="text-red-700 text-[11px]" title="Remove line">✕</button></td>}
                    </tr>
                  )),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
      {canEdit && designs.length > 0 && (
        <button onClick={askAddSize} className="mt-2 text-xs px-2.5 py-1 border border-black/15 rounded-md">+ Add size column</button>
      )}
      {importing && (
        <ImportFromOrdersModal data={data} vo={order} onImport={onPatch} onClose={() => setImporting(false)} />
      )}
      {picker && (
        <PhotoPickerModal designCode={picker.code}
          onAttach={img => { onEdit(addImage(order, picker.designId, picker.varietyId, img), `Added a photo in ${order.orderId}`, true); setPicker(null); }}
          onClose={() => setPicker(null)} />
      )}
    </div>
  );

  function unitCell(unit: string | undefined, designId: string, varietyId: string | null) {
    if (!canEdit) return <span className={unit ? '' : 'text-red-700'}>{unit || 'not set'}</span>;
    return (
      <select value={unit ?? ''} onChange={e => onEdit(setRowField(order, designId, varietyId, { unit: e.target.value }), `Changed unit in ${order.orderId}`, true)} className={`w-16 ${inp}`}>
        <option value="">— not set —</option>
        {unitOptions(unit).map(u => <option key={u} value={u}>{u}</option>)}
      </select>
    );
  }
  function rateCell(rate: number | undefined, designId: string, varietyId: string | null) {
    if (!canEdit) return <span>{rate ? `₹${rate}` : '—'}</span>;
    return (
      <input type="number" min="0" step="0.01" placeholder="₹" value={rate ?? ''}
        onChange={e => onEdit(setRowField(order, designId, varietyId, { rate: e.target.value === '' ? undefined : Number(e.target.value) }), `Changed rate in ${order.orderId}`, false)}
        className={`w-16 text-right ${inp}`} />
    );
  }
  function recvCell(on: boolean, toggle: () => void) {
    if (!canEdit) return <span>{on ? '✅' : '—'}</span>;
    return <button onClick={toggle} title={on ? 'Mark pending' : 'Mark received'} className={`text-[11px] px-1.5 py-0.5 rounded border ${on ? 'bg-green-500/20 text-green-700 border-green-500/40' : 'bg-white text-[#1a1916]/40 border-black/10'}`}>{on ? '✓' : '☐'}</button>;
  }
}
