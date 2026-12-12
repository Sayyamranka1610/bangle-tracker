import type { EmbeddedDesign } from '../types';
import { DEFAULT_SIZES } from './designUtils';
import { singleRowSizes } from './singleRow';

// The "Edit order" window only shows each design's name, code, sizes and
// quantities. Everything else on a design (photos, karigar / pipe / plating,
// received and dispatch ticks, stages, unit, rate, notes, vendor-order links)
// must survive a save, so an edited design is MERGED into the original and is
// never rebuilt from the window's fields.

/** One line of quantities. `name` is only the stored label of an older order. */
export interface EditLine {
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
  varieties: EditLine[];
}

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
      : [{ id: d.id, name: '', sizes: nums(singleRowSizes(d)) }],
  };
}

/** The design to save. Returns `orig` itself when nothing was changed. */
export function mergeEditedDesign(orig: EmbeddedDesign, edit: EditDesign): EmbeddedDesign {
  if (JSON.stringify(designToEdit(orig)) === JSON.stringify(edit)) return orig;

  const lineSizes = (v: EditLine) => Object.fromEntries(edit.sizes.map(s => [s, Number(v.sizes[s]) || 0]));
  const total = Object.fromEntries(edit.sizes.map(s => [s, edit.varieties.reduce((a, v) => a + (Number(v.sizes[s]) || 0), 0)]));
  const base = { ...orig, name: edit.name, sizes: total };
  if (edit.code) base.code = edit.code; else delete base.code;
  if (!orig.varieties?.length) return base;

  return {
    ...base,
    varieties: edit.varieties.flatMap(v => {
      const old = orig.varieties!.find(x => x.id === v.id);
      return old ? [{ ...old, sizes: lineSizes(v) }] : [];
    }),
  };
}
