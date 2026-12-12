import type { Stage } from '../../lib/receivedSync';
import { useMemo, useState } from 'react';
import type { AppData, Order, EmbeddedDesign, DesignVariety, DesignImage, VendorOrder, VendorPipelineFields } from '../../types';
import { DEFAULT_SIZES } from '../../lib/designUtils';
import { qtyTab } from '../../lib/qtyTab';
import { uid } from '../../lib/orderUtils';
import { makeStageFresh } from '../../lib/designUtils';
import { addSizeTo, deleteSizeFrom, groupByName, groupSizeKeys, sizeColumnTotal } from '../../lib/sizeColumns';
import { dedupedVendorsOfType, setPipeVendor, setKarigarVendor, setPlatingVendor, toggleVarietyDone, setHold, clearHold } from '../../lib/coStageUtils';
import { lineCode } from '../../lib/lineCode';
import { isSingleRow, patchSingleRow, setSingleRowSize, singleRow, singleRowDone, singleRowSizes } from '../../lib/singleRow';
import { toggleDesignComplete } from '../../lib/coStageUtils';
import { karigarHistory, suggestionFor, type KarigarSuggestion } from '../../lib/karigarHistoryUtils';
import PhotoPickerModal from '../designs/PhotoPickerModal';
import PhotoStrip from '../PhotoStrip';

interface Props {
  order: Order;
  data: AppData;
  canEdit: boolean;
  dnames: string[];
  dcodes: string[];
  units: string[];
  vendorOrders: VendorOrder[];
  onDesignChange: (designIndex: number, design: EmbeddedDesign) => void;
  onAddDesign: () => void;
  onRemoveDesign: (designIndex: number) => void;
  /** Replace all designs at once (rename a group, add a code, add/remove a size). */
  onDesigns: (designs: EmbeddedDesign[]) => void;
  /** A pipe / karigar / plating "received" tick: also updates the vendor order. */
  onTick: (designId: string, varietyId: string | null, stage: Stage) => void;
}

