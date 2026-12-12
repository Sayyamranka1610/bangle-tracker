import { useState, useEffect, type FormEvent } from 'react';
import type { AppData, VendorOrder, VendorDesign, Priority, VendorStatus, VendorOrderType } from '../../types';
import ImportFromOrdersModal from './ImportFromOrdersModal';
import { importRows } from '../../lib/vendorImport';
import { parseVendorFile } from '../../lib/orderImportUtils';
import { downloadDropdownTemplate } from '../../lib/xlsxTemplate';
import { uid } from '../../lib/orderUtils';
import { ALL_STATUSES, STATUS_LABELS, genVendorOrderId } from '../../lib/vendorUtils';

interface Props {
  order: VendorOrder | null;   // null = create mode
  allOrders: VendorOrder[];
  vendors: string[];
  dnames: string[];
  dcodes: string[];
  units: string[];
  data: AppData;
  onSave: (order: VendorOrder, newNames?: { vendors: string[]; dnames: string[] }, importKeys?: Set<string>) => void;
  onClose: () => void;
}

const priorities: { value: Priority; label: string }[] = [
  { value: 'normal',   label: 'Normal' },
  { value: 'urgent',   label: 'Urgent' },
  { value: 'critical', label: 'Critical' },
];

function todayStr() { return new Date().toISOString().slice(0, 10); }

