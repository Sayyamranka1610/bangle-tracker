import { useMemo, useState } from 'react';
import Portal from '../Portal';
import type { AppData } from '../../types';
import { exportOrdersToExcel, exportOrdersCSV } from '../../lib/exportUtils';
import { printOrders, type PrintOpts } from '../../lib/orderPrintUtils';

const btn = 'px-3 py-1.5 rounded-lg border border-black/15 bg-white hover:bg-black/[0.05] text-sm disabled:opacity-40';
const primary = 'px-3 py-1.5 rounded-lg bg-[#534AB7] text-white text-sm';
const select = 'bg-white border border-black/15 rounded-lg px-2 py-1.5 text-sm max-w-[220px]';

function Box({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-black/50 z-[90] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-black/10 flex items-center">
          <h2 className="font-semibold text-[#1a1916]">{title}</h2>
          <button onClick={onClose} className="ml-auto text-xl text-[#1a1916]/50">✕</button>
        </div>
        <div className="p-5 space-y-4 text-sm text-[#1a1916]">{children}</div>
      </div>
    </div>
  );
}

export default function ExportPrintMenus({ data }: { data: AppData }) {
  const [open, setOpen] = useState<'export' | 'print' | null>(null);
  const [client, setClient] = useState('');
  const [code, setCode] = useState('');
  const [opts, setOpts] = useState<PrintOpts>({ rate: false, notes: false, photos: 'top' });

  const all = useMemo(() => data.orders ?? [], [data.orders]);
  const active = useMemo(() => all.filter(o => !o.archived), [all]);
  const clients = useMemo(() => [...new Set(all.map(o => o.client).filter(Boolean))].sort(), [all]);
  const codes = useMemo(() => [...new Set(all.flatMap(o => o.designs.map(d => d.code ?? '')).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [all]);
  const clientOrders = () => all.filter(o => o.client === client).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const close = () => setOpen(null);

  const clientSelect = (
    <select className={select} value={client} onChange={e => setClient(e.target.value)}>
      <option value="">Choose client…</option>
      {clients.map(c => <option key={c} value={c}>{c}</option>)}
    </select>
  );

  return (
    <>
      <button onClick={() => setOpen('export')} className={btn}>📥 Export ▾</button>
      <button onClick={() => setOpen('print')} className={btn}>🖨️ Print ▾</button>

      <Portal>
      {open === 'export' && (
        <Box title="📥 Export" onClose={close}>
          <div className="flex flex-wrap gap-2">
            <button className={primary} onClick={() => { exportOrdersToExcel(data); close(); }}>📊 Excel - all active orders</button>
            <button className={btn} onClick={() => { exportOrdersCSV(data, active, 'bangle_orders'); close(); }}>📄 CSV - all active orders</button>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-black/10 pt-3">
            One client: {clientSelect}
            <button className={btn} disabled={!client} onClick={() => { exportOrdersCSV(data, clientOrders(), `client_${client}`); close(); }}>📥 CSV</button>
            <button className={btn} disabled={!client} onClick={() => { exportOrdersToExcel(data, clientOrders(), 'client_orders'); close(); }}>📊 Excel</button>
          </div>
          <p className="text-xs text-[#1a1916]/50">A client export includes that client's archived orders too.</p>
        </Box>
      )}

      {open === 'print' && (
        <Box title="🖨️ Print" onClose={close}>
          <div className="flex flex-col gap-1">
            <label className="flex items-center gap-2"><input type="checkbox" checked={opts.rate} onChange={e => setOpts({ ...opts, rate: e.target.checked })} /> Include rate column and order total</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={opts.notes} onChange={e => setOpts({ ...opts, notes: e.target.checked })} /> Include special-request notes</label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            Photos:
            <label className="flex items-center gap-1"><input type="radio" checked={opts.photos === 'top'} onChange={() => setOpts({ ...opts, photos: 'top' })} /> Grouped at the top</label>
            <label className="flex items-center gap-1"><input type="radio" checked={opts.photos === 'inline'} onChange={() => setOpts({ ...opts, photos: 'inline' })} /> Next to each design</label>
          </div>
          <div className="border-t border-black/10 pt-3">
            <button className={primary} onClick={() => printOrders(data, 'All active orders', active, opts)}>Print all {active.length} active orders</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            One client: {clientSelect}
            <button className={btn} disabled={!client} onClick={() => printOrders(data, `Client: ${client}`, clientOrders(), opts)}>Print client</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            One design code:
            <select className={select} value={code} onChange={e => setCode(e.target.value)}>
              <option value="">Choose code…</option>
              {codes.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <button className={btn} disabled={!code}
              onClick={() => printOrders(data, `Design code: ${code}`, active.filter(o => o.designs.some(d => d.code === code)), { ...opts, onlyCode: code })}>Print design</button>
          </div>
        </Box>
      )}
      </Portal>
    </>
  );
}
