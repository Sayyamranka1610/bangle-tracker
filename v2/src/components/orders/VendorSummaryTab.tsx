import type { Order, VendorOrder } from '../../types';
import { buildVendorSummary, type VendorSummaryRow } from '../../lib/coStageUtils';

// "Vendor Summary" tab (current app: buildVendorSummaryPanel): every row of the
// order grouped by the karigar it is assigned to.

export default function VendorSummaryTab({ order, vendorOrders, onOpenVendorOrder }: {
  order: Order;
  vendorOrders: VendorOrder[];
  onOpenVendorOrder: (orderId: string) => void;
}) {
  const groups = buildVendorSummary(order);
  if (!order.designs?.length) return <div style={{ padding: '1.5rem', textAlign: 'center', color: '#aaa', fontSize: 13 }}>No designs in this order yet.</div>;

  const assigned = groups.filter(g => g.vendor);
  const unassigned = groups.find(g => !g.vendor);
  const voOf = (id: string | null | undefined) => id ? vendorOrders.find(v => v.id === id) : undefined;

  const rowLine = (r: VendorSummaryRow, i: number) => {
    const sizes = Object.entries(r.sizes ?? {}).filter(([, v]) => (Number(v) || 0) > 0);
    const vo = voOf(r.importedToVOId);
    return (
      <div key={i} style={{ borderBottom: '1px solid #F0EFFF', padding: '5px 0', display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#222', minWidth: 140 }}>
          {r.designName || '—'}
          {r.designCode && <span style={{ background: '#F5F4FF', color: '#534AB7', borderRadius: 4, padding: '0 5px', fontSize: 10, marginLeft: 4 }}>{r.designCode}</span>}
        </span>
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: 2, flex: 1 }}>
          {sizes.length ? sizes.map(([sz, qty]) => (
            <span key={sz} style={{ background: '#F0EFFF', color: '#3C3489', borderRadius: 4, padding: '1px 6px', fontSize: 10, fontWeight: 600, margin: 1 }}>{sz}: {qty}</span>
          )) : <span style={{ color: '#aaa', fontSize: 10 }}>—</span>}
        </span>
        {vo ? <span className="co-src-badge">→ {vo.orderId}</span> : <span style={{ color: '#aaa', fontSize: 10 }}>not yet added to vendor order</span>}
      </div>
    );
  };

  return (
    <>
      {assigned.length ? (
        <div style={{ fontSize: 11, color: '#888', marginBottom: 10 }}>Showing vendor assignment for all rows in this order. Click a <strong>📋 vendor order</strong> button to go to that vendor order.</div>
      ) : (
        <div style={{ padding: '1rem', background: '#FFF8E1', borderRadius: 8, color: '#7B5800', fontSize: 13, margin: '8px 0' }}>
          ℹ️ <strong>No vendor assigned yet.</strong> Open the <em>Designs</em> tab and use the Karigar drop-down on each row to assign it.
        </div>
      )}
      {assigned.map(({ vendor, rows }) => (
        <div key={vendor} style={{ marginBottom: 10, border: '1.5px solid #AFA9EC', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ background: '#F0EFFF', padding: '8px 12px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontWeight: 700, color: '#3C3489', fontSize: 13 }}>🏭 {vendor}</span>
            <span style={{ background: '#E8E7F8', color: '#534AB7', borderRadius: 99, padding: '1px 7px', fontSize: 10, fontWeight: 600 }}>{rows.length} row{rows.length === 1 ? '' : 's'}</span>
            {[...new Set(rows.map(r => r.importedToVOId))].map(id => {
              const vo = voOf(id);
              return vo && (
                <button key={vo.id} onClick={() => onOpenVendorOrder(vo.orderId)}
                  style={{ background: '#534AB7', color: '#fff', border: 'none', borderRadius: 6, padding: '3px 10px', fontSize: 10, fontWeight: 700 }}>📋 {vo.orderId} ↗</button>
              );
            })}
            {rows.some(r => !r.importedToVOId) && (
              <span style={{ background: '#FFF8E1', color: '#7B5800', border: '1px solid #FFD580', borderRadius: 6, padding: '2px 8px', fontSize: 10, fontWeight: 600 }}>⏳ Some rows not yet in vendor order</span>
            )}
          </div>
          <div style={{ padding: '6px 12px 10px' }}>{rows.map(rowLine)}</div>
        </div>
      ))}
      {unassigned && (
        <div style={{ marginBottom: 10, border: '1.5px solid #F09595', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ background: '#FCEBEB', padding: '8px 12px', fontSize: 12, fontWeight: 700, color: '#A32D2D' }}>
            ⚠️ Not assigned to any vendor ({unassigned.rows.length} row{unassigned.rows.length === 1 ? '' : 's'})
          </div>
          <div style={{ padding: '6px 12px 10px' }}>{unassigned.rows.map(rowLine)}</div>
        </div>
      )}
    </>
  );
}
