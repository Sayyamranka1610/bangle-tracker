import { useState } from 'react';
import type { VendorOrder } from '../../types';
import { printVendorOrders, type VendorPhotoMode } from '../../lib/vendorPrintUtils';
import { isAwaitingSend, sentWhen } from '../../lib/vendorSend';

interface Props {
  orders: VendorOrder[];
  title: string;
  internalDefault?: boolean;
  /** Single-order print only: the "Vendor ko bhejo" box. */
  send?: { canEdit: boolean; onSend: () => void; onMarkSent: () => void };
  onClose: () => void;
}

const PHOTO_CHOICES: { key: VendorPhotoMode; label: string; hint: string }[] = [
  { key: 'top', label: 'Grouped at top', hint: 'photos in a grid, quantities below (default)' },
  { key: 'inline', label: 'Beside quantities', hint: 'photo at the right end of each design code row' },
  { key: 'none', label: 'No images', hint: 'quantities only, smallest printout' },
];

// Same options as the current app's "Print options" window.
export default function VendorPrintModal({ orders, title, internalDefault, send, onClose }: Props) {
  const vo = orders[0];
  const [internal, setInternal] = useState(!!internalDefault);
  const [photos, setPhotos] = useState<VendorPhotoMode>('top');
  const [rate, setRate] = useState(false);

  const box = (on: boolean) => `cursor-pointer rounded-lg border-2 px-3 py-2 ${on ? 'border-[#534AB7] bg-[#EEEDFE]' : 'border-[#E0DFFF] bg-[#fafafd]'}`;

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm max-h-[90vh] overflow-y-auto p-5 space-y-3 text-left">
        <h3 className="font-bold text-[#3C3489]">🖨️ Print options</h3>
        <p className="text-xs font-semibold text-[#534AB7]">Print for</p>
        <div className="flex gap-2">
          {[[false, '🏭 For the vendor', 'Design codes & quantities only'], [true, '🏠 For internal use', 'Same sheet, plus which customer(s)']].map(([v, l, h]) => (
            <label key={String(l)} className={`flex-1 text-center ${box(internal === v)}`}>
              <input type="radio" checked={internal === v} onChange={() => setInternal(v as boolean)} />
              <div className="text-xs font-bold text-[#3C3489]">{l}</div>
              <div className="text-[10px] text-[#888]">{h}</div>
            </label>
          ))}
        </div>
        <p className="text-xs font-semibold text-[#534AB7]">Image placement</p>
        {PHOTO_CHOICES.map(c => (
          <label key={c.key} className={`flex items-center gap-2 text-xs ${box(photos === c.key)}`}>
            <input type="radio" checked={photos === c.key} onChange={() => setPhotos(c.key)} />
            <span><strong>{c.label}</strong> — {c.hint}</span>
          </label>
        ))}
        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input type="checkbox" checked={rate} onChange={e => setRate(e.target.checked)} />
          Include rate (₹) column
        </label>
        {send && vo && (
          <div className="rounded-[10px] border border-[#A9DFBF] bg-[#F3FBF6] p-2.5 text-xs">
            <div className="font-bold text-[#1B7A43] mb-1">📲 Vendor ko bhejo</div>
            <div className="mb-2 font-bold">
              {vo.sentAt ? <span className="text-[#0F6E56]">✓ Bheja gaya — {vo.sentBy || ''} · {sentWhen(vo.sentAt)}</span>
                : isAwaitingSend(vo) ? <span className="text-[#A32D2D]">⚠ Abhi vendor ko nahi bheja</span>
                : <span className="text-[#888] font-normal">Pehle ka order — status track nahi hota</span>}
            </div>
            <div className="flex gap-2 flex-wrap">
              <button onClick={() => { onClose(); send.onSend(); }} className="flex-1 py-2 rounded-lg bg-[#1B7A43] text-white font-bold">📲 WhatsApp pe bhejo</button>
              {!vo.sentAt && (
                <button disabled={!send.canEdit} onClick={() => { send.onMarkSent(); onClose(); }}
                  className="flex-1 py-2 rounded-lg border border-black/15 bg-white font-bold disabled:opacity-40">✓ Bheja mark karo</button>
              )}
            </div>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-black/15 text-sm">Cancel</button>
          <button onClick={() => { printVendorOrders(orders, title, { internal, photos, rate }); onClose(); }}
            className="px-4 py-2 rounded-lg bg-[#534AB7] text-white text-sm font-medium">🖨️ Print</button>
        </div>
      </div>
    </div>
  );
}
