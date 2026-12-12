import { sortSizeKeys } from './vendorDesignEdit';

// Size columns and codes for one design-name group, as in the current app
// (openAddSizeModal / deleteOrderSizeCol / addDesignCodeToGroup). Works for
// customer-order designs and vendor-order designs alike.

interface Sized {
  id: string;
  name?: string;
  sizes?: Record<string, number>;
  varieties?: { sizes?: Record<string, number> }[];
}

const sorted = (sizes: Record<string, number>) =>
  Object.fromEntries(sortSizeKeys(Object.keys(sizes)).map(k => [k, sizes[k]]));

/** Designs that share a name print and edit as one table. Unnamed ones stay separate. */
export function groupByName<T extends { id: string; name?: string }>(designs: T[]): { key: string; name: string; items: { d: T; di: number }[] }[] {
  const groups: { key: string; name: string; items: { d: T; di: number }[] }[] = [];
  designs.forEach((d, di) => {
    const key = (d.name ?? '').trim() ? `n:${d.name}` : `id:${d.id}`;
    let g = groups.find(x => x.key === key);
    if (!g) { g = { key, name: d.name ?? '', items: [] }; groups.push(g); }
    g.items.push({ d, di });
  });
  return groups;
}

export function groupSizeKeys(designs: Sized[]): string[] {
  const set = new Set<string>();
  designs.forEach(d => {
    Object.keys(d.sizes ?? {}).forEach(k => set.add(k));
    (d.varieties ?? []).forEach(v => Object.keys(v.sizes ?? {}).forEach(k => set.add(k)));
  });
  return sortSizeKeys([...set]);
}

/** Pieces entered in one size column across the group. */
export function sizeColumnTotal(designs: Sized[], size: string): number {
  return designs.reduce((sum, d) => {
    const rows = d.varieties?.length ? d.varieties : [d];
    const inRows = rows.reduce((a, r) => a + (Number(r.sizes?.[size]) || 0), 0);
    return sum + Math.max(inRows, Number(d.sizes?.[size]) || 0);
  }, 0);
}

export function addSizeTo<T extends Sized>(designs: T[], ids: Set<string>, size: string): T[] {
  const add = (s: Record<string, number> | undefined) => sorted({ ...(s ?? {}), [size]: Number(s?.[size]) || 0 });
  return designs.map(d => !ids.has(d.id) ? d : {
    ...d,
    sizes: add(d.sizes),
    ...(d.varieties ? { varieties: d.varieties.map(v => ({ ...v, sizes: add(v.sizes) })) } : {}),
  });
}

export function deleteSizeFrom<T extends Sized>(designs: T[], ids: Set<string>, size: string): T[] {
  const drop = (s: Record<string, number> | undefined) => {
    const next = { ...(s ?? {}) };
    delete next[size];
    return next;
  };
  return designs.map(d => !ids.has(d.id) ? d : {
    ...d,
    sizes: drop(d.sizes),
    ...(d.varieties ? { varieties: d.varieties.map(v => ({ ...v, sizes: drop(v.sizes) })) } : {}),
  });
}
