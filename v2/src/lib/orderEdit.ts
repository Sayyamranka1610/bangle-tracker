import type { DesignVariety, EmbeddedDesign } from '../types';
import { uid } from './orderUtils';
import { DEFAULT_SIZES } from './designUtils';
import { singleRowSizes, splitIntoVarieties } from './singleRow';

// The "Edit order" window only shows each design's name, code, sizes and
// quantities. Everything else on a design (photos, karigar / pipe / plating,
// received and dispatch ticks, stages, unit, rate, notes, vendor-order links)
// must survive a save, so an edited design is MERGED into the original and is
// never rebuilt from the window's fields.

export interface EditVariety {
  id: string;
  name: string;
  sizes: Record<string, number>;
  unit?: string;
  rate?: number;
  note?: string;
}

export interface EditDesign {
  id: string;
  name: string;
  code: string;
  sizes: string[];
  varieties: EditVariety[];
}

/** Stands for a design that has no varieties: its one row of quantities. */
const SINGLE = '__single__';

export function designToEdit(d: EmbeddedDesign): EditDesign {
  const keys = new Set(Object.keys(d.sizes ?? {}));
  (d.varieties ?? []).forEach(v => Object.keys(v.sizes ?? {}).forEach(k => keys.add(k)));
  const sizes = keys.size ? [...keys] : [...DEFAULT_SIZES];
  const nums = (s?: Record<string, number>) => Object.fromEntries(sizes.map(k => [k, Number(s?.[k]) || 0]));
  return {
    id: d.id,
    name: d.name ?? '',
    code: d.code ?? '',
    sizes,
    varieties: d.varieties?.length
      ? d.varieties.map(v => ({ id: v.id, name: v.name ?? '', sizes: nums(v.sizes) }))
      : [{ id: SINGLE, name: 'Default', sizes: nums(singleRowSizes(d)) }],
  };
}

/**
 * The design to save. Returns `orig` itself when nothing was changed, and null
 * when the change is not allowed (splitting a row already in a vendor order).
 */
export function mergeEditedDesign(orig: EmbeddedDesign, edit: EditDesign): EmbeddedDesign | null {
  if (JSON.stringify(designToEdit(orig)) === JSON.stringify(edit)) return orig;

  const rowSizes = (v: EditVariety) => Object.fromEntries(edit.sizes.map(s => [s, Number(v.sizes[s]) || 0]));
  const total = Object.fromEntries(edit.sizes.map(s => [s, edit.varieties.reduce((a, v) => a + (Number(v.sizes[s]) || 0), 0)]));
  const base = { ...orig, name: edit.name, sizes: total };
  if (edit.code) base.code = edit.code; else delete base.code;

  const hadNone = !orig.varieties?.length;
  const onlyDefault = orig.varieties?.length === 1 && (orig.varieties[0].name || '').trim().toLowerCase() === 'default';
  const stillOne = edit.varieties.length === 1;
  const keptName = stillOne && edit.varieties[0].name.trim().toLowerCase() === 'default';

  if (hadNone && stillOne && edit.varieties[0].id === SINGLE) return base;

  const newVariety = (v: EditVariety): DesignVariety => ({
    id: v.id, name: v.name, sizes: rowSizes(v), images: [], unit: v.unit || 'pcs',
    ...(v.rate !== undefined && { rate: v.rate }), ...(v.note !== undefined && { note: v.note }),
  });

  // A single row turning into real varieties: its marks move onto the first one.
  const splitting = (hadNone || onlyDefault) && !(onlyDefault && keptName);
  if (splitting) {
    if (orig.importedToVOId) return null;
    const firstId = hadNone ? SINGLE : orig.varieties![0].id;
    const carried = splitIntoVarieties(orig, uid).varieties![0];
    return {
      ...base,
      varieties: edit.varieties.map(v => v.id !== firstId ? newVariety(v) : {
        ...carried,
        name: v.name.trim().toLowerCase() === 'default' && !stillOne ? 'Variety 1' : v.name,
        sizes: rowSizes(v),
      }),
    };
  }

  return {
    ...base,
    varieties: edit.varieties.map(v => {
      const old = orig.varieties?.find(x => x.id === v.id);
      return old ? { ...old, name: v.name, sizes: rowSizes(v) } : newVariety(v);
    }),
  };
}
