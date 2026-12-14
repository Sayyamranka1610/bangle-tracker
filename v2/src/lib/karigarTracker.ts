import type { AppData, DesignImage, DesignVariety, EmbeddedDesign, KarigarLog, VendorDesign, VendorOrder } from '../types';
import { hasOnlyDefault } from './coStageUtils';
import { unitPieces, voQty } from './vendorWhoUtils';
import { vendorTypeOf } from './mastersUtils';
import { catalogRows } from './familyUtils';
import { isPoolable } from './poolUtils';
import { karigarHistory, khKey } from './karigarHistoryUtils';

// The current app's Karigar Tracker (KG block in bangle_v19.html), as pure
// functions. The only things ever written into orders are a "kitna bana"
// counter, queue number and date on a vendor-order row. A karigar's word NEVER
// marks anything received.

export const DAY = 864e5;
export const REMIND_DAYS = 3;

export interface KLink { vendor: string; active: boolean; createdAt?: number; createdBy?: string; lastSeen?: number }
export type KLinks = Record<string, KLink>;
// 'eta' is a delivery promise from the karigar's page: days they gave and the date that makes.
export interface KUpdate { key?: string; n?: number; at?: number; via?: string; by?: string; type?: 'flag' | 'pipe' | 'eta'; flag?: string; date?: string; days?: number; changes?: number; prev?: string }
export type KUpdates = Record<string, Record<string, KUpdate>>;
export interface UpdRef { b: string; id: string; u: KUpdate }

export const r2 = (x: number) => Math.round(x * 100) / 100;
export const num = (n: number) => Math.round(n).toLocaleString('en-IN');
export const num2 = (n: number) => r2(n).toLocaleString('en-IN');
export const cap1 = (s: string) => String(s || '').split(' ').map(w => w ? w[0] + w.slice(1).toLowerCase() : w).join(' ');

type Holder = VendorDesign | DesignVariety;

export interface KRow {
  key: string;
  vo: VendorOrder;
  designId: string;
  varietyId: string | null;
  holder: Holder;
  vendor: string;
  voId: string;
  voStart: string;
  code: string;
  vn: string;
  name: string;
  img: string;
  sizes: string;
  unit: string;
  per: number;
  total: number;
  done: number;
  left: number;
  received: boolean;
  issue: 'qty' | 'unit' | 'photo' | null;
  seq: number;
  due: string;
  srcs: { o: string; c: string }[];
}

const validUnit = (u?: string) => {
  const s = String(u ?? '').trim();
  return !s || !isNaN(Number(s)) ? 'pcs' : s;
};

// only a real cloud photo can be shown on a karigar's phone
function httpsImg(im?: DesignImage): string {
  if (!im) return '';
  for (const s of [im.data, (im as { hqData?: string }).hqData]) if (typeof s === 'string' && s.startsWith('https://')) return s;
  return '';
}
const firstImg = (list?: DesignImage[]) => (list ?? []).map(httpsImg).find(Boolean) ?? '';

// No photo on the line? Borrow the same design's photo from any other order.
function photoIndex(data: AppData) {
  const m: Record<string, string> = {};
  const n = (s?: string) => String(s || '').trim().toLowerCase();
  const add = (d: EmbeddedDesign | VendorDesign, vn: string, list?: DesignImage[]) => {
    const k = `${n(d.code)}|${n(d.name)}|${vn}`;
    if (!n(d.code) || m[k]) return;
    const s = firstImg(list);
    if (s) m[k] = s;
  };
  [data.vendorOrders, data.orders].forEach(all => (all ?? []).forEach(o => ((o.designs ?? []) as (EmbeddedDesign | VendorDesign)[]).forEach(d => {
    add(d, '', d.images);
    (d.varieties ?? []).forEach(v => add(d, n(v.name) === 'default' ? '' : n(v.name), v.images));
  })));
  return (d: VendorDesign, vn: string) => m[`${n(d.code)}|${n(d.name)}|${n(vn)}`] || '';
}

