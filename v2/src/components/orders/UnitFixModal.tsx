import { useState } from 'react';
import type { AppData, Order } from '../../types';
import { hasNoUnit, setRowUnits, unitRows } from '../../lib/unitFix';
import type { CatalogRow } from '../../lib/familyUtils';

interface Props {
  data: AppData;
  /** One order, or null for every active order. */
  orderId: string | null;
  onApply: (orders: Order[], detail: string) => void;
  onClose: () => void;
}

export default function UnitFixModal({ data, orderId, onApply, onClose }: Props) {
  const [showAll, setShowAll] = useState(false);
  const [bulk, setBulk] = useState('');
  const [perOrder, setPerOrder] = useState<Record<string, string>>({});
  const units = data.vocabulary?.units ?? ['pcs', 'pairs', 'jotta'];
  const all = unitRows(data, orderId);
  const missing = all.filter(hasNoUnit);
  const shown = showAll ? all : missing;
  const groups = [...new Set(shown.map(r => r.orderDbId))].map(id => shown.filter(r => r.orderDbId === id));
  const options = <><option value="">—</option>{units.map(u => <option key={u} value={u}>{u}</option>)}</>;
  const sel = 'border border-[#AFA9EC] rounded-md text-xs px-1.5 py-1 bg-white';
  const btn = 'px-2.5 py-1 rounded-md bg-[#534AB7] text-white text-xs font-semibold';

  function apply(rows: CatalogRow[], unit: string, scope: string) {
    if (!unit) { alert('Pick a unit first'); return; }
    if (!confirm(`Set ${rows.length} row${rows.length === 1 ? '' : 's'} to "${unit}"?\n\nThis only fills rows that currently have no unit. Nothing already set is changed.`)) return;
    onApply(setRowUnits(data.orders ?? [], rows, unit), `${rows.length} rows → ${unit} (${scope})`);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl p-4" role="dialog" aria-modal="true">
        <h3 className="font-bold text-[#1a1916]">⚖ Set units</h3>
        <p className="text-xs text-[#1a1916]/65 mt-1 mb-2">
          A rate is per unit, so an order can only be valued once every row has one. <b>{missing.length} row{missing.length === 1 ? '' : 's'}</b> still need a unit.
        </p>
        <div className="flex items-center gap-2 flex-wrap rounded-lg border border-[#E0DFFF] bg-[#F7F6FF] px-3 py-2 mb-2">
          {missing.length > 0 && (
            <>
              <b className="text-xs text-[#3C3489]">Set every missing row to</b>
              <select value={bulk} onChange={e => setBulk(e.target.value)} className={sel}>{options}</select>
              <button className={btn} onClick={() => apply(missing, bulk, orderId ? 'one order' : 'all orders')}>Apply to all {missing.length}</button>
            </>
          )}
          <label className="ml-auto text-[11px] text-[#1a1916]/65 flex items-center gap-1">
            <input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> show rows that already have one
          </label>
        </div>
        <div className="overflow-auto flex-1 min-h-0">
          {!shown.length && <p className="text-center text-sm text-[#0F6E56] py-5">✅ Every row has a unit. Nothing to fix.</p>}
          {groups.map(rows => {
            const id = rows[0].orderDbId;
            const miss = rows.filter(hasNoUnit);
            return (
              <div key={id} className="border border-[#E0DFFF] rounded-lg mb-2 overflow-hidden">
                <div className="flex items-center gap-2 flex-wrap px-2.5 py-1.5 bg-[#FCFBFF] border-b border-[#EFEDFF]">
                  <b className="text-xs text-[#3C3489]">{rows[0].orderLabel}</b>
                  <span className="text-[11px] text-[#1a1916]/50">{rows[0].client}</span>
                  {miss.length > 0 && (
                    <>
                      <span className="text-[10px] font-bold rounded-full px-2 py-0.5 bg-red-500/10 text-red-700">{miss.length} missing</span>
                      <select value={perOrder[id] ?? ''} onChange={e => setPerOrder(p => ({ ...p, [id]: e.target.value }))} className={`ml-auto ${sel}`}>{options}</select>
                      <button className={btn} onClick={() => apply(miss, perOrder[id] ?? '', 'one order')}>Set all in this order</button>
                    </>
                  )}
                </div>
                {rows.map(r => (
                  <div key={`${r.designId}-${r.varietyId}`} className="flex items-center gap-2 px-2.5 py-1 border-b border-[#F4F3FC] text-xs">
                    <div className="flex-1 min-w-0">
                      <b>{r.line || '(no code)'}</b> <span className="text-[#1a1916]/50">{r.name}</span>
                      <div className="text-[10px] text-[#1a1916]/40">Qty: {r.qty}</div>
                    </div>
                    {hasNoUnit(r) && <span className="text-[10px] font-bold text-red-700">no unit</span>}
                    <select value={r.rawUnit || ''} className={sel}
                      onChange={e => e.target.value && onApply(setRowUnits(data.orders ?? [], [r], e.target.value), `1 row → ${e.target.value}`)}>{options}</select>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        <div className="text-right pt-2"><button onClick={onClose} className="px-4 py-1.5 rounded-lg border border-black/15 text-sm">Done</button></div>
      </div>
    </div>
  );
}
