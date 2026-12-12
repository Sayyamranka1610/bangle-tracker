import type { Stage } from '../../lib/receivedSync';
import { useState } from 'react';
import type { AppData, Order, EmbeddedDesign, VendorOrder } from '../../types';
import { orderStatus, orderPct, orderTotalQty, PRIORITY_LABELS, BANGLE_TYPE_LABELS, uid, isOrderOverdue } from '../../lib/orderUtils';
import { coOrderStageCounts, CO_STAGE_DEFS, toggleDesignComplete } from '../../lib/coStageUtils';
import { makeStageFresh, DEFAULT_SIZES } from '../../lib/designUtils';
import { computeOrderValue, formatMoney } from '../../lib/familyUtils';
import DesignsTab from './DesignsTab';
import VendorSummaryTab from './VendorSummaryTab';
import FollowUpTrail from '../followups/FollowUpTrail';
import { exportOrdersCSV } from '../../lib/exportUtils';
import { printOrders } from '../../lib/orderPrintUtils';

type Tab = 'details' | 'designs' | 'vendor';

interface Props {
  order: Order;
  data: AppData;
  canEdit: boolean;
  dnames: string[];
  dcodes: string[];
  vendorOrders: VendorOrder[];
  archivedView?: boolean;
  autoExpand?: boolean;
  onUpdate: (updated: Order) => void;
  onEdit: (order: Order) => void;
  onDelete: (order: Order) => void;
  onArchive: (order: Order) => void;
  onRestore: (order: Order) => void;
  onDuplicate: (order: Order) => void;
  onTick: (order: Order, designId: string, varietyId: string | null, stage: Stage) => void;
  onFixUnits: (order: Order) => void;
}

// Small colored pill showing the order's value once every priced row has a
// unit and rate — or, before that, exactly what's still missing. Ports Phase
// 1's btOrderValueHTML() exactly (three states: red "unit missing", amber
// "rates pending", green total).
function OrderValueChip({ data, order, onFix }: { data: AppData; order: Order; onFix?: () => void }) {
  const v = computeOrderValue(data, order);
  if (v.state === 'empty') return null;
  if (v.state === 'ok') {
    return (
      <span title={`All ${v.rows} rows priced`} className="text-xs px-2 py-0.5 rounded-full font-bold bg-green-500/15 text-green-700">
        {formatMoney(v.total)}
      </span>
    );
  }
  if (v.state === 'pending') {
    return (
      <span title="Add a rate to every row to see the order value" className="text-xs px-2 py-0.5 rounded-full font-bold bg-amber-500/15 text-amber-700">
        Rates pending {v.priced}/{v.rows}
      </span>
    );
  }
  return (
    <span title="Rate is per unit — click to set the missing units" role={onFix ? 'button' : undefined}
      onClick={onFix ? e => { e.stopPropagation(); onFix(); } : undefined}
      className={`text-xs px-2 py-0.5 rounded-full font-bold bg-red-500/15 text-red-700 ${onFix ? 'underline cursor-pointer' : ''}`}>
      Unit missing on {v.noUnit} row{v.noUnit !== 1 ? 's' : ''}
    </span>
  );
}

const priorityColors: Record<string, string> = {
  normal: 'text-[#1a1916]/55', urgent: 'text-orange-700', critical: 'text-red-700',
};

