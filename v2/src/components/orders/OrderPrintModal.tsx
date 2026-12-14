import { useState } from 'react';
import type { AppData, Order } from '../../types';
import { printOrders, type PrintOpts } from '../../lib/orderPrintUtils';

// "Print options" popup, as in the current app.

const PHOTOS: { value: PrintOpts['photos']; title: string; text: string }[] = [
  { value: 'top', title: 'Grouped at top', text: 'photos in a grid, quantities below (default)' },
  { value: 'inline', title: 'Beside quantities', text: 'photo next to each design code row' },
  { value: 'none', title: 'No images', text: 'quantities only, smallest printout' },
];

export default function OrderPrintModal({ data, title, orders, onClose }: { data: AppData; title: string; orders: Order[]; onClose: () => void }) {
  const [opts, setOpts] = useState<PrintOpts>({ rate: false, notes: false, photos: 'top' });
  return (
    <div className="fixed inset-0 bg-black/50 z-[90] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-2 text-sm text-[#1a1916]" onClick={e => e.stopPropagation()}>
        <h3 className="font-bold">🖨️ Print options</h3>
        <p className="text-xs font-semibold text-[#534AB7]">Image placement</p>
        {PHOTOS.map(p => (
          <label key={p.value} className={`flex items-center gap-2 cursor-pointer px-2.5 py-2 rounded-lg border-[1.5px] ${opts.photos === p.value ? 'border-[#534AB7] bg-[#EEEDFE]' : 'border-[#AFA9EC] bg-[#f7f6ff]'}`}>
            <input type="radio" checked={opts.photos === p.value} onChange={() => setOpts({ ...opts, photos: p.value })} />
            <span className="text-xs"><strong>{p.title}</strong> — {p.text}</span>
          </label>
        ))}
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={opts.rate} onChange={e => setOpts({ ...opts, rate: e.target.checked })} /> Include rate (₹) column — also prints the order total</label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={opts.notes} onChange={e => setOpts({ ...opts, notes: e.target.checked })} /> Include special-request notes</label>
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-black/15">Cancel</button>
          <button onClick={() => { printOrders(data, title, orders, opts); onClose(); }} className="px-4 py-2 rounded-lg bg-[#534AB7] text-white font-semibold">🖨️ Print</button>
        </div>
      </div>
    </div>
  );
}
