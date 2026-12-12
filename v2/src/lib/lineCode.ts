// Phase 2 has no varieties: every line is known by a design code. Orders saved
// with varieties (by the current app) show one line per old variety. Nothing in
// the stored data is renamed - these labels are only for display.

interface Named { id?: string; name?: string; sourceCoId?: string }
interface Coded { code?: string; name?: string; varieties?: Named[] }

/** The variety name is already a design code of its own (1423.3, 1408-2, 1408 G-14, SH-17). */
const OWN_CODE = /^\d{3,}([.\-/ ]|$)|^[A-Z]{1,4}-\d+$/i;

/** One code per stored variety, in order. Empty when the design has none. */
export function lineCodes(d: Coded): string[] {
  const list = d.varieties ?? [];
  const base = d.code?.trim() || d.name?.trim() || '—';
  const used = new Set<string>();
  return list.map((v, i) => {
    const name = (v.name ?? '').trim();
    let label: string;
    if (OWN_CODE.test(name)) label = name;
    else {
      const suffix = name.replace(/^(variety|default)\b\s*/i, '');
      if (list.length === 1 && (!suffix || (suffix === '1' && !v.sourceCoId))) label = base;
      else label = `${base}-${suffix || i + 1}`;
    }
    if (used.has(label)) label = `${label}-${i + 1}`;
    used.add(label);
    return label;
  });
}

/** The code of one line: the design's own code, or that of one old variety. */
export function lineCode(d: Coded, variety?: Named | null): string {
  const base = d.code?.trim() || d.name?.trim() || '—';
  if (!variety) return base;
  const i = (d.varieties ?? []).findIndex(v => (variety.id ? v.id === variety.id : v === variety));
  return i < 0 ? base : lineCodes(d)[i];
}
