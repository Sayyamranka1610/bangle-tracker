import { lineCode } from './lineCode';
import type { AppData, DesignImage } from '../types';
import { fetchLibrary } from './imageLibrary';

// Phase 1's "🗂️ Image Backup": a CSV of every photo and exactly which
// order / design / variety it belongs to. Photos live in cloud storage; this
// file is the map that lets them be re-attached if the data were ever lost.

type Row = (string | number)[];
const HEADER: Row = ['Type', 'Order ID', 'Client / Vendor', 'Design Name', 'Design Code', 'Photo #', 'Image URL', 'Status'];

interface Holder { name?: string; code?: string; images?: DesignImage[]; varieties?: { name?: string; images?: DesignImage[] }[] }

function addImgRows(rows: Row[], type: string, orderId: string, party: string, d: Holder, code: string, imgs?: DesignImage[]) {
  (imgs ?? []).forEach((img, i) => {
    const s = img?.data ?? '';
    let url: string, status: string;
    if (s.startsWith('https://')) { url = s; status = '✅ Cloud (R2)'; }
    else if (s.startsWith('data:')) { url = '(base64 - not yet in cloud)'; status = '⚠️ Local only - run Migrate Images in the old app'; }
    else if (s.startsWith('__IDB__')) { url = '(stored on another device only)'; status = '⚠️ Device-local - run Migrate Images in the old app'; }
    else return;
    rows.push([type, orderId, party, d.name ?? '', code, i + 1, url, status]);
  });
}

export function buildImageManifestRows(data: AppData): Row[] {
  const rows: Row[] = [HEADER];
  for (const o of data.orders ?? []) for (const d of (o.designs ?? []) as Holder[]) {
    addImgRows(rows, 'Customer Order', o.orderId ?? '', o.client ?? '', d, '(design)', d.images);
    for (const v of d.varieties ?? []) addImgRows(rows, 'Customer Order', o.orderId ?? '', o.client ?? '', d, lineCode(d, v), v.images);
  }
  for (const vo of data.vendorOrders ?? []) for (const d of (vo.designs ?? []) as Holder[]) {
    addImgRows(rows, 'Vendor Order', vo.orderId ?? '', vo.vendor ?? '', d, '(design)', d.images);
    for (const v of d.varieties ?? []) addImgRows(rows, 'Vendor Order', vo.orderId ?? '', vo.vendor ?? '', d, lineCode(d, v), v.images);
  }
  return rows;
}

/** Builds and downloads the CSV. Returns counts, or null when there are no photos at all. */
export async function downloadImageManifest(data: AppData): Promise<{ cloud: number; local: number } | null> {
  const rows = buildImageManifestRows(data);
  try {
    for (const e of await fetchLibrary()) {
      if (e.r2url) rows.push(['Library', '-', '-', e.fileName ?? '', e.designCode ?? '', e.folder ?? '', 0, e.r2url, '✅ Cloud (R2)']);
    }
  } catch { /* library unreadable - still export the order photos */ }
  if (rows.length <= 1) return null;
  const cloud = rows.slice(1).filter(r => String(r[8]).startsWith('✅')).length;
  const local = rows.slice(1).filter(r => String(r[8]).startsWith('⚠️')).length;
  const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `image_manifest_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { cloud, local };
}

/** How many photos in the data are still device-local (`__IDB__`) or base64. */
export function countDeviceLocalPhotos(data: AppData): number {
  return buildImageManifestRows(data).slice(1).filter(r => String(r[8]).startsWith('⚠️')).length;
}
