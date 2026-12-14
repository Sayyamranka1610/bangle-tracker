import { importIntoVendorOrder } from '../lib/vendorImport';
import { addMasterEntry } from '../lib/mastersUtils';
import { useState, useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useApp } from '../store/AppContext';
import type { VendorOrder, AppData, Order } from '../types';
import { isVoDone, computeVendorStats } from '../lib/vendorUtils';
import { reconcileReceivedStatus } from '../lib/receiveUtils';
import { buildAuditLog } from '../lib/auditUtils';
import { exportVendorCSV } from '../lib/exportUtils';
import VendorPrintModal from '../components/vendors/VendorPrintModal';
import VendorOrderRow from '../components/vendors/VendorOrderRow';
import VendorTypeTabs, { type TypeTab } from '../components/vendors/VendorTypeTabs';
import SplitView from '../components/split/SplitView';
import Portal from '../components/Portal';
import VendorModal from '../components/vendors/VendorModal';
import { newestFirst } from '../lib/orderSort';
import { markNewVendorOrder, type SentVia } from '../lib/vendorSend';

type StatusChip = '' | 'pending' | 'done';

export default function Vendors() {
  const { state, showToast, saveAppData } = useApp();
  const { data, session, hasLock } = state;

  const vendorOrders: VendorOrder[] = useMemo(() => data.vendorOrders ?? [], [data.vendorOrders]);
  const canEdit = !!session && hasLock;

  // Same controls as Phase 1: Pipe/Karigar/Plating tabs, All/Pending/Completed
  // chips, and an Active ⇄ Archived switch (archived orders never mix into the
  // live list or its counts).
  const [searchParams] = useSearchParams();
  const handoff = useLocation().state as { search?: string } | null;
  const [statusChip, setStatusChip]   = useState<StatusChip>('');
  const [typeTab, setTypeTab]         = useState<TypeTab>('');
  // Opens on the Archived side when the order pointed at (from another screen) is archived.
  const [archMode, setArchMode]       = useState(() => (data.vendorOrders ?? []).some(o => o.archived && o.orderId === (handoff?.search ?? searchParams.get('q'))));
  // Jump-to-order-here from the Follow-ups list (?q=<vendor order ID>) —
  // reuses the existing search box rather than building separate scroll-to
  // infrastructure, since a vendor-order ID search already narrows to
  // exactly one card.
  const [search, setSearch] = useState(() => handoff?.search ?? searchParams.get('q') ?? '');
  const [modalOrder, setModalOrder]   = useState<VendorOrder | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<VendorOrder | null>(null);
  const [printVendor, setPrintVendor] = useState<{ name: string; orders: VendorOrder[] } | null>(null);
  const [saving, setSaving]           = useState(false);
  const [picked, setPicked]           = useState('');
  // Arriving from a follow-up (search filled in) opens the order it points at.
  const [openIds, setOpenIds]         = useState<Set<string>>(() => new Set(
    (data.vendorOrders ?? []).filter(o => o.orderId === (handoff?.search ?? searchParams.get('q'))).map(o => o.id)));

  const stats = useMemo(() => computeVendorStats(vendorOrders), [vendorOrders]);

  // Known vendors from vocabulary + existing orders
  const knownVendors = useMemo(() => {
    const fromVocab = data.vocabulary?.vendors ?? [];
    const fromOrders = vendorOrders.map(o => o.vendor).filter(Boolean);
    return [...new Set([...fromVocab, ...fromOrders])].sort();
  }, [data.vocabulary, vendorOrders]);

  const typeCounts = useMemo(() => {
    const c: Record<string, number> = { '': 0, pipe: 0, karigar: 0, plating: 0 };
    vendorOrders.filter(o => !o.archived).forEach(o => { c['']++; c[o.type ?? 'karigar']++; });
    return c;
  }, [vendorOrders]);
  const completedUnarchived = useMemo(
    () => vendorOrders.filter(o => !o.archived && isVoDone(o)).length, [vendorOrders]);

  // Sidebar: vendors of the chosen type, archived orders left out.
  const sidebar = useMemo(() => {
    const map = new Map<string, { done: number; pending: number }>();
    vendorOrders.filter(o => !o.archived && (!typeTab || (o.type ?? 'karigar') === typeTab)).forEach(o => {
      const key = o.vendor || '(No vendor)';
      const c = map.get(key) ?? { done: 0, pending: 0 };
      if (isVoDone(o)) c.done++; else c.pending++;
      map.set(key, c);
    });
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, c]) => ({ key, label: key, ...c }));
  }, [vendorOrders, typeTab]);

  const vendor = sidebar.some(v => v.key === picked) ? picked : sidebar[0]?.key ?? '';
  const q = search.trim().toLowerCase();
  const everywhere = archMode || !!q;

  const shown = useMemo(() => {
    let list = vendorOrders.filter(o => archMode ? !!o.archived : !o.archived);
    if (!archMode && !q) list = list.filter(o => (o.vendor || '(No vendor)') === vendor && (!typeTab || (o.type ?? 'karigar') === typeTab));
    if (!archMode && statusChip) list = list.filter(o => isVoDone(o) === (statusChip === 'done'));
    if (q) {
      list = list.filter(o =>
        o.vendor.toLowerCase().includes(q) ||
        o.orderId.toLowerCase().includes(q) ||
        o.notes?.toLowerCase().includes(q) ||
        (o.designs ?? []).some(d => (d.code ?? '').toLowerCase().includes(q) || (d.name ?? '').toLowerCase().includes(q)),
      );
    }
    return [...list].sort(newestFirst);
  }, [vendorOrders, archMode, typeTab, statusChip, q, vendor]);

  // ── Persist helpers ───────────────────────────────────────────────────────────

  // Create/delete push immediately (Phase 1's fbPushNow — structural changes
  // can't wait behind the normal 2s debounce). Field edits use the default
  // debounce.
  async function persist(next: VendorOrder[], auditAction?: string, auditDetail?: string, immediate = true) {
    const patch: Partial<AppData> = { vendorOrders: next };
    if (auditAction && session?.username) {
      patch.auditLog = buildAuditLog(auditAction, auditDetail ?? '', session.username, data.auditLog ?? []);
    }
    setSaving(true);
    try {
      await saveAppData(patch, { immediate });
    } catch {
      showToast('Failed to save — check your connection', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSave(saved: VendorOrder, newNames?: { vendors: string[]; dnames: string[] }, importKeys?: Set<string>) {
    const exists = vendorOrders.some(o => o.id === saved.id);
    const next = exists
      ? vendorOrders.map(o => o.id === saved.id ? saved : o)
      : [markNewVendorOrder(saved), ...vendorOrders];
    setModalOrder(undefined);
    showToast(exists ? 'Vendor order updated' : 'Vendor order created', 'success');
    if (newNames && (newNames.vendors.length || newNames.dnames.length)) {
      let merged: AppData = data;
      newNames.vendors.forEach(n => { merged = { ...merged, ...addMasterEntry(merged, 'vendors', n) }; });
      newNames.dnames.forEach(n => { merged = { ...merged, ...addMasterEntry(merged, 'dnames', n) }; });
      await saveAppData({ vocabulary: merged.vocabulary, vocabularyManual: merged.vocabularyManual });
    }
    // Rows ticked from customer orders are copied in and linked (the current app's import).
    const imported = importKeys && !exists ? importIntoVendorOrder({ ...data, vendorOrders: next }, saved.id, importKeys) : null;
    if (imported) await saveAppData({ orders: imported.orders });
    await persist(imported?.vendorOrders ?? next, exists ? 'Edit vendor order' : 'Create vendor order',
      `${saved.orderId} — ${saved.vendor}${imported ? ` (${imported.codes.length} rows from customer orders)` : ''}`);
  }

  // The "Order details" tab edits fields in place.
  async function handleField(order: VendorOrder, patch: Partial<VendorOrder>) {
    const next = vendorOrders.map(o => o.id === order.id ? { ...o, ...patch } : o);
    await persist(next, 'Edit vendor order', `${order.orderId} ${Object.keys(patch).join(', ')} changed`, false);
  }

  function handleMarkSent(order: VendorOrder, via: SentVia) {
    if (!canEdit) return;
    const next = vendorOrders.map(o => o.id === order.id
      ? { ...o, sentAt: Date.now(), sentBy: session?.username ?? '', sentVia: via } : o);
    showToast(`✅ ${order.orderId} vendor ko bheja — note ho gaya`, 'success');
    persist(next, 'Vendor order sent', `${order.orderId} → ${order.vendor} (${via === 'whatsapp' ? 'WhatsApp' : 'manual mark'})`);
  }

  // A reason is required to put a row ON hold (never a blank click) but NOT
  // required to take it back off — clearing the text is how you resolve it.
  // Mirrors Phase 1's _holdPrompt()/toggleVOHold() exactly.
  function handleHoldToggle(order: VendorOrder, designId: string) {
    const d = order.designs?.find(x => x.id === designId);
    if (!d) return;
    const label = d.code || d.name || 'this design';
    let reason: string | null;
    let cleared = false;
    if (d.onHold) {
      reason = prompt(`Hold reason for ${label}:\n\n(clear the text and press OK to take it off hold)`, d.holdReason ?? '');
      if (reason === null) return;
      cleared = !reason.trim();
    } else {
      reason = prompt(`Why is "${label}" on hold?\n\n(e.g. waiting on gold rate, client changed mind, material shortage)`);
      if (reason === null || !reason.trim()) return;
    }
    const next = vendorOrders.map(o => o.id !== order.id ? o : {
      ...o,
      designs: o.designs?.map(x => x.id !== designId ? x : (
        cleared ? { ...x, onHold: false, holdReason: undefined } : { ...x, onHold: true, holdReason: (reason ?? '').trim() }
      )),
    });
    persist(next, 'Hold', `"${label}" in ${order.orderId} — ${cleared ? 'removed' : (d.onHold ? 'updated' : 'added')}${!cleared && reason ? `: ${reason.trim()}` : ''}`, false);
  }

  // Edits made in the vendor order's designs table. Typing saves after the usual
  // short pause; structural changes (add/remove, ticks) save at once.
  function handleDesignsEdit(next: VendorOrder, detail: string, immediate: boolean) {
    persist(vendorOrders.map(o => o.id === next.id ? next : o), immediate ? 'Edit vendor order' : undefined, detail, immediate);
  }

  // Who-modal (link/unlink a customer on a pooled vendor-order row) touches
  // BOTH vendorOrders and orders at once — a customer's own row and the
  // vendor batch it's linked to must always agree on importedToVOId, so
  // they're saved together in one patch, never as two separate writes.
  async function handleWhoChange(patch: { vendorOrders: VendorOrder[]; orders?: Order[] }, auditDetail: string) {
    const full: Partial<AppData> = { vendorOrders: patch.vendorOrders };
    if (patch.orders) full.orders = patch.orders;
    if (session?.username) {
      full.auditLog = buildAuditLog('Edit vendor order', auditDetail, session.username, data.auditLog ?? []);
    }
    setSaving(true);
    try {
      await saveAppData(full, { immediate: true });
    } catch {
      showToast('Failed to save — check your connection', 'error');
    } finally {
      setSaving(false);
    }
  }

  // Ports Phase 1's reconcileAllVendorCustomerStatus() (`7fe0b19`) — sweeps
  // every customer order for recvQty already recorded (e.g. from before
  // syncReceivedFlagsForAllocation existed, or receives already recorded
  // before that wiring landed) and catches up any pipeReceived/
  // karigarReceived/platingReceived flag that's still behind it. No
  // confirm() prompts needed (unlike Phase 1's ambiguous-batch case) — see
  // the comment above syncReceivedFlagsForAllocation in receiveUtils.ts.
  async function handleReconcile() {
    if (!canEdit) return;
    const { orders: nextOrders, updatedCount } = reconcileReceivedStatus(data);
    if (!updatedCount) {
      showToast('Already up to date — nothing to reconcile', 'success');
      return;
    }
    const patch: Partial<AppData> = { orders: nextOrders };
    if (session?.username) {
      patch.auditLog = buildAuditLog(
        'Reconcile status',
        `${updatedCount} customer row(s) caught up to match what's already been received`,
        session.username, data.auditLog ?? []);
    }
    setSaving(true);
    try {
      await saveAppData(patch, { immediate: true });
      showToast(`🔄 Reconciled — ${updatedCount} customer row(s) updated`, 'success');
    } catch {
      showToast('Failed to save — check your connection', 'error');
    } finally {
      setSaving(false);
    }
  }

  // Archive = hide from the live list but keep for analytics (Phase 1
  // archiveVendorOrder / restoreVendorOrder / archiveAllCompletedVendorOrders).
  async function handleArchive(order: VendorOrder) {
    if (!isVoDone(order) && !confirm('This order is not completed yet. Do you still want to archive it?')) return;
    const next = vendorOrders.map(o => o.id === order.id ? { ...o, archived: true, archivedAt: Date.now() } : o);
    showToast(`📦 ${order.orderId} archived — still counted in analytics`, 'success');
    await persist(next, 'VendorOrder', `Archived vendor order ${order.orderId} (${order.vendor})`);
  }

  async function handleRestore(order: VendorOrder) {
    const next = vendorOrders.map(o => {
      if (o.id !== order.id) return o;
      const { archived: _a, archivedAt: _t, ...rest } = o;
      void _a; void _t;
      return rest as VendorOrder;
    });
    setArchMode(false);
    showToast(`↩ ${order.orderId} restored to active vendor orders`, 'success');
    await persist(next, 'VendorOrder', `Restored vendor order ${order.orderId} (${order.vendor}) from archive`);
  }

  async function handleArchiveCompleted() {
    const targets = vendorOrders.filter(o => !o.archived && isVoDone(o));
    if (!targets.length) { showToast('No completed vendor orders to archive.', 'info'); return; }
    if (!confirm(`Archive ${targets.length} completed vendor order${targets.length !== 1 ? 's' : ''}?

They'll be hidden from the active view but kept for analytics. You can restore any of them later from the Archived tab.`)) return;
    const now = Date.now();
    const ids = new Set(targets.map(t => t.id));
    const next = vendorOrders.map(o => ids.has(o.id) ? { ...o, archived: true, archivedAt: now } : o);
    showToast(`📦 ${targets.length} vendor order${targets.length !== 1 ? 's' : ''} archived`, 'success');
    await persist(next, 'VendorOrder', `Bulk-archived ${targets.length} completed vendor order(s)`);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    const next = vendorOrders.filter(o => o.id !== deleteTarget.id);
    setDeleteTarget(null);
    showToast(`Deleted vendor order ${deleteTarget.orderId}`, 'info');
    const goneId = deleteTarget.id;
    const linked = (data.orders ?? []).some(o => o.designs.some(d => d.importedToVOId === goneId || d.varieties?.some(v => v.importedToVOId === goneId)));
    if (linked) {
      await saveAppData({ orders: (data.orders ?? []).map(o => ({ ...o, designs: o.designs.map(d => ({
        ...d,
        importedToVOId: d.importedToVOId === goneId ? null : d.importedToVOId,
        varieties: d.varieties?.map(v => v.importedToVOId === goneId ? { ...v, importedToVOId: null } : v),
      })) })) });
    }
    await persist(next, 'Delete vendor order', `${deleteTarget.orderId} (${deleteTarget.vendor}) deleted`);
  }

  function toggleOpen(id: string) {
    setOpenIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  // ── Stat cards ────────────────────────────────────────────────────────────────

  // Same four cards as Phase 1's vendor stats bar. "Total" counts only active
  // (non-archived) orders, so archived history never inflates the live numbers.
  const statCards = [
    { label: 'Total Orders', value: stats.total,    color: '#1a1916', border: 'border-black/10' },
    { label: 'Pending',      value: stats.pending,  color: '#A32D2D', border: 'border-red-500/30' },
    { label: 'Completed',    value: stats.done,     color: '#0F6E56', border: 'border-green-500/30' },
    { label: 'Archived',     value: stats.archived, color: '#6b6478', border: 'border-black/10' },
  ];

  const counts = vendorOrders.filter(o => !o.archived && (o.vendor || '(No vendor)') === vendor && (!typeTab || (o.type ?? 'karigar') === typeTab));
  const countDone = counts.filter(o => isVoDone(o)).length;
  const bandTitle = archMode ? 'Archived vendor orders' : q ? `Results for "${search}"` : vendor;
  const bandMeta = archMode ? `${shown.length} order${shown.length === 1 ? '' : 's'} · hidden from active view, still counted in analytics`
    : q ? `${shown.length} order${shown.length === 1 ? '' : 's'} across all vendors`
    : `${counts.length} order${counts.length === 1 ? '' : 's'} · ${counts.length - countDone} pending · ${countDone} completed`;
  const bandButton = { background: 'rgba(255,255,255,.15)', color: '#fff', borderColor: 'rgba(255,255,255,.3)' };
  const chip = (key: StatusChip, label: string) => (
    <button className={`orders-chip${statusChip === key ? ' active' : ''}`} onClick={() => setStatusChip(key)}>{label}</button>
  );

  return (
    <div className="p1 p-6">
      <div className="stats" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
        {statCards.map((card, i) => (
          <div key={card.label} className={`stat-card ${['stat-total', 'stat-late', 'stat-ontrack', 'stat-archived'][i]}`}>
            <div className="stat-val">{card.value}</div>
            <div className="stat-lbl">{card.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--indigo)' }}>🏭 Vendor Orders</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {saving && <span style={{ fontSize: 11, color: '#BA7517' }}>Saving…</span>}
          {!hasLock && !!session && <span style={{ fontSize: 11, color: '#BA7517' }}>Edit lock not held — read only</span>}
          {canEdit && (
            <button className="icon-btn" onClick={handleReconcile} style={{ background: '#EEEDFE', color: '#534AB7', borderColor: '#C6C1F0', fontWeight: 700 }}
              title="Checks every customer order ↔ vendor order link for received-status mismatches and catches them up">🔄 Reconcile Status</button>
          )}
          {canEdit && <button className="primary" onClick={() => setModalOrder(null)}>+ New Vendor Order</button>}
        </div>
      </div>

      <VendorTypeTabs value={typeTab} counts={typeCounts} onChange={setTypeTab} />

      {vendorOrders.length === 0 ? (
        <div className="empty-state">
          <div style={{ fontSize: 32, marginBottom: 8 }}>🏭</div>
          <div style={{ fontSize: 14, fontWeight: 600, color: '#888' }}>No vendor orders yet</div>
        </div>
      ) : (
        <SplitView
          sidebarTitle="Vendors" icon={archMode ? '📦' : q ? '🔍' : '🏭'}
          items={sidebar} activeKey={everywhere ? null : vendor}
          onSelect={key => { setPicked(key); setSearch(''); setArchMode(false); }}
          title={bandTitle} meta={bandMeta}
          actions={!everywhere && (
            <>
              <button className="sm no-print" style={bandButton} onClick={() => exportVendorCSV(shown, `vendor_${vendor}`)}>📥 Export</button>
              <button className="sm no-print" style={bandButton} onClick={() => setPrintVendor({ name: vendor, orders: shown })}>🖨️ Print</button>
            </>
          )}
          topBar={
            <>
              <input className="orders-search" placeholder="Search vendor, order ID, design code…" value={search} onChange={e => setSearch(e.target.value)} />
              {chip('', 'All')}
              {chip('pending', '🔴 Pending')}
              {chip('done', '✅ Completed')}
              <div className="view-toggle" style={{ marginLeft: 'auto' }}>
                <button className={archMode ? '' : 'active'} onClick={() => { setArchMode(false); setStatusChip(''); }}>Active</button>
                <button className={archMode ? 'active arch-on' : ''} onClick={() => { setArchMode(true); setStatusChip(''); }}>📦 Archived ({stats.archived})</button>
              </div>
              {!archMode && canEdit && (
                <button className="archive-bulk-btn" disabled={!completedUnarchived} onClick={handleArchiveCompleted}>📦 Archive completed ({completedUnarchived})</button>
              )}
            </>
          }
        >
          {shown.length === 0 ? (
            <div className="empty-state" style={{ margin: 0 }}>
              {archMode ? 'No archived vendor orders.' : q ? `No vendor orders found for "${search}"` : 'No orders for this vendor'}
            </div>
          ) : shown.map(order => (
            <VendorOrderRow key={order.id} order={order} data={data} canEdit={canEdit}
              open={openIds.has(order.id)} onToggle={() => toggleOpen(order.id)}
              onField={handleField} onDelete={setDeleteTarget} onArchive={handleArchive} onRestore={handleRestore}
              onWhoChange={handleWhoChange} onHoldToggle={handleHoldToggle} onDesignsEdit={handleDesignsEdit} onMarkSent={handleMarkSent} />
          ))}
        </SplitView>
      )}

      <Portal>
      {printVendor && <VendorPrintModal orders={printVendor.orders} title={`Vendor: ${printVendor.name}`} onClose={() => setPrintVendor(null)} />}

      {/* Create / Edit modal */}
      {modalOrder !== undefined && (
        <VendorModal
          order={modalOrder}
          allOrders={vendorOrders}
          vendors={knownVendors}
          data={data}
          dnames={data.vocabulary?.dnames ?? []}
          dcodes={data.vocabulary?.dcodes ?? []}
          units={data.vocabulary?.units ?? ['pcs', 'pairs', 'jotta']}
          onSave={handleSave}
          onClose={() => setModalOrder(undefined)}
        />
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <div
          className="fixed inset-0 bg-black/60 z-40 flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setDeleteTarget(null); }}
        >
          <div className="bg-white border border-black/10 rounded-2xl p-6 max-w-sm w-full shadow-2xl">
            <h3 className="text-[#1a1916] font-semibold mb-1">Delete vendor order?</h3>
            <p className="text-sm text-[#1a1916]/60 mb-5">
              This will permanently delete <span className="text-[#1a1916]">{deleteTarget.orderId}</span> from{' '}
              <span className="text-[#1a1916]">{deleteTarget.vendor}</span>.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2 rounded-lg border border-black/10 text-[#1a1916]/70 hover:text-[#1a1916] text-sm transition-colors"
              >Cancel</button>
              <button
                onClick={handleDelete}
                className="flex-1 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium text-sm transition-colors"
              >Delete</button>
            </div>
          </div>
        </div>
      )}
      </Portal>
    </div>
  );
}
