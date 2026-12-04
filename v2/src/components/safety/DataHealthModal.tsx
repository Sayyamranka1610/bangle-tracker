import { useEffect, useState } from 'react';
import { useApp } from '../../store/AppContext';
import { appDataCounts, listCloudBackups } from '../../lib/backupUtils';
import { countDeviceLocalPhotos } from '../../lib/imageManifestUtils';

function ago(ts: number | null, now: number): string {
  if (!ts) return 'never';
  const m = Math.round((now - ts) / 60000);
  if (m < 2) return 'just now';
  if (m < 90) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hours ago`;
  return `${Math.round(h / 24)} days ago`;
}

export default function DataHealthModal({ onClose }: { onClose: () => void }) {
  const { state } = useApp();
  const [now] = useState(() => Date.now());
  const [latest, setLatest] = useState<{ hourly: number | null; daily: number | null } | 'error' | null>(null);
  useEffect(() => {
    let alive = true;
    listCloudBackups().then(r => {
      const t = (s?: string) => (s ? new Date(s).getTime() : null);
      if (alive) setLatest({ hourly: t(r.hourly[0]?.savedAt), daily: t(r.daily[0]?.savedAt) });
    }).catch(() => { if (alive) setLatest('error'); });
    return () => { alive = false; };
  }, []);

  const c = appDataCounts(state.data);
  const fileTs = parseInt(localStorage.getItem('bangle_last_file_backup_ts') ?? '0', 10) || null;
  const local = countDeviceLocalPhotos(state.data);
  const dayMs = 864e5;
  const mark = (ok: boolean) => (ok ? '✅' : '⚠️');
  const rows: [string, string][] = [
    ['Orders / vendor orders loaded', `${c.orders} / ${c.vendorOrders}`],
    ['Designs across all orders', String(c.designs)],
    ['Last automatic hourly copy', latest === 'error' ? 'could not check ⚠️' : latest ? `${ago(latest.hourly, now)} ${mark(!!latest.hourly && now - latest.hourly < 6 * 36e5)}` : 'checking…'],
    ['Last daily copy', latest === 'error' ? 'could not check ⚠️' : latest ? `${ago(latest.daily, now)} ${mark(!!latest.daily && now - latest.daily < 2 * dayMs)}` : 'checking…'],
    ['Last backup file saved to this computer', `${ago(fileTs, now)} ${mark(!!fileTs && now - fileTs < 7 * dayMs)}`],
    ['Photos stored only on another device', local === 0 ? '0 ✅' : `${local} ⚠️ (run "Migrate Images" in the old app on the device that has them)`],
    ['Edit lock', state.session?.role !== 'owner' ? 'read-only account' : state.hasLock ? 'you hold it ✅' : 'someone else is editing ⚠️'],
    ['Unsaved changes', state.saveState === 'saved' ? 'none ✅' : state.saveState === 'pending' ? 'saving… ' : 'last save failed ⚠️'],
  ];
  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl">
        <div className="px-5 py-3 border-b border-black/10 flex items-center">
          <h2 className="font-semibold text-[#1a1916]">🩺 Data Health</h2>
          <button onClick={onClose} className="ml-auto text-xl text-[#1a1916]/50">✕</button>
        </div>
        <table className="w-full text-sm m-0">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k} className="border-b border-black/5 last:border-0"><td className="px-5 py-2 text-[#1a1916]/70">{k}</td><td className="pr-5 py-2 text-right">{v}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="px-5 py-3 text-xs text-[#1a1916]/50">Read-only check - nothing is changed.</p>
      </div>
    </div>
  );
}
