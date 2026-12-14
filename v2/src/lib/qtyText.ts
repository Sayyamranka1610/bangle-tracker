// "255 jotta, 220 pairs" — quantities added up per unit, never converted into one
// another (current app: designQtyByUnit + formatQtyByUnit).

interface Line { sizes?: Record<string, number | string>; unit?: string }
interface Row extends Line { varieties?: Line[] }

const sum = (sizes: Line['sizes']) => Object.values(sizes ?? {}).reduce<number>((a, v) => a + (parseInt(String(v)) || 0), 0);

export function qtyByUnit(rows: Row[]): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (unit: string | undefined, n: number) => { const u = (unit || 'pcs').trim().toLowerCase(); out[u] = (out[u] ?? 0) + n; };
  rows.forEach(d => {
    if (d.varieties?.length) d.varieties.forEach(v => add(v.unit, sum(v.sizes)));
    else add(d.unit, sum(d.sizes));
  });
  return out;
}

export function qtyByUnitText(rows: Row[]): string {
  const q = qtyByUnit(rows);
  const parts = Object.keys(q).filter(u => q[u] > 0).sort().map(u => `${q[u]} ${u}`);
  return parts.length ? parts.join(', ') : '0 pcs';
}

/** "56 jotta, 220 pairs" from totals already counted per unit (current app: formatQtyByUnit). */
export function formatQtyByUnit(by: Record<string, number>): string {
  const parts = Object.keys(by).filter(u => by[u] > 0).sort().map(u => `${by[u]} ${u}`);
  return parts.length ? parts.join(', ') : '0 pcs';
}
