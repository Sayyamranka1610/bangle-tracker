import type { AppData, Order, Priority } from '../../types';
import FollowUpTrail from '../followups/FollowUpTrail';

// "Order details" tab of a customer order (current app: buildDetailsPanel).

interface Props {
  order: Order;
  data: AppData;
  canEdit: boolean;
  onField: (patch: Partial<Order>) => void;
}

export default function OrderDetailsPanel({ order, data, canEdit, onField }: Props) {
  const file = order.attachedFile;
  const listId = `clients-${order.id}`;
  return (
    <>
      <div className="field-row">
        <div className="field-group">
          <label>Order ID <span style={{ fontSize: 10, fontWeight: 400, color: '#888' }}>(auto)</span></label>
          <input value={order.orderId} readOnly style={{ background: '#f0efff', color: '#666', cursor: 'not-allowed' }} title="Order numbers are auto-assigned by start date" />
        </div>
        <div className="field-group"><label>Client name</label>
          <input key={order.client} defaultValue={order.client} list={listId} disabled={!canEdit} autoComplete="off"
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            onBlur={e => { const v = e.target.value.trim(); if (v && v !== order.client) onField({ client: v }); else e.target.value = order.client; }} />
          <datalist id={listId}>{(data.vocabulary?.clients ?? []).map(c => <option key={c} value={c} />)}</datalist>
        </div>
        <div className="field-group" style={{ maxWidth: 135 }}><label>Start date</label>
          <input type="date" value={order.startDate} disabled={!canEdit} onChange={e => { if (e.target.value) onField({ startDate: e.target.value }); }} />
        </div>
        <div className="field-group" style={{ maxWidth: 105 }}><label>Priority</label>
          <select value={order.priority} disabled={!canEdit} onChange={e => onField({ priority: e.target.value as Priority })}>
            <option value="normal">normal</option>
            <option value="urgent">urgent</option>
            <option value="critical">critical</option>
          </select>
        </div>
        <div className="field-group" style={{ maxWidth: 120 }}><label>Bangle type</label>
          <select value={order.bangleType ?? 'dye_gold'} disabled={!canEdit} onChange={e => onField({ bangleType: e.target.value as Order['bangleType'] })}>
            <option value="dye_gold">Dye Gold</option>
            <option value="cnc">CNC</option>
            {order.bangleType === 'both' && <option value="both">Both</option>}
          </select>
        </div>
      </div>
      {(order.promisedDate || order.phone) && (
        <div className="field-row">
          <div className="field-group" style={{ maxWidth: 170 }}><label>Promised date</label>
            <input type="date" value={order.promisedDate ?? ''} disabled={!canEdit} onChange={e => onField({ promisedDate: e.target.value || undefined })} />
          </div>
          {order.phone && (
            <div className="field-group" style={{ maxWidth: 200 }}><label>Phone</label><input value={order.phone} readOnly /></div>
          )}
        </div>
      )}
      <label style={{ fontSize: 11, color: '#777', fontWeight: 500 }}>Order notes</label>
      <textarea key={order.notes} className="notes-area" placeholder="Notes..." defaultValue={order.notes ?? ''} disabled={!canEdit}
        onBlur={e => { if (e.target.value !== (order.notes ?? '')) onField({ notes: e.target.value }); }} />
      {file && (
        <div style={{ marginTop: 10, padding: '8px 12px', background: '#E1F5EE', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: '#0F6E56' }}>📎 Attached file:</span>
          {file.data?.startsWith('data:') ? (
            <>
              <a href={file.data} download={file.name || 'attachment'} style={{ fontSize: 11, color: '#534AB7', fontWeight: 600, textDecoration: 'underline' }}>{file.name}</a>
              <span style={{ fontSize: 10, color: '#888' }}>(click to download)</span>
            </>
          ) : (
            <span style={{ fontSize: 11, color: '#B25000' }}>{file.name} — the file is only on the device that attached it. Attach it again to share it.</span>
          )}
          {canEdit && <button className="icon-btn danger no-print" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => onField({ attachedFile: null })}>Remove</button>}
        </div>
      )}
      <FollowUpTrail data={data} kind="co" id={order.id} />
    </>
  );
}
