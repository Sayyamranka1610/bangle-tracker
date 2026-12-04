import type { AppData } from '../types';
import { RTDB_BASE } from './firebase';

// ─── Safety net — ports Phase 1's backup system ──────────────────────────────
// 1. "This save would delete data" guard (counts compared with what the cloud
//    held last time).
// 2. Automatic cloud restore points: an hourly copy (last 30) at
//    /appDataBackups and one copy per day (last 30 days) at /appDataDaily —
//    the SAME paths and envelope Phase 1 writes, so either app's Version
//    History can see and restore the other's copies.
// 3. Backup to / restore from a JSON file on the owner's computer, plus the
//    weekly "download a backup" reminder.

export const FB_BACKUPS_ROOT = `${RTDB_BASE}/appDataBackups`;
export const FB_DAILY_ROOT = `${RTDB_BASE}/appDataDaily`;
const HOURLY_KEEP = 30;
const DAILY_KEEP_DAYS = 30;

// ─── Counts + guard ──────────────────────────────────────────────────────────

export interface SaveCounts {
  orders: number;
  vendorOrders: number;
  invLedger: number;
  stockItems: number;
  designs: number;
}

export function appDataCounts(d: AppData): SaveCounts {
  const designs = (arr: { designs?: unknown[] }[] | undefined) =>
    (arr ?? []).reduce((a, o) => a + (o?.designs?.length ?? 0), 0);
  return {
    orders: (d.orders ?? []).length,
    vendorOrders: (d.vendorOrders ?? []).length,
    invLedger: (d.invLedger ?? []).length,
    stockItems: ((d as { stockItems?: unknown[] }).stockItems ?? []).length,
    designs: designs(d.orders) + designs(d.vendorOrders),
  };
}

/** Counts remembered from an older version of this app may lack the newer fields. */
export function normaliseCounts(c: Partial<SaveCounts> | null): SaveCounts | null {
  if (!c) return null;
  return {
    orders: c.orders ?? 0, vendorOrders: c.vendorOrders ?? 0,
    invLedger: c.invLedger ?? 0, stockItems: c.stockItems ?? 0, designs: c.designs ?? 0,
  };
}

/** Phase 1's _looksLikeAccidentalWipe (incl. the Nov 2026 hardening): orders and
 *  vendor orders use a tight rule (any drop of 5+ or 20%); inventory, stock and
 *  designs use a loose "lost half or more" rule so normal deleting never cries wolf. */
export function looksLikeAccidentalWipe(remote: SaveCounts | null, local: SaveCounts): boolean {
  if (!remote) return false;
  const drop = (r: number, l: number) => r > 0 && (r - l) > 0 && ((r - l) >= 5 || (r - l) >= r * 0.2);
  const emptied = (r: number, l: number, min: number) => r >= min && l <= r * 0.5;
  return drop(remote.orders, local.orders) || drop(remote.vendorOrders, local.vendorOrders)
    || emptied(remote.invLedger, local.invLedger, 20)
    || emptied(remote.stockItems, local.stockItems, 10)
    || emptied(remote.designs, local.designs, 20);
}

// ─── Automatic cloud snapshots ───────────────────────────────────────────────

function lsGet(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode etc. */ } }

