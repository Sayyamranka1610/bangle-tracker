import { useMemo, useState, type CSSProperties } from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../store/AppContext';
import type { AppData, VendorOrder, VendorOrderType, VendorStatus } from '../types';
import {
  buildPoolGroups, groupByFamily, makeQty, buildVendorDesigns, markPooled, sumSizes,
  type PoolMode, type PoolGroup, type MakeOverride,
} from '../lib/poolUtils';
import { setDesignFamily } from '../lib/familyUtils';
import { genVendorOrderId } from '../lib/vendorUtils';
import { buildAuditLog } from '../lib/auditUtils';
import { todayISO } from '../lib/orderUtils';
import { formatQtyByUnit } from '../lib/qtyText';
import { karigarHistory, suggestionFor } from '../lib/karigarHistoryUtils';
import { markNewVendorOrder } from '../lib/vendorSend';
import PoolCard from '../components/pooling/PoolCard';

// Pooling Board, laid out and worked as in the current app (renderPoolingView).

const MODES: { id: PoolMode; label: string }[] = [
  { id: 'pipe', label: '🔩 Pipe' },
  { id: 'karigar', label: '🛠️ Karigar' },
  { id: 'plating', label: '🪙 Plating' },
];

const qtyText = (groups: PoolGroup[]) => formatQtyByUnit(groups.reduce<Record<string, number>>((by, g) => {
  const u = (g.unit || 'pcs').toLowerCase();
  by[u] = (by[u] || 0) + g.orderedTotal;
  return by;
}, {}));

const small: CSSProperties = { fontSize: 11, color: '#8A87A8', display: 'block' };
const field: CSSProperties = { width: '100%', padding: '7px 9px', border: '1.5px solid #E0DFFF', borderRadius: 8, fontSize: 13, background: '#fff' };

