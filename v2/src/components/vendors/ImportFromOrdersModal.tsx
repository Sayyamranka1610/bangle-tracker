import { useState } from 'react';
import type { AppData, Order, VendorOrder } from '../../types';
import { importRows, importIntoVendorOrder, type ImportRow } from '../../lib/vendorImport';
import { isDeviceOnly, photoSrc } from '../../lib/photoUtils';

interface Props {
  data: AppData;
  vo: VendorOrder;
  onImport?: (patch: { vendorOrders: VendorOrder[]; orders: Order[] }, detail: string) => void;
  /** New (unsaved) vendor order: just hand back the ticked rows. */
  onPick?: (keys: Set<string>) => void;
  initial?: Set<string>;
  onClose: () => void;
}

export default function ImportFromOrdersModal({ data, vo, onImport, onPick, initial, onClose }: Props) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial));
  const rows = importRows(data, vo);
  const free = rows.filter(r => !r.lockedBy);

  const byOrder = new Map<string, ImportRow[]>();
  rows.forEach(r => {
    const list = byOrder.get(r.row.orderDbId);
    if (list) list.push(r); else byOrder.set(r.row.orderDbId, [r]);
  });

  const toggle = (key: string) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  function confirmImport() {
    if (onPick) { onPick(selected); onClose(); return; }
    const res = importIntoVendorOrder(data, vo.id, selected);
    if (!res) return;
    onImport?.({ vendorOrders: res.vendorOrders, orders: res.orders },
      `Imported ${res.codes.length} design(s) from customer orders into ${vo.orderId}: ${res.codes.join(', ')}`);
    onClose();
  }

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-3" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-black/10 flex items-center justify-between gap-3">
          <div>
            <div className="text-[15px] font-bold text-[#2D2D5F]">📥 Import rows for {vo.vendor}</div>
            <div className="text-[11px] text-[#1a1916]/55">Rows assigned to this vendor across all customer orders</div>
          </div>
          <button onClick={onClose} className="text-xl leading-none text-[#1a1916]/40">✕</button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          {!rows.length && (
            <div className="text-center py-8 text-[#1a1916]/60">
              <div className="text-4xl mb-2">📋</div>
              <div className="text-sm font-semibold">No rows assigned to {vo.vendor}</div>
              <div className="text-xs mt-1.5">Open a customer order, set the karigar / vendor on each row to {vo.vendor}, then come back here.</div>
            </div>
          )}
          {rows.length > 0 && (
            <label className="flex items-center gap-2 mb-3 pb-2 border-b border-black/10 text-xs font-semibold text-[#534AB7] cursor-pointer">
              <input type="checkbox" className="w-4 h-4"
                checked={free.length > 0 && selected.size === free.length}
                onChange={e => setSelected(new Set(e.target.checked ? free.map(r => r.key) : []))} />
              Select all — {free.length} available row{free.length !== 1 ? 's' : ''}
            </label>
          )}
          {[...byOrder.values()].map(list => (
            <div key={list[0].row.orderDbId} className="mb-4">
              <div className="text-xs font-bold text-[#534AB7] bg-[#F0EFFF] rounded-lg px-2.5 py-1.5 mb-2">
                📋 {list[0].row.orderLabel} · {list[0].row.client}
              </div>
              <div className="space-y-2">
                {list.map(({ key, row, lockedBy }) => {
                  const img = row.images?.[0];
                  const src = img ? photoSrc(img) : '';
                  const sizes = Object.entries(row.sizes).filter(([, q]) => Number(q) > 0);
                  return (
                    <label key={key} className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border ${lockedBy ? 'border-black/5 bg-black/[0.02] opacity-60' : 'border-[#E0DFFF] bg-[#FAFAFF] cursor-pointer'}`}>
                      <input type="checkbox" className="w-4 h-4 flex-shrink-0" disabled={!!lockedBy}
                        checked={selected.has(key)} onChange={() => toggle(key)} />
                      {src
                        ? <img src={src} alt="" loading="lazy" className="w-[60px] h-[60px] object-cover rounded-lg border border-[#E0DFFF] flex-shrink-0" />
                        : <span className="w-[60px] h-[60px] rounded-lg border border-dashed border-[#AFA9EC] bg-[#F0EFFF] flex items-center justify-center text-center text-[9px] leading-tight text-[#534AB7] flex-shrink-0">
                            {img && isDeviceOnly(img.data) ? 'photo on another device' : '🖼️'}
                          </span>}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span className="text-[11px] font-bold font-mono bg-[#534AB7] text-white rounded px-1.5">{row.line}</span>
                          <span className="text-[13px] font-bold text-[#2D2D5F] break-words">{row.name || '(no name)'}</span>
                          {lockedBy && <span className="text-[10px] font-semibold text-red-700 bg-red-500/10 rounded-full px-2 py-0.5">🔒 Already in {lockedBy.orderId}</span>}
                        </span>
                        <span className="flex flex-wrap gap-1 items-center">
                          {sizes.map(([sz, q]) => (
                            <span key={sz} className="text-[10px] font-semibold bg-[#EEEDFE] text-[#3C3489] rounded px-1.5 py-0.5">{sz}: {q}</span>
                          ))}
                          <span className="text-[10px] text-[#1a1916]/55 ml-1">= {row.qty} {row.rawUnit || row.unit}</span>
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-black/10 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-[#AFA9EC] text-sm">Cancel</button>
          {free.length > 0 && (
            <button onClick={confirmImport} disabled={!selected.size}
              className="px-4 py-2 rounded-lg bg-[#534AB7] text-white text-sm font-semibold disabled:opacity-40">
              ✓ Import selected rows{selected.size ? ` (${selected.size})` : ''}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
