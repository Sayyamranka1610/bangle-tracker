import { useEffect, useState } from 'react';
import { useApp } from '../../store/AppContext';
import { listCloudBackups, fetchCloudBackup, appDataCounts, type CloudBackupRow } from '../../lib/backupUtils';
import RestoreConfirm from './RestoreConfirm';
import type { AppData } from '../../types';

function fmt(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export default function VersionHistoryModal({ onClose }: { onClose: () => void }) {
  const { state, replaceAppData, showToast } = useApp();
  const [rows, setRows] = useState<CloudBackupRow[] | null>(null);
  const [err, setErr] = useState('');
  const [pick, setPick] = useState<{ row: CloudBackupRow; data: AppData } | null>(null);
  const [loadingKey, setLoadingKey] = useState('');
  const canRestore = state.session?.role === 'owner' && state.hasLock;

  useEffect(() => {
    let alive = true;
    listCloudBackups()
      .then(r => { if (alive) setRows([...r.daily, ...r.hourly].sort((a, b) => b.savedAt.localeCompare(a.savedAt))); })
      .catch(() => { if (alive) setErr('Could not read the list of copies. Check your internet and try again.'); });
    return () => { alive = false; };
  }, []);

  async function choose(row: CloudBackupRow) {
    setLoadingKey(row.key);
    try { setPick({ row, data: await fetchCloudBackup(row) }); }
    catch (e) { showToast(`Could not open that copy: ${(e as Error).message}`, 'error'); }
    finally { setLoadingKey(''); }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl">
        <div className="px-5 py-3 border-b border-black/10 flex items-center">
          <h2 className="font-semibold text-[#1a1916]">🕘 Version History</h2>
          <button onClick={onClose} className="ml-auto text-xl text-[#1a1916]/50">✕</button>
        </div>
        <div className="p-4 overflow-auto text-sm">
          <p className="text-xs text-[#1a1916]/60 mb-3">Automatic copies made while the app is used: one per day for 30 days, and one per hour for the last 30 hours.</p>
          {err && <p className="text-red-600">{err}</p>}
          {!rows && !err && <p className="text-[#1a1916]/50">Loading…</p>}
          {rows && rows.length === 0 && <p className="text-[#1a1916]/50">No copies yet. The first one appears after the next save.</p>}
          {rows && rows.length > 0 && (
            <table className="w-full">
              <thead><tr className="text-left text-xs text-[#1a1916]/50"><th className="py-1">When</th><th>Type</th><th>Orders</th><th>Vendor orders</th><th></th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={`${r.daily}-${r.key}`} className="border-t border-black/5">
                    <td className="py-1.5">{fmt(r.savedAt)}</td>
                    <td><span className="text-[10px] bg-[#534AB7]/10 text-[#534AB7] rounded px-1.5 py-0.5">{r.daily ? 'daily' : 'hourly'}</span></td>
                    <td>{r.orders ?? '?'}</td><td>{r.vendorOrders ?? '?'}</td>
                    <td className="text-right">
                      {canRestore && (
                        <button onClick={() => choose(r)} disabled={!!loadingKey} className="text-xs px-2 py-1 border border-black/15 rounded disabled:opacity-40">
                          {loadingKey === r.key ? 'Opening…' : 'Restore…'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!canRestore && <p className="text-xs text-[#1a1916]/50 mt-3">Restoring needs the owner account with the edit lock.</p>}
        </div>
      </div>
      {pick && (
        <RestoreConfirm
          title="Restore this copy?"
          source={`the copy from ${fmt(pick.row.savedAt)}`}
          incoming={appDataCounts(pick.data)}
          current={appDataCounts(state.data)}
          onCancel={() => setPick(null)}
          onYes={async () => {
            const ok = await replaceAppData(pick.data);
            if (ok) { showToast('Restored from Version History', 'success'); setPick(null); onClose(); }
          }}
        />
      )}
    </div>
  );
}
