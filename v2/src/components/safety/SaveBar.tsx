import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../store/AppContext';
import { downloadBackupFile, parseBackupFile, appDataCounts, backupReminderDue, snoozeBackupReminder } from '../../lib/backupUtils';
import { downloadImageManifest } from '../../lib/imageManifestUtils';
import VersionHistoryModal from './VersionHistoryModal';
import DataHealthModal from './DataHealthModal';
import RestoreConfirm from './RestoreConfirm';
import type { AppData } from '../../types';

function savedText(state: { saveState: string; lastSavedAt: number | null }, now: number): string {
  if (state.saveState === 'pending') return 'Saving…';
  if (state.saveState === 'error') return 'Not saved - will retry';
  if (!state.lastSavedAt) return 'All changes saved';
  const m = Math.floor((now - state.lastSavedAt) / 60000);
  return m < 1 ? 'Saved just now' : m < 60 ? `Saved ${m} min ago` : `Saved ${Math.floor(m / 60)} h ago`;
}

export default function SaveBar() {
  const { state, undo, redo, saveNow, replaceAppData, showToast } = useApp();
  const isOwner = state.session?.role === 'owner';
  const canEdit = state.hasLock;
  const [now, setNow] = useState(() => Date.now());
  const [showHistory, setShowHistory] = useState(false);
  const [showHealth, setShowHealth] = useState(false);
  const [fileRestore, setFileRestore] = useState<{ data: AppData; name: string; at: string } | null>(null);
  const [reminderTick, setReminderTick] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  // Keyboard: Ctrl+Z / Ctrl+Y / Ctrl+S - never while typing in a box (Phase 1 28568bf).
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); void saveNow().then(ok => ok && showToast('Saved', 'success')); return; }
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canEdit, undo, redo, saveNow, showToast]);

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (state.saveState !== 'saved') { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [state.saveState]);

  const loaded = (state.data.orders?.length ?? 0) + (state.data.vendorOrders?.length ?? 0) > 0;
  // reminderTick forces a re-read after Download/Snooze; reading storage is cheap.
  const reminder = isOwner && loaded && reminderTick >= 0 ? backupReminderDue(now) : null;

  const btn = 'text-[11px] px-2.5 py-1 rounded-md border border-white/20 bg-white/10 text-white hover:bg-white/20 disabled:opacity-35';
  const plain = 'text-xs px-2.5 py-1.5 rounded-md border border-black/15 bg-white hover:bg-black/5';
  const dot = state.saveState === 'saved' ? 'bg-green-600' : state.saveState === 'pending' ? 'bg-amber-500' : 'bg-red-600';

  function doBackup() {
    const name = downloadBackupFile(state.data);
    showToast(`Backup saved: ${name}`, 'success');
    setReminderTick(t => t + 1);
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    try {
      const { state: data, exportedAt } = parseBackupFile(await f.text());
      setFileRestore({ data, name: f.name, at: exportedAt });
    } catch (e) { showToast((e as Error).message, 'error'); }
    if (fileInput.current) fileInput.current.value = '';
  }

  return (
    <>
      <div className="no-print sticky top-0 z-30 flex items-center gap-2 px-4 py-1.5 bg-gradient-to-r from-[#1a1750] to-[#2d2680] overflow-x-auto md:flex-wrap [&>*]:shrink-0 [&>button]:whitespace-nowrap">
        <span className="flex items-center gap-1.5 text-[11px] text-[#AFA9EC] mr-1"><span className={`w-2.5 h-2.5 rounded-full ${dot}`} />{savedText(state, now)}</span>
        {canEdit && (
          <>
            <button className={btn} disabled={state.undoCount === 0} onClick={undo} title="Undo (Ctrl+Z)">↶ Undo</button>
            <button className={btn} disabled={state.redoCount === 0} onClick={redo} title="Redo (Ctrl+Y)">↷ Redo</button>
            <button className={`${btn} !bg-[#534AB7] !border-[#534AB7]`} onClick={async () => { if (await saveNow()) showToast('Saved to the cloud', 'success'); }} title="Save now (Ctrl+S)">💾 Save now</button>
          </>
        )}
        <span className="flex-1" />
        <button className={btn} onClick={doBackup} disabled={!loaded}>⬇ Backup file</button>
        {isOwner && canEdit && <button className={btn} onClick={() => fileInput.current?.click()}>⬆ Restore file</button>}
        {isOwner && <button className={btn} onClick={() => setShowHistory(true)}>🕘 Version History</button>}
        {isOwner && <button className={btn} onClick={() => setShowHealth(true)}>🩺 Data Health</button>}
        {isOwner && (
          <button className={btn} onClick={async () => {
            const r = await downloadImageManifest(state.data);
            showToast(r ? `Image list saved: ${r.cloud} cloud photos${r.local ? `, ${r.local} only on another device` : ''}` : 'No photos found', r ? 'success' : 'info');
          }}>🖼 Image Backup CSV</button>
        )}
        <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
      </div>

      {reminder && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-amber-50 border-b border-amber-300 text-sm">
          <span>⚠️ <b>{reminder.lastTs ? `It has been ${Math.floor((now - reminder.lastTs) / 864e5)} days since you saved a backup file to your computer.` : 'You have not saved a backup file to this computer yet.'}</b></span>
          <button className="text-xs px-2.5 py-1.5 rounded-md bg-[#534AB7] text-white" onClick={doBackup}>Download backup now</button>
          <button className={plain} onClick={() => { snoozeBackupReminder(); setReminderTick(t => t + 1); }}>Remind me tomorrow</button>
        </div>
      )}

      {showHistory && <VersionHistoryModal onClose={() => setShowHistory(false)} />}
      {showHealth && <DataHealthModal onClose={() => setShowHealth(false)} />}
      {fileRestore && (
        <RestoreConfirm
          title="Restore from this file?"
          source={`the file "${fileRestore.name}" (saved ${fileRestore.at.slice(0, 10)})`}
          incoming={appDataCounts(fileRestore.data)}
          current={appDataCounts(state.data)}
          onCancel={() => setFileRestore(null)}
          onYes={async () => {
            if (await replaceAppData(fileRestore.data)) { showToast('Restored from file', 'success'); setFileRestore(null); }
          }}
        />
      )}
    </>
  );
}