/** Every karigar vendor-order line (not archived). */
export function kRows(data: AppData): KRow[] {
  const out: KRow[] = [];
  let borrow: ((d: VendorDesign, vn: string) => string) | null = null;
  (data.vendorOrders ?? []).forEach(vo => {
    if (vo.archived || (vo.type || 'karigar') !== 'karigar' || !vo.vendor) return;
    (vo.designs ?? []).forEach(vd => {
      const vs = vd.varieties ?? [];
      const flat = !vs.length || hasOnlyDefault(vd as unknown as EmbeddedDesign);
      const list: { holder: Holder; vri: number; vn: string }[] = flat
        ? [{ holder: vd, vri: -1, vn: '' }]
        : vs.map((v, i) => ({ holder: v, vri: i, vn: v.name || '' }));
      list.forEach(({ holder, vri, vn }) => {
        const unit = validUnit(flat ? (hasOnlyDefault(vd as unknown as EmbeddedDesign) ? vs[0].unit || vd.unit : vd.unit) : (holder.unit || vd.unit));
        const per = unitPieces(data, unit);
        const total = voQty(holder.sizes);
        const done = Number(holder.kgDone) || 0;
        const img = firstImg(holder.images) || firstImg(vd.images) || (borrow ??= photoIndex(data))(vd, vn);
        const own = (holder as VendorDesign).sources;
        const srcs = (own?.length ? own : vd.sources) ?? [];
        const hid = (holder as { id?: string }).id;
        out.push({
          key: `${vo.id}|${vd.id}|${flat ? 'flat' : (hid || 'i' + vri)}`,
          vo, designId: vd.id, varietyId: flat ? null : (hid ?? null), holder,
          vendor: vo.vendor, voId: vo.orderId || '', voStart: vo.startDate || '',
          code: vd.code || '', vn, name: (vd.name || '') + (vn ? ' / ' + vn : ''), img,
          sizes: Object.entries(holder.sizes ?? {}).filter(([, q]) => Number(q) > 0).map(([k, q]) => `${k} × ${Number(q)}`).join(', '),
          unit, per: per || 0, total, done, left: Math.max(0, r2(total - done)),
          received: !!(holder as { received?: boolean }).received,
          issue: !(total > 0) ? 'qty' : !per ? 'unit' : !img ? 'photo' : null,
          seq: Number(holder.kgSeq) || 0, due: holder.kgDue || '',
          srcs: srcs.map(s => ({ o: s.orderLabel || '', c: s.client || '' })),
        });
      });
    });
  });
  return out;
}

export const showable = (r: KRow) => !r.issue || r.issue === 'photo';
export const pipeTitle = (r: KRow) => !r.vn || r.vn === 'Default' ? r.code : (r.vn.includes(r.code) ? r.vn : `${r.code} · ${r.vn}`);

export const updList = (upd: KUpdates): UpdRef[] =>
  Object.entries(upd).flatMap(([b, m]) => Object.entries(m ?? {}).filter(([, u]) => !!u).map(([id, u]) => ({ b, id, u })));
export const isNumUpd = (x: UpdRef) => x.u.type !== 'flag' && x.u.type !== 'pipe' && x.u.type !== 'eta';

export const todayIN = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);

/** Every line still open, with the newest delivery promise for it if there is one. */
export function etaList(rows: KRow[], upd: KUpdates): { r: KRow; e: KUpdate | null }[] {
  const latest: Record<string, KUpdate> = {};
  updList(upd).forEach(({ u }) => { if (u.type === 'eta' && u.key && (!latest[u.key] || (u.at || 0) > (latest[u.key].at || 0))) latest[u.key] = u; });
  const pend = pendFor(upd);
  return rows.filter(r => !r.received && r.total > 0 && r.done + (pend[r.key] || 0) < r.total - 1e-9).map(r => ({ r, e: latest[r.key] ?? null }));
}

export function pendFor(upd: KUpdates): Record<string, number> {
  const m: Record<string, number> = {};
  updList(upd).forEach(({ u }) => { if (u.key) m[u.key] = (m[u.key] || 0) + (Number(u.n) || 0); });
  return m;
}

export function pipeList(rows: KRow[], upd: KUpdates): (UpdRef & { r: KRow })[] {
  const by = new Map(rows.map(r => [r.key, r]));
  return updList(upd).filter(x => x.u.type === 'pipe').map(x => ({ ...x, r: by.get(x.u.key!)! }))
    .filter(x => x.r && !x.r.received && x.r.left > 0).sort((a, b) => (a.u.at || 0) - (b.u.at || 0));
}

export function karigarNames(data: AppData): string[] {
  const set = new Set((data.vocabulary?.vendors ?? []).filter(v => vendorTypeOf(data, v) === 'karigar'));
  (data.vendorOrders ?? []).forEach(vo => { if (!vo.archived && (vo.type || 'karigar') === 'karigar' && vo.vendor) set.add(vo.vendor); });
  return [...set].filter(v => v !== '__own__').sort();
}

