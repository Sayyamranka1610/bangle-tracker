import { useState } from 'react';
import type { AppData, DesignImage, Order, VendorDesign, VendorOrder } from '../../types';
import { GroupGallery, RowThumbs } from '../split/RowPhotos';
import Portal from '../Portal';
import PhotoPickerModal from '../designs/PhotoPickerModal';
import ImportFromOrdersModal from './ImportFromOrdersModal';
import ReceiveModal from './ReceiveModal';
import { qtyTab } from '../../lib/qtyTab';
import { lineCode } from '../../lib/lineCode';
import { uid } from '../../lib/orderUtils';
import { voQty } from '../../lib/vendorWhoUtils';
import { qtyByUnitText } from '../../lib/qtyText';
import { receivableDesigns } from '../../lib/receiveUtils';
import { addSizeTo, deleteSizeFrom, groupByName, groupSizeKeys, sizeColumnTotal } from '../../lib/sizeColumns';
import { isFlatVendorRow } from '../../lib/vendorUtils';
import {
  sizeColumns, isPooledRow, setCode, setFlatSize, setVarietySize, setRowField,
  addImage, removeImage, addDesign, removeVariety, removeDesign, toggleRowReceived,
} from '../../lib/vendorDesignEdit';

// "Designs" tab of a vendor order, laid out like the current app
// (buildVendorDesignsPanel): one purple block per design name, its photos, then
// an editable table. Typing saves after a short pause; adding, removing and
// ticking save at once.

interface Props {
  order: VendorOrder;
  data: AppData;
  units: string[];
  dnames: string[];
  canEdit: boolean;
  onEdit: (next: VendorOrder, detail: string, immediate: boolean) => void;
  onPatch: (patch: { vendorOrders: VendorOrder[]; orders?: Order[] }, detail: string) => void;
  onWho: (designId: string) => void;
  onHold: (designId: string) => void;
}

const smallSelect = { fontSize: 11, padding: '3px 4px', borderRadius: 5, border: '1px solid #AFA9EC', background: '#f7f6ff', color: '#3C3489', width: '100%' } as const;
const rateInput = { fontSize: 11, padding: '3px 5px', border: '1px solid #AFA9EC', borderRadius: 5, width: 72, textAlign: 'right' } as const;
const rowStyle = (received?: boolean, onHold?: boolean) => ({
  background: received ? '#F0FFF4' : '#fff',
  borderLeft: onHold ? '4px solid #FF9800' : received ? '4px solid #4CAF50' : '4px solid transparent',
});

