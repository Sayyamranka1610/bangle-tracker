import { useState } from 'react';
import type { SaveCounts } from '../../lib/backupUtils';

interface Props {
  title: string;
  source: string;                    // e.g. "the copy from yesterday" / "file bangle_backup.json"
  incoming: Pick<SaveCounts, 'orders' | 'vendorOrders'>;
  current: Pick<SaveCounts, 'orders' | 'vendorOrders'>;
  onYes: () => Promise<void>;
  onCancel: () => void;
}

/** The shared "are you sure" dialog for every kind of restore. */
export default function RestoreConfirm({ title, source, incoming, current, onYes, onCancel }: Props) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 bg-black/60 z-[110] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-red-500/30">
        <div className="px-6 py-4 border-b border-black/10 font-semibold text-[#1a1916]">⚠️ {title}</div>
        <div className="p-6 space-y-3 text-sm text-[#1a1916]/80">
          <p>Everything in the app right now will be <b>replaced</b> by {source}.</p>
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[#1a1916]/50"><th></th><th>Customer orders</th><th>Vendor orders</th></tr></thead>
            <tbody>
              <tr><td>Now</td><td>{current.orders}</td><td>{current.vendorOrders}</td></tr>
              <tr className="font-semibold"><td>After restore</td><td>{incoming.orders}</td><td>{incoming.vendorOrders}</td></tr>
            </tbody>
          </table>
          <p className="text-xs bg-amber-50 rounded-lg px-3 py-2">A safety copy of the current data is saved to the cloud first, so this can be reversed from Version History.</p>
          <div className="flex gap-2 pt-1">
            <button onClick={onCancel} disabled={busy} className="flex-1 py-2 rounded-lg border border-black/15 text-sm">Cancel</button>
            <button
              disabled={busy}
              onClick={async () => { setBusy(true); try { await onYes(); } finally { setBusy(false); } }}
              className="flex-1 py-2 rounded-lg bg-red-600 text-white text-sm font-medium disabled:opacity-50"
            >{busy ? 'Restoring…' : 'Yes, restore'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
