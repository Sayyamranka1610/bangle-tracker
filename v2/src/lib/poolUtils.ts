import type { AppData, Order, VendorDesign, PoolSource, DesignImage, VendorPipelineFields } from '../types';
import { setPipeVendor, setKarigarVendor, setPlatingVendor } from './coStageUtils';
import { coStage } from './coStageUtils';
import { catalogRowsOfOrder, familyOf, type CatalogRow } from './familyUtils';
import { uid } from './orderUtils';
import { unitPieces } from './vendorWhoUtils';

// ─── Pooling Board ───────────────────────────────────────────────────────────
// Collects the same design wanted by several customers into one batch big
// enough to be worth sending to a vendor.
//
// The grouping axis depends on WHO the batch is for, and that is the whole
// insight behind this feature:
//   • Karigar / Pipe — pool by design CODE. A karigar makes 1203.29 Gold and
//     1203.29 Rose identically; only the plating differs. Merging them makes
//     the batch bigger for free.
//   • Plating — pool by CODE + FINISH, because that is exactly what differs.

export type PoolMode = 'pipe' | 'karigar' | 'plating';

export interface PoolContributor {
  row: CatalogRow;
  qty: number;
  /** True when the owner deliberately left this customer's pieces out of
   *  the batch about to be created (see poolRowKey/excludedKeys below) —
   *  still listed here for display, but excluded from `ordered`/`clients`/
   *  `units` and from what buildVendorDesigns() actually sends. */
  excluded: boolean;
}

/** Stable identity for one contributing row, independent of which pool
 *  group it currently belongs to — lets a customer be excluded from a
 *  batch by identity (order/design/variety) rather than by array position,
 *  so the exclusion survives re-renders and a code/finish regroup alike. */
export const poolRowKey = (row: CatalogRow): string =>
  `${row.orderDbId}|${row.designId}|${row.varietyId ?? ''}`;

// Why a group's total can't be shown yet — set only when its contributors
// don't all share one unit (see buildPoolGroups()'s unit-conversion note).
export type PoolBlocked =
  | { reason: 'choose' }                     // owner hasn't picked a target unit yet
  | { reason: 'undefinedTarget'; unit: string } // chosen unit has no piece-count set
  | { reason: 'undefinedRow'; unit: string };   // a contributing row's unit has no piece-count set

export interface PoolGroup {
  key: string;
  code: string;
  family: string;
  names: string[];
  finishes: string[];
  image?: string;
  ordered: Record<string, number>;   // size -> qty, in `unit`, across all customers
  orderedTotal: number;
  contributors: PoolContributor[];
  clients: string[];
  /** Every distinct unit seen among this group's contributors. */
  units: string[];
  /** true when `units` has more than one distinct value. */
  mixedUnits: boolean;
  /** The unit `ordered` is expressed in — the single shared unit, or the
   *  owner's chosen target unit once resolved. Empty string while mixed
   *  and unresolved (see `blocked`). */
  unit: string;
  /** Set (and `ordered` left empty) until the owner resolves a mixed-unit
   *  group by picking a target unit and every unit involved has a defined
   *  piece-count. null once resolved (including the common single-unit case). */
  blocked: PoolBlocked | null;
}

const addInto = (target: Record<string, number>, src: Record<string, number>) => {
  Object.entries(src ?? {}).forEach(([k, v]) => {
    const n = Number(v) || 0;
    if (n > 0) target[k] = (target[k] ?? 0) + n;
  });
};

export const sumSizes = (s?: Record<string, number>) =>
  Object.values(s ?? {}).reduce((a, v) => a + (Number(v) || 0), 0);

/**
 * A row can be pooled only if it has not been committed anywhere yet:
 * no vendor assigned at any stage, and not already pulled into a vendor order.
 * This is what stops the same goods being sent to a vendor twice.
 */
export function isPoolable(order: Order, row: CatalogRow): boolean {
  const d = order.designs.find(x => x.id === row.designId);
  if (!d) return false;
  const holder = row.varietyId === null ? d : (d.varieties ?? []).find(v => v.id === row.varietyId);
  if (!holder) return false;
  if (holder.importedToVOId) return false;
  return coStage(holder) === 'notStarted';
}

/**
 * `unitChoice`: the owner's picked target unit per group key, for groups
 * whose contributors don't all share one unit (see PoolGroup.blocked).
 * Transient UI state — Pooling.tsx holds it in React state, cleared once a
 * batch is created, exactly like the rest of the board's in-progress choices.
 *
 * `excludedKeys` (poolRowKey identities): rows the owner has deliberately
 * left OUT of the batch about to be created — e.g. "not making this for
 * Vijay Bhai this time" — without touching their order at all. They stay
 * listed in `contributors` (for the "Who ordered this" list to show,
 * struck through) but never count toward `ordered`/`clients`/`units`, so
 * they don't affect the batch total, the mixed-unit check, or what actually
 * gets sent — and they stay poolable again next time. Ports Phase 1's
 * `_poolExcluded`/`btPoolToggleRow()` (`06be407`).
 */
