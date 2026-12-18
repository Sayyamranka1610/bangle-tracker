import { useState } from 'react';
import type { AppData, Order, VendorOrder } from '../../types';
import VendorDetailsPanel from './VendorDetailsPanel';
import VendorDesignsPanel from './VendorDesignsPanel';
import VendorWhoModal from './VendorWhoModal';
import VendorPrintModal from './VendorPrintModal';
import SendVendorModal from './SendVendorModal';
import Portal from '../Portal';
import MobileActions, { type CardAction } from '../split/MobileActions';
import { voRowsProgress, isVoDone } from '../../lib/vendorUtils';
import { isAwaitingSend, sentWhen, vendorPdfName, type SentVia } from '../../lib/vendorSend';
import { qtyByUnitText } from '../../lib/qtyText';
import { exportVendorCSV } from '../../lib/exportUtils';
import { fmtDate } from '../../lib/dateText';

// One vendor order, as the current app draws it (buildVendorOrderCard): a
// coloured header with its buttons, a thin progress line, and two tabs.

interface Props {
  order: VendorOrder;
  data: AppData;
  canEdit: boolean;
  open: boolean;
  onToggle: () => void;
  onField: (order: VendorOrder, patch: Partial<VendorOrder>) => void;
  onDelete: (o: VendorOrder) => void;
  onArchive: (o: VendorOrder) => void;
  onRestore: (o: VendorOrder) => void;
  onWhoChange: (patch: { vendorOrders: VendorOrder[]; orders?: Order[] }, auditDetail: string) => void;
  onHoldToggle: (order: VendorOrder, designId: string) => void;
  onDesignsEdit: (next: VendorOrder, detail: string, immediate: boolean) => void;
  onMarkSent: (order: VendorOrder, via: SentVia) => void;
}

const STATUS: Record<string, { color: string; label: string; pct: number }> = {
  pending:     { color: '#888888', label: 'Pending',     pct: 0 },
  processing:  { color: '#1976D2', label: 'Processing',  pct: 20 },
  in_progress: { color: '#7B3F00', label: 'In Progress', pct: 40 },
  qa:          { color: '#6A0DAD', label: 'QA',          pct: 65 },
  dispatched:  { color: '#E65100', label: 'Dispatched',  pct: 85 },
  delivered:   { color: '#2E7D32', label: 'Delivered',   pct: 100 },
};

const TYPE_BADGE = {
  pipe:    { text: '🔩 PIPE',     background: '#E3F2FD', color: '#1565C0', border: '1px solid #90CAF9' },
  plating: { text: '🪙 PLATING',  background: '#FFF3E0', color: '#BF360C', border: '1px solid #FFAB91' },
  karigar: { text: '🛠️ KARIGAR', background: '#F3E5F5', color: '#4A148C', border: '1px solid #CE93D8' },
};

const PRIORITY = { normal: ['b-normal', 'Normal'], urgent: ['b-urgent', 'Urgent'], critical: ['b-critical', 'Critical'] } as const;

