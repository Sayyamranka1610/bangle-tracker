import { orderStatus } from '../lib/coStageUtils';
import { useState, useMemo } from 'react';
import { useApp } from '../store/AppContext';
import type { Order } from '../types';
import { buildCodeMap } from '../lib/designUtils';
import DesignBlock from '../components/designs/DesignBlock';

export default function Designs() {
  const { state } = useApp();
  const { data } = state;

  const orders: Order[] = useMemo(() => data.orders ?? [], [data.orders]);

  const [search, setSearch] = useState('');
  // Drawn in steps: all of them at once is too heavy for a phone.
  const [shown, setShown] = useState(60);
  // The current app's filter bar (shown on Design view).
  const [filters, setFilters] = useState({ client: '', name: '', code: '', status: '' });

  // Build code map from all orders
  const codeMap = useMemo(() => buildCodeMap(orders), [orders]);

  const options = useMemo(() => {
    const uniq = (a: string[]) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y));
    return {
      client: uniq(orders.map(o => o.client)),
      name: uniq(orders.flatMap(o => o.designs.map(d => d.name))),
      code: uniq(orders.flatMap(o => o.designs.map(d => d.code ?? ''))),
    };
  }, [orders]);

  // Filter by search
  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result: [string, ReturnType<typeof buildCodeMap> extends Map<string, infer V> ? V : never][] = [];
    codeMap.forEach((all, code) => {
      const entries = all.filter(e =>
        (!filters.client || e.order.client === filters.client) &&
        (!filters.name || e.design.name === filters.name) &&
        (!filters.code || e.design.code === filters.code) &&
        (!filters.status || orderStatus(e.order) === filters.status));
      if (!entries.length) return;
      if (!q) {
        result.push([code, entries]);
        return;
      }
      const matchesCode = code.toLowerCase().includes(q);
      const matchesName = entries.some(e => e.design.name.toLowerCase().includes(q));
      const matchesClient = entries.some(e => e.order.client.toLowerCase().includes(q));
      if (matchesCode || matchesName || matchesClient) result.push([code, entries]);
    });
    return result.sort(([a], [b]) => a.localeCompare(b));
  }, [codeMap, search, filters]);


  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <div className="p1 p-6">
      <div className="filter-bar no-print">
        {(['client', 'name', 'code'] as const).map(k => (
          <div key={k}>
            <label>{k === 'client' ? 'Client' : k === 'name' ? 'Design name' : 'Design code'}</label>
            <select value={filters[k]} onChange={e => setFilters(f => ({ ...f, [k]: e.target.value }))} >
              <option value="">{k === 'client' ? 'All clients' : k === 'name' ? 'All designs' : 'All codes'}</option>
              {options[k].map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
        ))}
        <div>
          <label>Status</label>
          <select value={filters.status} onChange={e => setFilters(f => ({ ...f, status: e.target.value }))} >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="done">Completed</option>
          </select>
        </div>
        <button onClick={() => { setFilters({ client: '', name: '', code: '', status: '' }); setSearch(''); }}
          className="filter-clear">✕ Clear</button>
      </div>

      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by design code, name, or client…" style={{ width: '100%', marginBottom: 12 }} />

      {filteredEntries.length === 0 ? (
        <div className="empty-state"><div>{orders.length === 0 ? 'No orders yet.' : 'No designs match filters.'}</div></div>
      ) : (
        <>
          {filteredEntries.slice(0, shown).map(([code, entries]) => <DesignBlock key={code} code={code} entries={entries} />)}
          {filteredEntries.length > shown && (
            <div style={{ textAlign: 'center', padding: 12 }}>
              <button onClick={() => setShown(n => n + 60)}>Show more designs ({filteredEntries.length - shown} left)</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
