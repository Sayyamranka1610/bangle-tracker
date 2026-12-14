import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AppData, Order, VendorOrder } from '../../types';
import type { Stage } from '../../lib/receivedSync';
import { orderStatus, orderPct } from '../../lib/orderUtils';
import { coOrderStageCounts, CO_STAGE_DEFS } from '../../lib/coStageUtils';
import { computeOrderValue, formatMoney } from '../../lib/familyUtils';
import { exportOrdersCSV } from '../../lib/exportUtils';
import { qtyByUnitText } from '../../lib/qtyText';
import { fmtDate } from '../../lib/dateText';
import OrderDetailsPanel from './OrderDetailsPanel';
import OrderDesignsPanel from './OrderDesignsPanel';
import VendorSummaryTab from './VendorSummaryTab';
import OrderPrintModal from './OrderPrintModal';
import Portal from '../Portal';
import MobileActions, { type CardAction } from '../split/MobileActions';

// One customer order, as the current app draws it (buildOrderCard): header with
// value and quantities, progress line, stage bar, then three tabs.

interface Props {
  order: Order;
  data: AppData;
  canEdit: boolean;
  dnames: string[];
  dcodes: string[];
  vendorOrders: VendorOrder[];
  archivedView: boolean;
  open: boolean;
  onToggle: () => void;
  onUpdate: (updated: Order) => void;
  onDelete: (order: Order) => void;
  onArchive: (order: Order) => void;
  onRestore: (order: Order) => void;
  onDuplicate: (order: Order) => void;
  onTick: (order: Order, designId: string, varietyId: string | null, stage: Stage) => void;
  onFixUnits: (order: Order) => void;
}

const PRIORITY = { normal: ['b-normal', 'Normal'], urgent: ['b-urgent', 'Urgent'], critical: ['b-critical', 'Critical'] } as const;
const chip = { borderRadius: 10, padding: '2px 8px', fontSize: 10, fontWeight: 800, whiteSpace: 'nowrap', marginRight: 4 } as const;

/** Order value, or what is still missing (current app: btOrderValueHTML). */
function ValueChip({ data, order, onFix }: { data: AppData; order: Order; onFix?: () => void }) {
  const v = computeOrderValue(data, order);
  if (v.state === 'ok') return <span title={`All ${v.rows} rows priced`} style={{ ...chip, background: '#E8F5E9', color: '#2E7D32' }}>{formatMoney(v.total)}</span>;
  if (v.state === 'pending') return <span title="Add a rate to every row to see the order value" style={{ ...chip, background: '#FFF4E5', color: '#B25000' }}>Rates pending {v.priced}/{v.rows}</span>;
  if (v.state === 'nounit') {
    return (
      <span title="Rate is per unit — click to set the missing units" onClick={onFix && (e => { e.stopPropagation(); onFix(); })}
        style={{ ...chip, background: '#FFEBEE', color: '#C62828', cursor: onFix ? 'pointer' : undefined, textDecoration: onFix ? 'underline' : undefined }}>
        Unit missing on {v.noUnit} row{v.noUnit === 1 ? '' : 's'}
      </span>
    );
  }
  return null;
}