/** Fire-and-forget: at most one hourly copy per hour per browser, newest 30 kept. */
export async function maybeSnapshotBackup(getStr: () => string, counts: SaveCounts): Promise<void> {
  try {
    // Never keep an empty-looking state as a restore point — 30 of those would push
    // every good copy out of the window.
    if (counts.orders === 0 && counts.vendorOrders === 0) return;
    const last = parseInt(lsGet('bangle_last_backup_ts') ?? '0', 10);
    if (Date.now() - last < 60 * 60 * 1000) return;
    lsSet('bangle_last_backup_ts', String(Date.now()));
    const key = new Date().toISOString().replace(/[.:]/g, '-');
    const body = JSON.stringify({ data: getStr(), savedAt: new Date().toISOString(), orders: counts.orders, vendorOrders: counts.vendorOrders });
    const put = await fetch(`${FB_BACKUPS_ROOT}/${key}.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
    if (!put.ok) { lsSet('bangle_last_backup_ts', String(last)); return; } // failed — allow a retry on the next save
    await pruneRoot(FB_BACKUPS_ROOT, HOURLY_KEEP, () => true);
  } catch (e) { console.warn('Backup snapshot failed:', e); }
}

/** Unconditional restore point (used right before a restore replaces everything). */
export async function forceSnapshot(data: AppData): Promise<boolean> {
  try {
    const counts = appDataCounts(data);
    const key = new Date().toISOString().replace(/[.:]/g, '-');
    const body = JSON.stringify({ data: JSON.stringify(data), savedAt: new Date().toISOString(), orders: counts.orders, vendorOrders: counts.vendorOrders });
    const put = await fetch(`${FB_BACKUPS_ROOT}/${key}.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
    return put.ok;
  } catch { return false; }
}

/** One copy per calendar day, newest 30 days kept. First healthy save of the day wins. */
export async function maybeDailyBackup(getStr: () => string, counts: SaveCounts): Promise<void> {
  try {
    if (!(counts.orders > 0)) return;
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (lsGet('bangle_last_daily_date') === day) return;
    const chk = await fetch(`${FB_DAILY_ROOT}/${day}/savedAt.json`);
    if (!chk.ok) return; // can't tell whether today's copy exists — retry on a later save
    if (await chk.json()) { lsSet('bangle_last_daily_date', day); return; }
    const body = JSON.stringify({ data: getStr(), savedAt: d.toISOString(), orders: counts.orders, vendorOrders: counts.vendorOrders });
    const put = await fetch(`${FB_DAILY_ROOT}/${day}.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
    if (!put.ok) return;
    lsSet('bangle_last_daily_date', day);
    await pruneRoot(FB_DAILY_ROOT, DAILY_KEEP_DAYS, k => /^\d{4}-\d{2}-\d{2}$/.test(k));
  } catch (e) { console.warn('Daily backup failed:', e); }
}

async function pruneRoot(root: string, keep: number, isKey: (k: string) => boolean) {
  const r = await fetch(`${root}.json?shallow=true`);
  if (!r.ok) return;
  const keys = Object.keys((await r.json()) ?? {}).filter(isKey).sort();
  if (keys.length > keep) {
    await Promise.all(keys.slice(0, keys.length - keep).map(k =>
      fetch(`${root}/${k}.json`, { method: 'DELETE' }).catch(() => undefined)));
  }
}

// ─── Version History (reads only small metadata fields, never the full copy) ─

export interface CloudBackupRow {
  key: string;
  daily: boolean;
  savedAt: string;
  orders: number | null;
  vendorOrders: number | null;
}

async function listKeys(root: string): Promise<string[]> {
  try {
    const r = await fetch(`${root}.json?shallow=true`);
    return Object.keys((r.ok ? await r.json() : {}) ?? {}).sort().reverse();
  } catch { return []; }
}

async function metaOf(root: string, key: string, daily: boolean): Promise<CloudBackupRow> {
  const f = async (n: string) => { try { const r = await fetch(`${root}/${key}/${n}.json`); return r.ok ? await r.json() : null; } catch { return null; } };
  const [savedAt, orders, vendorOrders] = await Promise.all([f('savedAt'), f('orders'), f('vendorOrders')]);
  return { key, daily, savedAt: (savedAt as string) || key, orders: (orders as number) ?? null, vendorOrders: (vendorOrders as number) ?? null };
}

export async function listCloudBackups(): Promise<{ daily: CloudBackupRow[]; hourly: CloudBackupRow[] }> {
  const [hourlyKeys, dailyKeys] = await Promise.all([listKeys(FB_BACKUPS_ROOT), listKeys(FB_DAILY_ROOT)]);
  const [hourly, daily] = await Promise.all([
    Promise.all(hourlyKeys.slice(0, HOURLY_KEEP).map(k => metaOf(FB_BACKUPS_ROOT, k, false))),
    Promise.all(dailyKeys.slice(0, DAILY_KEEP_DAYS).map(k => metaOf(FB_DAILY_ROOT, k, true))),
  ]);
  return { daily, hourly };
}

export async function fetchCloudBackup(row: Pick<CloudBackupRow, 'key' | 'daily'>): Promise<AppData> {
  const r = await fetch(`${row.daily ? FB_DAILY_ROOT : FB_BACKUPS_ROOT}/${row.key}.json`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const snap = await r.json() as { data?: string } | null;
  if (!snap?.data) throw new Error('That snapshot is empty');
  const state = JSON.parse(snap.data) as AppData;
  if (!Array.isArray(state.orders)) throw new Error('Snapshot looks invalid (no orders)');
  return state;
}

// ─── Backup file (same format Phase 1 writes and reads) ──────────────────────

export function downloadBackupFile(data: AppData): string {
  const file = {
    _meta: { version: 'v12', exportedAt: new Date().toISOString(), orders: (data.orders ?? []).length, source: 'phase2' },
    state: data,
  };
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const name = `bangle_backup_${new Date().toISOString().split('T')[0]}.json`;
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  lsSet('bangle_last_file_backup_ts', String(Date.now())); // resets the weekly reminder
  return name;
}

export function parseBackupFile(text: string): { state: AppData; exportedAt: string } {
  const parsed = JSON.parse(text) as { _meta?: { exportedAt?: string }; state?: AppData } & AppData;
  const state = (parsed.state ?? parsed) as AppData;
  if (!Array.isArray(state.orders)) throw new Error('This does not look like a Bangle Tracker backup (no orders found)');
  // Phase 1 stores UI bits (openOrders etc.) as arrays in the file — harmless, kept as-is.
  return { state, exportedAt: parsed._meta?.exportedAt ?? 'unknown date' };
}

// ─── Weekly backup reminder ──────────────────────────────────────────────────

export const BACKUP_REMIND_DAYS = 7;

/** null = no reminder due; otherwise how long ago the last file backup was (ms, or 0 = never). */
export function backupReminderDue(now = Date.now()): { lastTs: number } | null {
  if (now < parseInt(lsGet('bangle_backup_snooze_until') ?? '0', 10)) return null;
  const last = parseInt(lsGet('bangle_last_file_backup_ts') ?? '0', 10);
  if (last && now - last < BACKUP_REMIND_DAYS * 864e5) return null;
  return { lastTs: last };
}

export function snoozeBackupReminder() { lsSet('bangle_backup_snooze_until', String(Date.now() + 864e5)); }
