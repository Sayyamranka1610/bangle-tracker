import { lineCode } from './lineCode';
import type { DesignImage, Order } from '../types';

// "Upload & Assign" (Phase 1 Photo Manager): the places that need a photo, and
// how chosen photos are put into them. Customer orders only, like Phase 1.

export interface PhotoSlot {
  id: string;
  orderDbId: string;
  designId: string;
  varietyId: string | null;
  /** Index of the broken photo being replaced; null = design with no photo yet. */
  imgIndex: number | null;
  label: string;
  code: string;
}

const isBroken = (img: DesignImage | undefined) =>
  !!img && (typeof img.data !== 'string' || img.data === '' || img.data.startsWith('__IDB__'));
const isValid = (img: DesignImage | undefined) =>
  !!img && typeof img.data === 'string' && (img.data.startsWith('https://') || img.data.startsWith('data:'));

export function photoSlots(orders: Order[]): PhotoSlot[] {
  const slots: PhotoSlot[] = [];
  orders.forEach(o => (o.designs ?? []).forEach(d => {
    const code = d.code || d.name || '';
    const base = `${o.orderId || 'Order'} › ${d.name || d.code || 'Design'}`;
    const push = (varietyId: string | null, imgIndex: number | null, label: string) =>
      slots.push({ id: `${o.id}|${d.id}|${varietyId ?? ''}|${imgIndex ?? 'new'}`, orderDbId: o.id, designId: d.id, varietyId, imgIndex, label, code });

    (d.images ?? []).forEach((img, i) => { if (isBroken(img)) push(null, i, `${base} — photo ${i + 1}`); });
    (d.varieties ?? []).forEach(v => (v.images ?? []).forEach((img, i) => {
      if (isBroken(img)) push(v.id, i, `${base} › ${lineCode(d, v)} — photo ${i + 1}`);
    }));
    const all = [...(d.images ?? []), ...(d.varieties ?? []).flatMap(v => v.images ?? [])];
    if (!all.some(isBroken) && !all.some(isValid)) push(null, null, `${base} — add first photo`);
  }));
  return slots;
}

/** Puts each assigned URL into its slot. Returns new orders and how many were placed. */
export function applyPhotoAssignments(orders: Order[], assigned: { slot: PhotoSlot; url: string }[]): { orders: Order[]; placed: number } {
  let placed = 0;
  const place = (images: DesignImage[] | undefined, a: { slot: PhotoSlot; url: string }): DesignImage[] | null => {
    const list = images ?? [];
    if (a.slot.imgIndex === null) { placed++; return [...list, { data: a.url, name: '' }]; }
    // Only replace a photo that is still broken — never overwrite a good one.
    if (!isBroken(list[a.slot.imgIndex])) return null;
    placed++;
    return list.map((img, i) => {
      if (i !== a.slot.imgIndex) return img;
      const next: DesignImage = { ...img, data: a.url };
      if (next.hqData?.startsWith('__IDB__')) delete next.hqData;
      return next;
    });
  };

  const next = orders.map(o => {
    const mine = assigned.filter(a => a.slot.orderDbId === o.id);
    if (!mine.length) return o;
    return {
      ...o,
      designs: o.designs.map(d => mine.filter(a => a.slot.designId === d.id).reduce((design, a) => {
        if (a.slot.varietyId === null) {
          const images = place(design.images, a);
          return images ? { ...design, images } : design;
        }
        return {
          ...design,
          varieties: design.varieties?.map(v => {
            if (v.id !== a.slot.varietyId) return v;
            const images = place(v.images, a);
            return images ? { ...v, images } : v;
          }),
        };
      }, d)),
    };
  });
  return { orders: next, placed };
}

export function matchKey(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').trim().toLowerCase();
}
