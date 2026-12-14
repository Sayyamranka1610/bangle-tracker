import type { AppData, Priority, VendorOrder } from '../../types';
import FollowUpTrail from '../followups/FollowUpTrail';

// "Order details" tab of a vendor order (current app: buildVendorDetailsPanel).
// Fields are edited in place and saved when you leave the box.

interface Props {
  order: VendorOrder;
  data: AppData;
  canEdit: boolean;
  onField: (patch: Partial<VendorOrder>) => void;
}

export default function VendorDetailsPanel({ order, data, canEdit, onField }: Props) {
  const text = (key: 'vendor' | 'orderId', label: string) => (
    <div className="field-group"><label>{label}</label>
      <input key={order[key]} defaultValue={order[key]} disabled={!canEdit}
        onBlur={e => { const v = e.target.value.trim(); if (v && v !== order[key]) onField({ [key]: v }); else e.target.value = order[key]; }} />
    </div>
  );
  const date = (key: 'startDate' | 'deliveryDate', label: string) => (
    <div className="field-group"><label>{label}</label>
      <input type="date" value={order[key] ?? ''} disabled={!canEdit} onChange={e => onField({ [key]: e.target.value })} />
    </div>
  );
  return (
    <>
      <div className="field-row">
        {text('vendor', 'Vendor name')}
        {text('orderId', 'Order ID')}
      </div>
      <div className="field-row">
        {date('startDate', 'Order date')}
        {date('deliveryDate', 'Expected delivery date')}
        <div className="field-group"><label>Priority</label>
          <select value={order.priority ?? 'normal'} disabled={!canEdit} onChange={e => onField({ priority: e.target.value as Priority })}>
            <option value="normal">Normal</option>
            <option value="urgent">Urgent</option>
            <option value="critical">Critical</option>
          </select>
        </div>
        <div className="field-group" style={{ maxWidth: 120 }}><label>Bangle type</label>
          <select value={order.bangleType ?? 'dye_gold'} disabled={!canEdit}
            onChange={e => onField({ bangleType: e.target.value as VendorOrder['bangleType'] })}>
            <option value="dye_gold">Dye Gold</option>
            <option value="cnc">CNC</option>
            <option value="both">Both</option>
          </select>
        </div>
      </div>
      <div className="field-group"><label>Notes</label>
        <textarea key={order.notes} className="notes-area" defaultValue={order.notes ?? ''} disabled={!canEdit}
          onBlur={e => { if (e.target.value !== (order.notes ?? '')) onField({ notes: e.target.value }); }} />
      </div>
      {order.attachedFile && (
        <div style={{ marginTop: 10, padding: '8px 12px', background: '#E1F5EE', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: '#0F6E56' }}>📎 Attached file:</span>
          <a href={order.attachedFile.data} download={order.attachedFile.name}
            style={{ fontSize: 11, color: '#534AB7', fontWeight: 600, textDecoration: 'underline' }}>{order.attachedFile.name}</a>
          <span style={{ fontSize: 10, color: '#888' }}>(click to download)</span>
          {canEdit && (
            <button className="icon-btn danger no-print" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => onField({ attachedFile: null })}>Remove</button>
          )}
        </div>
      )}
      <FollowUpTrail data={data} kind="vo" id={order.id} />
    </>
  );
}
