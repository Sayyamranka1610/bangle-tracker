import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { useApp } from '../../store/AppContext';
import type { Order } from '../../types';
import { orderStatus } from '../../lib/coStageUtils';
import { analyticsRows } from '../../lib/analyticsRows';
import { formatQtyByUnit, qtyByUnit } from '../../lib/qtyText';
import { Card, Pie } from './chartUi';

// Sections the new app adds below the current app's own analytics.
// Quantities are always shown per unit: pairs, jotta and pcs are never added together.

const head: CSSProperties = { padding: '6px 8px', fontSize: 10, color: '#8A87A8', textTransform: 'uppercase', textAlign: 'center', position: 'sticky', top: 0, background: '#fff' };
const cell: CSSProperties = { padding: '6px 8px', fontSize: 12, textAlign: 'center', borderTop: '1px solid #EFEDFF' };
const left: CSSProperties = { textAlign: 'left' };

function Meter({ share }: { share: number }) {
  return (
    <div style={{ width: 90, height: 6, background: '#f1efe8', borderRadius: 3, overflow: 'hidden' }}>
      <div style={{ width: `${Math.round(share * 100)}%`, height: '100%', background: '#534AB7' }} />
    </div>
  );
}

function Table({ columns, children }: { columns: string[]; children: ReactNode }) {
  return (
    <div style={{ overflow: 'auto', maxHeight: 420 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
        <thead><tr>{columns.map((c, i) => <th key={c} style={{ ...head, ...(i === 0 ? left : {}) }}>{c}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function ClientLeaderboard({ orders }: { orders: Order[] }) {
  const rows = useMemo(() => {
    const by = new Map<string, Order[]>();
    orders.forEach(o => by.set(o.client || '(unknown)', [...(by.get(o.client || '(unknown)') ?? []), o]));
    return [...by].map(([client, list]) => {
      const done = list.filter(o => orderStatus(o) === 'done').length;
      return { client, orders: list.length, done, pending: list.length - done, qty: formatQtyByUnit(qtyByUnit(list.flatMap(o => o.designs ?? []))) };
    }).sort((a, b) => b.orders - a.orders);
  }, [orders]);
  return (
    <Card title="Client leaderboard" subtitle="Who orders the most">
      <Table columns={['Client', 'Orders', 'Quantity', 'Pending', 'Done', 'Activity']}>
        {rows.map(r => (
          <tr key={r.client}>
            <td style={{ ...cell, ...left, fontWeight: 600 }}>{r.client}</td>
            <td style={cell}>{r.orders}</td>
            <td style={cell}>{r.qty}</td>
            <td style={{ ...cell, color: '#A32D2D' }}>{r.pending || ''}</td>
            <td style={{ ...cell, color: '#0F6E56' }}>{r.done || ''}</td>
            <td style={cell}><Meter share={r.orders / (rows[0]?.orders || 1)} /></td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

function DesignPopularity({ orders }: { orders: Order[] }) {
  const data = useApp().state.data;
  const rows = useMemo(() => {
    const by = new Map<string, { code: string; name: string; times: number; clients: Set<string>; units: Record<string, number> }>();
    analyticsRows(data, orders).forEach(r => {
      const code = r.code || r.name;
      let row = by.get(code);
      if (!row) by.set(code, row = { code, name: r.name, times: 0, clients: new Set(), units: {} });
      row.times++;
      row.clients.add(r.client);
      const unit = r.unit.toLowerCase();
      row.units[unit] = (row.units[unit] ?? 0) + r.qty;
    });
    return [...by.values()].sort((a, b) => b.times - a.times);
  }, [data, orders]);
  return (
    <Card title="Most ordered designs" subtitle="Ranked by how many times each design code has been ordered">
      <Table columns={['Design code', 'Name', 'Times ordered', 'Quantity', 'Average per order', 'Clients', 'Popularity']}>
        {rows.map(r => {
          const units = Object.keys(r.units).filter(u => r.units[u] > 0);
          return (
            <tr key={r.code}>
              <td style={{ ...cell, ...left, color: '#534AB7', fontWeight: 700 }}>{r.code}</td>
              <td style={cell}>{r.name === r.code ? '—' : r.name}</td>
              <td style={{ ...cell, fontWeight: 700 }}>{r.times}</td>
              <td style={cell}>{formatQtyByUnit(r.units)}</td>
              {/* an average across different units would mean nothing */}
              <td style={cell}>{units.length === 1 ? `${Math.round(r.units[units[0]] / r.times)} ${units[0]}` : '—'}</td>
              <td style={cell}>{r.clients.size}</td>
              <td style={cell}><Meter share={r.times / (rows[0]?.times || 1)} /></td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}

export default function ExtraSections({ orders }: { orders: Order[] }) {
  const type = (t: string) => orders.filter(o => o.bangleType === t).length;
  return (
    <>
      <ClientLeaderboard orders={orders} />
      <DesignPopularity orders={orders} />
      <Card title="Bangle type" subtitle="Orders by type">
        <Pie items={[['Dye Gold', type('dye_gold'), '#EF9F27'], ['CNC', type('cnc'), '#378ADD'], ['Both', type('both'), '#7C4DBA']]} />
      </Card>
    </>
  );
}
