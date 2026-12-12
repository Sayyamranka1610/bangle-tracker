import { useState, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../store/AppContext';
import type { AppData, Priority, VendorOrder, VendorOrderType, VendorStatus } from '../types';
import {
  buildPoolGroups, groupByFamily, makeQty, emptyExtras, sumSizes,
  buildVendorDesigns, markPooled, poolRowKey,
  type PoolMode, type PoolGroup, type Extras,
} from '../lib/poolUtils';
import { genVendorOrderId } from '../lib/vendorUtils';
import { buildAuditLog } from '../lib/auditUtils';
import { todayISO } from '../lib/orderUtils';
import { karigarHistory, suggestionFor, type KarigarSuggestion } from '../lib/karigarHistoryUtils';
import { useLightbox } from '../components/lightboxContext';
import { markNewVendorOrder } from '../lib/vendorSend';
import DevicePhotoTile from '../components/DevicePhotoTile';
import { isDeviceOnly } from '../lib/photoUtils';

const SIZE_ORDER = ['2/2', '2/4', '2/6', '2/8', '2/10', '2/12', '2/14', '2/16'];

function orderSizes(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a), ib = SIZE_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

const MODES: { id: PoolMode; label: string; hint: string }[] = [
  { id: 'pipe',    label: '🔩 Pipe',    hint: 'Pooled by design code' },
  { id: 'karigar', label: '🛠️ Karigar', hint: 'Pooled by design code — gold and rose merge into one batch' },
  { id: 'plating', label: '🪙 Plating',  hint: 'Pooled by code + colour — each finish is its own batch' },
];

// ─── One pooled batch ────────────────────────────────────────────────────────

function PoolCard({
  group, extras, selected, canEdit, onToggle, onExtras, familyNote, suggestion, knownUnits, onChooseUnit, onToggleExcludeRow,
  extraSizeKeys, onAddSize, onRemoveSize,
}: {
  group: PoolGroup;
  extras: Extras;
  selected: boolean;
  canEdit: boolean;
  onToggle: () => void;
  onExtras: (e: Extras) => void;
  familyNote?: string;
  /** Karigar History's "who made this before" — informational only, karigar
   *  mode only (Pooling never pools varieties, only flat/CNC rows, so a bare
   *  design code is a safe, unambiguous key here — see karigarHistoryUtils.ts). */
  suggestion?: KarigarSuggestion | null;
  knownUnits: string[];
  onChooseUnit: (unit: string | null) => void;
  /** Leave one customer's pieces out of the batch about to be created,
   *  without touching their order — see poolUtils.ts's poolRowKey. */
  onToggleExcludeRow: (rowKey: string) => void;
  /** Sizes pinned open with 0 ordered so Buffer/Extra can be typed into them
   *  even though no customer ordered that size — see Pooling()'s `addSize`. */
  extraSizeKeys: string[];
  onAddSize: (size: string) => void;
  onRemoveSize: (size: string) => void;
}) {
  const [showWho, setShowWho] = useState(false);
  const lightbox = useLightbox();
  const [pendingUnit, setPendingUnit] = useState('');
  const [addingSize, setAddingSize] = useState(false);
  const [newSize, setNewSize] = useState('');
  const [addSizeError, setAddSizeError] = useState('');

  const make = makeQty(group, extras);
  const sizes = orderSizes([...new Set([
    ...Object.keys(group.ordered),
    ...Object.keys(extras.buffer),
    ...Object.keys(extras.stock),
    ...extraSizeKeys,
  ])]);
  const makeTotal = sumSizes(make);
  const bufferTotal = sumSizes(extras.buffer);
  const stockTotal = sumSizes(extras.stock);

  function setExtra(kind: 'buffer' | 'stock', size: string, raw: string) {
    const n = Number(raw);
    const next: Extras = { buffer: { ...extras.buffer }, stock: { ...extras.stock } };
    if (!raw.trim() || !Number.isFinite(n) || n <= 0) delete next[kind][size];
    else next[kind][size] = n;
    onExtras(next);
  }

  return (
    <div className={`border rounded-xl overflow-hidden mb-2.5 transition-colors ${
      selected ? 'border-[#534AB7] bg-[#534AB7]/10' : 'border-black/10 bg-white'}`}>
      {/* header */}
      <div className="flex gap-3 p-3 items-start border-b border-black/10">
        {canEdit && (
          <input type="checkbox" checked={selected} onChange={onToggle} disabled={!!group.blocked}
            title={group.blocked ? 'Resolve the mixed units below before this batch can be selected' : undefined}
            className="mt-1 w-4 h-4 accent-[#534AB7] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed" />
        )}
        {isDeviceOnly(group.image) ? <DevicePhotoTile className="w-20 h-20" /> : group.image
          ? <img src={group.image} alt="" loading="lazy"
              onClick={e => { e.stopPropagation(); lightbox.open([group.image!]); }}
              title="Click to zoom"
              className="w-20 h-20 rounded-lg object-cover border border-black/10 flex-shrink-0 cursor-zoom-in hover:brightness-110 transition-[filter]"
              onError={e => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }} />
          : <div className="w-20 h-20 rounded-lg bg-white flex-shrink-0" />}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-bold text-[#1a1916]">{group.code}</div>
          <div className="text-[11px] text-[#1a1916]/55 truncate" title={group.names.join(' · ')}>
            {group.names.join(' · ') || group.family}
          </div>
          <div className="flex flex-wrap gap-1 mt-1.5">
            {group.finishes.map(f => (
              <span key={f} className="text-[10px] rounded-full px-2 py-0.5 bg-black/[0.06] text-[#1a1916]/80">{f}</span>
            ))}
            {group.finishes.length > 1 && (
              <span className="text-[10px] rounded-full px-2 py-0.5 bg-green-500/20 text-green-700"
                title="Same physical piece — the karigar makes them together">
                ✓ {group.finishes.length} colours merged
              </span>
            )}
            <span className="text-[10px] rounded-full px-2 py-0.5 bg-black/[0.06] text-[#1a1916]/70">
              {group.clients.length} customer{group.clients.length !== 1 ? 's' : ''}
            </span>
            {group.mixedUnits && (
              <span className="text-[10px] font-semibold rounded-full px-2 py-0.5 bg-red-500/15 text-red-700 border border-red-500/30"
                title={`Customers ordered this in different units (${group.units.join(', ')}) — pick one below before it can total`}>
                ⚠ Mixed units ({group.units.join('/')})
              </span>
            )}
            {suggestion && (
              <span title={`Sent ${suggestion.at ? new Date(suggestion.at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'earlier'} · made this design ${suggestion.count} time${suggestion.count !== 1 ? 's' : ''}`}
                className="text-[10px] font-semibold rounded-full px-2 py-0.5 bg-amber-400/15 text-amber-700 border border-amber-400/30">
                💡 Usually: {suggestion.vendor}
              </span>
            )}
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          <div className="text-xl font-bold text-[#534AB7] leading-none">{makeTotal}</div>
          <div className="text-[10px] uppercase tracking-wide text-[#1a1916]/55 mt-1">to make</div>
        </div>
      </div>

      {familyNote && (
        <div className="px-3 py-2 text-[11px] text-[#1a1916]/70 bg-white border-b border-black/10">
          <b className="text-[#534AB7]">Family note:</b> {familyNote}
        </div>
      )}

      {/* Mixed units — no size table until the owner picks one target unit.
          Never guess: 1 jotta and 1 pair are different piece counts, so
          adding them raw silently produced a wrong total once (real
          incident) — this blocks the total instead of showing a bad number. */}
      {group.blocked && (
        <div className="px-3 py-3 bg-red-500/5 border-b border-red-500/20">
          {group.blocked.reason === 'choose' && (
            <>
              <p className="text-xs text-[#1a1916]/70 mb-2">
                Customers ordered this in different units ({group.units.join(', ')}). Pick ONE unit to total this batch in — every row converts to real piece-counts, nothing added raw.
              </p>
              <div className="flex gap-2">
                <select value={pendingUnit} onChange={e => setPendingUnit(e.target.value)}
                  className="flex-1 bg-white border border-black/10 rounded-lg px-2 py-1.5 text-[#1a1916] text-xs focus:outline-none focus:border-[#534AB7]">
                  <option value="">— pick a unit —</option>
                  {[...new Set([...group.units, ...knownUnits])].map(u => <option key={u} value={u}>{u}</option>)}
                </select>
                <button onClick={() => pendingUnit && onChooseUnit(pendingUnit)} disabled={!pendingUnit}
                  className="px-3 py-1.5 rounded-lg bg-[#534AB7] hover:bg-[#6259c8] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold">
                  Use this unit
                </button>
              </div>
            </>
          )}
          {group.blocked.reason === 'undefinedTarget' && (
            <p className="text-xs text-amber-700">
              "{group.blocked.unit}" has no piece-count set — add it in Masters → Units first, or{' '}
              <button onClick={() => onChooseUnit(null)} className="underline">pick a different unit</button>.
            </p>
          )}
          {group.blocked.reason === 'undefinedRow' && (
            <p className="text-xs text-amber-700">
              "{group.blocked.unit}" has no piece-count set — add it in Masters → Units so this row can convert, or{' '}
              <button onClick={() => onChooseUnit(null)} className="underline">pick a different target unit</button>.
            </p>
          )}
        </div>
      )}

      {/* size matrix */}
      {!group.blocked && <div className="overflow-x-auto">
        <table className="w-full text-xs" style={{ minWidth: 420 }}>
          <thead>
            <tr className="border-b border-black/10">
              <th className="text-left px-3 py-1.5 text-[#1a1916]/55 font-normal whitespace-nowrap">Size</th>
              {sizes.map(s => (
                <th key={s} className="px-2 py-1.5 text-[#1a1916]/55 font-normal text-center whitespace-nowrap">
                  {s}
                  {canEdit && extraSizeKeys.includes(s) && (
                    <span onClick={() => onRemoveSize(s)} title="Remove this size column"
                      className="ml-1 text-red-700 hover:text-red-700 cursor-pointer font-bold">✕</span>
                  )}
                </th>
              ))}
              <th className="px-3 py-1.5 text-[#534AB7] font-normal text-center border-l border-black/10">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-black/[0.07]">
              <td className="px-3 py-1.5 text-[#1a1916]/80 whitespace-nowrap">Ordered by customers</td>
              {sizes.map(s => <td key={s} className="px-2 py-1.5 text-center text-[#1a1916]">{group.ordered[s] ?? 0}</td>)}
              <td className="px-3 py-1.5 text-center font-bold text-[#534AB7] border-l border-black/10">{group.orderedTotal}</td>
            </tr>
            <tr className="border-b border-black/[0.07]">
              <td className="px-3 py-1.5 text-[#1a1916]/80 whitespace-nowrap">+ Buffer for rejections</td>
              {sizes.map(s => (
                <td key={s} className="px-1 py-1.5 text-center">
                  <input type="number" min="0" disabled={!canEdit}
                    value={extras.buffer[s] ?? ''} placeholder="—"
                    onChange={e => setExtra('buffer', s, e.target.value)}
                    className="w-12 bg-white border border-black/10 rounded px-1 py-0.5 text-[#1a1916] text-xs text-center focus:outline-none focus:border-[#534AB7] placeholder-black/35" />
                </td>
              ))}
              <td className="px-3 py-1.5 text-center text-[#1a1916]/70 border-l border-black/10">{bufferTotal || '—'}</td>
            </tr>
            <tr className="border-b border-black/[0.07]">
              <td className="px-3 py-1.5 text-[#1a1916]/80 whitespace-nowrap">+ Extra for stock</td>
              {sizes.map(s => (
                <td key={s} className="px-1 py-1.5 text-center">
                  <input type="number" min="0" disabled={!canEdit}
                    value={extras.stock[s] ?? ''} placeholder="—"
                    onChange={e => setExtra('stock', s, e.target.value)}
                    className="w-12 bg-white border border-black/10 rounded px-1 py-0.5 text-[#1a1916] text-xs text-center focus:outline-none focus:border-[#534AB7] placeholder-black/35" />
                </td>
              ))}
              <td className="px-3 py-1.5 text-center text-[#1a1916]/70 border-l border-black/10">{stockTotal || '—'}</td>
            </tr>
            <tr className="bg-[#534AB7]/15">
              <td className="px-3 py-2 font-bold text-[#1a1916] whitespace-nowrap">MAKE</td>
              {sizes.map(s => <td key={s} className="px-2 py-2 text-center font-bold text-[#1a1916]">{make[s] ?? 0}</td>)}
              <td className="px-3 py-2 text-center font-bold text-[#534AB7] border-l border-black/10">{makeTotal}</td>
            </tr>
          </tbody>
        </table>
      </div>}

      {canEdit && !group.blocked && (
        <div className="px-3 py-1.5 border-t border-black/[0.07]">
          <button onClick={() => { setAddingSize(true); setNewSize(''); setAddSizeError(''); }}
            className="text-[11px] text-[#534AB7] hover:text-[#1a1916] transition-colors">
            + Add size
          </button>
        </div>
      )}
      {addingSize && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setAddingSize(false)}>
          <div className="bg-white border border-black/10 rounded-2xl w-full max-w-xs p-5 flex flex-col gap-3" onClick={e => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-[#534AB7]">➕ Add Size Column</h3>
            <p className="text-xs text-[#1a1916]/60">
              Type the size you want to add — e.g. <strong className="text-[#1a1916]/80">2/10</strong>. It'll show up with 0 ordered, so you can put a number straight into Buffer or Extra for stock.
            </p>
            <input value={newSize} autoFocus placeholder="e.g. 2/10"
              onChange={e => { setNewSize(e.target.value); setAddSizeError(''); }}
              onKeyDown={e => {
                if (e.key !== 'Enter') return;
                const sz = newSize.trim();
                if (!sz) { setAddSizeError('Please enter a size (e.g. 2/10).'); return; }
                if (sizes.includes(sz)) { setAddSizeError(`Size "${sz}" is already shown on this card.`); return; }
                onAddSize(sz);
                setAddingSize(false);
              }}
              className="bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] text-sm focus:outline-none focus:border-[#534AB7]" />
            {addSizeError && <p className="text-[11px] text-red-700">{addSizeError}</p>}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setAddingSize(false)}
                className="text-xs font-semibold bg-white hover:bg-black/[0.06] rounded-lg px-4 py-2 text-[#1a1916]/80">Cancel</button>
              <button onClick={() => {
                const sz = newSize.trim();
                if (!sz) { setAddSizeError('Please enter a size (e.g. 2/10).'); return; }
                if (sizes.includes(sz)) { setAddSizeError(`Size "${sz}" is already shown on this card.`); return; }
                onAddSize(sz);
                setAddingSize(false);
              }} className="text-xs font-semibold bg-[#534AB7] hover:bg-[#453d9e] rounded-lg px-4 py-2 text-white">Add Column</button>
            </div>
          </div>
        </div>
      )}

      {/* who ordered it */}
      <button onClick={() => setShowWho(v => !v)}
        className="w-full text-left px-3 py-2 text-[11px] text-[#534AB7] hover:bg-black/5 border-t border-black/10 transition-colors">
        {showWho ? '▾' : '▸'} Who ordered this ({group.contributors.length} row{group.contributors.length !== 1 ? 's' : ''})
      </button>
      {showWho && (
        <div className="px-3 pb-2 divide-y divide-black/[0.07] border-t border-black/[0.07]">
          {canEdit && (
            <p className="text-[10px] text-[#1a1916]/40 py-1.5">
              Uncheck a customer to leave their pieces out of this batch — their order is untouched and they stay available to pool next time.
            </p>
          )}
          {group.contributors.map((c, i) => {
            const rowKey = poolRowKey(c.row);
            return (
              <div key={`${c.row.designId}-${c.row.varietyId ?? 'flat'}-${i}`} className="py-1.5 flex items-start justify-between gap-3">
                <label className={`flex items-start gap-2 min-w-0 flex-1 ${canEdit ? 'cursor-pointer' : ''}`}>
                  {canEdit && (
                    <input type="checkbox" checked={!c.excluded} onChange={() => onToggleExcludeRow(rowKey)}
                      className="mt-0.5 w-3.5 h-3.5 accent-[#534AB7] cursor-pointer flex-shrink-0" />
                  )}
                  <div className={`min-w-0 ${c.excluded ? 'opacity-40 line-through' : ''}`}>
                    <div className="text-xs text-[#1a1916] truncate">
                      {c.row.client}
                      {c.row.note && <span className="ml-1.5 text-[10px] text-amber-700 no-underline" title={c.row.note}>📌</span>}
                      {c.excluded && <span className="ml-1.5 text-[10px] font-bold text-red-700 no-underline">excluded</span>}
                    </div>
                    <div className="text-[10px] text-[#1a1916]/45 truncate">
                      {c.row.orderLabel} · {c.row.finish} ·{' '}
                      {orderSizes(Object.keys(c.row.sizes)).map(s => `${s}×${c.row.sizes[s]}`).join(', ')}
                    </div>
                  </div>
                </label>
                <div className={`text-xs font-bold flex-shrink-0 ${c.excluded ? 'opacity-40 line-through text-[#1a1916]/55' : 'text-[#534AB7]'}`}>{c.qty}</div>
              </div>
            );
          })}
          {(bufferTotal > 0 || stockTotal > 0) && (
            <div className="py-1.5 flex justify-between gap-3">
              <div>
                <div className="text-xs text-green-700">Buffer / stock</div>
                <div className="text-[10px] text-[#1a1916]/45">not promised to anyone — stays with you</div>
              </div>
              <div className="text-xs font-bold text-green-700">{bufferTotal + stockTotal}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Pooling() {
  const { state, showToast, saveAppData } = useApp();
  const { data, session, hasLock } = state;
  const canEdit = !!session && hasLock;

  const [mode, setMode] = useState<PoolMode>('karigar');
  const [multiOnly, setMultiOnly] = useState(false);
  // Set when arriving from Karigar Tracker's "Pooling mein banao".
  const handoff = useLocation().state as { search?: string; vendor?: string } | null;
  const [search, setSearch] = useState(handoff?.search ?? '');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [extrasByKey, setExtrasByKey] = useState<Record<string, Extras>>({});
  const [unitChoiceByKey, setUnitChoiceByKey] = useState<Record<string, string>>({});
  // Rows (by poolRowKey identity) temporarily left out of whichever batch
  // they'd otherwise be part of — see poolUtils.ts's buildPoolGroups().
  const [excludedRowKeys, setExcludedRowKeys] = useState<Set<string>>(new Set());
  // Sizes nobody has ordered yet, pinned open per batch (by group key) so a
  // Buffer/Extra-for-stock column exists to type into — e.g. building stock
  // in a size with zero customer demand. Same not-persisted lifecycle as
  // extrasByKey/unitChoiceByKey: reset on reload, never sent to Firebase.
  const [extraSizesByKey, setExtraSizesByKey] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);

  // Vendor order form
  const [vendor, setVendor] = useState(handoff?.vendor ?? '');
  const [start, setStart] = useState(todayISO());
  const [delivery, setDelivery] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [notes, setNotes] = useState('');

  const allGroups = useMemo(
    () => buildPoolGroups(data, mode, unitChoiceByKey, excludedRowKeys),
    [data, mode, unitChoiceByKey, excludedRowKeys],
  );
  const khist = useMemo(() => karigarHistory(data), [data]);

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allGroups.filter(g => {
      if (multiOnly && g.clients.length < 2) return false;
      if (!q) return true;
      return g.code.toLowerCase().includes(q)
        || g.family.toLowerCase().includes(q)
        || g.names.some(n => n.toLowerCase().includes(q))
        || g.clients.some(c => c.toLowerCase().includes(q));
    });
  }, [allGroups, multiOnly, search]);

  const families = useMemo(() => groupByFamily(groups), [groups]);
  const knownUnits = data.vocabulary?.units ?? ['pcs', 'pairs', 'jotta'];

  const knownVendors = useMemo(() => {
    const fromVocab = data.vocabulary?.vendors ?? [];
    const typed = Object.entries(data.vendorTypes ?? {})
      .filter(([, t]) => t === mode).map(([v]) => v);
    return [...new Set([...typed, ...fromVocab])];
  }, [data.vocabulary, data.vendorTypes, mode]);

  // Looked up against `allGroups` (unfiltered), not the search-filtered
  // `groups` — otherwise ticking a batch, then searching for something
  // else, would silently drop it from this count/total (and from what
  // "Create" actually sends) even though it's still selected. Ports Phase
  // 1's fix for the identical bug (06be407).
  const selectedGroups = allGroups.filter(g => selected.has(g.key));
  const selectedMake = selectedGroups.reduce(
    (a, g) => a + sumSizes(makeQty(g, extrasByKey[g.key] ?? emptyExtras())), 0);

  function toggle(key: string) {
    const g = groups.find(x => x.key === key);
    if (g?.blocked) return; // resolve mixed units before this batch can be selected
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function chooseUnit(key: string, unit: string | null) {
    setUnitChoiceByKey(prev => {
      const next = { ...prev };
      if (unit) next[key] = unit; else delete next[key];
      return next;
    });
  }

  function toggleExcludeRow(rowKey: string) {
    setExcludedRowKeys(prev => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey); else next.add(rowKey);
      return next;
    });
  }

  function addSize(key: string, size: string) {
    setExtraSizesByKey(prev => ({ ...prev, [key]: [...new Set([...(prev[key] ?? []), size])] }));
  }

  function removeSize(key: string, size: string) {
    setExtraSizesByKey(prev => ({ ...prev, [key]: (prev[key] ?? []).filter(s => s !== size) }));
    // Also clear any Buffer/Extra value already typed into that size — same
    // not-persisted lifecycle as the column itself (Phase 1's
    // btPoolRemoveExtraSize does the same).
    setExtrasByKey(prev => {
      const e = prev[key] ?? emptyExtras();
      const buffer = { ...e.buffer }; delete buffer[size];
      const stock = { ...e.stock }; delete stock[size];
      return { ...prev, [key]: { buffer, stock } };
    });
  }

  async function createBatch() {
    if (!canEdit) return;
    if (!selectedGroups.length) { showToast('Tick at least one batch first', 'info'); return; }
    if (!vendor.trim()) { showToast('Please choose a vendor', 'error'); return; }

    const { designs, touched } = buildVendorDesigns(data, selectedGroups, extrasByKey);
    const vo: VendorOrder = {
      id: 'vo_' + Date.now(),
      orderId: genVendorOrderId(data.vendorOrders ?? []),
      vendor: vendor.trim(),
      type: mode as VendorOrderType,
      startDate: start,
      deliveryDate: delivery || undefined,
      priority,
      status: 'pending' as VendorStatus,
      notes: notes.trim() || undefined,
      designs,
    };

    const nextOrders = markPooled(data.orders ?? [], touched, vo.id);
    const patch: Partial<AppData> = {
      vendorOrders: [...(data.vendorOrders ?? []), markNewVendorOrder(vo)],
      orders: nextOrders,
    };
    if (session?.username) {
      patch.auditLog = buildAuditLog(
        'Pool batch',
        `${vo.orderId} → ${vo.vendor} (${mode}) · ${designs.length} design(s) · ${selectedMake} pcs from ${touched.length} customer row(s)`,
        session.username, data.auditLog ?? []);
    }

    setSaving(true);
    try {
      await saveAppData(patch, { immediate: true });
      showToast(`${vo.orderId} created for ${vo.vendor} — ${selectedMake} pcs`, 'success');
      setSelected(new Set());
      setExtrasByKey({});
      setUnitChoiceByKey({});
      setVendor(''); setNotes(''); setDelivery('');
    } catch {
      showToast('Failed to save — check your connection', 'error');
    } finally {
      setSaving(false);
    }
  }

  const modeHint = MODES.find(m => m.id === mode)!.hint;
  const totalLoose = allGroups.reduce((a, g) => a + g.orderedTotal, 0);

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-[#1a1916]">Pooling Board</h1>
        <p className="text-sm text-[#1a1916]/55 mt-0.5">
          The same design wanted by several customers, added together into one batch worth sending.
          Only items not yet given to any vendor appear here.
        </p>
      </div>

      {/* mode */}
      <div className="flex gap-2 items-center flex-wrap mb-2">
        <span className="text-xs text-[#1a1916]/55">Sending to:</span>
        <div className="flex gap-1 bg-white border border-black/10 rounded-xl p-1">
          {MODES.map(m => (
            <button key={m.id} onClick={() => { setMode(m.id); setSelected(new Set()); setUnitChoiceByKey({}); }}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                mode === m.id ? 'bg-[#534AB7] text-white' : 'text-[#1a1916]/60 hover:text-[#1a1916]'}`}>
              {m.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-[#1a1916]/45">{modeHint}</span>
      </div>

      <div className="flex gap-2 flex-wrap items-center mb-4">
        <input value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search code, family, design or client…"
          className="flex-1 min-w-[220px] bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] placeholder-black/35 text-sm focus:outline-none focus:border-[#534AB7]" />
        <button onClick={() => setMultiOnly(v => !v)}
          className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
            multiOnly ? 'bg-[#534AB7] text-white' : 'bg-white text-[#1a1916]/60 hover:text-[#1a1916] border border-black/10'}`}>
          Only where 2+ customers want it
        </button>
      </div>

      <div className="text-xs text-[#1a1916]/55 mb-3">
        {groups.length} batch{groups.length !== 1 ? 'es' : ''} · {totalLoose.toLocaleString()} pieces not yet with any vendor
        {multiOnly && ` · ${allGroups.length - groups.length} hidden (only one customer)`}
      </div>

      {groups.length === 0 && (
        <div className="border border-black/10 rounded-xl p-8 text-center">
          <p className="text-sm text-[#1a1916]/60">
            {allGroups.length === 0
              ? 'Nothing to pool — every item is already with a vendor.'
              : 'No design here is wanted by 2 or more customers.'}
          </p>
          {allGroups.length > 0 && multiOnly && (
            <p className="text-xs text-[#1a1916]/40 mt-2">
              That is normal: most designs are one-offs. The Buffer and Stock rows are what get a batch to a workable size.
            </p>
          )}
        </div>
      )}

      <div className="grid gap-4" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px' }}>
        {/* batches */}
        <div>
          {families.map(({ family, groups: gs }) => (
            <div key={family} className="mb-5">
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <h2 className="text-sm font-bold text-[#534AB7]">{family}</h2>
                <span className="text-[11px] text-[#1a1916]/45">
                  {gs.length} batch{gs.length !== 1 ? 'es' : ''} · {gs.reduce((a, g) => a + g.orderedTotal, 0).toLocaleString()} pcs ordered
                </span>
              </div>
              {gs.map(g => (
                <PoolCard key={g.key} group={g}
                  extras={extrasByKey[g.key] ?? emptyExtras()}
                  selected={selected.has(g.key)}
                  canEdit={canEdit}
                  onToggle={() => toggle(g.key)}
                  onExtras={e => setExtrasByKey(p => ({ ...p, [g.key]: e }))}
                  familyNote={data.familyNotes?.[family]}
                  suggestion={mode === 'karigar' ? suggestionFor(khist, g.code) : null}
                  knownUnits={knownUnits}
                  onChooseUnit={u => chooseUnit(g.key, u)}
                  onToggleExcludeRow={toggleExcludeRow}
                  extraSizeKeys={extraSizesByKey[g.key] ?? []}
                  onAddSize={sz => addSize(g.key, sz)}
                  onRemoveSize={sz => removeSize(g.key, sz)} />
              ))}
            </div>
          ))}
        </div>

        {/* create batch panel */}
        <div>
          <div className="sticky top-4 border border-black/10 rounded-xl bg-white overflow-hidden">
            <div className="px-4 py-3 bg-[#534AB7] text-white text-sm font-semibold">
              Create {MODES.find(m => m.id === mode)!.label.replace(/^\S+\s/, '')} batch
            </div>
            <div className="p-4 space-y-3">
              <div className="text-xs text-[#1a1916]/70">
                {selectedGroups.length} batch{selectedGroups.length !== 1 ? 'es' : ''} selected ·{' '}
                <b className="text-[#534AB7]">{selectedMake}</b> pcs to make
              </div>

              <div>
                <label className="block text-xs text-[#1a1916]/70 mb-1">Vendor *</label>
                <input list="bt-pool-vendors" value={vendor} onChange={e => setVendor(e.target.value)}
                  disabled={!canEdit} placeholder="Vendor name"
                  className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] placeholder-black/35 text-sm focus:outline-none focus:border-[#534AB7]" />
                <datalist id="bt-pool-vendors">
                  {knownVendors.map(v => <option key={v} value={v} />)}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-[#1a1916]/70 mb-1">Start</label>
                  <input type="date" value={start} onChange={e => setStart(e.target.value)} disabled={!canEdit}
                    className="w-full bg-white border border-black/10 rounded-lg px-2 py-2 text-[#1a1916] text-xs focus:outline-none focus:border-[#534AB7] [color-scheme:dark]" />
                </div>
                <div>
                  <label className="block text-xs text-[#1a1916]/70 mb-1">Wanted by</label>
                  <input type="date" value={delivery} onChange={e => setDelivery(e.target.value)} disabled={!canEdit}
                    className="w-full bg-white border border-black/10 rounded-lg px-2 py-2 text-[#1a1916] text-xs focus:outline-none focus:border-[#534AB7] [color-scheme:dark]" />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#1a1916]/70 mb-1">Priority</label>
                <select value={priority} onChange={e => setPriority(e.target.value as Priority)} disabled={!canEdit}
                  className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] text-sm focus:outline-none focus:border-[#534AB7]">
                  <option value="normal">Normal</option>
                  <option value="urgent">Urgent</option>
                  <option value="critical">🔴 Critical</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#1a1916]/70 mb-1">Notes</label>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} disabled={!canEdit}
                  placeholder="Anything the vendor should know…"
                  className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] placeholder-black/35 text-xs resize-none focus:outline-none focus:border-[#534AB7]" />
              </div>

              <button onClick={createBatch}
                disabled={!canEdit || saving || !selectedGroups.length}
                className="w-full py-2.5 rounded-lg bg-[#534AB7] hover:bg-[#6259c8] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors">
                {saving ? 'Saving…' : `Create vendor order →`}
              </button>

              {!canEdit && (
                <p className="text-[11px] text-[#1a1916]/45 leading-relaxed">
                  {session?.role !== 'owner'
                    ? 'Read-only — only the owner can create vendor orders.'
                    : 'Another device holds the edit lock. Creating batches is disabled until it is released.'}
                </p>
              )}
              <p className="text-[11px] text-[#1a1916]/40 leading-relaxed">
                Every piece stays linked to the customer who ordered it, so when the goods come back
                the app knows exactly who gets what.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
