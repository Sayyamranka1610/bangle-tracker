import { useMemo, useState } from 'react';
import type { AppData, Order, EmbeddedDesign, DesignVariety, DesignImage, VendorOrder } from '../../types';
import type { Stage } from '../../lib/receivedSync';
import { DEFAULT_SIZES, makeStageFresh } from '../../lib/designUtils';
import { qtyTab } from '../../lib/qtyTab';
import { uid } from '../../lib/orderUtils';
import { addSizeTo, deleteSizeFrom, groupByName, groupSizeKeys, sizeColumnTotal } from '../../lib/sizeColumns';
import { dedupedVendorsOfType, toggleVarietyDone, toggleDesignComplete, setHold, clearHold } from '../../lib/coStageUtils';
import { lineCode } from '../../lib/lineCode';
import { isSingleRow, patchSingleRow, setSingleRowSize, singleRow, singleRowDone, singleRowSizes } from '../../lib/singleRow';
import { karigarHistory, suggestionFor } from '../../lib/karigarHistoryUtils';
import { qtyByUnitText } from '../../lib/qtyText';
import { vendorOrdersHolding } from '../../lib/voBadges';
import PhotoPickerModal from '../designs/PhotoPickerModal';
import Portal from '../Portal';
import VendorCells from './VendorCells';
import { GroupGallery, RowThumbs } from '../split/RowPhotos';

// "Designs" tab of a customer order, laid out like the current app
// (buildDesignsPanel / buildDesignsGroupTable): one purple block per design
// name, its photos, then the table with Pipe, Karigar and Plating on each row.

interface Props {
  order: Order;
  data: AppData;
  canEdit: boolean;
  dnames: string[];
  dcodes: string[];
  units: string[];
  vendorOrders: VendorOrder[];
  /** Replace the order's designs. */
  onDesigns: (designs: EmbeddedDesign[]) => void;
  /** A pipe / karigar / plating "received" tick: also updates the vendor order. */
  onTick: (designId: string, varietyId: string | null, stage: Stage) => void;
}

const smallSelect = { fontSize: 11, padding: '3px 4px', borderRadius: 5, border: '1px solid #AFA9EC', background: '#f7f6ff', color: '#3C3489', width: '100%' } as const;
const rateInput = { fontSize: 11, padding: '3px 5px', border: '1px solid #AFA9EC', borderRadius: 5, width: 72, textAlign: 'right' } as const;
const edge = (onHold?: boolean, done?: boolean) => onHold ? '4px solid #FF9800' : done ? '4px solid #4CAF50' : '4px solid transparent';