export const linkOf = (links: KLinks, v: string) => {
  const t = Object.keys(links).find(t => links[t]?.vendor === v && links[t].active);
  return t ? { t, ...links[t] } : null;
};
const slug = (v: string) => String(v).replace(/[^A-Za-z0-9]/g, '').slice(0, 30) || 'x';
export const bucketOf = (links: KLinks, v: string) => linkOf(links, v)?.t ?? 'v_' + slug(v);

export interface KStat { name: string; lines: number; pcs: number; noimg: number; nounit: number; last: number; rows: KRow[] }

export function vendorStats(data: AppData, rows: KRow[], links: KLinks, upd: KUpdates): Record<string, KStat> {
  const st: Record<string, KStat> = {};
  const blank = (name: string): KStat => ({ name, lines: 0, pcs: 0, noimg: 0, nounit: 0, last: 0, rows: [] });
  karigarNames(data).forEach(n => { st[n] = blank(n); });
  rows.forEach(r => {
    const s = st[r.vendor] ??= blank(r.vendor);
    (r.holder.kgLog ?? []).forEach(l => { if ((l.ap || l.at || 0) > s.last) s.last = l.ap || l.at; });
    if (r.received || !(r.total > 0)) return;
    s.rows.push(r); s.lines++;
    if (r.issue === 'unit') s.nounit++; else s.pcs += r.left * r.per;
    if (r.issue === 'photo') s.noimg++;
  });
  const by = new Map(rows.map(r => [r.key, r]));
  updList(upd).forEach(x => {
    const v = by.get(x.u.key!)?.vendor ?? links[x.b]?.vendor;
    if (v && st[v] && (x.u.at || 0) > st[v].last) st[v].last = x.u.at!;
  });
  Object.entries(data.kgMeta?.said ?? {}).forEach(([v, a]) => { if (st[v] && a.at > st[v].last) st[v].last = a.at; });
  return st;
}

export interface Made { r: KRow; at: number; unseen: boolean }

/** Finished at the karigar, not yet received at the factory. */
export function madeList(rows: KRow[], upd: KUpdates): Made[] {
  const pend = pendFor(upd), nums = updList(upd).filter(isNumUpd);
  return rows.filter(r => !r.received && r.total > 0 && r.done + (pend[r.key] || 0) >= r.total - 1e-9).map(r => {
    const mine = nums.filter(x => x.u.key === r.key);
    const at = Math.max(0, ...mine.map(x => x.u.at || 0), ...(r.holder.kgLog ?? []).map(l => l.at || 0));
    return { r, at, unseen: mine.length > 0 };
  }).sort((a, b) => b.at - a.at);
}

const qCmp = (a: KRow, b: KRow) => ((a.seq || 1e9) - (b.seq || 1e9)) || a.voStart.localeCompare(b.voStart) || a.voId.localeCompare(b.voId);
export const openRows = (rows: KRow[]) => rows.filter(r => !r.received && r.total > 0);
export const qList = (rows: KRow[], v: string) => openRows(rows).filter(r => r.vendor === v && showable(r) && r.left > 0).sort(qCmp);

/** What one karigar's phone link shows. */
export function buildWork(rows: KRow[], vendor: string) {
  const lines = openRows(rows).filter(r => r.vendor === vendor && showable(r)).sort(qCmp)
    .map((r, i) => ({ key: r.key, code: r.code, v: r.vn || '', name: r.name, img: r.img, unit: r.unit, total: r2(r.total), done: r2(r.done), seq: i + 1, due: r.due || '', ra: Math.max(0, ...(r.holder.kgLog ?? []).map(l => l.at || 0)) }));
  return { name: vendor, lines };
}

// ─── changes to vendor orders ───────────────────────────────────────────────

/** Rewrites the holders of the given rows. */
export function editRows(data: AppData, changes: { row: KRow; fields: Partial<Holder> }[]): VendorOrder[] {
  return (data.vendorOrders ?? []).map(vo => {
    const mine = changes.filter(c => c.row.vo.id === vo.id);
    if (!mine.length) return vo;
    return {
      ...vo,
      designs: (vo.designs ?? []).map(d => {
        let next = d;
        mine.filter(c => c.row.designId === d.id).forEach(c => {
          if (c.row.varietyId === null) next = { ...next, ...c.fields } as VendorDesign;
          else next = { ...next, varieties: next.varieties?.map(v => v.id === c.row.varietyId ? { ...v, ...c.fields } as DesignVariety : v) };
        });
        return next;
      }),
    };
  });
}

export type ApplyResult =
  | { ok: true; already: true; row: KRow }
  | { ok: true; already: false; row: KRow; n: number; completed: boolean; fields: Partial<Holder> }
  | { ok: false; msg: string; row?: KRow };