export function buildPoolGroups(
  data: AppData,
  mode: PoolMode,
  unitChoice: Record<string, string> = {},
  excludedKeys: Set<string> = new Set(),
): PoolGroup[] {
  const groups = new Map<string, PoolGroup>();

  (data.orders ?? [])
    .filter(o => !o.archived)
    .forEach(order => {
      catalogRowsOfOrder(data, order).forEach(row => {
        if (!isPoolable(order, row)) return;
        if (row.qty <= 0) return;

        const key = mode === 'plating'
          ? `${row.line}||${row.finish}`
          : row.code ? row.line : `(no code)::${row.name}`;

        if (!groups.has(key)) {
          groups.set(key, {
            key,
            code: row.code ? row.line : '(no code)',
            family: row.family,
            names: [],
            finishes: [],
            image: row.images?.[0]?.data,
            ordered: {},
            orderedTotal: 0,
            contributors: [],
            clients: [],
            units: [],
            mixedUnits: false,
            unit: '',
            blocked: null,
          });
        }
        const g = groups.get(key)!;
        const excluded = excludedKeys.has(poolRowKey(row));
        if (row.name && !g.names.includes(row.name)) g.names.push(row.name);
        if (row.finish && row.finish !== '—' && !g.finishes.includes(row.finish)) g.finishes.push(row.finish);
        if (!g.image && row.images?.[0]?.data) g.image = row.images[0].data;
        if (!excluded) {
          if (!g.clients.includes(row.client)) g.clients.push(row.client);
          const rowUnit = row.unit || 'pcs';
          if (!g.units.includes(rowUnit)) g.units.push(rowUnit);
        }
        g.contributors.push({ row, qty: row.qty, excluded });
      });
    });

  // Resolve each group's unit and build `ordered` accordingly. A design
  // pooled from customers who all used the SAME unit needs no conversion —
  // by far the common case, completely unaffected by any of this. A design
  // pooled from customers in DIFFERENT units (a real bug once here: one
  // customer's 8 jotta + another's 78 pairs silently added as "86", when
  // the real total in pairs is 94 — 1 jotta is 4 bangles, 1 pair is 2)
  // instead blocks its total until the owner picks ONE target unit; every
  // contributing row is then converted to that unit via real piece-counts
  // from Masters → Units, never added raw.
  const out = [...groups.values()];
  out.forEach(g => {
    g.mixedUnits = g.units.length > 1;

    const activeContributors = g.contributors.filter(c => !c.excluded);

    if (!g.mixedUnits) {
      g.unit = g.units[0] || 'pcs';
      g.blocked = null;
      activeContributors.forEach(c => addInto(g.ordered, c.row.sizes));
    } else {
      g.unit = unitChoice[g.key] || '';
      if (!g.unit) {
        g.blocked = { reason: 'choose' };
      } else {
        const targetPcs = unitPieces(data, g.unit);
        if (!targetPcs) {
          g.blocked = { reason: 'undefinedTarget', unit: g.unit };
        } else {
          let missingUnit: string | null = null;
          activeContributors.forEach(c => {
            const rowUnit = c.row.unit || 'pcs';
            const rowPcs = unitPieces(data, rowUnit);
            if (!rowPcs) { missingUnit = rowUnit; return; }
            const factor = rowPcs / targetPcs;
            Object.entries(c.row.sizes ?? {}).forEach(([sz, n]) => {
              const q = Number(n) || 0;
              if (q <= 0) return;
              g.ordered[sz] = Math.round(((g.ordered[sz] ?? 0) + q * factor) * 100) / 100;
            });
          });
          g.blocked = missingUnit ? { reason: 'undefinedRow', unit: missingUnit } : null;
        }
      }
    }

    g.orderedTotal = sumSizes(g.ordered);
  });

  return out.sort((a, b) => b.orderedTotal - a.orderedTotal);
}

/** Groups pool batches under their family, for display. */
export function groupByFamily(groups: PoolGroup[]): { family: string; groups: PoolGroup[] }[] {
  const by = new Map<string, PoolGroup[]>();
  groups.forEach(g => {
    if (!by.has(g.family)) by.set(g.family, []);
    by.get(g.family)!.push(g);
  });
  return [...by.entries()]
    .map(([family, gs]) => ({ family, groups: gs }))
    .sort((a, b) =>
      b.groups.reduce((x, g) => x + g.orderedTotal, 0) -
      a.groups.reduce((x, g) => x + g.orderedTotal, 0));
}

// ─── What the owner chooses to make ──────────────────────────────────────────
// The owner types the TOTAL to make per size (current app). A size left blank
// means "just what customers ordered". Anything above the order is the extra
// (rejection cover / stock), which is never typed on its own.

export type MakeOverride = Record<string, number>;