function InlineField({ field, value, type = 'text', options, canEdit, editingField, fieldValue, onStartEdit, onChangeValue, onCommit }: {
  field: string; value: string; type?: string; options?: { value: string; label: string }[];
  canEdit: boolean; editingField: string | null; fieldValue: string;
  onStartEdit: (field: string, value: string) => void;
  onChangeValue: (value: string) => void;
  onCommit: (field: string, value: string) => void;
}) {
  if (!canEdit) return <span className="text-[#1a1916]">{value || '—'}</span>;
  if (editingField === field) {
    if (options) {
      return (
        <select autoFocus value={fieldValue}
          onChange={e => onChangeValue(e.target.value)}
          onBlur={() => onCommit(field, fieldValue)}
          className="bg-black/[0.06] border border-[#534AB7] rounded px-2 py-1 text-[#1a1916] text-sm focus:outline-none">
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    }
    return (
      <input autoFocus type={type} value={fieldValue}
        onChange={e => onChangeValue(e.target.value)}
        onBlur={() => onCommit(field, fieldValue)}
        onKeyDown={e => e.key === 'Enter' && onCommit(field, fieldValue)}
        className={`bg-black/[0.06] border border-[#534AB7] rounded px-2 py-1 text-[#1a1916] text-sm focus:outline-none ${type === 'date' ? '[color-scheme:dark]' : ''}`} />
    );
  }
  return (
    <span className="text-[#1a1916] cursor-pointer hover:text-[#534AB7] transition-colors"
      onClick={() => onStartEdit(field, value)}>
      {value || <span className="text-[#1a1916]/40 italic">click to edit</span>}
    </span>
  );
}

export default function OrderCard({
  order, data, canEdit, dnames, dcodes, vendorOrders, archivedView, autoExpand, onUpdate, onEdit, onDelete, onArchive, onRestore, onDuplicate, onTick, onFixUnits,
}: Props) {
  const [expanded, setExpanded] = useState(!!autoExpand);
  const [activeTab, setActiveTab] = useState<Tab>('designs');

  const status = archivedView ? 'archived' : orderStatus(order); // 'done' | 'pending' | 'archived'
  const pct    = orderPct(order);
  const qty    = orderTotalQty(order);
  const stageCts = coOrderStageCounts(order);
  const stageTotal = Object.values(stageCts).reduce((a, b) => a + b, 0);

  // ── Inline field edits (details tab) ────────────────────────────────────────
  const [editingField, setEditingField] = useState<string | null>(null);
  const [fieldValue, setFieldValue] = useState('');

  function commitField(field: string, value: string) {
    onUpdate({ ...order, [field]: value });
    setEditingField(null);
  }

  // ── Design changes ──────────────────────────────────────────────────────────
  function handleDesignChange(di: number, design: EmbeddedDesign) {
    const designs = order.designs.map((d, i) => i === di ? design : d);
    onUpdate({ ...order, designs });
  }

  function handleAddDesign() {
    const szKeys = [...DEFAULT_SIZES];
    const newDesign: EmbeddedDesign = {
      id: uid(),
      name: '',
      sizes: Object.fromEntries(szKeys.map(s => [s, 0])),
      sizesLocked: false,
      images: [],
      varieties: [],
      unit: 'pcs',
      stages: makeStageFresh(),
    };
    onUpdate({ ...order, designs: [...order.designs, newDesign] });
  }

  function handleRemoveDesign(di: number) {
    if (order.designs.length <= 1) return;
    onUpdate({ ...order, designs: order.designs.filter((_, i) => i !== di) });
  }

  function handleMarkDesignComplete(di: number) {
    const design = order.designs[di];
    if (!design) return;
    const stages = design.stages ?? [];
    const allStagesDone = stages.length > 0 && stages.every(st => st.status === 'done');
    const alreadyDone = !!design.done || allStagesDone;
    const label = design.code || design.name || 'this design';

    const confirmMsg = alreadyDone
      ? `Undo dispatch for "${label}"?\n\nThis reverses the ✓ Dispatch click — its ${stages.length} production stage${stages.length !== 1 ? 's' : ''} go back to not done, and it'll need to be marked complete again once it's actually ready.`
      : `Mark all ${stages.length} production stage${stages.length !== 1 ? 's' : ''} of "${label}" as Done?\n\nUse this when the design is dispatched.`;
    if (!confirm(confirmMsg)) return;

    const designs = order.designs.map((d, i) => i === di ? toggleDesignComplete(d) : d);
    onUpdate({ ...order, designs });
  }

  const TABS: { id: Tab; label: string }[] = [
    { id: 'details', label: 'Order Details' },
    { id: 'designs', label: `Designs (${order.designs.length})` },
    { id: 'vendor',  label: 'Vendor Summary' },
  ];

  function startFieldEdit(field: string, value: string) {
    setEditingField(field);
    setFieldValue(value);
  }

  const statusBadge = status === 'archived'
    ? { label: '📦 Archived', color: 'text-[#1a1916]/60', bg: 'bg-black/[0.06]' }
    : status === 'done'
      ? { label: '✅ Done', color: 'text-indigo-700', bg: 'bg-indigo-500/15' }
      : { label: 'Pending', color: 'text-red-700', bg: 'bg-red-500/15' };

  return (
    <div id={`oc-${order.id}`} className={`order-card al-${status} !mb-0`}>
      {/* ── Card header ── */}
      <div
        role="button" tabIndex={0} aria-expanded={expanded}
        onClick={() => setExpanded(e => !e)}
        onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setExpanded(x => !x); } }}
        className="order-header w-full text-left cursor-pointer"
      >
        <div className={`oh-icon ${status === 'pending' ? 'oh-icon-late' : 'oh-icon-done'}`}>●</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="oh-title">{order.orderId} · {order.client}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusBadge.color} ${statusBadge.bg}`}>{statusBadge.label}</span>
            {order.priority !== 'normal' && (
              <span className={`text-xs font-medium ${priorityColors[order.priority]}`}>
                ⚡ {PRIORITY_LABELS[order.priority]}
              </span>
            )}
            {isOrderOverdue(order) && (
              <span className="text-xs px-2 py-0.5 rounded-full font-medium text-red-700 bg-red-500/20"
                title={`Promised ${order.promisedDate} — not all items dispatched`}>
                ⚠ Overdue
              </span>
            )}
            {(order.tags ?? []).map(t => (
              <span key={t} className="text-[11px] px-2 py-0.5 rounded-full bg-[#534AB7]/30 text-[#3C3489]">{t}</span>
            ))}
            <OrderValueChip data={data} order={order} onFix={canEdit ? () => onFixUnits(order) : undefined} />
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[#1a1916]/55 mt-0.5">
            <span>📅 {order.startDate}</span>
            {order.promisedDate && (
              <span className={isOrderOverdue(order) ? 'text-red-700' : ''}>
                🎯 promised {order.promisedDate}
              </span>
            )}
            {order.phone && <span>📞 {order.phone}</span>}
            <span>{BANGLE_TYPE_LABELS[order.bangleType]}</span>
            <span>{order.designs.length} design{order.designs.length !== 1 ? 's' : ''}</span>
            {qty > 0 && <span>{qty} pcs</span>}
            {archivedView && order.archivedAt && <span>Archived {new Date(order.archivedAt).toISOString().slice(0, 10)}</span>}
          </div>
        </div>
        <div className="flex-shrink-0 flex flex-col items-end gap-2">
          <div className="flex gap-1">
            {/* Export / print only read data, so everyone gets them */}
            <span role="button" tabIndex={0} title="Export this order (CSV)"
              onClick={e => { e.stopPropagation(); exportOrdersCSV(data, [order], `order_${order.orderId}`); }}
              onKeyDown={e => { if (e.key === 'Enter') { e.stopPropagation(); exportOrdersCSV(data, [order], `order_${order.orderId}`); } }}
              className="p-1.5 text-[#1a1916]/40 hover:text-[#1a1916] hover:bg-black/[0.06] rounded-lg text-sm cursor-pointer">📥</span>
            <span role="button" tabIndex={0} title="Print this order"
              onClick={e => { e.stopPropagation(); printOrders(data, `Order: ${order.orderId}`, [order], { rate: false, notes: true, photos: 'inline' }); }}
              onKeyDown={e => { if (e.key === 'Enter') { e.stopPropagation(); printOrders(data, `Order: ${order.orderId}`, [order], { rate: false, notes: true, photos: 'inline' }); } }}
              className="p-1.5 text-[#1a1916]/40 hover:text-[#1a1916] hover:bg-black/[0.06] rounded-lg text-sm cursor-pointer">🖨️</span>
            {canEdit && !archivedView && (
              <>
                <button onClick={e => { e.stopPropagation(); onEdit(order); }}
                  className="p-1.5 text-[#1a1916]/40 hover:text-[#1a1916] hover:bg-black/[0.06] rounded-lg transition-colors text-sm" title="Edit">✏️</button>
                <button onClick={e => { e.stopPropagation(); onDuplicate(order); }}
                  className="p-1.5 text-[#1a1916]/40 hover:text-[#1a1916] hover:bg-black/[0.06] rounded-lg transition-colors text-sm" title="Duplicate">⎘</button>
                <button onClick={e => { e.stopPropagation(); onArchive(order); }}
                  className="p-1.5 text-[#1a1916]/40 hover:text-[#1a1916] hover:bg-black/[0.06] rounded-lg transition-colors text-sm" title="Archive">📦</button>
              </>
            )}
            {canEdit && archivedView && (
              <button onClick={e => { e.stopPropagation(); onRestore(order); }}
                className="px-2 py-1 text-xs text-[#534AB7] hover:text-[#1a1916] bg-white hover:bg-black/[0.06] rounded-lg transition-colors" title="Restore">↩ Restore</button>
            )}
            {canEdit && (
              <button onClick={e => { e.stopPropagation(); onDelete(order); }}
                className="p-1.5 text-[#1a1916]/40 hover:text-red-700 hover:bg-red-500/10 rounded-lg transition-colors text-sm" title="Delete">🗑️</button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[#888]">{pct}%</span>
            <span className={`text-[#1a1916]/40 text-xs transition-transform ${expanded ? 'rotate-180' : ''}`}>▾</span>
          </div>
        </div>
      </div>

      <div className="pbar-wrap"><div className="pbar-fill" style={{ width: `${pct}%` }} /></div>

      {/* ── Stage bar + pills (mirrors Phase 1's _coStageBarHTML/_coStagePillsHTML) ── */}
      {stageTotal > 0 && (
        <div className="px-4 pb-2 flex flex-wrap items-center gap-1.5">
          <div className="flex gap-px h-1.5 rounded-full overflow-hidden w-full max-w-[220px]">
            {CO_STAGE_DEFS.filter(s => stageCts[s.k] > 0).map(s => (
              <div key={s.k} style={{ flex: stageCts[s.k], background: s.bg }} title={`${s.lbl}: ${stageCts[s.k]}`} />
            ))}
          </div>
          {CO_STAGE_DEFS.filter(s => stageCts[s.k] > 0).map(s => (
            <span key={s.k} className="text-[10px] px-1.5 py-0.5 rounded font-semibold whitespace-nowrap"
              style={{ background: s.bg, color: s.tx }}>{s.lbl}: {stageCts[s.k]}</span>
          ))}
        </div>
      )}

      {/* ── Expanded content ── */}
      {expanded && (
        <div className="border-t border-black/10">
          {/* Tabs */}
          <div className="tabs !mb-0 px-2 pt-1">
            {TABS.map(tab => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                className={`tab ${activeTab === tab.id ? 'active' : ''}`}>
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-4">
            {/* ── Details tab ── */}
            {activeTab === 'details' && (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                  <div>
                    <p className="text-xs text-[#1a1916]/55 mb-0.5">Client</p>
                    <InlineField field="client" value={order.client}
                      canEdit={canEdit} editingField={editingField} fieldValue={fieldValue}
                      onStartEdit={startFieldEdit} onChangeValue={setFieldValue} onCommit={commitField} />
                  </div>
                  <div>
                    <p className="text-xs text-[#1a1916]/55 mb-0.5">Start date</p>
                    <InlineField field="startDate" value={order.startDate} type="date"
                      canEdit={canEdit} editingField={editingField} fieldValue={fieldValue}
                      onStartEdit={startFieldEdit} onChangeValue={setFieldValue} onCommit={commitField} />
                  </div>
                  <div>
                    <p className="text-xs text-[#1a1916]/55 mb-0.5">Priority</p>
                    <InlineField field="priority" value={order.priority}
                      canEdit={canEdit} editingField={editingField} fieldValue={fieldValue}
                      onStartEdit={startFieldEdit} onChangeValue={setFieldValue} onCommit={commitField}
                      options={[
                        { value: 'normal', label: 'Normal' },
                        { value: 'urgent', label: 'Urgent' },
                        { value: 'critical', label: 'Critical' },
                      ]} />
                  </div>
                  <div>
                    <p className="text-xs text-[#1a1916]/55 mb-0.5">Bangle type</p>
                    <InlineField field="bangleType" value={order.bangleType}
                      canEdit={canEdit} editingField={editingField} fieldValue={fieldValue}
                      onStartEdit={startFieldEdit} onChangeValue={setFieldValue} onCommit={commitField}
                      options={[
                        { value: 'dye_gold', label: 'Dye Gold' },
                        { value: 'cnc', label: 'CNC' },
                        { value: 'both', label: 'Both' },
                      ]} />
                  </div>
                </div>
                <div>
                  <p className="text-xs text-[#1a1916]/55 mb-0.5">Notes</p>
                  {canEdit && editingField === 'notes' ? (
                    <textarea value={fieldValue} onChange={e => setFieldValue(e.target.value)}
                      onBlur={() => commitField('notes', fieldValue)}
                      rows={2} autoFocus
                      className="w-full bg-black/[0.06] border border-[#534AB7] rounded-lg px-3 py-2 text-[#1a1916] text-sm resize-none focus:outline-none" />
                  ) : (
                    <span className={`text-[#1a1916] ${canEdit ? 'cursor-pointer hover:text-[#534AB7]' : ''}`}
                      onClick={() => canEdit && (setEditingField('notes'), setFieldValue(order.notes ?? ''))}>
                      {order.notes || <span className="text-[#1a1916]/40 italic">{canEdit ? 'click to add notes' : '—'}</span>}
                    </span>
                  )}
                </div>
                <div className="pt-1 border-t border-black/10">
                  <p className="text-xs text-[#1a1916]/40">Order ID: <span className="font-mono text-[#1a1916]/60">{order.orderId}</span></p>
                  <p className="text-xs text-[#1a1916]/40">Created: {order.createdAt?.slice(0, 10)}</p>
                </div>
              </div>
            )}
            {activeTab === 'details' && order.attachedFile && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                📎 Attached file: <b className="break-all">{order.attachedFile.name}</b>
                {order.attachedFile.data?.startsWith('data:') ? (
                  <a href={order.attachedFile.data} download={order.attachedFile.name || 'attachment'}
                    className="px-2.5 py-1 rounded-lg border border-black/15 bg-white hover:bg-black/[0.05] text-xs">⬇ Download</a>
                ) : (
                  <span className="text-xs text-amber-700">The file's contents are only on the device that attached it. Attach it again to share it.</span>
                )}
              </div>
            )}
            {activeTab === 'details' && <FollowUpTrail data={data} kind="co" id={order.id} />}

            {/* ── Designs & Varieties tab ── */}
            {activeTab === 'designs' && (
              <DesignsTab
                order={order}
                data={data}
                canEdit={canEdit}
                dnames={dnames}
                dcodes={dcodes}
                units={data.vocabulary?.units ?? ['pcs', 'pairs', 'jotta']}
                vendorOrders={vendorOrders}
                onDesignChange={handleDesignChange}
                onAddDesign={handleAddDesign}
                onRemoveDesign={handleRemoveDesign}
              onDesigns={designs => onUpdate({ ...order, designs })}
                onTick={(designId, varietyId, stage) => onTick(order, designId, varietyId, stage)}
                />
            )}

            {/* ── Vendor Summary tab ── */}
            {activeTab === 'vendor' && <VendorSummaryTab order={order} vendorOrders={vendorOrders} />}
          </div>

          {canEdit && !archivedView && activeTab === 'designs' && (
            <div className="px-4 pb-4 flex flex-wrap gap-2">
              {order.designs.map((d, di) => {
                const allStagesDone = d.stages.length > 0 && d.stages.every(st => st.status === 'done');
                const isDone = !!d.done || allStagesDone;
                return (
                  <button key={d.id} onClick={() => handleMarkDesignComplete(di)}
                    title={isDone ? 'Dispatched ✓ — click to undo' : 'Dispatch — auto-ticks all stages'}
                    className={`text-xs px-2.5 py-1 rounded-lg transition-colors ${
                      isDone
                        ? 'bg-green-500/15 text-green-700 hover:bg-green-500/25'
                        : 'bg-white text-[#1a1916]/60 hover:bg-black/[0.06] hover:text-[#1a1916]'
                    }`}>
                    ✓ {isDone ? 'Dispatched' : 'Mark'} "{d.code || d.name || `Design ${di + 1}`}"{isDone ? '' : ' dispatched'}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