export default function VendorModal({ order, allOrders, vendors, dnames, dcodes, units, data, onSave, onClose }: Props) {
  const isEdit = order !== null;

  const [vendor, setVendor]           = useState(order?.vendor ?? '');
  const [type, setType]               = useState<VendorOrderType>(order?.type ?? 'karigar');
  const [startDate, setStartDate]     = useState(order?.startDate ?? todayStr());
  const [deliveryDate, setDeliveryDate] = useState(order?.deliveryDate ?? '');
  const [priority, setPriority]       = useState<Priority>(order?.priority ?? 'normal');
  const [status, setStatus]           = useState<VendorStatus>(order?.status ?? 'pending');
  const [notes, setNotes]             = useState(order?.notes ?? '');
  const [acOpen, setAcOpen]           = useState(false);
  const [imported, setImported]       = useState<VendorDesign[]>([]);
  const [importStatus, setImportStatus] = useState('');
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [picking, setPicking] = useState(false);

  // Names are matched ignoring capitals, as in the current app.
  const known = (list: string[], name: string) => list.find(x => x.toLowerCase() === name.toLowerCase());

  async function readFile(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = await parseVendorFile(file);
      if (!parsed) { setImportStatus('⚠️ Could not read that file — check it matches the template.'); return; }
      if (parsed.client) setVendor(known(vendors, parsed.client) ?? parsed.client);
      if (parsed.orderType) setType(parsed.orderType);
      if (parsed.startDate) setStartDate(parsed.startDate);
      if (parsed.deliveryDate) setDeliveryDate(parsed.deliveryDate);
      if (parsed.notes) setNotes(parsed.notes);
      const designs: VendorDesign[] = parsed.designs.map(d => {
        const line = d.varieties[0];
        return {
          id: uid(), name: known(dnames, d.name) ?? d.name, code: d.code,
          sizes: { ...line.sizes }, varieties: [], images: [],
          unit: line.unit || 'pcs', ...(line.rate !== undefined ? { rate: line.rate } : {}),
        };
      });
      setImported(designs);
      setImportStatus(designs.length ? `✅ ${designs.length} design code(s) loaded from the file.` : '⚠️ No filled rows found in the file.');
    } catch {
      setImportStatus('⚠️ Could not read that file.');
    }
  }

  // The order being typed, so customer rows can be chosen before it exists.
  const draft: VendorOrder = { id: 'vo_draft', orderId: 'the new order', vendor: vendor.trim(), type, startDate, priority, status, designs: [] };
  const picked = isEdit ? 0 : importRows(data, draft).filter(r => !r.lockedBy && keys.has(r.key)).length;

  const filteredVendors = vendors.filter(
    v => v.toLowerCase().includes(vendor.toLowerCase()) && v !== vendor,
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!vendor.trim()) return;

    const saved: VendorOrder = {
      ...(order ?? {
        id: 'vo_' + Date.now(),
        orderId: genVendorOrderId(allOrders),
        designs: imported,
      }),
      vendor: vendor.trim(),
      type,
      startDate,
      deliveryDate: deliveryDate || undefined,
      priority,
      status,
      notes: notes.trim() || undefined,
    };
    const newNames = {
      vendors: known(vendors, saved.vendor) ? [] : [saved.vendor],
      dnames: [...new Set(imported.map(d => d.name ?? '').filter(n => n && !known(dnames, n)))],
    };
    if (imported.length && (newNames.vendors.length || newNames.dnames.length)
      && !confirm(`New names not in your lists yet:\n\n${[...newNames.vendors.map(n => `Vendor: ${n}`), ...newNames.dnames.map(n => `Design: ${n}`)].join('\n')}\n\nAdd them and create the order?`)) return;
    onSave(saved, imported.length ? newNames : undefined, picked ? keys : undefined);
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 z-40 flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white border border-black/10 rounded-2xl w-full max-w-md shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-black/10 flex items-center justify-between">
          <h2 className="text-[#1a1916] font-semibold">{isEdit ? 'Edit Vendor Order' : 'New Vendor Order'}</h2>
          <button onClick={onClose} className="text-[#1a1916]/55 hover:text-[#1a1916] text-xl leading-none">×</button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {!isEdit && (
            <div className="rounded-lg border border-dashed border-[#AFA9EC] bg-[#F7F6FF] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-[#534AB7]">📤 Import from file</span>
                <button type="button" onClick={() => downloadDropdownTemplate(vendors, dnames, dcodes, units, true)}
                  className="text-[11px] px-2.5 py-1 rounded-md bg-[#534AB7] text-white">📥 Download Excel Template</button>
              </div>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={e => readFile(e.target.files?.[0])} className="text-xs w-full" />
              {importStatus && <p className="text-xs text-[#0F6E56]">{importStatus}</p>}
            </div>
          )}

          {/* Vendor name */}
          <div className="relative">
            <label className="block text-xs text-[#1a1916]/70 mb-1">Vendor name *</label>
            <input
              value={vendor}
              onChange={e => { setVendor(e.target.value); setAcOpen(true); }}
              onFocus={() => setAcOpen(true)}
              onBlur={() => setTimeout(() => setAcOpen(false), 150)}
              placeholder="e.g. Ram Cutting Works"
              required
              className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] placeholder-black/35 focus:outline-none focus:border-[#534AB7] text-sm"
            />
            {acOpen && filteredVendors.length > 0 && (
              <ul className="absolute z-10 w-full mt-1 bg-white border border-black/10 rounded-lg shadow-lg max-h-36 overflow-auto">
                {filteredVendors.slice(0, 6).map(v => (
                  <li
                    key={v}
                    onMouseDown={() => { setVendor(v); setAcOpen(false); }}
                    className="px-3 py-2 text-sm text-[#1a1916] hover:bg-black/[0.06] cursor-pointer"
                  >{v}</li>
                ))}
              </ul>
            )}
          </div>

          {!isEdit && (
            <button type="button" disabled={!vendor.trim()} onClick={() => setPicking(true)}
              title={vendor.trim() ? '' : 'Enter the vendor name first'}
              className="w-full rounded-lg border border-dashed border-[#AFA9EC] bg-[#F0EFFF] py-2 text-xs font-semibold text-[#534AB7] disabled:opacity-50">
              📥 Import rows from Customer Orders{picked ? ` — ${picked} selected` : ''}
            </button>
          )}

          {/* Order type */}
          <div>
            <label className="block text-xs text-[#1a1916]/70 mb-1">Order type</label>
            <select
              value={type}
              onChange={e => setType(e.target.value as VendorOrderType)}
              className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] focus:outline-none focus:border-[#534AB7] text-sm"
            >
              <option value="karigar">🛠️ Karigar</option>
              <option value="pipe">🔩 Pipe</option>
              <option value="plating">🪙 Plating</option>
            </select>
          </div>

          {/* Dates */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#1a1916]/70 mb-1">Start date *</label>
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                required
                className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] focus:outline-none focus:border-[#534AB7] text-sm [color-scheme:dark]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#1a1916]/70 mb-1">Delivery date</label>
              <input
                type="date"
                value={deliveryDate}
                onChange={e => setDeliveryDate(e.target.value)}
                className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] focus:outline-none focus:border-[#534AB7] text-sm [color-scheme:dark]"
              />
            </div>
          </div>

          {/* Priority + status */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#1a1916]/70 mb-1">Priority</label>
              <select
                value={priority}
                onChange={e => setPriority(e.target.value as Priority)}
                className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] focus:outline-none focus:border-[#534AB7] text-sm"
              >
                {priorities.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#1a1916]/70 mb-1">Status</label>
              <select
                value={status}
                onChange={e => setStatus(e.target.value as VendorStatus)}
                className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] focus:outline-none focus:border-[#534AB7] text-sm"
              >
                {ALL_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs text-[#1a1916]/70 mb-1">Notes</label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={2}
              placeholder="Optional notes…"
              className="w-full bg-white border border-black/10 rounded-lg px-3 py-2 text-[#1a1916] placeholder-black/35 focus:outline-none focus:border-[#534AB7] text-sm resize-none"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 rounded-lg border border-black/10 text-[#1a1916]/70 hover:text-[#1a1916] hover:bg-black/5 text-sm transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2 rounded-lg bg-[#534AB7] hover:bg-[#6259c8] text-white font-medium text-sm transition-colors"
            >
              {isEdit ? 'Save changes' : 'Create'}
            </button>
          </div>
        </form>
      </div>
      {picking && <ImportFromOrdersModal data={data} vo={draft} initial={keys} onPick={setKeys} onClose={() => setPicking(false)} />}
    </div>
  );
}