export default function VendorDesignsPanel({ order, data, units, dnames, canEdit, onEdit, onPatch, onWho, onHold }: Props) {
  const [picker, setPicker] = useState<{ designId: string; varietyId: string | null; code: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const designs = order.designs ?? [];
  const pooledCount = receivableDesigns(order).length;

  // ── actions ──
  function confirmRemove(d: VendorDesign) {
    const label = d.code || d.name || 'this design';
    const pooled = isPooledRow(d) ? `\n\nIt is shared by ${d.sources!.length} customer order(s) - they will be un-linked and can be sent again.` : '';
    if (!confirm(`Remove "${label}" from ${order.orderId}?${pooled}`)) return;
    onPatch(removeDesign(data, order.id, d.id), `Removed design ${label} from ${order.orderId}`);
  }
  function tickReceived(d: VendorDesign, varietyId: string | null) {
    const r = toggleRowReceived(data, order.id, d.id, varietyId);
    if (r) onPatch(r, `${order.orderId} ${d.code || d.name || 'row'} marked ${r.received ? 'received' : 'pending'}`);
  }
  function renameGroup(list: VendorDesign[], value: string) {
    const ids = new Set(list.map(d => d.id));
    onEdit({ ...order, designs: designs.map(d => ids.has(d.id) ? { ...d, name: value } : d) }, `Renamed a design in ${order.orderId}`, true);
  }
  function addCode(name: string, sizes: string[]) {
    const design: VendorDesign = { id: uid(), name, code: '', sizes: Object.fromEntries(sizes.map(s => [s, 0])), varieties: [], images: [], unit: 'pcs' };
    onEdit({ ...order, designs: [...designs, design] }, `Added a design code to ${order.orderId}`, true);
  }
  function addSize(list: VendorDesign[]) {
    const size = prompt('Enter size label (e.g. 2/16):')?.trim();
    if (!size) return;
    if (groupSizeKeys(list).includes(size)) { alert('That size already exists.'); return; }
    onEdit({ ...order, designs: addSizeTo(designs, new Set(list.map(d => d.id)), size) }, `Added size ${size} to ${order.orderId}`, true);
  }
  function deleteSize(list: VendorDesign[], size: string) {
    // Quantities shared with customers are changed through the customers button, not by dropping a column.
    if (list.some(d => isPooledRow(d) && sizeColumnTotal([d], size) > 0)) {
      alert(`Size ${size} has quantities linked to customer orders.\n\nUnlink or change those with the 👥 button first.`);
      return;
    }
    const total = sizeColumnTotal(list, size);
    if (total > 0 && !confirm(`Column ${size} has ${total} entered in it.\n\nDelete the column and those quantities?`)) return;
    onEdit({ ...order, designs: deleteSizeFrom(designs, new Set(list.map(d => d.id)), size) }, `Deleted size ${size} from ${order.orderId}`, true);
  }

  // ── cells ──
  const qtyCell = (d: VendorDesign, sz: string, value: number, change: (n: number) => void) => {
    const pooled = isPooledRow(d);
    return (
      <td key={sz}>
        <input type="number" min="0" className="qty-inp" data-qty="1" value={value}
          disabled={!canEdit || pooled} title={pooled ? 'Shared by several customers - change it with the 👥 customers button' : undefined}
          aria-label={`quantity ${sz}`} onFocus={e => e.target.select()} onKeyDown={qtyTab}
          onChange={e => change(Number(e.target.value))} />
      </td>
    );
  };
  const unitCell = (unit: string | undefined, designId: string, varietyId: string | null) => (
    <td>
      <select value={unit ?? ''} disabled={!canEdit} style={smallSelect}
        onChange={e => onEdit(setRowField(order, designId, varietyId, { unit: e.target.value }), `Changed unit in ${order.orderId}`, true)}>
        <option value="">— not set —</option>
        {(unit && !units.includes(unit) ? [...units, unit] : units).map(u => <option key={u} value={u}>{u}</option>)}
      </select>
    </td>
  );
  const rateCell = (rate: number | undefined, designId: string, varietyId: string | null) => (
    <td>
      <input type="number" min="0" step="0.01" placeholder="₹" value={rate ?? ''} disabled={!canEdit} style={rateInput}
        onChange={e => onEdit(setRowField(order, designId, varietyId, { rate: e.target.value === '' ? undefined : Number(e.target.value) }), `Changed rate in ${order.orderId}`, false)} />
    </td>
  );
  const receivedButton = (on: boolean, click: () => void) => (
    <button className="icon-btn sm" disabled={!canEdit} onClick={click} title={on ? 'Received ✓ — click to undo' : 'Mark as received from vendor'}
      style={on ? { background: '#E1F5EE', color: '#0F6E56', borderColor: '#0F6E56', fontWeight: 700 } : { background: '#F8F9FA', color: '#ADB5BD', borderColor: '#DEE2E6', fontWeight: 700 }}>✓</button>
  );
  const holdButton = (d: VendorDesign) => canEdit && (
    <button className="icon-btn sm no-print" onClick={() => onHold(d.id)} title={d.onHold ? 'On hold — click to edit reason or take off hold' : 'Put this on hold'}
      style={d.onHold ? { background: '#FFF3E0', color: '#BF360C', borderColor: '#FFB74D' } : { background: '#F8F9FA', color: '#ADB5BD', borderColor: '#DEE2E6' }}>⏸</button>
  );
  const holdBadge = (d: VendorDesign) => d.onHold && (
    <span className="no-print" onClick={() => canEdit && onHold(d.id)} title={`⏸ On hold — ${d.holdReason || '(no reason given)'}. Click to edit or take off hold.`}
      style={{ display: 'inline-block', fontSize: 9, fontWeight: 700, background: '#FFF3E0', color: '#BF360C', border: '1px solid #FFB74D', borderRadius: 20, padding: '2px 8px', cursor: 'pointer', whiteSpace: 'nowrap', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>
      ⏸ On hold — {d.holdReason || '(no reason given)'}
    </span>
  );
  const linkControl = (d: VendorDesign) => {
    const sources = d.sources ?? [];
    const chip = { fontSize: 9, borderRadius: 5, padding: '2px 7px', whiteSpace: 'nowrap', cursor: 'pointer' } as const;
    if (sources.length) {
      return (
        <span onClick={() => onWho(d.id)} title="See the customer(s) behind this row"
          style={{ ...chip, fontWeight: 700, background: '#EEEDFE', color: '#534AB7', border: '1px solid #C6C1F0' }}>
          {sources.length > 1 ? `👥 ${sources.length} customers` : `🔗 ${sources[0].orderLabel || 'CO'}`}
        </span>
      );
    }
    if (d.sourceCoId) {
      return (
        <span onClick={() => onWho(d.id)} title="Linked — click to see or add customers"
          style={{ ...chip, color: '#27AE60', background: '#E9F7EF', border: '1px solid #A9DFBF' }}>🔗 {d.sourceCoNum || 'CO'}</span>
      );
    }
    if (!canEdit || !(d.code ?? '').trim()) return null;
    return (
      <button className="icon-btn sm" onClick={() => onWho(d.id)} title="Link to customer order"
        style={{ background: '#FFF3E0', color: '#E65100', borderColor: '#FFB74D', fontSize: 10, padding: '3px 7px' }}>🔗 Link</button>
    );
  };
  const removeButton = (d: VendorDesign) => canEdit && <button className="icon-btn danger sm" onClick={() => confirmRemove(d)} title="Remove">✕</button>;
  const codeInput = (d: VendorDesign, bold?: boolean) => (
    <input className="variety-name-inp" value={d.code ?? ''} placeholder="Code" disabled={!canEdit} style={{ maxWidth: 110, fontWeight: bold ? 700 : undefined }}
      onChange={e => onEdit(setCode(order, d.id, e.target.value), `Edited code in ${order.orderId}`, false)} />
  );
  const thumbs = (images: DesignImage[] | undefined, d: VendorDesign, varietyId: string | null, label: string) => (
    <RowThumbs images={images ?? []} label={label} canEdit={canEdit}
      onAdd={() => setPicker({ designId: d.id, varietyId, code: d.code ?? '' })}
      onRemove={i => onEdit(removeImage(order, d.id, varietyId, i), `Removed a photo in ${order.orderId}`, true)} />
  );

  return (
    <>
      <div className="section-head" style={{ marginTop: 0, justifyContent: 'space-between' }}>
        <span style={{ textAlign: 'left' }}>Designs ({designs.length}) — Order total: <strong>{qtyByUnitText(designs)}</strong></span>
        {canEdit && (
          <div className="no-print" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {pooledCount > 0 && (
              <button className="icon-btn" onClick={() => setReceiving(true)} title="Enter received quantities and split them back to the customers">📥 Receive &amp; split</button>
            )}
            <button className="icon-btn" onClick={() => setImporting(true)} title="Copy rows from customer orders assigned to this vendor into this vendor order"
              style={{ background: '#E8F5E9', color: '#1B5E20', borderColor: '#A5D6A7', fontWeight: 700 }}>📥 Import from Customer Orders</button>
            <button className="icon-btn primary" onClick={() => onEdit(addDesign(order), `Added a design to ${order.orderId}`, true)}>+ Add manually</button>
          </div>
        )}
      </div>

      {designs.length === 0 && <div style={{ fontSize: 12, color: '#aaa', textAlign: 'center', padding: '1rem' }}>No designs yet.</div>}

      {groupByName(designs).map(group => {
        const list = group.items.map(x => x.d);
        const found = groupSizeKeys(list);
        const cols = found.length ? found : sizeColumns(order);
        const totals = cols.map(sz => sizeColumnTotal(list, sz));
        const grand = totals.reduce((a, v) => a + v, 0);
        const photos = list.flatMap(d => {
          const label = d.code || d.name || '';
          const own = (d.images ?? []).map(img => ({ img, label }));
          const lines = (d.varieties ?? []).flatMap(v => (v.images ?? []).map(img => ({ img, label: isFlatVendorRow(d) ? label : lineCode(d, v) })));
          return [...own, ...lines];
        });
        const gid = `vdn-${list[0].id}`;
        return (
          <div key={group.key} className="design-name-group">
            <div className="design-name-group-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 13, opacity: .75, flexShrink: 0 }}>🎨</span>
                <input key={group.name} className="inline-edit" defaultValue={group.name} disabled={!canEdit} list={gid} title="Click to rename" placeholder="Design name"
                  style={{ fontSize: 14, fontWeight: 700, color: '#fff', background: 'rgba(255,255,255,.15)', borderBottomColor: 'rgba(255,255,255,.5)', minWidth: 120, padding: '2px 6px', borderRadius: 4, flex: 1 }}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  onBlur={e => { if (e.target.value !== group.name) renameGroup(list, e.target.value); }} />
                <datalist id={gid}>{dnames.map(n => <option key={n} value={n} />)}</datalist>
              </div>
              <span className="dng-meta">{list.length} code{list.length === 1 ? '' : 's'} · {qtyByUnitText(list)}</span>
            </div>
            <div className="design-name-group-body" style={{ padding: '0 0 6px' }}>
              <GroupGallery photos={photos} />
              <div className="variety-table-wrap" style={{ borderRadius: 0, borderLeft: 'none', borderRight: 'none', borderTop: '1px dashed #AFA9EC', margin: 0 }}>
                <table className="variety-table">
                  <thead>
                    <tr>
                      <th style={{ minWidth: 130, textAlign: 'left' }}>Design code</th>
                      <th style={{ minWidth: 80 }}>Images</th>
                      {cols.map(sz => (
                        <th key={sz} className="sz-head">
                          {sz}
                          {canEdit && (
                            <button type="button" tabIndex={-1} className="no-print" onClick={() => deleteSize(list, sz)}
                              title="Delete this size column (removes it from all designs in this group)"
                              style={{ display: 'block', margin: '2px auto 0', background: 'transparent', border: 'none', color: 'rgba(255,255,255,.7)', fontSize: 10, lineHeight: 1, padding: '2px 4px', borderRadius: 3 }}>✕ del</button>
                          )}
                        </th>
                      ))}
                      <th style={{ minWidth: 70 }}>Total</th>
                      <th style={{ minWidth: 72 }}>Unit</th>
                      <th style={{ minWidth: 72 }}>Rate (₹)</th>
                      <th style={{ minWidth: 70 }} className="no-print">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map(d => {
                      if (isFlatVendorRow(d)) {
                        const dv = (d.varieties ?? []).length === 1 ? d.varieties![0] : null; // a lone blank/Default line holds the row's photos, unit and rate
                        const holder = dv ?? d;
                        const received = !!d.received || !!dv?.received;
                        return (
                          <tr key={d.id} style={rowStyle(received, d.onHold)}>
                            <td>{codeInput(d)}{holdBadge(d)}</td>
                            <td>{thumbs(dv ? dv.images : d.images, d, dv?.id ?? null, d.code || d.name || '')}</td>
                            {cols.map(sz => qtyCell(d, sz, Number(d.sizes?.[sz]) || 0, v => onEdit(setFlatSize(order, d.id, sz, v), `Edited quantity in ${order.orderId}`, false)))}
                            <td className="total-col">{voQty(d.sizes)}</td>
                            {unitCell(holder.unit, d.id, null)}
                            {rateCell(holder.rate, d.id, null)}
                            <td className="no-print">
                              <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center' }}>
                                {receivedButton(received, () => tickReceived(d, null))}
                                {holdButton(d)}
                                {linkControl(d)}
                                {removeButton(d)}
                              </div>
                            </td>
                          </tr>
                        );
                      }
                      // An older row holding several codes: a heading row, then one row per code.
                      return [
                        <tr key={d.id} style={{ background: '#EEEDFE' }}>
                          <td style={{ fontWeight: 700 }}>{codeInput(d, true)}{holdBadge(d)}</td>
                          <td>{thumbs(d.images, d, null, d.code || d.name || '')}</td>
                          <td colSpan={cols.length} style={{ textAlign: 'center', fontSize: 10, color: '#6C64CC', fontStyle: 'italic', padding: 6 }}>
                            {d.varieties!.length} codes — see rows below
                          </td>
                          <td className="total-col" />
                          <td /><td />
                          <td className="no-print">
                            <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>{holdButton(d)}{linkControl(d)}{removeButton(d)}</div>
                          </td>
                        </tr>,
                        ...d.varieties!.map(v => (
                          <tr key={v.id} style={{ ...rowStyle(v.received, v.onHold), background: v.received ? '#F0FFF4' : '#FAFAFF' }}>
                            <td style={{ paddingLeft: 22 }}>
                              <span style={{ color: '#AFA9EC', marginRight: 4, fontSize: 13 }}>└</span>
                              <span style={{ fontWeight: 700, color: '#3C3489' }}>{lineCode(d, v)}</span>
                            </td>
                            <td>{thumbs(v.images, d, v.id, lineCode(d, v))}</td>
                            {cols.map(sz => qtyCell(d, sz, Number(v.sizes?.[sz]) || 0, n => onEdit(setVarietySize(order, d.id, v.id, sz, n), `Edited quantity in ${order.orderId}`, false)))}
                            <td className="total-col">{voQty(v.sizes)}</td>
                            {unitCell(v.unit, d.id, v.id)}
                            {rateCell(v.rate, d.id, v.id)}
                            <td className="no-print">
                              <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                                {receivedButton(!!v.received, () => tickReceived(d, v.id))}
                                {canEdit && (
                                  <button className="icon-btn danger sm" title="Remove line" onClick={() => {
                                    if (confirm(`Remove line ${lineCode(d, v)} and its quantities?`)) onEdit(removeVariety(order, d.id, v.id), `Removed ${lineCode(d, v)} from ${order.orderId}`, true);
                                  }}>✕</button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )),
                      ];
                    })}
                  </tbody>
                  {grand > 0 && (
                    <tfoot>
                      <tr>
                        <td colSpan={2} style={{ textAlign: 'right', color: '#534AB7', fontWeight: 600, fontSize: 11 }}>Group total →</td>
                        {totals.map((t, i) => <td key={cols[i]}><strong>{t}</strong></td>)}
                        <td className="grand-total"><strong>{grand}</strong></td>
                        <td /><td /><td className="no-print" />
                      </tr>
                    </tfoot>
                  )}
                </table>
                {canEdit && (
                  <div style={{ padding: '5px 10px 6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid #F1EFE8' }} className="no-print">
                    <button className="icon-btn" onClick={() => addCode(group.name, cols)}>+ Add design code</button>
                    <button className="icon-btn sm" onClick={() => addSize(list)}>+ Add size</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* Pop-ups sit outside the .p1 look so they keep their own styling */}
      <Portal>
      {importing && <ImportFromOrdersModal data={data} vo={order} onImport={onPatch} onClose={() => setImporting(false)} />}
      {receiving && <ReceiveModal vo={order} onClose={() => setReceiving(false)} />}
      {picker && (
        <PhotoPickerModal designCode={picker.code}
          onAttach={img => { onEdit(addImage(order, picker.designId, picker.varietyId, img), `Added a photo in ${order.orderId}`, true); setPicker(null); }}
          onClose={() => setPicker(null)} />
      )}
      </Portal>
    </>
  );
}
