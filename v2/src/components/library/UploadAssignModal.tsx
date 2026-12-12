import { useMemo, useState } from 'react';
import { useApp } from '../../store/AppContext';
import { compressImage, uploadToR2 } from '../../lib/r2';
import { applyPhotoAssignments, matchKey, photoSlots, type PhotoSlot } from '../../lib/photoAssign';
import { buildAuditLog } from '../../lib/auditUtils';

interface Uploaded { url: string; fileName: string }
const BATCH = 4;

/** Bulk upload many photos, auto-match by file name = design code, assign the rest by clicking. */
export default function UploadAssignModal({ onClose }: { onClose: () => void }) {
  const { state, showToast, saveAppData } = useApp();
  const { data, session, hasLock } = state;
  const canEdit = session?.role === 'owner' && hasLock;

  // Fixed list for this sitting, so rows don't jump around while assigning.
  const [slots] = useState<PhotoSlot[]>(() => photoSlots(data.orders ?? []));
  const [photos, setPhotos] = useState<Uploaded[]>([]);
  const [assigned, setAssigned] = useState<Record<string, string>>({}); // slot id -> photo url
  const [selected, setSelected] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; failed: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = !!progress && progress.done < progress.total;
  const count = Object.keys(assigned).length;
  const used = useMemo(() => new Set(Object.values(assigned)), [assigned]);

  async function handleFiles(files: File[]) {
    if (!files.length) return;
    let done = 0, failed = 0;
    setProgress({ done, total: files.length, failed });
    const uploaded: Uploaded[] = [];
    for (let i = 0; i < files.length; i += BATCH) {
      await Promise.all(files.slice(i, i + BATCH).map(async f => {
        try {
          const url = await uploadToR2(await compressImage(f, 1200, 0.92));
          uploaded.push({ url, fileName: f.name });
        } catch {
          failed++;
        }
        done++;
        setProgress({ done, total: files.length, failed });
      }));
    }
    setPhotos(prev => [...prev, ...uploaded]);
    const next = { ...assigned };
    let auto = 0;
    uploaded.forEach(p => {
      const key = matchKey(p.fileName);
      const slot = slots.find(s => !next[s.id] && s.code && s.code.toLowerCase() === key);
      if (slot) { next[slot.id] = p.url; auto++; }
    });
    // Keep anything assigned by hand while the upload was running.
    setAssigned(prev => ({ ...next, ...prev }));
    if (auto) showToast(`✅ Auto-matched ${auto} photo${auto !== 1 ? 's' : ''} by design code`, 'success');
  }

  function clickSlot(slot: PhotoSlot) {
    if (selected) {
      setAssigned(prev => ({ ...prev, [slot.id]: selected }));
      setSelected(null);
    } else if (assigned[slot.id]) {
      setAssigned(prev => { const next = { ...prev }; delete next[slot.id]; return next; });
    } else {
      showToast('First click a photo on the left, then the design', 'info');
    }
  }

  async function save() {
    if (!canEdit || !count) return;
    if (!confirm(`${count} photo${count !== 1 ? 's' : ''} will be saved to their designs. They will show on all devices. Continue?`)) return;
    const list = slots.filter(s => assigned[s.id]).map(slot => ({ slot, url: assigned[slot.id] }));
    const { orders, placed } = applyPhotoAssignments(data.orders ?? [], list);
    setSaving(true);
    try {
      await saveAppData({
        orders,
        auditLog: buildAuditLog('Photo Manager', `Bulk assigned ${placed} photo(s) to designs`, session?.username ?? '', data.auditLog ?? []),
      }, { immediate: true });
      showToast(`☁️ ${placed} photo${placed !== 1 ? 's' : ''} saved`, 'success');
      onClose();
    } catch {
      showToast('Failed to save — check your connection', 'error');
      setSaving(false);
    }
  }

  function close() {
    if (busy) { showToast('Please wait — photos are still uploading', 'info'); return; }
    if (count && !confirm(`${count} assigned photo${count !== 1 ? 's are' : ' is'} not saved yet. Close anyway?`)) return;
    onClose();
  }

  return (
    <div className="fixed inset-0 bg-black/70 z-[100] flex items-center justify-center p-2">
      <div className="bg-white rounded-2xl w-full max-w-6xl h-[93vh] flex flex-col p-4 gap-3 overflow-hidden">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-base font-bold text-[#534AB7]">📸 Upload &amp; Assign photos</div>
            <div className="text-[11.5px] text-[#555] mt-0.5">A photo named like the design code (913.jpg) is matched automatically. For others: click a photo, then click the design. Then Save.</div>
          </div>
          <button onClick={close} className="px-3 py-1.5 rounded-lg border border-black/15 text-sm flex-shrink-0">✕ Close</button>
        </div>

        <div className="flex flex-col md:flex-row gap-3 flex-1 min-h-0">
          <div className="flex-1 min-h-0 flex flex-col border-[1.5px] border-[#534AB7] rounded-xl overflow-hidden">
            <div className="bg-[#534AB7] p-2.5 text-white">
              <label className={`block text-center border-[1.5px] border-dashed border-white/60 rounded-lg py-2.5 text-[12.5px] font-semibold ${busy ? 'opacity-60' : 'cursor-pointer hover:bg-white/15'}`}>
                ⬆ Choose photos (many at once)
                <input type="file" multiple accept="image/*" disabled={busy} className="hidden"
                  onChange={e => { handleFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
              </label>
              {progress && (
                <div className="text-[11px] text-center mt-1.5">
                  {busy ? `Uploading ${progress.done} / ${progress.total}…`
                    : `✅ ${progress.total - progress.failed} uploaded${progress.failed ? ` · ${progress.failed} failed — check internet` : ''}`}
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2 content-start">
              {photos.map(p => (
                <button key={p.url} onClick={() => setSelected(p.url)} title={p.fileName}
                  className={`rounded-lg border-[2.5px] overflow-hidden text-left ${selected === p.url ? 'border-green-500' : 'border-[#E8E7E0]'} ${used.has(p.url) ? 'opacity-40' : ''}`}>
                  <img src={p.url} alt={p.fileName} className="w-full h-20 object-cover" />
                  <div className="text-[9px] truncate px-1">{p.fileName}</div>
                </button>
              ))}
              {!photos.length && <p className="col-span-full text-center text-xs text-[#1a1916]/40 py-8">No photos chosen yet.</p>}
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col border-[1.5px] border-[#1D9E75] rounded-xl overflow-hidden">
            <div className="bg-[#1D9E75] text-white px-3 py-2 text-[11px] font-bold flex justify-between">
              <span>DESIGNS WITH NO PHOTO</span><span>{slots.length} waiting</span>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-1.5">
              {slots.map(s => {
                const url = assigned[s.id];
                return (
                  <button key={s.id} onClick={() => clickSlot(s)} style={{ contentVisibility: 'auto', containIntrinsicSize: '64px' }}
                    className={`flex items-center gap-2 text-left border-2 rounded-lg px-2.5 py-1.5 flex-shrink-0 ${url ? 'border-green-500 bg-green-50' : 'border-[#E8E7E0]'}`}>
                    <div className="w-12 h-12 rounded-md bg-[#EEEDFE] flex items-center justify-center flex-shrink-0 overflow-hidden">
                      {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : s.imgIndex === null ? '➕' : '📷'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-[#222] truncate">{s.label}</div>
                      <div className={`text-[10px] ${url ? 'text-green-600 font-semibold' : 'text-[#999]'}`}>
                        {url ? '✓ Assigned — click again to undo' : s.imgIndex === null ? `No photo yet${s.code ? ` · code ${s.code}` : ''}` : 'Photo missing from cloud'}
                      </div>
                    </div>
                  </button>
                );
              })}
              {!slots.length && <p className="text-center text-sm font-semibold text-green-600 py-8">✅ All designs already have photos!</p>}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-black/10 pt-2">
          <span className="text-xs text-[#555]">{count} / {slots.length} assigned</span>
          <button onClick={save} disabled={!canEdit || !count || busy || saving}
            className="px-5 py-2 rounded-lg bg-[#534AB7] text-white text-sm font-bold disabled:opacity-40">
            {saving ? 'Saving…' : `💾 Save ${count || ''} assigned photo${count === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
