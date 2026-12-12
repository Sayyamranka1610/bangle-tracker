import { useMemo, useState } from 'react';
import type { AppData, Order, EmbeddedDesign, DesignVariety, DesignImage, VendorOrder, VendorPipelineFields } from '../../types';
import { uid } from '../../lib/orderUtils';
import { DEFAULT_SIZES } from '../../lib/designUtils';
import { qtyTab } from '../../lib/qtyTab';
import { dedupedVendorsOfType, setPipeVendor, setKarigarVendor, setPlatingVendor, toggleReceived, toggleVarietyDone, setHold, clearHold } from '../../lib/coStageUtils';
import { isSingleRow, patchSingleRow, setSingleRowSize, singleRow, singleRowDone, singleRowSizes, splitIntoVarieties } from '../../lib/singleRow';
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
}

// Compact Pipe/Karigar/Plating assignment cell — mirrors Phase 1's _coVendorCells
// (dropdown of vendors of that type + a "received" toggle), simplified to plain
// React controls rather than the exact spreadsheet-cell markup.
function VendorCell({
  label, vendorField, receivedField, vendors, holder, onChange, canEdit, suggestion,
}: {
  label: string;
  vendorField: 'pipeVendor' | 'assignedVendor' | 'platingVendor';
  receivedField: 'pipeReceived' | 'karigarReceived' | 'platingReceived';
  vendors: string[];
  holder: VendorPipelineFields;
  onChange: (next: VendorPipelineFields) => void;
  canEdit: boolean;
  /** Karigar History suggestion — "who last made this exact design/variety".
   *  Only ever passed for the Karigar cell; never auto-assigns, just offers
   *  a click-to-fill chip when the box is still empty. */
  suggestion?: KarigarSuggestion | null;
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
          onClick={() => onChange(toggleReceived(holder, stage))}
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

export default function DesignsTab({ order, data, canEdit, dnames, dcodes, units, vendorOrders, onDesignChange, onAddDesign, onRemoveDesign }: Props) {
  const pipeVendors = dedupedVendorsOfType(vendorOrders, 'pipe');
  const karigarVendors = dedupedVendorsOfType(vendorOrders, 'karigar');
  const platingVendors = dedupedVendorsOfType(vendorOrders, 'plating');
  const khist = useMemo(() => karigarHistory(data), [data]);
  const [editingName, setEditingName] = useState<{ di: number; value: string } | null>(null);
  const [editingCode, setEditingCode] = useState<{ di: number; value: string } | null>(null);
  const [editingVarName, setEditingVarName] = useState<{ di: number; vi: number; value: string } | null>(null);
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

  function commitName(di: number, value: string) {
    const d = order.designs[di];
    onDesignChange(di, { ...d, name: value });
    setEditingName(null);
  }

  function commitCode(di: number, value: string) {
    const d = order.designs[di];
    onDesignChange(di, { ...d, code: value });
    setEditingCode(null);
  }

  function commitVarName(di: number, vi: number, value: string) {
    const d = order.designs[di];
    const varieties = d.varieties!.map((v, i) => i === vi ? { ...v, name: value } : v);
    onDesignChange(di, { ...d, varieties });
    setEditingVarName(null);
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
    const szKeys = Object.keys(varieties[0]?.sizes ?? {});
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
    const label = `${d.code || 'this design'}${!isSingleRow(d) && v.name ? ` — ${v.name}` : ''}`;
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

  function addVariety(di: number) {
    const d = order.designs[di];
    if (isSingleRow(d)) {
      if (d.importedToVOId) { alert('This design is already in a vendor order, so it cannot be split into varieties.'); return; }
      onDesignChange(di, splitIntoVarieties(d, uid));
      return;
    }
    const szKeys = d.sizes ? Object.keys(d.sizes) : DEFAULT_SIZES;
    const newV: DesignVariety = {
      id: uid(),
      name: `Variety ${(d.varieties?.length ?? 0) + 1}`,
      sizes: Object.fromEntries(szKeys.map(s => [s, 0])),
      images: [],
      unit: 'pcs',
    };
    onDesignChange(di, { ...d, varieties: [...(d.varieties ?? []), newV] });
  }

  function removeVariety(di: number, vi: number) {
    const d = order.designs[di];
    if ((d.varieties?.length ?? 0) <= 1) return;
    const varieties = d.varieties!.filter((_, i) => i !== vi);
    onDesignChange(di, { ...d, varieties });
  }

  function handleAddDesign() {
    onAddDesign();
  }

  return (
    <div className="space-y-5">
      {order.designs.map((design, di) => {
        const varieties = design.varieties ?? [];
        const sizeKeys = design.sizes ? Object.keys(design.sizes) : DEFAULT_SIZES;
        // A design with no real varieties is one row backed by the design itself
        // (lib/singleRow.ts). Karigar History records it with varietyName=''.
        const isFlatRow = isSingleRow(design);
        const rows = isFlatRow ? [singleRow(design)] : varieties;
        const sizesOf = (v: DesignVariety) => (isFlatRow ? singleRowSizes(design) : v.sizes) ?? {};

        return (
          <div key={design.id} className="border border-black/10 rounded-xl overflow-hidden">
            {/* Design header */}
            <div className="flex items-center gap-3 px-4 py-2.5 bg-white border-b border-black/10">
              {/* Name */}
              {canEdit && editingName?.di === di ? (
                <input autoFocus value={editingName.value}
                  onChange={e => setEditingName({ di, value: e.target.value })}
                  onBlur={() => commitName(di, editingName.value)}
                  onKeyDown={e => e.key === 'Enter' && commitName(di, editingName.value)}
                  className="flex-1 bg-black/[0.06] border border-[#534AB7] rounded px-2 py-1 text-[#1a1916] text-sm focus:outline-none"
                  list={`dnames-${di}`} />
              ) : (
                <span
                  className={`flex-1 text-[#1a1916] font-semibold ${canEdit ? 'cursor-pointer hover:text-[#534AB7]' : ''}`}
                  onClick={() => canEdit && setEditingName({ di, value: design.name })}
                >
                  {design.name || '(unnamed)'}
                </span>
              )}
              <datalist id={`dnames-${di}`}>{dnames.map(n => <option key={n} value={n} />)}</datalist>

              {/* Code */}
              {canEdit && editingCode?.di === di ? (
                <input autoFocus value={editingCode.value}
                  onChange={e => setEditingCode({ di, value: e.target.value })}
                  onBlur={() => commitCode(di, editingCode.value)}
                  onKeyDown={e => e.key === 'Enter' && commitCode(di, editingCode.value)}
                  className="w-24 bg-black/[0.06] border border-[#534AB7] rounded px-2 py-1 text-[#1a1916] text-xs focus:outline-none"
                  list={`dcodes-${di}`} />
              ) : (
                <span
                  className={`text-xs text-[#1a1916]/55 font-mono ${canEdit ? 'cursor-pointer hover:text-[#1a1916]/80' : ''}`}
                  onClick={() => canEdit && setEditingCode({ di, value: design.code ?? '' })}
                >
                  {design.code || (canEdit ? 'Add code' : '—')}
                </span>
              )}
              <datalist id={`dcodes-${di}`}>{dcodes.map(c => <option key={c} value={c} />)}</datalist>

              {canEdit && order.designs.length > 1 && (
                <button onClick={() => onRemoveDesign(di)}
                  className="text-xs text-red-700 hover:text-red-700 transition-colors ml-auto">Remove</button>
              )}
            </div>

            {/* Design-level photos (flat/CNC rows use these; dye-gold rows use per-variety photos below) */}
            <div className="px-4 py-2 border-b border-black/[0.07]">
              <PhotoStrip
                label={design.code || design.name}
                images={design.images ?? []}
                viewAll={[...(design.images ?? []), ...(design.varieties ?? []).flatMap(v => v.images ?? [])]}
                canEdit={canEdit}
                onAdd={() => setPicker({ di, vi: null })}
                onRemove={i => removeImage(di, null, i)}
              />
            </div>

            {/* Size / variety grid */}
            <div className="p-4 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-black/10">
                    <th className="text-left pr-3 py-1.5 text-[#1a1916]/55 font-normal">Variety</th>
                    <th className="text-left px-2 py-1.5 text-[#1a1916]/40 font-normal">Photo</th>
                    {sizeKeys.map(sz => (
                      <th key={sz} className="text-center px-2 py-1.5 text-[#1a1916]/55 font-normal">{sz}</th>
                    ))}
                    <th className="text-center pl-2 py-1.5 text-[#534AB7] font-normal">Total</th>
                    <th className="text-center px-1 py-1.5 text-[#1a1916]/40 font-normal">Unit</th>
                    <th className="text-center px-1 py-1.5 text-[#1a1916]/40 font-normal" title="Rate per unit — used to total up the order value">Rate (₹)</th>
                    <th className="text-center px-2 py-1.5 text-[#1a1916]/40 font-normal">Pipe</th>
                    <th className="text-center px-2 py-1.5 text-[#1a1916]/40 font-normal">Karigar</th>
                    <th className="text-center px-2 py-1.5 text-[#1a1916]/40 font-normal">Plating</th>
                    <th className="text-center px-1 py-1.5 text-[#1a1916]/40 font-normal" title="Special request for this row">Note</th>
                    <th className="text-center px-1 py-1.5 text-[#1a1916]/40 font-normal" title="Pause production on this row">Hold</th>
                    <th className="text-center px-1 py-1.5 text-[#1a1916]/40 font-normal">Done</th>
                    {canEdit && <th className="w-6" />}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((v, vi) => {
                    const total = sizeKeys.reduce((a, sz) => a + (Number(sizesOf(v)[sz]) || 0), 0);
                    const done = isFlatRow ? singleRowDone(design) : !!v.done;
                    const isEditingName = editingVarName?.di === di && editingVarName.vi === vi;

                    return (
                      <tr key={v.id} className={`border-b border-black/[0.07] ${v.onHold ? 'border-l-4 border-l-amber-400' : done ? 'border-l-4 border-l-green-500' : ''}`}>
                        <td className="pr-3 py-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isFlatRow ? <span className="text-[#1a1916]/40">—</span> : canEdit && isEditingName ? (
                              <input autoFocus value={editingVarName.value}
                                onChange={e => setEditingVarName({ di, vi, value: e.target.value })}
                                onBlur={() => commitVarName(di, vi, editingVarName.value)}
                                onKeyDown={e => e.key === 'Enter' && commitVarName(di, vi, editingVarName.value)}
                                className="w-24 bg-black/[0.06] border border-[#534AB7] rounded px-1.5 py-0.5 text-[#1a1916] text-xs focus:outline-none" />
                            ) : (
                              <span
                                className={`text-[#1a1916]/80 ${canEdit ? 'cursor-pointer hover:text-[#1a1916]' : ''}`}
                                onClick={() => canEdit && setEditingVarName({ di, vi, value: v.name })}
                              >{v.name}</span>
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
                        <td className="px-2 py-1.5">
                          <PhotoStrip
                            label={v.name}
                            images={(isFlatRow ? design.varieties?.[0]?.images : v.images) ?? []}
                            canEdit={canEdit && !isFlatRow}
                            onAdd={() => setPicker({ di, vi })}
                            onRemove={i => removeImage(di, vi, i)}
                          />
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
                        <td className="text-center pl-2 py-1.5 font-semibold text-[#534AB7]">{total}</td>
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
                          <VendorCell label="Pipe" vendorField="pipeVendor" receivedField="pipeReceived"
                            vendors={pipeVendors} holder={v} canEdit={canEdit}
                            onChange={patch => updateVarietyFields(di, vi, patch)} />
                        </td>
                        <td className="px-1 py-1.5">
                          <VendorCell label="Karigar" vendorField="assignedVendor" receivedField="karigarReceived"
                            vendors={karigarVendors} holder={v} canEdit={canEdit}
                            suggestion={suggestionFor(khist, design.code ?? '', isFlatRow ? '' : v.name)}
                            onChange={patch => updateVarietyFields(di, vi, patch)} />
                        </td>
                        <td className="px-1 py-1.5">
                          <VendorCell label="Plating" vendorField="platingVendor" receivedField="platingReceived"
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
                          <td className="pl-1 py-1.5">
                            {!isFlatRow && varieties.length > 1 && (
                              <button onClick={() => removeVariety(di, vi)}
                                className="text-[#1a1916]/30 hover:text-red-700 transition-colors">×</button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {/* Special-request note editor — opens under the row it belongs to */}
                  {noteEdit?.di === di && (
                    <tr className="bg-amber-400/5">
                      <td colSpan={99} className="px-3 py-2">
                        <div className="flex items-start gap-2">
                          <span className="text-amber-700 text-xs pt-1.5">📌</span>
                          <div className="flex-1">
                            <label className="block text-[10px] uppercase tracking-wide text-amber-700 mb-1">
                              Special request — {(!isFlatRow && rows[noteEdit.vi]?.name) || 'this row'}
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
                  )}
                  {/* Totals row */}
                  <tr className="border-t border-black/10">
                    <td className="pr-3 py-1.5 text-[#1a1916]/40 text-xs">Total</td>
                    <td />
                    {sizeKeys.map(sz => {
                      const t = rows.reduce((a, v) => a + (Number(sizesOf(v)[sz]) || 0), 0);
                      return <td key={sz} className="text-center px-2 py-1.5 font-semibold text-[#1a1916]">{t}</td>;
                    })}
                    <td className="text-center pl-2 py-1.5 font-bold text-[#534AB7]">
                      {rows.reduce((a, v) => a + sizeKeys.reduce((b, sz) => b + (Number(sizesOf(v)[sz]) || 0), 0), 0)}
                    </td>
                    <td /><td /><td /><td /><td /><td /><td />
                    {canEdit && <td />}
                  </tr>
                </tbody>
              </table>

              {canEdit && (
                <button onClick={() => addVariety(di)}
                  className="mt-2 text-xs text-[#534AB7] hover:text-[#1a1916] transition-colors">
                  + Add variety
                </button>
              )}
            </div>
          </div>
        );
      })}

      {canEdit && (
        <button onClick={handleAddDesign}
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