export function makeQty(group: PoolGroup, override: MakeOverride = {}): Record<string, number> {
  const out: Record<string, number> = {};
  new Set([...Object.keys(group.ordered), ...Object.keys(override)]).forEach(sz => {
    out[sz] = override[sz] !== undefined ? override[sz] : (Number(group.ordered[sz]) || 0);
  });
  return out;
}

// ─── Turning selected batches into a vendor order ────────────────────────────

export interface BuildResult {
  designs: VendorDesign[];
  /** (orderDbId, designId, varietyId) tuples that must be stamped as imported. */
  touched: { orderDbId: string; designId: string; varietyId: string | null }[];
}

export function buildVendorDesigns(
  data: AppData,
  groups: PoolGroup[],
  makeByKey: Record<string, MakeOverride>,
): BuildResult {
  const designs: VendorDesign[] = [];
  const touched: BuildResult['touched'] = [];

  groups.forEach(g => {
    const sizes = makeQty(g, makeByKey[g.key]);
    const extraSizes: Record<string, number> = {};
    Object.entries(sizes).forEach(([sz, n]) => {
      const extra = (Number(n) || 0) - (Number(g.ordered[sz]) || 0);
      if (extra > 0) extraSizes[sz] = extra;
    });

    // Each contributor's sizes must be converted into the GROUP's resolved
    // unit before being stored as a source — g.ordered (and so `sizes`
    // above) already is, via buildPoolGroups()'s unit-aware math, but a
    // contributor's own CatalogRow.sizes are still in ITS OWN unit. Storing
    // those un-converted here would show the wrong quantity per customer in
    // the who-modal and make remainderBySize() compare a converted row
    // total against un-converted source sums — a real mismatch bug for
    // every mixed-unit batch, not just a display quirk.
    // Excluded contributors never become a source and are never touched —
    // their order stays completely untouched and they remain poolable again
    // next time, exactly like Phase 1's exclude checkbox.
    const activeContributors = g.contributors.filter(c => !c.excluded);
    const targetPcs = unitPieces(data, g.unit);
    const sources: PoolSource[] = activeContributors.map(c => {
      const rowUnit = c.row.unit || 'pcs';
      const rowPcs = unitPieces(data, rowUnit);
      const factor = (targetPcs && rowPcs) ? rowPcs / targetPcs : 1;
      const convSizes: Record<string, number> = {};
      Object.entries(c.row.sizes ?? {}).forEach(([sz, n]) => {
        const q = Number(n) || 0;
        if (q > 0) convSizes[sz] = Math.round(q * factor * 10000) / 10000;
      });
      return {
        orderDbId: c.row.orderDbId,
        orderLabel: c.row.orderLabel,
        client: c.row.client,
        designId: c.row.designId,
        varietyId: c.row.varietyId,
        sizes: convSizes,
        origUnit: rowUnit,
        origSizes: { ...c.row.sizes },
      };
    });

    activeContributors.forEach(c => {
      touched.push({ orderDbId: c.row.orderDbId, designId: c.row.designId, varietyId: c.row.varietyId });
    });

    const images: DesignImage[] = g.image ? [{ data: g.image }] : [];

    designs.push({
      id: uid(),
      name: g.names[0] || g.code,
      code: g.code === '(no code)' ? undefined : g.code,
      sizes,
      sizesLocked: false,
      images,
      varieties: [],
      unit: g.unit || 'pcs',
      sources,
      extraSizes: Object.keys(extraSizes).length ? extraSizes : undefined,
    });
  });

  return { designs, touched };
}

/**
 * Stamps importedToVOId on every source row so it can never be pooled again,
 * and fills that row's Pipe / Karigar / Plating box with the vendor, as the
 * current app does.
 */
export function markPooled(
  orders: Order[],
  touched: BuildResult['touched'],
  voId: string,
  mode: PoolMode,
  vendor: string,
): Order[] {
  const set = mode === 'pipe' ? setPipeVendor : mode === 'plating' ? setPlatingVendor : setKarigarVendor;
  const stamp = <T extends VendorPipelineFields>(holder: T): T => ({ ...set(holder, vendor), importedToVOId: voId });
  const byOrder = new Map<string, BuildResult['touched']>();
  touched.forEach(t => {
    if (!byOrder.has(t.orderDbId)) byOrder.set(t.orderDbId, []);
    byOrder.get(t.orderDbId)!.push(t);
  });

  return orders.map(o => {
    const list = byOrder.get(o.id);
    if (!list) return o;
    return {
      ...o,
      designs: o.designs.map(d => {
        const flat = list.find(t => t.designId === d.id && t.varietyId === null);
        const vars = list.filter(t => t.designId === d.id && t.varietyId !== null);
        if (!flat && !vars.length) return d;
        return {
          ...(flat ? stamp(d) : d),
          varieties: d.varieties?.map(v => vars.some(t => t.varietyId === v.id) ? stamp(v) : v),
        };
      }),
    };
  });
}

// ─── Family helper re-export (keeps page imports tidy) ───────────────────────
export { familyOf };