export default function VendorOrderRow(p: Props) {
  const { order, data, canEdit, open } = p;
  const [tab, setTab] = useState<'details' | 'designs'>('designs');
  const [whoDesignId, setWhoDesignId] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [sending, setSending] = useState(false);

  const archived = !!order.archived;
  const designs = order.designs ?? [];
  const st = isVoDone(order) ? 'delivered' : order.status || 'pending'; // all rows received shows as Delivered
  const known = STATUS[st] ?? { color: '#888888', label: st, pct: 0 };
  const color = archived ? '#8A8398' : known.color;
  const overdue = !!order.deliveryDate && new Date(order.deliveryDate) < new Date() && st !== 'delivered';
  const cardAlert = archived ? 'al-archived' : st === 'delivered' ? 'al-done' : 'al-pending';
  const rows = voRowsProgress(order);
  const badge = TYPE_BADGE[order.type ?? 'karigar'];
  const [prioClass, prioLabel] = PRIORITY[order.priority] ?? PRIORITY.normal;
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  const sentStyle = { fontSize: 9, fontWeight: 800, padding: '1px 7px', borderRadius: 8, marginLeft: 6, cursor: 'pointer' } as const;

  return (
    <div className={`order-card ${cardAlert}`}>
      <div className="order-header" onClick={p.onToggle}>
        <div className="oh-icon" style={{ color, background: `${color}18`, fontSize: 10, border: `2px solid ${color}44` }}>●</div>
        <div className="oh-left">
          <div className="oh-title">
            {order.orderId} · <span style={{ color }}>{order.vendor}</span>
            <span style={{ fontSize: 9, fontWeight: 800, padding: '1px 7px', borderRadius: 8, marginLeft: 6, background: badge.background, color: badge.color, border: badge.border }}>{badge.text}</span>
            {order.sentAt ? (
              <span onClick={stop(() => setSending(true))} style={{ ...sentStyle, background: '#E1F5EE', color: '#0F6E56', border: '1px solid #A9DFBF' }}
                title={`Vendor ko bheja: ${sentWhen(order.sentAt)}${order.sentBy ? ` · ${order.sentBy}` : ''} — dobara bhejne ke liye dabao`}>✓ SENT</span>
            ) : isAwaitingSend(order) && (
              <span onClick={stop(() => setSending(true))} style={{ ...sentStyle, background: '#FCEBEB', color: '#A32D2D', border: '1px solid #F09595' }}
                title="Vendor ko abhi nahi bheja — bhejne ke liye dabao">⚠ NOT SENT</span>
            )}
          </div>
          <div className="oh-sub">
            {qtyByUnitText(designs)} · {designs.length} design{designs.length === 1 ? '' : 's'}
            {rows.total > 0 && (
              <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 10, marginLeft: 4,
                ...(rows.received === rows.total
                  ? { background: '#E1F5EE', color: '#0F6E56', border: '1px solid #A9DFBF' }
                  : { background: '#FDECEC', color: '#C0392B', border: '1px solid #F5A0A0' }) }}>
                {rows.received}/{rows.total} received
              </span>
            )}
            {' '}· Started {fmtDate(order.startDate)}
            {order.deliveryDate && <> · Delivery: <strong style={{ color: overdue ? '#A32D2D' : color }}>{fmtDate(order.deliveryDate)}</strong></>}
            {archived && order.archivedAt ? ` · Archived ${fmtDate(new Date(order.archivedAt).toISOString().slice(0, 10))}` : ''}
          </div>
        </div>
        <div className="oh-right">
          <span className={`badge ${prioClass}`}>{prioLabel}</span>
          <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: `${color}18`, color, border: `1px solid ${color}44` }}>
            {archived ? '📦 Archived' : known.label}
          </span>
          <button className="icon-btn no-print" title="Export" onClick={stop(() => exportVendorCSV([order], order.orderId))}>📥</button>
          <button className="icon-btn no-print" title="Print" onClick={stop(() => setPrinting(true))}>🖨️</button>
          {canEdit && (archived ? (
            <button className="icon-btn no-print" style={{ background: '#EEEDFE', color: '#3C3489', borderColor: '#AFA9EC', fontWeight: 700 }}
              title="Restore this vendor order to Active" onClick={stop(() => p.onRestore(order))}>↩ Restore</button>
          ) : (
            <button className="icon-btn no-print" style={{ background: '#EFEDF4', color: '#6b6478', borderColor: '#D8D4E6' }}
              title="Archive this vendor order (hides it from active view, keeps it for analytics)" onClick={stop(() => p.onArchive(order))}>📦 Archive</button>
          ))}
          {canEdit && <button className="icon-btn danger no-print" onClick={stop(() => p.onDelete(order))}>Delete</button>}
          <span className={`chevron${open ? ' open' : ''}`}>▶</span>
        </div>
      </div>
      <div className="pbar-wrap"><div className="pbar-fill" style={{ width: `${known.pct}%`, background: color }} /></div>
      <div className={`order-body${open ? ' open' : ''}`}>
        {open && (
          <>
            <div className="tabs no-print">
              <div className={`tab${tab === 'details' ? ' active' : ''}`} onClick={() => setTab('details')}>📋 Order details</div>
              <div className={`tab${tab === 'designs' ? ' active' : ''}`} onClick={() => setTab('designs')}>🎨 Designs</div>
            </div>
            {tab === 'details'
              ? <VendorDetailsPanel order={order} data={data} canEdit={canEdit} onField={patch => p.onField(order, patch)} />
              : <VendorDesignsPanel order={order} data={data} canEdit={canEdit}
                  units={data.vocabulary?.units ?? ['pcs', 'pairs', 'jotta']} dnames={data.vocabulary?.dnames ?? []}
                  onEdit={p.onDesignsEdit} onPatch={p.onWhoChange} onWho={setWhoDesignId} onHold={id => p.onHoldToggle(order, id)} />}
            <MobileActions actions={[
              ...(canEdit ? [archived
                ? { label: '↩ Restore', look: 'purple', onClick: () => p.onRestore(order) } as CardAction
                : { label: '📦 Archive', look: 'grey', onClick: () => p.onArchive(order) } as CardAction] : []),
              { label: '📥 Export', look: 'purple', onClick: () => exportVendorCSV([order], order.orderId) },
              { label: '🖨️ Print', look: 'purple', onClick: () => setPrinting(true) },
              ...(canEdit ? [{ label: '🗑️ Delete', look: 'red', onClick: () => p.onDelete(order) } as CardAction] : []),
            ]} />
          </>
        )}
      </div>

      {(whoDesignId || printing || sending) && (
        <Portal>
          {whoDesignId && <VendorWhoModal data={data} vo={order} vendorDesignId={whoDesignId} canEdit={canEdit} onChange={p.onWhoChange} onClose={() => setWhoDesignId(null)} />}
          {printing && <VendorPrintModal orders={[order]} title={vendorPdfName(order)} onClose={() => setPrinting(false)}
            send={{ canEdit, onSend: () => setSending(true), onMarkSent: () => p.onMarkSent(order, 'manual') }} />}
          {sending && <SendVendorModal order={order} canEdit={canEdit} onMarkSent={p.onMarkSent} onClose={() => setSending(false)} />}
        </Portal>
      )}
    </div>
  );
}