export default function OrderRow(p: Props) {
  const { order, data, canEdit, archivedView, open } = p;
  const [tab, setTab] = useState<'details' | 'designs' | 'vendor'>('designs');
  const [printing, setPrinting] = useState(false);
  const navigate = useNavigate();

  const status = archivedView ? 'archived' : orderStatus(order);
  const pct = orderPct(order);
  const counts = coOrderStageCounts(order);
  const stages = CO_STAGE_DEFS.filter(s => counts[s.k] > 0);
  const [prioClass, prioLabel] = PRIORITY[order.priority] ?? PRIORITY.normal;
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  const editable = canEdit && !archivedView;

  return (
    <div className={`order-card al-${status}`} id={`oc-${order.id}`}>
      <div className="order-header" onClick={p.onToggle}>
        <div className={`oh-icon ${status === 'pending' ? 'oh-icon-late' : 'oh-icon-done'}`}>●</div>
        <div className="oh-left">
          <div className="oh-title">{order.orderId} · {order.client}</div>
          <div className="oh-sub">
            <ValueChip data={data} order={order} onFix={canEdit ? () => p.onFixUnits(order) : undefined} />
            {qtyByUnitText(order.designs)} · {order.designs.length} design{order.designs.length === 1 ? '' : 's'} · {pct}% done · Started {fmtDate(order.startDate)}
            {archivedView && order.archivedAt ? ` · Archived ${fmtDate(new Date(order.archivedAt).toISOString().slice(0, 10))}` : ''}
          </div>
        </div>
        <div className="oh-right">
          <span className={`badge ${prioClass}`}>{prioLabel}</span>
          {archivedView
            ? <span style={{ ...chip, background: '#EFEDF4', color: '#6b6478', border: '1px solid #D8D4E6', marginRight: 0 }}>📦 Archived</span>
            : pct === 100 && <span style={{ ...chip, background: '#E1F5EE', color: '#0F6E56', border: '1px solid #9FE1CB', marginRight: 0 }}>✅ Done</span>}
          <button className="icon-btn no-print" title="Export this order" onClick={stop(() => exportOrdersCSV(data, [order], `order_${order.orderId}`))}>📥</button>
          <button className="icon-btn no-print" title="Print this order" onClick={stop(() => setPrinting(true))}>🖨️</button>
          {canEdit && (archivedView ? (
            <button className="icon-btn no-print" style={{ background: '#EEEDFE', color: '#3C3489', borderColor: '#AFA9EC', fontWeight: 700 }} title="Restore this order to Active" onClick={stop(() => p.onRestore(order))}>↩ Restore</button>
          ) : (
            <>
              <button className="icon-btn no-print" title="Duplicate this order" onClick={stop(() => p.onDuplicate(order))}>⎘ Copy</button>
              <button className="icon-btn no-print" style={{ background: '#EFEDF4', color: '#6b6478', borderColor: '#D8D4E6' }} title="Archive this order (hides it from active view, keeps it for analytics)" onClick={stop(() => p.onArchive(order))}>📦 Archive</button>
            </>
          ))}
          {canEdit && <button className="icon-btn danger no-print" onClick={stop(() => p.onDelete(order))}>Delete</button>}
          <span className={`chevron${open ? ' open' : ''}`}>▶</span>
        </div>
      </div>
      <div className="pbar-wrap"><div className="pbar-fill" style={{ width: `${pct}%` }} /></div>
      {stages.length > 0 && (
        <div style={{ padding: '3px 14px 7px', display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 1, height: 6, borderRadius: 3, overflow: 'hidden', width: '100%' }}>
            {stages.map(s => <div key={s.k} style={{ flex: counts[s.k], background: s.bg }} title={`${s.lbl}: ${counts[s.k]}`} />)}
          </div>
          {stages.map(s => (
            <span key={s.k} style={{ fontSize: 10, padding: '2px 7px', borderRadius: 4, fontWeight: 600, whiteSpace: 'nowrap', background: s.bg, color: s.tx }}>{s.lbl}: {counts[s.k]}</span>
          ))}
        </div>
      )}
      <div className={`order-body${open ? ' open' : ''}`}>
        {open && (
          <>
            <div className="tabs no-print">
              <div className={`tab${tab === 'details' ? ' active' : ''}`} onClick={() => setTab('details')}>📋 Order details</div>
              <div className={`tab${tab === 'designs' ? ' active' : ''}`} onClick={() => setTab('designs')}>🎨 Designs</div>
              <div className={`tab${tab === 'vendor' ? ' active' : ''}`} onClick={() => setTab('vendor')}>🏭 Vendor Summary</div>
            </div>
            {tab === 'details' && <OrderDetailsPanel order={order} data={data} canEdit={editable} onField={patch => p.onUpdate({ ...order, ...patch })} />}
            {tab === 'designs' && (
              <OrderDesignsPanel order={order} data={data} canEdit={canEdit} dnames={p.dnames} dcodes={p.dcodes}
                units={data.vocabulary?.units ?? ['pcs', 'pairs', 'jotta']} vendorOrders={p.vendorOrders}
                onDesigns={designs => p.onUpdate({ ...order, designs })}
                onTick={(designId, varietyId, stage) => p.onTick(order, designId, varietyId, stage)} />
            )}
            {tab === 'vendor' && (
              <VendorSummaryTab order={order} vendorOrders={p.vendorOrders}
                onOpenVendorOrder={id => navigate('/vendors', { state: { search: id } })} />
            )}
            <MobileActions actions={[
              ...(canEdit ? (archivedView
                ? [{ label: '↩ Restore', look: 'purple', onClick: () => p.onRestore(order) } as CardAction]
                : [{ label: '⎘ Copy', look: 'purple', onClick: () => p.onDuplicate(order) } as CardAction,
                   { label: '📦 Archive', look: 'grey', onClick: () => p.onArchive(order) } as CardAction]) : []),
              { label: '📥 Export', look: 'purple', onClick: () => exportOrdersCSV(data, [order], `order_${order.orderId}`) },
              { label: '🖨️ Print', look: 'purple', onClick: () => setPrinting(true) },
              ...(canEdit ? [{ label: '🗑️ Delete', look: 'red', onClick: () => p.onDelete(order) } as CardAction] : []),
            ]} />
          </>
        )}
      </div>
      {printing && (
        <Portal><OrderPrintModal data={data} title={`Order: ${order.orderId}`} orders={[order]} onClose={() => setPrinting(false)} /></Portal>
      )}
    </div>
  );
}