export default function Pooling() {
  const { state, showToast, saveAppData } = useApp();
  const { data, session, hasLock } = state;
  const canEdit = !!session && hasLock;

  const [mode, setMode] = useState<PoolMode>('karigar');
  const [multiOnly, setMultiOnly] = useState(false);
  // Set when arriving from Karigar Tracker's "Pooling mein banao".
  const handoff = useLocation().state as { search?: string; vendor?: string } | null;
  const [search, setSearch] = useState(handoff?.search ?? '');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // None of these are saved: they describe the batch being put together.
  const [make, setMake] = useState<Record<string, MakeOverride>>({});
  const [units, setUnits] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [extraSizes, setExtraSizes] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [vendor, setVendor] = useState(handoff?.vendor ?? '');
  const [start, setStart] = useState(todayISO());
  const [delivery, setDelivery] = useState('');
  const [notes, setNotes] = useState('');

  const all = useMemo(() => buildPoolGroups(data, mode, units, excluded), [data, mode, units, excluded]);
  const khist = useMemo(() => karigarHistory(data), [data]);
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter(g => (!multiOnly || g.clients.length >= 2)
      && (!q || `${g.code} ${g.family} ${g.names.join(' ')} ${g.clients.join(' ')}`.toLowerCase().includes(q)));
  }, [all, multiOnly, search]);

  // Looked up in every batch, not just the searched ones, so a tick never silently drops out.
  const chosen = all.filter(g => selected.has(g.key));
  const chosenMake = chosen.reduce((a, g) => a + sumSizes(makeQty(g, make[g.key])), 0);

  const toggleIn = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  };

  function setMakeSize(key: string, size: string, raw: string) {
    setMake(prev => {
      const next = { ...prev[key] };
      const n = Number(raw);
      if (!raw.trim() || !Number.isFinite(n) || n < 0) delete next[size]; else next[size] = n;
      return { ...prev, [key]: next };
    });
  }
  function removeSize(key: string, size: string) {
    setExtraSizes(p => ({ ...p, [key]: (p[key] ?? []).filter(s => s !== size) }));
    setMakeSize(key, size, '');
  }
  async function editFamily(g: PoolGroup) {
    const next = prompt(`Family for code ${g.code}\n\nLeave blank to go back to the automatic rule.`, g.family);
    if (next !== null) await saveAppData(setDesignFamily(data, g.code, next), { immediate: true });
  }

  async function create() {
    if (!canEdit) return;
    if (!chosen.length) { showToast('Tick at least one batch first', 'info'); return; }
    if (!vendor.trim()) { showToast('Please enter a vendor name', 'error'); return; }
    const blocked = chosen.find(g => g.blocked);
    if (blocked) { showToast(`"${blocked.code}" needs a unit picked before it can be sent — see the batch card`, 'error'); return; }

    const { designs, touched } = buildVendorDesigns(data, chosen, make);
    const vo: VendorOrder = {
      id: 'vo_' + Date.now(),
      orderId: genVendorOrderId(data.vendorOrders ?? []),
      vendor: vendor.trim(),
      type: mode as VendorOrderType,
      startDate: start,
      deliveryDate: delivery || undefined,
      priority: 'normal',
      status: 'pending' as VendorStatus,
      notes: notes.trim() || undefined,
      designs,
    };
    const qty = formatQtyByUnit(designs.reduce<Record<string, number>>((by, d) => {
      const u = (d.unit || 'pcs').toLowerCase();
      by[u] = (by[u] || 0) + sumSizes(d.sizes);
      return by;
    }, {}));
    const patch: Partial<AppData> = {
      vendorOrders: [...(data.vendorOrders ?? []), markNewVendorOrder(vo)],
      orders: markPooled(data.orders ?? [], touched, vo.id, mode, vo.vendor),
    };
    if (session?.username) {
      patch.auditLog = buildAuditLog('Pool batch',
        `${vo.orderId} → ${vo.vendor} (${mode}) · ${designs.length} design(s) · ${qty} from ${touched.length} customer row(s)`,
        session.username, data.auditLog ?? []);
    }
    setSaving(true);
    try {
      await saveAppData(patch, { immediate: true });
      showToast(`✅ ${vo.orderId} created for ${vo.vendor} — ${qty}`, 'success');
      setSelected(new Set()); setMake({}); setUnits({}); setExcluded(new Set()); setExtraSizes({});
      setVendor(''); setNotes(''); setDelivery('');
    } catch {
      showToast('Failed to save — check your connection', 'error');
    } finally {
      setSaving(false);
    }
  }

  const tab = (active: boolean): string => `main-tab${active ? ' active' : ''}`;

  return (
    <div className="p-6" style={{ maxWidth: 1250, margin: '0 auto' }}>
      <h2 style={{ fontSize: 17, color: '#3C3489', margin: '0 0 4px', fontWeight: 700 }}>🧲 Pooling Board</h2>
      <p style={{ fontSize: 12, color: '#8A87A8', margin: '0 0 12px', lineHeight: 1.6 }}>
        The same design wanted by several customers, added together into one batch worth sending. Only items not yet given to any vendor appear here, so nothing can be sent twice.
      </p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={{ fontSize: 12, color: '#8A87A8' }}>Sending to:</span>
        <div style={{ display: 'flex', gap: 4 }}>
          {MODES.map(m => (
            <button key={m.id} className={tab(mode === m.id)} style={{ padding: '7px 14px', fontSize: 12 }}
              onClick={() => { setMode(m.id); setSelected(new Set()); }}>{m.label}</button>
          ))}
        </div>
        <span style={{ fontSize: 11, color: '#A5A2C0' }}>{mode === 'plating' ? 'Pooled by code + colour — each finish is its own batch' : 'Pooled by design code — gold and rose merge into one batch'}</span>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search code, family, design or client…" style={{ ...field, flex: 1, minWidth: 220, width: 'auto' }} />
        <button className={tab(multiOnly)} style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => setMultiOnly(v => !v)}>Only where 2+ customers want it</button>
      </div>
      {chosen.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', background: '#F7F6FF', border: '1.5px solid #D0CCF5', borderRadius: 10, padding: '8px 10px', marginBottom: 10 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#534AB7', marginRight: 2 }}>Selected ({chosen.length}):</span>
          {chosen.map(g => (
            <button key={g.key} onClick={() => setSelected(s => toggleIn(s, g.key))} title="Click to remove from selection"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: '#fff', border: '1.5px solid #C6C1F0', borderRadius: 20, padding: '3px 8px 3px 10px', fontSize: 11, color: '#3C3489' }}>{g.code} ✕</button>
          ))}
        </div>
      )}
      <div style={{ fontSize: 12, color: '#8A87A8', marginBottom: 10 }}>{groups.length} batch{groups.length !== 1 ? 'es' : ''} · {qtyText(all)} not yet with any vendor</div>

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 'min(320px, 100%)' }}>
          {!groups.length && (
            <div style={{ border: '1.5px solid #E0DFFF', borderRadius: 12, padding: 26, textAlign: 'center', color: '#8A87A8', fontSize: 13 }}>
              {!all.length ? 'Nothing to pool — every item is already with a vendor.' : (
                <>No design here is wanted by 2 or more customers.<br /><span style={{ fontSize: 11, color: '#A5A2C0' }}>That is normal: most designs are one-offs. Type a bigger MAKE total to get a batch to a workable size.</span></>
              )}
            </div>
          )}
          {groupByFamily(groups).map(({ family, groups: list }) => (
            <div key={family} style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 6 }}>
                <b style={{ fontSize: 13, color: '#534AB7' }}>{family}</b>
                <span style={{ fontSize: 11, color: '#A5A2C0' }}>{list.length} batch{list.length !== 1 ? 'es' : ''} · {qtyText(list)} ordered</span>
              </div>
              {data.familyNotes?.[family] && (
                <div style={{ fontSize: 11, color: '#6B6797', background: '#F7F6FF', border: '1px solid #E0DFFF', borderRadius: 8, padding: '7px 10px', marginBottom: 8 }}><b style={{ color: '#3C3489' }}>Family note:</b> {data.familyNotes[family]}</div>
              )}
              {list.map(g => (
                <PoolCard key={g.key} data={data} group={g} mode={mode} canEdit={canEdit}
                  make={make[g.key] ?? {}} selected={selected.has(g.key)} suggestion={suggestionFor(khist, g.code)} extraSizes={extraSizes[g.key] ?? []}
                  onToggle={() => { if (!g.blocked) setSelected(s => toggleIn(s, g.key)); }}
                  onMake={(size, raw) => setMakeSize(g.key, size, raw)}
                  onUnit={u => setUnits(p => { const next = { ...p }; if (u) next[g.key] = u; else delete next[g.key]; return next; })}
                  onToggleRow={rowKey => setExcluded(s => toggleIn(s, rowKey))}
                  onAddSize={size => setExtraSizes(p => ({ ...p, [g.key]: [...(p[g.key] ?? []), size] }))}
                  onRemoveSize={size => removeSize(g.key, size)}
                  onEditFamily={() => editFamily(g)} />
              ))}
            </div>
          ))}
        </div>

        <div style={{ width: 280, flexShrink: 0, position: 'sticky', top: 10, border: '1.5px solid #E0DFFF', borderRadius: 12, overflow: 'hidden', background: '#fff' }}>
          <div style={{ background: '#534AB7', color: '#fff', padding: '9px 13px', fontSize: 13, fontWeight: 700 }}>Create vendor order</div>
          <div style={{ padding: 12 }}>
            <div style={{ fontSize: 12, color: '#8A87A8', marginBottom: 9 }}>{chosen.length} batch{chosen.length !== 1 ? 'es' : ''} selected · <b style={{ color: '#534AB7' }}>{chosenMake}</b> pcs to make</div>
            <label style={small}>Vendor *</label>
            <input list="bt-pool-vendors" value={vendor} onChange={e => setVendor(e.target.value)} disabled={!canEdit} placeholder="Vendor name" style={{ ...field, marginBottom: 8 }} />
            <datalist id="bt-pool-vendors">{(data.vocabulary?.vendors ?? []).map(v => <option key={v} value={v} />)}</datalist>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}><label style={small}>Start</label><input type="date" value={start} onChange={e => setStart(e.target.value)} disabled={!canEdit} style={{ ...field, padding: 6, fontSize: 12 }} /></div>
              <div style={{ flex: 1, minWidth: 0 }}><label style={small}>Wanted by</label><input type="date" value={delivery} onChange={e => setDelivery(e.target.value)} disabled={!canEdit} style={{ ...field, padding: 6, fontSize: 12 }} /></div>
            </div>
            <label style={small}>Notes</label>
            <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} disabled={!canEdit} placeholder="Anything the vendor should know…" style={{ ...field, fontSize: 12, resize: 'vertical', marginBottom: 10 }} />
            <button onClick={create} disabled={!canEdit || saving}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', background: '#534AB7', color: '#fff', fontSize: 13, fontWeight: 700, opacity: !canEdit || saving ? .4 : 1 }}>
              {saving ? 'Saving…' : 'Create vendor order →'}
            </button>
            <p style={{ fontSize: 11, color: '#A5A2C0', lineHeight: 1.6, margin: '9px 0 0' }}>Every piece stays linked to the customer who ordered it, so when the goods come back the app knows exactly who gets what.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