export default function OrderDesignsPanel({ order, data, canEdit, dnames, dcodes, units, vendorOrders, onDesigns, onTick }: Props) {
  const pipeVendors = dedupedVendorsOfType(vendorOrders, 'pipe');
  const karigarVendors = dedupedVendorsOfType(vendorOrders, 'karigar');
  const platingVendors = dedupedVendorsOfType(vendorOrders, 'plating');
  const khist = useMemo(() => karigarHistory(data), [data]);
  const [picker, setPicker] = useState<{ di: number; vi: number | null } | null>(null);
  const units_ = units;

  // ── changes ──
  const changeDesign = (di: number, design: EmbeddedDesign) => onDesigns(order.designs.map((d, i) => i === di ? design : d));
  const newDesign = (name: string, sizes: string[]): EmbeddedDesign => ({
    id: uid(), name, code: '', sizes: Object.fromEntries((sizes.length ? sizes : DEFAULT_SIZES).map(s => [s, 0])),
    sizesLocked: false, images: [], varieties: [], unit: 'pcs', stages: makeStageFresh(),
  });

  const rowAt = (di: number, vi: number): DesignVariety | undefined => {
    const d = order.designs[di];
    return d && (isSingleRow(d) ? singleRow(d) : d.varieties?.[vi]);
  };
  function updateRow(di: number, vi: number, patch: Partial<DesignVariety>) {
    const d = order.designs[di];
    if (isSingleRow(d)) { changeDesign(di, patchSingleRow(d, patch)); return; }
    // A whole changed row replaces the old one, so fields a helper deleted stay deleted.
    changeDesign(di, { ...d, varieties: d.varieties!.map((v, i) => i !== vi ? v : ('id' in patch ? patch as DesignVariety : { ...v, ...patch })) });
  }
  function updateSize(di: number, vi: number, sz: string, val: number) {
    const d = order.designs[di];
    if (isSingleRow(d)) { changeDesign(di, setSingleRowSize(d, sz, val)); return; }
    const varieties = d.varieties!.map((v, i) => i !== vi ? v : { ...v, sizes: { ...v.sizes, [sz]: val } });
    const keys = [...new Set(varieties.flatMap(v => Object.keys(v.sizes ?? {})))];
    const sizes = Object.fromEntries(keys.map(k => [k, varieties.reduce((a, v) => a + (Number(v.sizes[k]) || 0), 0)]));
    changeDesign(di, { ...d, varieties, sizes });
  }
  function attachImage(di: number, vi: number | null, image: DesignImage) {
    const d = order.designs[di];
    changeDesign(di, vi === null
      ? { ...d, images: [...(d.images ?? []), image] }
      : { ...d, varieties: d.varieties!.map((v, i) => i === vi ? { ...v, images: [...(v.images ?? []), image] } : v) });
  }
  function removeImage(di: number, vi: number | null, index: number) {
    const d = order.designs[di];
    changeDesign(di, vi === null
      ? { ...d, images: (d.images ?? []).filter((_, i) => i !== index) }
      : { ...d, varieties: d.varieties!.map((v, i) => i === vi ? { ...v, images: (v.images ?? []).filter((_, j) => j !== index) } : v) });
  }
  function renameGroup(list: EmbeddedDesign[], value: string) {
    const ids = new Set(list.map(d => d.id));
    onDesigns(order.designs.map(d => ids.has(d.id) ? { ...d, name: value } : d));
  }
  function addSize(list: EmbeddedDesign[]) {
    const size = prompt('Type the size to add (e.g. 2/2, 2/12, 2/14).\nEvery code in this group gets it with quantity 0.')?.trim();
    if (!size) return;
    if (groupSizeKeys(list).includes(size)) { alert(`Size "${size}" already exists in this group.`); return; }
    onDesigns(addSizeTo(order.designs, new Set(list.map(d => d.id)), size));
  }
  function deleteSize(list: EmbeddedDesign[], size: string) {
    const total = sizeColumnTotal(list, size);
    if (total > 0 && !confirm(`Column ${size} has ${total} entered in it.\n\nDelete the column and those quantities?`)) return;
    onDesigns(deleteSizeFrom(order.designs, new Set(list.map(d => d.id)), size));
  }
  function removeDesignAsk(di: number) {
    const d = order.designs[di];
    if (order.designs.length <= 1) { alert('An order needs at least one design. Delete the whole order instead.'); return; }
    if (confirm(`Remove "${d.code || d.name || 'this design'}" and its quantities from this order?`)) onDesigns(order.designs.filter((_, i) => i !== di));
  }
  function removeLine(di: number, vi: number) {
    const d = order.designs[di];
    if ((d.varieties?.length ?? 0) <= 1) return;
    if (!confirm(`Remove line ${lineCode(d, d.varieties![vi])} and its quantities?`)) return;
    const varieties = d.varieties!.filter((_, i) => i !== vi);
    const sizes = Object.fromEntries(Object.keys(d.sizes ?? {}).map(s => [s, varieties.reduce((a, v) => a + (Number(v.sizes?.[s]) || 0), 0)]));
    changeDesign(di, { ...d, varieties, sizes });
  }
  // Single-row designs are dispatched at design level (all production stages too).
  function toggleSingleDone(di: number) {
    const d = order.designs[di];
    const label = d.code || d.name || 'this design';
    if (!confirm(singleRowDone(d) ? `Undo dispatch for "${label}"?` : `Mark "${label}" as dispatched?`)) return;
    changeDesign(di, toggleDesignComplete(d));
  }
  // A reason is required to put something on hold; clearing the text takes it off.
  function toggleHold(di: number, vi: number) {
    const v = rowAt(di, vi);
    if (!v) return;
    const d = order.designs[di];
    const label = lineCode(d, isSingleRow(d) ? null : v);
    if (v.onHold) {
      const next = prompt(`Hold reason for ${label}:\n\n(clear the text and press OK to take it off hold)`, v.holdReason ?? '');
      if (next === null) return;
      updateRow(di, vi, next.trim() ? setHold(v, next.trim()) : clearHold(v));
      return;
    }
    const reason = prompt(`Why is "${label}" on hold?\n\n(e.g. waiting on gold rate, client changed mind, material shortage)`);
    if (reason?.trim()) updateRow(di, vi, setHold(v, reason.trim()));
  }
  function editNote(di: number, vi: number) {
    const v = rowAt(di, vi);
    if (!v) return;
    const next = prompt('Special request for this item row\n\nShows under the row here, on the Dashboard card, and next to your name on the Pooling Board.\n\nLeave blank to remove it.', v.note ?? '');
    if (next !== null) updateRow(di, vi, { ...v, note: next.trim() || undefined });
  }

  // ── cells ──
  const holdButton = (di: number, vi: number, v: DesignVariety) => (
    <button className="icon-btn sm no-print" disabled={!canEdit} onClick={() => toggleHold(di, vi)}
      title={v.onHold ? 'On hold — click to edit reason or take off hold' : 'Put this on hold'}
      style={v.onHold ? { background: '#FFF3E0', color: '#BF360C', borderColor: '#FFB74D' } : { background: '#F8F9FA', color: '#ADB5BD', borderColor: '#DEE2E6' }}>⏸</button>
  );
  const holdBadge = (di: number, vi: number, v: DesignVariety) => v.onHold && (
    <span className="no-print" onClick={() => canEdit && toggleHold(di, vi)} title={`⏸ On hold — ${v.holdReason || '(no reason given)'}. Click to edit or take off hold.`}
      style={{ display: 'inline-block', fontSize: 9, fontWeight: 700, background: '#FFF3E0', color: '#BF360C', border: '1px solid #FFB74D', borderRadius: 20, padding: '2px 8px', cursor: 'pointer', whiteSpace: 'nowrap', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>
      ⏸ On hold — {v.holdReason || '(no reason given)'}
    </span>
  );
  const voBadges = (d: EmbeddedDesign, v: DesignVariety | null) => vendorOrdersHolding(vendorOrders, order.id, d, v).map(id => (
    <span key={id} className="co-src-badge" title="Currently in this vendor order">→ {id}</span>
  ));
  const codeInput = (d: EmbeddedDesign, di: number, bold: number) => {
    const empty = !(d.code ?? '').trim();
    return (
      <>
        {empty && <span style={{ fontSize: 9, fontWeight: 700, color: '#BA7517', letterSpacing: '.04em' }}>ADD CODE ↓</span>}
        <input key={d.code ?? ''} className="variety-name-inp" defaultValue={d.code ?? ''} placeholder="e.g. DC-001" list={`codes-${order.id}`} disabled={!canEdit}
          style={{ minWidth: 120, fontWeight: bold, borderColor: empty ? '#EF9F27' : '#AFA9EC', background: empty ? '#FFFBF0' : undefined, fontSize: 12 }}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          onBlur={e => { if (e.target.value !== (d.code ?? '')) changeDesign(di, { ...d, code: e.target.value }); }} />
      </>
    );
  };
  const sizeCell = (di: number, vi: number, sz: string, value: number) => (
    <td key={sz}>
      <input type="number" min="0" className="qty-inp" data-qty="1" value={value} disabled={!canEdit} aria-label={`quantity ${sz}`}
        onFocus={e => e.target.select()} onKeyDown={qtyTab} onChange={e => updateSize(di, vi, sz, Number(e.target.value))} />
    </td>
  );
  const unitCell = (di: number, vi: number, v: DesignVariety) => (
    <td>
      <select value={v.unit || ''} disabled={!canEdit} style={smallSelect} onChange={e => updateRow(di, vi, { unit: e.target.value })}>
        <option value="">— not set —</option>
        {(v.unit && !units_.includes(v.unit) ? [...units_, v.unit] : units_).map(u => <option key={u} value={u}>{u}</option>)}
      </select>
    </td>
  );
  const rateCell = (di: number, vi: number, v: DesignVariety) => (
    <td>
      <input type="number" min="0" step="0.01" placeholder="₹" value={v.rate || ''} disabled={!canEdit} style={rateInput}
        onChange={e => updateRow(di, vi, { rate: e.target.value === '' ? undefined : Number(e.target.value) })} />
    </td>
  );
  const noteCell = (di: number, vi: number, v: DesignVariety) => (
    <td className="no-print" style={{ textAlign: 'center' }}>
      <button className="icon-btn sm" disabled={!canEdit && !v.note} onClick={() => canEdit ? editNote(di, vi) : alert(v.note)} title={v.note || 'Add a note for this row'}
        style={{ fontWeight: 700, padding: '2px 7px', ...(v.note ? { background: '#FFF4E5', color: '#B25000', borderColor: '#FFCC80' } : { color: '#bbb' }) }}>{v.note ? '📌' : '+'}</button>
    </td>
  );
  const noteRow = (key: string, note?: string) => note?.trim() ? (
    <tr key={key}>
      <td colSpan={99} style={{ background: '#FFFBF2', padding: 0, borderBottom: '1px solid #F1EFE8', textAlign: 'left' }}>
        <div style={{ position: 'sticky', left: 0, maxWidth: 'calc(100vw - 60px)', display: 'flex', gap: 7, alignItems: 'flex-start', padding: '6px 12px', borderLeft: '3px solid #FFB74D' }}>
          <span style={{ fontSize: 11, lineHeight: 1.5 }}>📌</span>
          <span style={{ fontSize: 11, color: '#6B4A00', lineHeight: 1.55 }}><b>Special request:</b> {note}</span>
        </div>
      </td>
    </tr>
  ) : null;
  const vendorCells = (di: number, vi: number, design: EmbeddedDesign, v: DesignVariety, isFlat: boolean) => (
    <VendorCells holder={v} canEdit={canEdit} pipeVendors={pipeVendors} karigarVendors={karigarVendors} platingVendors={platingVendors}
      suggestion={suggestionFor(khist, lineCode(design, isFlat ? null : v))}
      onChange={next => updateRow(di, vi, next as Partial<DesignVariety>)}
      onTick={stage => onTick(design.id, isFlat ? null : v.id, stage)} />
  );
  const doneButton = (done: boolean, click: () => void) => (
    <button className="icon-btn sm" disabled={!canEdit} onClick={click} title={done ? 'Dispatched ✓ — click to undo' : 'Mark dispatched'}
      style={done ? { background: '#E1F5EE', color: '#0F6E56', borderColor: '#9FE1CB', fontWeight: 700 } : { background: '#FCEBEB', color: '#C0392B', borderColor: '#F5A0A0', fontWeight: 700 }}>✓</button>
  );

  function designRows(design: EmbeddedDesign, di: number, cols: string[]) {
    const designPhotos = design.images ?? [];
    if (isSingleRow(design)) {
      const v = singleRow(design);
      const sizes = singleRowSizes(design);
      const done = singleRowDone(design);
      const linePhotos = design.varieties?.[0]?.images ?? [];
      return [
        <tr key={design.id} style={{ background: '#fff', borderLeft: edge(v.onHold, done) }}>
          <td>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {voBadges(design, null)}
              {holdBadge(di, 0, v)}
              {codeInput(design, di, 600)}
            </div>
          </td>
          <td className="no-print" style={{ padding: 4 }}>{holdButton(di, 0, v)}</td>
          <td>
            <RowThumbs corner label={design.code || design.name} images={[...designPhotos, ...linePhotos]} canEdit={canEdit}
              onAdd={() => setPicker({ di, vi: null })}
              onRemove={i => i < designPhotos.length ? removeImage(di, null, i) : removeImage(di, 0, i - designPhotos.length)} />
          </td>
          {cols.map(sz => sizeCell(di, 0, sz, Number(sizes[sz]) || 0))}
          <td className="total-col">{cols.reduce((a, sz) => a + (Number(sizes[sz]) || 0), 0)}</td>
          {unitCell(di, 0, v)}
          {rateCell(di, 0, v)}
          {noteCell(di, 0, v)}
          {vendorCells(di, 0, design, v, true)}
          <td className="no-print">
            <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
              {doneButton(done, () => toggleSingleDone(di))}
              {canEdit && <button className="icon-btn danger sm" onClick={() => removeDesignAsk(di)} title="Remove">✕</button>}
            </div>
          </td>
        </tr>,
        noteRow(`${design.id}-note`, v.note),
      ];
    }
    // An older row holding several codes: a heading row, then one row per code.
    return [
      <tr key={design.id} style={{ background: '#EEEDFE' }}>
        <td style={{ fontWeight: 700 }}><div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>{codeInput(design, di, 700)}</div></td>
        <td className="no-print" />
        <td>
          <RowThumbs corner label={design.code || design.name} images={designPhotos} canEdit={canEdit}
            onAdd={() => setPicker({ di, vi: null })} onRemove={i => removeImage(di, null, i)} />
        </td>
        <td colSpan={cols.length} style={{ textAlign: 'center', fontSize: 10, color: '#6C64CC', fontStyle: 'italic', padding: 6 }}>{design.varieties!.length} codes — see rows below</td>
        <td className="total-col" />
        <td /><td /><td className="no-print" /><td className="no-print" /><td className="no-print" /><td className="no-print" />
        <td className="no-print">{canEdit && <button className="icon-btn danger sm" onClick={() => removeDesignAsk(di)} title="Remove">✕</button>}</td>
      </tr>,
      ...design.varieties!.flatMap((v, vi) => [
        <tr key={v.id} style={{ background: '#FAFAFF', borderLeft: edge(v.onHold, v.done) }}>
          <td style={{ paddingLeft: 22 }}>
            <span style={{ color: '#AFA9EC', marginRight: 4, fontSize: 13 }}>└</span>
            <span style={{ fontWeight: 700, color: '#3C3489' }}>{lineCode(design, v)}</span>{' '}
            {voBadges(design, v)}
            {holdBadge(di, vi, v)}
          </td>
          <td className="no-print" style={{ padding: 4, textAlign: 'center' }}>{holdButton(di, vi, v)}</td>
          <td>
            <RowThumbs corner label={lineCode(design, v)} images={v.images ?? []} canEdit={canEdit}
              onAdd={() => setPicker({ di, vi })} onRemove={i => removeImage(di, vi, i)} />
          </td>
          {cols.map(sz => sizeCell(di, vi, sz, Number(v.sizes?.[sz]) || 0))}
          <td className="total-col">{cols.reduce((a, sz) => a + (Number(v.sizes?.[sz]) || 0), 0)}</td>
          {unitCell(di, vi, v)}
          {rateCell(di, vi, v)}
          {noteCell(di, vi, v)}
          {vendorCells(di, vi, design, v, false)}
          <td className="no-print">
            <div style={{ display: 'flex', gap: 3 }}>
              {doneButton(!!v.done, () => canEdit && updateRow(di, vi, toggleVarietyDone(v)))}
              {canEdit && <button className="icon-btn danger sm" onClick={() => removeLine(di, vi)} title="Remove line">✕</button>}
            </div>
          </td>
        </tr>,
        noteRow(`${v.id}-note`, v.note),
      ]),
    ];
  }

  return (
    <>
      <div className="section-head" style={{ marginTop: 0 }}>
        <span>Designs ({order.designs.length}) — Order total: <strong>{qtyByUnitText(order.designs)}</strong></span>
        {canEdit && <button className="icon-btn primary no-print" onClick={() => onDesigns([...order.designs, newDesign('', [])])}>+ Add design</button>}
      </div>
      <datalist id={`codes-${order.id}`}>{dcodes.map(c => <option key={c} value={c} />)}</datalist>
      <datalist id={`names-${order.id}`}>{dnames.map(n => <option key={n} value={n} />)}</datalist>

      {groupByName(order.designs).map(group => {
        const list = group.items.map(x => x.d);
        const found = groupSizeKeys(list);
        const cols = found.length ? found : DEFAULT_SIZES;
        const totals = cols.map(sz => list.reduce((a, d) => a + (isSingleRow(d)
          ? Number(singleRowSizes(d)[sz]) || 0
          : (d.varieties ?? []).reduce((b, v) => b + (Number(v.sizes?.[sz]) || 0), 0)), 0));
        const grand = totals.reduce((a, v) => a + v, 0);
        const photos = list.flatMap(d => [
          ...(d.images ?? []).map(img => ({ img, label: d.code || d.name })),
          ...(d.varieties ?? []).flatMap(v => (v.images ?? []).map(img => ({ img, label: isSingleRow(d) ? d.code || d.name : lineCode(d, v) }))),
        ]);
        return (
          <div key={group.key} className="design-name-group">
            <div className="design-name-group-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 13, opacity: .75, flexShrink: 0 }}>🎨</span>
                <input key={group.name} className="inline-edit" defaultValue={group.name} disabled={!canEdit} list={`names-${order.id}`} title="Click to rename" placeholder="Design name"
                  style={{ fontSize: 14, fontWeight: 700, color: '#fff', background: 'rgba(255,255,255,.15)', borderBottomColor: 'rgba(255,255,255,.5)', minWidth: 120, padding: '2px 6px', borderRadius: 4, flex: 1 }}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  onBlur={e => { if (e.target.value !== group.name) renameGroup(list, e.target.value); }} />
              </div>
              <span className="dng-meta">{list.length} code{list.length === 1 ? '' : 's'} · {qtyByUnitText(list)}</span>
            </div>
            <div className="design-name-group-body" style={{ padding: '0 0 6px' }}>
              <GroupGallery photos={photos} />
              <div className="variety-table-wrap" style={{ borderRadius: 0, borderLeft: 'none', borderRight: 'none', borderTop: '1px dashed #AFA9EC', margin: 0 }}>
                <table className="variety-table">
                  <thead>
                    <tr>
                      <th style={{ minWidth: 105, textAlign: 'left' }}>Design code</th>
                      <th style={{ minWidth: 48 }} className="no-print">Hold</th>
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
                      <th style={{ minWidth: 48 }} className="no-print">Note</th>
                      <th style={{ minWidth: 105 }} className="no-print">Pipe</th>
                      <th style={{ minWidth: 105 }} className="no-print">Karigar</th>
                      <th style={{ minWidth: 105 }} className="no-print">Plating</th>
                      <th style={{ minWidth: 70 }} className="no-print">Action</th>
                    </tr>
                  </thead>
                  <tbody>{group.items.map(({ d, di }) => designRows(d, di, cols))}</tbody>
                  {grand > 0 && (
                    <tfoot>
                      <tr>
                        <td colSpan={3} style={{ textAlign: 'right', color: '#534AB7', fontWeight: 600, fontSize: 11 }}>Group total →</td>
                        {totals.map((t, i) => <td key={cols[i]}><strong>{t}</strong></td>)}
                        <td className="grand-total"><strong>{grand}</strong></td>
                        <td /><td /><td className="no-print" /><td className="no-print" /><td className="no-print" /><td className="no-print" /><td className="no-print" />
                      </tr>
                    </tfoot>
                  )}
                </table>
                {canEdit && (
                  <div style={{ padding: '5px 10px 6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid #F1EFE8' }}>
                    <button className="icon-btn sm no-print" title="Add another design code under the same design name" onClick={() => onDesigns([...order.designs, newDesign(group.name, cols)])}>+ Add design code</button>
                    <button className="icon-btn sm no-print" onClick={() => addSize(list)}>+ Add size</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
      {order.designs.length === 0 && <div style={{ fontSize: 12, color: '#aaa', textAlign: 'center', padding: '1rem' }}>No designs yet.</div>}

      {picker && (
        <Portal>
          <PhotoPickerModal designCode={order.designs[picker.di]?.code ?? ''}
            onAttach={image => { attachImage(picker.di, picker.vi, image); setPicker(null); }}
            onClose={() => setPicker(null)} />
        </Portal>
      )}
    </>
  );
}
