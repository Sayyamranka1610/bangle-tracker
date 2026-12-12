import type { AppData, DesignImage } from '../types';
import type { LibEntry } from './imageLibrary';
import { familyKey, familyOf } from './familyUtils';

// Which design codes still have no photograph? Port of Phase 1's btPhotoCoverage().
// A code is covered if a photo is attached to it somewhere, or the Image Library
// holds that code. "Needs photo" (go and shoot) and "In library" (just attach it)
// are different jobs and are never lumped together.

export type CoverageStatus = 'shoot' | 'attach' | 'partial' | 'done';

export interface CoverageRow {
  key: string; code: string; names: string[]; family: string;
  clients: string[]; orders: string[]; sources: string[];
  rows: number; attached: number; qty: number;
  libCount: number; libUrl: string; libFolder: string; folderExists: boolean;
  status: CoverageStatus;
}

export interface CoverageReport {
  list: CoverageRow[];
  stats: Record<CoverageStatus, number> & { total: number; shootQty: number; shootFams: number; orphanLib: number };
}

export const COVERAGE_LABELS: Record<CoverageStatus, string> = {
  shoot: 'Needs photo', attach: 'In library', partial: 'Partly done', done: 'Covered',
};

type Row = { images?: DesignImage[]; sizes?: Record<string, number> };
type Design = Row & { code?: string; name?: string; varieties?: Row[] };

const hasImg = (arr?: DesignImage[] | null) => !!arr?.some(im => im?.data && String(im.data).trim());
const sum = (s?: Record<string, number>) => Object.values(s ?? {}).reduce((a, v) => a + (Number(v) || 0), 0);

export function photoCoverage(data: AppData, library: LibEntry[], includeArchived: boolean): CoverageReport {
  const map = new Map<string, CoverageRow>();
  const rec = (code?: string, name?: string): CoverageRow | null => {
    const key = familyKey(code ?? '');
    if (!key) return null; // a blank code is not a product to photograph
    let r = map.get(key);
    if (!r) {
      r = { key, code: String(code).trim(), names: [], family: '', clients: [], orders: [], sources: [],
        rows: 0, attached: 0, qty: 0, libCount: 0, libUrl: '', libFolder: '', folderExists: false, status: 'shoot' };
      map.set(key, r);
    }
    const n = String(name ?? '').trim();
    if (n && !r.names.includes(n)) r.names.push(n);
    return r;
  };
  const add = (list: string[], v: string) => { if (v && !list.includes(v)) list.push(v); };
  const tally = (r: CoverageRow, imgs: DesignImage[] | undefined, fallback: DesignImage[] | null, sizes?: Record<string, number>) => {
    r.rows++;
    if (hasImg(imgs) || hasImg(fallback)) r.attached++;
    r.qty += sum(sizes);
  };
  const walk = (designs: Design[] | undefined, pick: (d: Design) => CoverageRow | null) => {
    (designs ?? []).forEach(d => {
      const r = pick(d);
      if (!r) return;
      // A variety with no photo of its own inherits the design's.
      if (d.varieties?.length) d.varieties.forEach(v => tally(r, v.images, d.images ?? [], v.sizes));
      else tally(r, d.images, null, d.sizes);
    });
  };

  (data.orders ?? []).forEach(o => {
    if (o.archived && !includeArchived) return;
    walk(o.designs, d => {
      const r = rec(d.code, d.name);
      if (!r) return null;
      add(r.sources, 'Customer order');
      add(r.clients, o.client);
      const lbl = String(o.orderId || '').trim();
      if (lbl) add(r.orders, lbl + (o.archived ? ' (archived)' : ''));
      return r;
    });
  });
  (data.vendorOrders ?? []).forEach(vo => walk(vo.designs, d => {
    const r = rec(d.code, d.name);
    if (r) add(r.sources, 'Vendor order');
    return r;
  }));
  // Stock on hand — the easiest to shoot, the piece is right there.
  type Stock = { designCode?: string; code?: string; designName?: string; name?: string; images?: DesignImage[] };
  (((data as { stockItems?: Stock[] }).stockItems) ?? []).forEach(it => {
    const r = rec(it.designCode ?? it.code, it.designName ?? it.name);
    if (!r) return;
    add(r.sources, 'In stock');
    r.rows++;
    if (hasImg(it.images)) r.attached++;
  });

  const libByCode = new Map<string, { n: number; url: string; folder: string }>();
  const libFolders = new Set<string>();
  library.forEach(e => {
    const f = String(e.folder || '').trim();
    if (f) libFolders.add(f.toUpperCase());
    const k = familyKey(e.designCode);
    if (!k) return;
    const l = libByCode.get(k) ?? { n: 0, url: '', folder: '' };
    l.n++;
    if (!l.url && e.r2url) { l.url = e.r2url; l.folder = f; }
    libByCode.set(k, l);
  });

  const list = [...map.values()].map(r => {
    const l = libByCode.get(r.key);
    if (l) { r.libCount = l.n; r.libUrl = l.url; r.libFolder = l.folder; }
    r.family = familyOf(data, r.code, r.names[0] ?? '');
    r.folderExists = libFolders.has(r.family.toUpperCase());
    r.status = r.attached === 0 ? (r.libCount ? 'attach' : 'shoot') : (r.attached < r.rows ? 'partial' : 'done');
    return r;
  }).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true, sensitivity: 'base' }));

  const stats = { total: list.length, shoot: 0, attach: 0, partial: 0, done: 0, shootQty: 0, shootFams: 0, orphanLib: 0 };
  const shootFams = new Set<string>();
  list.forEach(r => {
    stats[r.status]++;
    if (r.status === 'shoot') { stats.shootQty += r.qty; shootFams.add(r.family); }
  });
  stats.shootFams = shootFams.size;
  // Library photos filed under a code no record mentions — usually a file-name typo.
  stats.orphanLib = [...libByCode.keys()].filter(k => !map.has(k)).length;
  return { list, stats };
}

export function groupByFamily(rows: CoverageRow[]): { family: string; rows: CoverageRow[] }[] {
  const g = new Map<string, CoverageRow[]>();
  rows.forEach(r => g.set(r.family, [...(g.get(r.family) ?? []), r]));
  return [...g.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([family, list]) => ({ family, rows: list }));
}

export function coverageCsvRows(rows: CoverageRow[]): (string | number)[][] {
  const label: Record<CoverageStatus, string> = { shoot: 'NEEDS PHOTO', attach: 'IN LIBRARY - ATTACH', partial: 'PARTLY DONE', done: 'COVERED' };
  return [
    ['Design Code', 'Family', 'Suggested library folder', 'Folder exists', 'Status', 'Design name(s)', 'Pieces on order',
      'Rows with photo', 'Rows total', 'Photos in library', 'Clients', 'Orders', 'Found in'],
    ...rows.map(r => [r.code, r.family, r.family, r.folderExists ? 'Yes' : 'No', label[r.status], r.names.join(' | '),
      r.qty, r.attached, r.rows, r.libCount, r.clients.join(' | '), r.orders.join(' | '), r.sources.join(' | ')]),
  ];
}