// Compact Pipe/Karigar/Plating assignment cell — mirrors Phase 1's _coVendorCells
// (dropdown of vendors of that type + a "received" toggle), simplified to plain
// React controls rather than the exact spreadsheet-cell markup.
function VendorCell({
  label, vendorField, receivedField, vendors, holder, onChange, canEdit, suggestion, onTick,
}: {
  label: string;
  vendorField: 'pipeVendor' | 'assignedVendor' | 'platingVendor';
  receivedField: 'pipeReceived' | 'karigarReceived' | 'platingReceived';
  vendors: string[];
  holder: VendorPipelineFields;
  onChange: (next: VendorPipelineFields) => void;
  canEdit: boolean;
  /** Karigar History suggestion — "who last made this exact design code".
   *  Only ever passed for the Karigar cell; never auto-assigns, just offers
   *  a click-to-fill chip when the box is still empty. */
  suggestion?: KarigarSuggestion | null;
  onTick: (stage: Stage) => void;
}) {
  const selected = holder[vendorField] || '';
  const received = !!holder[receivedField];
  const setter = vendorField === 'pipeVendor' ? setPipeVendor : vendorField === 'platingVendor' ? setPlatingVendor : setKarigarVendor;
  const stage = vendorField === 'pipeVendor' ? 'pipe' : vendorField === 'platingVendor' ? 'plating' : 'karigar';

  return (
    <div className="flex flex-col gap-0.5 min-w-[90px]">
      <span className="text-[9px] font-bold uppercase tracking-wide text-[#1a1916]/40">{label}</span>
      <div className="flex items-center gap-1">
        <select
          disabled={!canEdit}
          value={selected === '__own__' ? '__own__' : (vendors.includes(selected) ? selected : selected || '')}
          onChange={e => onChange(setter(holder, e.target.value))}
          className="flex-1 min-w-0 bg-white border border-black/10 rounded px-1 py-0.5 text-[#1a1916] text-[10px] focus:outline-none focus:border-[#534AB7]"
        >
          <option value="">—</option>
          <option value="__own__">Own</option>
          {selected && selected !== '__own__' && !vendors.includes(selected) && <option value={selected}>{selected}</option>}
          {vendors.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
        <button type="button" disabled={!canEdit}
          onClick={() => onTick(stage)}
          title={received ? `Unmark ${label.toLowerCase()} received` : `Mark ${label.toLowerCase()} received`}
          className={`w-5 h-5 shrink-0 rounded text-[10px] font-bold flex items-center justify-center transition-colors ${
            received ? 'bg-green-500/20 text-green-700 border border-green-500/40' : 'bg-white text-[#1a1916]/30 border border-black/10'
          }`}
        >✓</button>
      </div>
      {canEdit && !selected && suggestion && (
        <button type="button" onClick={() => onChange(setter(holder, suggestion.vendor))}
          title={`Made this ${suggestion.count} time${suggestion.count !== 1 ? 's' : ''} before`}
          className="text-[9px] text-amber-700 hover:text-amber-700 text-left truncate">
          💡 Last: {suggestion.vendor}
        </button>
      )}
    </div>
  );
}

export default function DesignsTab({ order, data, canEdit, dnames, dcodes, units, vendorOrders, onDesignChange, onAddDesign, onRemoveDesign, onDesigns, onTick }: Props) {
  const pipeVendors = dedupedVendorsOfType(vendorOrders, 'pipe');
  const karigarVendors = dedupedVendorsOfType(vendorOrders, 'karigar');
  const platingVendors = dedupedVendorsOfType(vendorOrders, 'plating');
  const khist = useMemo(() => karigarHistory(data), [data]);
  const [editingName, setEditingName] = useState<{ di: number; value: string } | null>(null);
  const [editingCode, setEditingCode] = useState<{ di: number; value: string } | null>(null);
  // Special-request note editor (retail addition, Aug 2026)
  const [noteEdit, setNoteEdit] = useState<{ di: number; vi: number } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [picker, setPicker] = useState<{ di: number; vi: number | null } | null>(null);

  function attachImage(di: number, vi: number | null, image: DesignImage) {
    const d = order.designs[di];
    if (vi === null) {
      onDesignChange(di, { ...d, images: [...(d.images ?? []), image] });
    } else {
      const varieties = d.varieties!.map((v, i) => i === vi ? { ...v, images: [...(v.images ?? []), image] } : v);
      onDesignChange(di, { ...d, varieties });
    }
  }

  function removeImage(di: number, vi: number | null, index: number) {
    const d = order.designs[di];
    if (vi === null) {
      onDesignChange(di, { ...d, images: (d.images ?? []).filter((_, i) => i !== index) });
    } else {
      const varieties = d.varieties!.map((v, i) => i === vi ? { ...v, images: (v.images ?? []).filter((_, j) => j !== index) } : v);
      onDesignChange(di, { ...d, varieties });
    }
  }

  // Renaming the heading renames every code under it.
  function commitName(di: number, value: string) {
    const old = order.designs[di];
    const ids = new Set((old.name ?? '').trim() ? order.designs.filter(d => d.name === old.name).map(d => d.id) : [old.id]);
    onDesigns(order.designs.map(d => ids.has(d.id) ? { ...d, name: value } : d));
    setEditingName(null);
  }

  function addCode(name: string, sizes: string[]) {
    const keys = sizes.length ? sizes : DEFAULT_SIZES;
    onDesigns([...order.designs, {
      id: uid(), name, code: '', sizes: Object.fromEntries(keys.map(s => [s, 0])),
      sizesLocked: false, images: [], varieties: [], unit: 'pcs', stages: makeStageFresh(),
    }]);
  }

  function addSize(designs: EmbeddedDesign[]) {
    const size = prompt('Type the size to add (e.g. 2/2, 2/12, 2/14).\nEvery code in this group gets it with quantity 0.')?.trim();
    if (!size) return;
    if (groupSizeKeys(designs).includes(size)) { alert(`Size "${size}" already exists in this group.`); return; }
    onDesigns(addSizeTo(order.designs, new Set(designs.map(d => d.id)), size));
  }

  function deleteSize(designs: EmbeddedDesign[], size: string) {
    const total = sizeColumnTotal(designs, size);
    if (total > 0 && !confirm(`Column ${size} has ${total} entered in it.\n\nDelete the column and those quantities?`)) return;
    onDesigns(deleteSizeFrom(order.designs, new Set(designs.map(d => d.id)), size));
  }

  function removeDesignAsk(di: number) {
    const d = order.designs[di];
    if (confirm(`Remove "${d.code || d.name || 'this design'}" and its quantities from this order?`)) onRemoveDesign(di);
  }

  function commitCode(di: number, value: string) {
    const d = order.designs[di];
    onDesignChange(di, { ...d, code: value });
    setEditingCode(null);
  }

  const rowAt = (di: number, vi: number): DesignVariety | undefined => {
    const d = order.designs[di];
    return d && (isSingleRow(d) ? singleRow(d) : d.varieties?.[vi]);
  };

  function updateVarietySize(di: number, vi: number, sz: string, val: number) {
    const d = order.designs[di];
    if (isSingleRow(d)) { onDesignChange(di, setSingleRowSize(d, sz, val)); return; }
    const varieties = d.varieties!.map((v, i) => {
      if (i !== vi) return v;
      const sizes = { ...v.sizes, [sz]: val };
      return { ...v, sizes };
    });
    // Recompute aggregate sizes
    const szKeys = [...new Set(varieties.flatMap(v => Object.keys(v.sizes ?? {})))];
    const aggSizes: Record<string, number> = {};
    szKeys.forEach(sz => { aggSizes[sz] = varieties.reduce((a, v) => a + (Number(v.sizes[sz]) || 0), 0); });
    onDesignChange(di, { ...d, varieties, sizes: aggSizes });
  }

  function updateVarietyFields(di: number, vi: number, patch: Partial<DesignVariety>) {
    const d = order.designs[di];
    if (isSingleRow(d)) { onDesignChange(di, patchSingleRow(d, patch)); return; }
    // A whole changed row replaces the old one, so fields a helper deleted stay deleted.
    const varieties = d.varieties!.map((v, i) => i !== vi ? v : ('id' in patch ? patch as DesignVariety : { ...v, ...patch }));
    onDesignChange(di, { ...d, varieties });
  }

  // Single-row designs are dispatched at design level (all production stages too).
  function toggleSingleDone(di: number) {
    const d = order.designs[di];
    const label = d.code || d.name || 'this design';
    const n = d.stages.length;
    if (!confirm(singleRowDone(d)
      ? `Undo dispatch for "${label}"?\n\nIts ${n} production stage(s) go back to not done.`
      : `Mark "${label}" as dispatched?\n\nAll ${n} production stage(s) will be marked Done.`)) return;
    onDesignChange(di, toggleDesignComplete(d));
  }

  // A reason is required to put something ON hold (never a blank click) but
  // NOT required to take it back off — clearing the text is how you resolve
  // it. Mirrors Phase 1's _holdPrompt() exactly.
  function handleToggleHold(di: number, vi: number) {
    const v = rowAt(di, vi);
    if (!v) return;
    const d = order.designs[di];
    const label = lineCode(d, isSingleRow(d) ? null : v);
    if (v.onHold) {
      const next = prompt(`Hold reason for ${label}:\n\n(clear the text and press OK to take it off hold)`, v.holdReason ?? '');
      if (next === null) return; // cancelled
      updateVarietyFields(di, vi, next.trim() ? setHold(v, next.trim()) : clearHold(v));
      return;
    }
    const reason = prompt(`Why is "${label}" on hold?\n\n(e.g. waiting on gold rate, client changed mind, material shortage)`);
    if (reason === null || !reason.trim()) return; // cancelled, or no reason given — don't put on hold silently
    updateVarietyFields(di, vi, setHold(v, reason.trim()));
  }

  function removeVariety(di: number, vi: number) {
    const d = order.designs[di];
    if ((d.varieties?.length ?? 0) <= 1) return;
    if (!confirm(`Remove line ${lineCode(d, d.varieties![vi])} and its quantities?`)) return;
    const varieties = d.varieties!.filter((_, i) => i !== vi);
    const sizes = Object.fromEntries(Object.keys(d.sizes ?? {}).map(s => [s, varieties.reduce((a, v) => a + (Number(v.sizes?.[s]) || 0), 0)]));
    onDesignChange(di, { ...d, varieties, sizes });
  }

  // One row of a design (a design has one row unless it is an older multi-line one).
  function designRows(design: EmbeddedDesign, di: number, sizeKeys: string[]) {
    const varieties = design.varieties ?? [];
    const isFlatRow = isSingleRow(design);
    const rows = isFlatRow ? [singleRow(design)] : varieties;
    const sizesOf = (v: DesignVariety) => (isFlatRow ? singleRowSizes(design) : v.sizes) ?? {};
    const designPhotos = design.images ?? [];

    const out = rows.map((v, vi) => {
      const total = sizeKeys.reduce((a, sz) => a + (Number(sizesOf(v)[sz]) || 0), 0);
      const done = isFlatRow ? singleRowDone(design) : !!v.done;
      const code = lineCode(design, isFlatRow ? null : v);
      const linePhotos = (isFlatRow ? design.varieties?.[0]?.images : v.images) ?? [];

      return (
        <tr key={`${design.id}-${v.id}`} className={v.onHold ? 'border-l-4 border-l-amber-400' : done ? 'border-l-4 border-l-green-500' : ''}>
          <td>
            <div className="flex items-center gap-1.5 flex-wrap">
              {canEdit && editingCode?.di === di && vi === 0 ? (
                <>
                  <input autoFocus value={editingCode.value} list={`dcodes-${di}`}
                    onChange={e => setEditingCode({ di, value: e.target.value })}
                    onBlur={() => commitCode(di, editingCode.value)}
                    onKeyDown={e => e.key === 'Enter' && commitCode(di, editingCode.value)}
                    className="w-24 bg-white border border-[#534AB7] rounded px-2 py-1 text-xs focus:outline-none" />
                  <datalist id={`dcodes-${di}`}>{dcodes.map(c => <option key={c} value={c} />)}</datalist>
                </>
              ) : (
                <span className={`font-mono font-semibold text-[#3C3489] ${canEdit ? 'cursor-pointer' : ''}`}
                  title={canEdit ? 'Click to change the design code' : undefined}
                  onClick={() => canEdit && setEditingCode({ di, value: design.code ?? '' })}>
                  {code && code !== design.name ? code : design.code || (canEdit ? 'Add code' : '—')}
                </span>
              )}
              {canEdit && vi === 0 && order.designs.length > 1 && (
                <button onClick={() => removeDesignAsk(di)} title="Remove this code"
                  className="text-[#1a1916]/30 hover:text-red-700">✕</button>
              )}
              {v.onHold && (
                <button onClick={() => canEdit && handleToggleHold(di, vi)}
                  title={`⏸ On hold — ${v.holdReason || '(no reason given)'}. Click to edit or take off hold.`}
                  className="text-[9px] font-bold bg-amber-400/15 text-amber-700 border border-amber-400/40 rounded-full px-2 py-0.5 whitespace-nowrap max-w-[140px] truncate">
                  ⏸ On hold — {v.holdReason || '(no reason given)'}
                </button>
              )}
            </div>
          </td>
          <td>
            {vi === 0 && !isFlatRow && (
              <PhotoStrip label={design.code || design.name} images={designPhotos} canEdit={canEdit}
                onAdd={() => setPicker({ di, vi: null })} onRemove={i => removeImage(di, null, i)} />
            )}
            {isFlatRow ? (
              // design photos first, then any kept on the row itself
              <PhotoStrip label={code} images={[...designPhotos, ...linePhotos]} canEdit={canEdit}
                onAdd={() => setPicker({ di, vi: null })}
                onRemove={i => i < designPhotos.length ? removeImage(di, null, i) : removeImage(di, 0, i - designPhotos.length)} />
            ) : (
              <PhotoStrip label={code} images={linePhotos} canEdit={canEdit}
                onAdd={() => setPicker({ di, vi })} onRemove={i => removeImage(di, vi, i)} />
            )}
          </td>
                        {sizeKeys.map(sz => (
                          <td key={sz} className="text-center px-1 py-1.5">
                            {canEdit ? (
                              <input type="number" min="0"
                                value={sizesOf(v)[sz] || ''}
                                onChange={e => updateVarietySize(di, vi, sz, Number(e.target.value))}
                                data-qty="1" onKeyDown={qtyTab}
                                className="w-12 bg-white border border-black/10 rounded px-1 py-0.5 text-[#1a1916] text-xs text-center focus:outline-none focus:border-[#534AB7]"
                                placeholder="0" />
                            ) : (
                              <span className="text-[#1a1916]/80">{Number(sizesOf(v)[sz]) || 0}</span>
                            )}
                          </td>
                        ))}
                        <td className="total-col">{total}</td>
                        <td className="px-1 py-1.5">
                          {canEdit ? (
                            <select
                              value={v.unit || ''}
                              onChange={e => updateVarietyFields(di, vi, { unit: e.target.value })}
                              className="w-16 bg-white border border-black/10 rounded px-1 py-0.5 text-[#1a1916] text-[11px] focus:outline-none focus:border-[#534AB7]"
                            >
                              <option value="">— not set —</option>
                              {units.map(u => <option key={u} value={u}>{u}</option>)}
                            </select>
                          ) : (
                            <span className={v.unit ? 'text-[#1a1916]/80' : 'text-red-700'}>{v.unit || 'not set'}</span>
                          )}
                        </td>
                        <td className="px-1 py-1.5">
                          {canEdit ? (
                            <input type="number" min="0" step="0.01" placeholder="₹"
                              value={v.rate ?? ''}
                              onChange={e => updateVarietyFields(di, vi, { rate: e.target.value === '' ? undefined : Number(e.target.value) })}
                              className="w-16 bg-white border border-black/10 rounded px-1 py-0.5 text-[#1a1916] text-[11px] text-right focus:outline-none focus:border-[#534AB7]" />
                          ) : (
                            <span className="text-[#1a1916]/80">{v.rate ? `₹${v.rate}` : '—'}</span>
                          )}
                        </td>
                        <td className="px-1 py-1.5">
                          <VendorCell onTick={s => onTick(design.id, isFlatRow ? null : v.id, s)} label="Pipe" vendorField="pipeVendor" receivedField="pipeReceived"
                            vendors={pipeVendors} holder={v} canEdit={canEdit}
                            onChange={patch => updateVarietyFields(di, vi, patch)} />
                        </td>
                        <td className="px-1 py-1.5">
                          <VendorCell onTick={s => onTick(design.id, isFlatRow ? null : v.id, s)} label="Karigar" vendorField="assignedVendor" receivedField="karigarReceived"
                            vendors={karigarVendors} holder={v} canEdit={canEdit}
                            suggestion={suggestionFor(khist, code)}
                            onChange={patch => updateVarietyFields(di, vi, patch)} />
                        </td>
                        <td className="px-1 py-1.5">
                          <VendorCell onTick={s => onTick(design.id, isFlatRow ? null : v.id, s)} label="Plating" vendorField="platingVendor" receivedField="platingReceived"
                            vendors={platingVendors} holder={v} canEdit={canEdit}
                            onChange={patch => updateVarietyFields(di, vi, patch)} />
                        </td>
                        <td className="text-center px-1 py-1.5">
                          <button
                            onClick={() => {
                              const open = noteEdit?.di === di && noteEdit.vi === vi;
                              if (open) { setNoteEdit(null); return; }
                              setNoteEdit({ di, vi });
                              setNoteDraft(v.note ?? '');
                            }}
                            title={v.note || 'Add a special request for this row'}
                            className={`px-1.5 py-0.5 rounded text-xs transition-colors ${
                              v.note
                                ? 'bg-amber-400/20 text-amber-700 border border-amber-400/40'
                                : 'text-[#1a1916]/30 hover:text-[#1a1916]/70 border border-transparent'
                            }`}
                          >{v.note ? '📌' : '+'}</button>
                        </td>
                        <td className="text-center px-1 py-1.5">
                          <button
                            disabled={!canEdit}
                            onClick={() => handleToggleHold(di, vi)}
                            title={v.onHold ? 'On hold — click to edit reason or take off hold' : 'Put this row on hold'}
                            className={`w-6 h-6 rounded text-xs flex items-center justify-center mx-auto transition-colors ${
                              v.onHold ? 'bg-amber-400/20 text-amber-700 border border-amber-400/40' : 'bg-white text-[#1a1916]/30 border border-black/10'
                            }`}
                          >⏸</button>
                        </td>
                        <td className="text-center px-1 py-1.5">
                          <button
                            disabled={!canEdit}
                            onClick={() => isFlatRow ? toggleSingleDone(di) : updateVarietyFields(di, vi, toggleVarietyDone(v))}
                            title={done ? 'Undo dispatched' : 'Mark dispatched'}
                            className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center mx-auto transition-colors ${
                              done ? 'bg-green-500/20 text-green-700 border border-green-500/40' : 'bg-white text-[#1a1916]/30 border border-black/10'
                            }`}
                          >✓</button>
                        </td>
          {canEdit && (
            <td>
              {!isFlatRow && varieties.length > 1 && (
                <button onClick={() => removeVariety(di, vi)} title="Remove line"
                  className="text-[#1a1916]/30 hover:text-red-700">×</button>
              )}
            </td>
          )}
        </tr>
      );
    });

    return [
      ...out,
      noteEdit?.di === di ? (
        <tr key={`${design.id}-note`} className="bg-amber-400/5">
          <td colSpan={99} className="px-3 py-2">
                        <div className="flex items-start gap-2">
                          <span className="text-amber-700 text-xs pt-1.5">📌</span>
                          <div className="flex-1">
                            <label className="block text-[10px] uppercase tracking-wide text-amber-700 mb-1">
                              Special request — {lineCode(design, isFlatRow ? null : rows[noteEdit.vi])}
                            </label>
                            {canEdit ? (
                              <textarea
                                autoFocus
                                rows={2}
                                value={noteDraft}
                                onChange={e => setNoteDraft(e.target.value)}
                                placeholder="e.g. wants slightly lighter weight — confirmed on call"
                                className="w-full bg-white border border-amber-400/30 rounded-lg px-3 py-2 text-[#1a1916] placeholder-black/35 text-xs focus:outline-none focus:border-amber-400"
                              />
                            ) : (
                              <p className="text-xs text-[#1a1916]/80">{rows[noteEdit.vi]?.note || '—'}</p>
                            )}
                            {canEdit && (
                              <div className="flex gap-2 mt-1.5">
                                <button
                                  onClick={() => {
                                    const vi = noteEdit.vi;
                                    updateVarietyFields(di, vi, { ...rows[vi], note: noteDraft.trim() || undefined });
                                    setNoteEdit(null);
                                  }}
                                  className="px-2.5 py-1 rounded bg-[#534AB7] hover:bg-[#6259c8] text-white text-xs font-medium">Save note</button>
                                <button onClick={() => setNoteEdit(null)}
                                  className="px-2.5 py-1 rounded bg-white hover:bg-black/[0.06] text-[#1a1916]/70 text-xs">Cancel</button>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
      ) : null,
    ];
  }

  return (
    <div className="space-y-5">
      {groupByName(order.designs).map(group => {
        const designs = group.items.map(x => x.d);
        const first = group.items[0].di;
        const sizeKeys = groupSizeKeys(designs);
        const cols = sizeKeys.length ? sizeKeys : DEFAULT_SIZES;
        const sizeTotal = (sz: string) => designs.reduce((a, d) => {
          if (isSingleRow(d)) return a + (Number(singleRowSizes(d)[sz]) || 0);
          return a + (d.varieties ?? []).reduce((b, v) => b + (Number(v.sizes?.[sz]) || 0), 0);
        }, 0);
        const groupTotal = cols.reduce((a, sz) => a + sizeTotal(sz), 0);

        return (
          <div key={group.key} className="design-name-group !mb-0">
            <div className="design-name-group-head">
              {canEdit && editingName?.di === first ? (
                <>
                  <input autoFocus value={editingName.value} list={`dnames-${first}`}
                    onChange={e => setEditingName({ di: first, value: e.target.value })}
                    onBlur={() => commitName(first, editingName.value)}
                    onKeyDown={e => e.key === 'Enter' && commitName(first, editingName.value)}
                    className="flex-1 border border-[#534AB7] rounded px-2 py-1 text-sm focus:outline-none" />
                  <datalist id={`dnames-${first}`}>{dnames.map(n => <option key={n} value={n} />)}</datalist>
                </>
              ) : (
                <span className={`flex-1 text-base font-extrabold ${canEdit ? 'cursor-pointer' : ''}`}
                  onClick={() => canEdit && setEditingName({ di: first, value: group.name })}>
                  {group.name || '(unnamed)'}
                </span>
              )}
              <span className="text-[11px] font-semibold rounded-full bg-white/15 px-2.5 py-0.5">
                {designs.length} code{designs.length === 1 ? '' : 's'} · {groupTotal}
              </span>
            </div>

            <div className="variety-table-wrap !m-0 !rounded-none !border-x-0 !border-b-0">
              <table className="variety-table !text-xs">
                <thead>
                  <tr>
                    <th>Design code</th>
                    <th>Photo</th>
                    {cols.map(sz => (
                      <th key={sz} className="sz-head">
                        {sz}
                        {canEdit && (
                          <button onClick={() => deleteSize(designs, sz)} title="Delete this size column from all codes in this group"
                            className="block mx-auto text-[10px] text-white/70 hover:text-white hover:bg-red-700/60 rounded px-1">✕ del</button>
                        )}
                      </th>
                    ))}
                    <th>Total</th>
                    <th>Unit</th>
                    <th title="Rate per unit — used to total up the order value">Rate (₹)</th>
                    <th>Pipe</th>
                    <th>Karigar</th>
                    <th>Plating</th>
                    <th title="Special request for this row">Note</th>
                    <th title="Pause production on this row">Hold</th>
                    <th>Done</th>
                    {canEdit && <th />}
                  </tr>
                </thead>
                <tbody>
                  {group.items.map(({ d, di }) => designRows(d, di, cols))}
                  <tr className="grp-total">
                    <td className="grp-label">Group total</td>
                    <td />
                    {cols.map(sz => <td key={sz}>{sizeTotal(sz)}</td>)}
                    <td className="grand-total">{groupTotal}</td>
                    <td /><td /><td /><td /><td /><td /><td /><td />
                    {canEdit && <td />}
                  </tr>
                </tbody>
              </table>
            </div>

            {canEdit && (
              <div className="flex flex-wrap justify-between gap-2 px-3 py-2 border-t border-[#F1EFE8] bg-white">
                <button onClick={() => addCode(group.name, cols)}
                  className="text-xs px-2.5 py-1 rounded-md border border-[#D0CCF5] bg-[#F7F6FF] text-[#534AB7] font-medium">+ Add design code</button>
                <button onClick={() => addSize(designs)}
                  className="text-xs px-2.5 py-1 rounded-md border border-[#D0CCF5] bg-[#F7F6FF] text-[#534AB7] font-medium">+ Add size</button>
              </div>
            )}
          </div>
        );
      })}

      {canEdit && (
        <button onClick={onAddDesign}
          className="w-full py-2 border border-dashed border-black/20 rounded-xl text-[#1a1916]/55 hover:text-[#1a1916] hover:border-black/30 text-sm transition-colors">
          + Add design
        </button>
      )}

      {picker && (
        <PhotoPickerModal
          designCode={order.designs[picker.di]?.code ?? ''}
          onAttach={image => attachImage(picker.di, picker.vi, image)}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