/** One reviewed update → the new counter for its line. */
export function applyOne(rows: KRow[], x: UpdRef, override: number | null, user: string): ApplyResult {
  const r = rows.find(y => y.key === x.u.key);
  if (!r) return { ok: false, msg: 'Ye line ab vendor order mein nahi mili (hat gayi / archive ho gayi)' };
  if ((r.holder.kgLog ?? []).some(l => l.id === x.id)) return { ok: true, already: true, row: r };
  const n = r2(override != null ? override : Number(x.u.n));
  if (!(n > 0)) return { ok: false, msg: 'Number galat hai', row: r };
  if (r.received) return { ok: false, msg: 'Ye line pehle se received (green) hai', row: r };
  if (n > r.left + 1e-9) return { ok: false, msg: `${r.code}: baaki sirf ${num2(r.left)} ${r.unit} hai, ${num2(n)} nahi ho sakta`, row: r };
  const done = r2((Number(r.holder.kgDone) || 0) + n);
  const log: KarigarLog = { id: x.id, n, at: x.u.at || Date.now(), ap: Date.now(), by: user, via: x.u.via || 'link', vb: x.u.by || '' };
  return { ok: true, already: false, row: r, n, completed: done >= r.total - 1e-9, fields: { kgDone: done, kgLog: [...(r.holder.kgLog ?? []), log] } };
}

/** "He said done but it is not": takes the last entries back off so the line reappears on his link. */
export function undoDone(r: KRow): Partial<Holder> {
  const log = [...(r.holder.kgLog ?? [])];
  let done = Number(r.holder.kgDone) || 0;
  while (log.length && done >= r.total - 1e-9) done = r2(done - log.pop()!.n);
  return { kgLog: log, kgDone: Math.max(0, done) };
}

// ─── suggestions (never assigns anything) ───────────────────────────────────

export interface Candidate { code: string; name: string; img: string; pcs: number; unknown: number; rows: { o: string; c: string; pcs: number }[] }

/** Design codes customers want that no karigar has yet. */
export function candidates(data: AppData): Candidate[] {
  const orders = new Map((data.orders ?? []).map(o => [o.id, o]));
  const g: Record<string, Candidate> = {};
  catalogRows(data).forEach(r => {
    const o = orders.get(r.orderDbId)!;
    const d = o.designs.find(x => x.id === r.designId);
    const holder = r.varietyId === null ? d : d?.varieties?.find(v => v.id === r.varietyId);
    if (r.varietyId || !holder || holder.assignedVendor || !isPoolable(o, r)) return;
    const per = unitPieces(data, validUnit(r.unit));
    const c = g[r.code] ??= { code: r.code, name: r.name, img: '', pcs: 0, unknown: 0, rows: [] };
    if (per) c.pcs += r.qty * per; else c.unknown += r.qty;
    c.rows.push({ o: r.orderLabel, c: r.client, pcs: per ? r.qty * per : 0 });
    if (!c.img) c.img = firstImg(r.images as DesignImage[]);
  });
  return Object.values(g).filter(c => c.pcs > 0 || c.unknown > 0).sort((a, b) => (b.rows.length - a.rows.length) || (b.pcs - a.pcs));
}

export type Similar = Record<string, { c: string; s: number }[]>;
export interface Option { n: string; tag: 'best' | 'bal' | ''; hist?: number; like?: { c: string; s: number }[] }

export function options(c: Candidate, st: Record<string, KStat>, history: ReturnType<typeof karigarHistory>, similar: Similar): Option[] {
  const o: Option[] = [];
  const cnt: Record<string, number> = {};
  (history[khKey(c.code)] ?? []).forEach(e => { if (st[e.vendor]) cnt[e.vendor] = (cnt[e.vendor] || 0) + 1; });
  const hv = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  hv.slice(0, 2).forEach((v, i) => o.push({ n: v, tag: i ? '' : 'best', hist: cnt[v] }));
  if (!hv.length && similar[c.code]) {
    const m: Record<string, { c: string; s: number }[]> = {};
    similar[c.code].forEach(x => {
      const v = history[khKey(x.c)]?.[0]?.vendor;
      if (v && st[v]) (m[v] ??= []).push(x);
    });
    Object.keys(m).slice(0, 2).forEach(v => o.push({ n: v, tag: o.length ? '' : 'best', like: m[v].slice(0, 3) }));
  }
  const lite = Object.values(st).filter(s => !o.some(x => x.n === s.name)).sort((a, b) => a.pcs - b.pcs)[0];
  if (lite) o.push({ n: lite.name, tag: 'bal' });
  return o.slice(0, 3);
}
