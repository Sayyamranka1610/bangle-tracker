import { useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AppData } from '../../types';
import { makeQty, poolRowKey, sumSizes, type MakeOverride, type PoolContributor, type PoolGroup, type PoolMode } from '../../lib/poolUtils';
import { unitPieces } from '../../lib/vendorWhoUtils';
import type { KarigarSuggestion } from '../../lib/karigarHistoryUtils';
import { fmtDate } from '../../lib/dateText';
import { useLightbox } from '../lightboxContext';
import DevicePhotoTile from '../DevicePhotoTile';
import { isDeviceOnly } from '../../lib/photoUtils';

// One pooled batch, drawn as in the current app (btPoolCardHTML).

const SIZE_ORDER = ['2/2', '2/4', '2/6', '2/8', '2/10', '2/12', '2/14', '2/16'];
const sortSizes = (keys: string[]) => [...keys].sort((a, b) => {
  const ia = SIZE_ORDER.indexOf(a), ib = SIZE_ORDER.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b);
});

const pill: CSSProperties = { fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 20, background: '#EDEBFF', color: '#534AB7' };
const th: CSSProperties = { padding: 5, fontSize: 10, color: '#8A87A8', fontWeight: 700, whiteSpace: 'nowrap', textAlign: 'center' };
const td: CSSProperties = { textAlign: 'center', padding: 5 };
const totalCol: CSSProperties = { textAlign: 'center', borderLeft: '1px solid #E0DFFF', padding: '5px 10px' };
const linkButton: CSSProperties = { background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 11, color: '#534AB7' };
const smallButton: CSSProperties = { marginTop: 8, background: '#f0eff8', color: '#534AB7', border: 'none', padding: '6px 14px', borderRadius: 7, fontSize: 11, fontWeight: 700 };

/** Size box: keeps what is typed until you leave it, then commits. */
function MakeInput({ value, placeholder, disabled, label, onCommit }: {
  value: number | undefined; placeholder: number; disabled: boolean; label: string; onCommit: (raw: string) => void;
}) {
  return (
    <input key={value ?? 'blank'} type="number" min="0" className="pool-make-inp" aria-label={label}
      defaultValue={value ?? ''} placeholder={String(placeholder)} disabled={disabled}
      onFocus={e => e.target.select()}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={e => { if (e.target.value !== String(value ?? '')) onCommit(e.target.value); }}
      style={{ width: 52, textAlign: 'center', padding: 3, border: '1.5px solid #AFA9EC', borderRadius: 5, fontSize: 12, fontWeight: 700, color: '#3C3489', background: '#F7F6FF' }} />
  );
}

interface Props {
  data: AppData;
  group: PoolGroup;
  mode: PoolMode;
  make: MakeOverride;
  selected: boolean;
  canEdit: boolean;
  suggestion: KarigarSuggestion | null;
  extraSizes: string[];
  onToggle: () => void;
  onMake: (size: string, raw: string) => void;
  onUnit: (unit: string | null) => void;
  onToggleRow: (rowKey: string) => void;
  onAddSize: (size: string) => void;
  onRemoveSize: (size: string) => void;
  onEditFamily: () => void;
}

export default function PoolCard(p: Props) {
  const { group: g, data, make: override, canEdit } = p;
  const [showWho, setShowWho] = useState(false);
  const [pendingUnit, setPendingUnit] = useState('');
  const lightbox = useLightbox();
  const navigate = useNavigate();

  const make = makeQty(g, override);
  const sizes = sortSizes([...new Set([...Object.keys(g.ordered), ...p.extraSizes, ...Object.keys(override)])]);
  const makeTotal = sumSizes(make);
  const extraOf = (sz: string) => (Number(make[sz]) || 0) - (Number(g.ordered[sz]) || 0);
  const extraTotal = sizes.reduce((a, sz) => a + extraOf(sz), 0);

  const whoLink = (
    <button type="button" onClick={() => setShowWho(v => !v)} style={{ ...linkButton, fontSize: 12, fontWeight: 700 }}>
      {showWho ? '▾' : '▸'} Who ordered this ({g.contributors.length})
    </button>
  );

  const whoRow = (c: PoolContributor, extra: ReactNode) => {
    const dim: CSSProperties = c.excluded ? { opacity: .45, textDecoration: 'line-through' } : {};
    const key = poolRowKey(c.row);
    return (
      <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, padding: '5px 0', borderBottom: '1px solid #F0EFFA', fontSize: 12 }}>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', flex: 1, minWidth: 0 }}>
          <input type="checkbox" checked={!c.excluded} disabled={!canEdit} onChange={() => p.onToggleRow(key)}
            style={{ width: 15, height: 15, accentColor: '#534AB7', flexShrink: 0, marginTop: 1 }} />
          <div style={dim}>
            <b style={{ color: '#3C3489' }}>{c.row.client}</b>
            {c.row.note && <span title={c.row.note}> 📌</span>}
            {c.excluded && <span style={{ color: '#C0392B', fontWeight: 700, fontSize: 10 }}> excluded</span>}
            <div style={{ fontSize: 10, color: '#8A87A8' }}>
              {c.row.orderLabel}{extra}{' · '}{sortSizes(Object.keys(c.row.sizes)).map(s => `${s}×${c.row.sizes[s]}`).join(', ')}
            </div>
          </div>
        </label>
        <b style={{ color: '#534AB7', ...dim }}>{c.qty} <span style={{ fontSize: 10, fontWeight: 600, color: '#8A87A8' }}>{c.row.unit || 'pcs'}</span></b>
      </div>
    );
  };

  // Customers used different units: no size table until one is picked, so a wrong total is never shown.
  if (g.blocked) {
    const masters = <button type="button" onClick={() => navigate('/masters')} style={{ ...linkButton, fontSize: 12, fontWeight: 700 }}>Set it in Masters → Units</button>;
    return (
      <div style={{ border: '1.5px solid #FFD54F', borderRadius: 12, marginBottom: 10, overflow: 'hidden', background: '#fff' }}>
        <div style={{ display: 'flex', gap: 10, padding: 10, alignItems: 'flex-start', borderBottom: '1px solid #FFF3E0', background: '#FFFBF0' }}>
          <span style={{ fontSize: 18 }}>⚠️</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#2A2458' }}>{g.code} <span style={{ fontSize: 11, fontWeight: 700, color: '#8A5A00' }}>— mixed units, action needed</span></div>
            <div style={{ fontSize: 11, color: '#8A87A8', marginTop: 1 }}>{g.names.join(' · ') || g.family}</div>
          </div>
        </div>
        <div style={{ padding: '12px 14px', fontSize: 12, color: '#8A5A00', lineHeight: 1.7 }}>
          {g.blocked.reason === 'choose' ? (
            <>
              Customers ordered this design in different units — <strong>{g.units.join(' and ')}</strong>. Pick which unit to make this whole batch in; every customer's quantity will be converted to it (using the piece-counts in Masters → Units), never just added as if they were the same thing.
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <select value={pendingUnit} onChange={e => setPendingUnit(e.target.value)} style={{ flex: 1, padding: '7px 9px', border: '1.5px solid #FFB74D', borderRadius: 8, fontSize: 13, background: '#fff' }}>
                  <option value="">— choose unit —</option>
                  {g.units.map(u => <option key={u} value={u}>{u} ({unitPieces(data, u) ? `${unitPieces(data, u)} pcs each` : 'piece-count not set'})</option>)}
                </select>
                <button type="button" disabled={!pendingUnit} onClick={() => p.onUnit(pendingUnit)} style={{ background: '#534AB7', color: '#fff', border: 'none', padding: '7px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700 }}>Use this unit</button>
              </div>
            </>
          ) : (
            <>
              {g.blocked.reason === 'undefinedTarget'
                ? <>You picked <strong>{g.blocked.unit}</strong>, but it has no "pieces per unit" set yet. {masters}, then come back — nothing is guessed here.</>
                : <>One customer's row is in <strong>{g.blocked.unit}</strong>, which has no "pieces per unit" set yet. {masters}, or uncheck that customer below.</>}
              <div><button type="button" onClick={() => p.onUnit(null)} style={smallButton}>↩ Pick a different unit</button></div>
            </>
          )}
        </div>
        <div style={{ padding: '7px 10px', background: '#FCFBFF', borderTop: '1px solid #EFEDFF' }}>{whoLink}</div>
        {showWho && <div style={{ padding: '4px 12px 10px', background: '#FBFAFF', borderTop: '1px dashed #E0DFFF' }}>{g.contributors.map(c => whoRow(c, null))}</div>}
      </div>
    );
  }

  const usual = p.mode === 'karigar' ? p.suggestion : null;
  const image = g.image;
  return (
    <div style={{ border: `1.5px solid ${p.selected ? '#534AB7' : '#E0DFFF'}`, borderRadius: 12, marginBottom: 10, overflow: 'hidden', background: p.selected ? '#F7F6FF' : '#fff' }}>
      <div style={{ display: 'flex', gap: 10, padding: 10, alignItems: 'flex-start', borderBottom: '1px solid #EFEDFF' }}>
        <input type="checkbox" checked={p.selected} disabled={!canEdit} onChange={p.onToggle} aria-label={`select ${g.code}`} style={{ marginTop: 4, width: 17, height: 17, accentColor: '#534AB7' }} />
        {isDeviceOnly(image) ? <DevicePhotoTile className="w-[84px] h-[84px]" />
          : image ? <img src={image} alt="" loading="lazy" onClick={() => lightbox.open([image])}
              style={{ width: 84, height: 84, borderRadius: 9, objectFit: 'cover', border: '1px solid #E0DFFF', cursor: 'zoom-in' }} />
          : <div style={{ width: 84, height: 84, borderRadius: 9, background: '#F0EFFA' }} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#2A2458' }}>{g.code}</div>
          <div style={{ fontSize: 11, color: '#8A87A8', marginTop: 1 }}>{g.names.join(' · ') || g.family}</div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
            {g.finishes.map(f => <span key={f} style={pill}>{f}</span>)}
            {g.finishes.length > 1 && p.mode !== 'plating' && <span style={{ ...pill, background: '#E8F5E9', color: '#2E7D32' }} title="Same physical piece — the karigar makes them together">✓ {g.finishes.length} colours merged</span>}
            <span style={pill}>{g.clients.length} customer{g.clients.length !== 1 ? 's' : ''}</span>
            {usual && <span style={{ ...pill, background: '#FFF8E1', color: '#8A5A00', border: '1px solid #FFD54F' }} title={`Sent ${usual.at ? fmtDate(new Date(usual.at).toISOString()) : 'earlier'} · made this design ${usual.count} time${usual.count !== 1 ? 's' : ''}`}>💡 Usually: {usual.vendor}</span>}
          </div>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#534AB7', lineHeight: 1 }}>{makeTotal}</div>
          <div style={{ fontSize: 9, color: '#8A87A8', textTransform: 'uppercase', letterSpacing: .4, marginTop: 2 }}>{g.unit} — to make</div>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 420, borderCollapse: 'collapse', fontSize: 12 }}>
          <tbody>
            <tr style={{ background: '#FCFBFF' }}>
              <th style={{ ...th, textAlign: 'left', padding: '5px 10px' }}>SIZE</th>
              {sizes.map(s => (
                <th key={s} style={th}>{s}
                  {p.extraSizes.includes(s) && <button type="button" onClick={() => p.onRemoveSize(s)} title="Remove this size column" style={{ ...linkButton, color: '#C0392B', fontWeight: 800 }}> ✕</button>}
                </th>
              ))}
              <th style={{ ...th, color: '#534AB7', borderLeft: '1px solid #E0DFFF', padding: '5px 10px' }}>TOTAL ({g.unit})</th>
            </tr>
            <tr>
              <td style={{ padding: '5px 10px', color: '#4A4480', whiteSpace: 'nowrap' }}>Ordered by customers</td>
              {sizes.map(s => <td key={s} style={td}>{g.ordered[s] || 0}</td>)}
              <td style={{ ...totalCol, fontWeight: 800, color: '#534AB7' }}>{g.orderedTotal}</td>
            </tr>
            <tr style={{ background: '#F3F1FF' }}>
              <td style={{ padding: '6px 10px', fontWeight: 800, color: '#3C3489' }}>MAKE <span style={{ fontWeight: 400, fontSize: 9.5, color: '#8A87A8' }}>(type total)</span></td>
              {sizes.map(s => (
                <td key={s} style={{ padding: 3, textAlign: 'center' }}>
                  <MakeInput label={`make ${g.code} ${s}`} value={override[s]} placeholder={Number(g.ordered[s]) || 0} disabled={!canEdit} onCommit={raw => p.onMake(s, raw)} />
                </td>
              ))}
              <td style={{ ...totalCol, fontWeight: 800, color: '#534AB7' }}>{makeTotal}</td>
            </tr>
            <tr>
              <td style={{ padding: '5px 10px', color: '#4A4480', whiteSpace: 'nowrap' }}>= Extra <span style={{ color: '#AAA' }}>(buffer/stock)</span></td>
              {sizes.map(s => {
                const x = extraOf(s);
                return <td key={s} style={{ ...td, color: x < 0 ? '#C0392B' : '#8A87A8', fontWeight: x < 0 ? 700 : undefined }} title={x < 0 ? 'MAKE is lower than what customers ordered' : ''}>{x ? (x < 0 ? `⚠ ${x}` : x) : '—'}</td>;
              })}
              <td style={{ ...totalCol, color: extraTotal < 0 ? '#C0392B' : '#8A87A8', fontWeight: extraTotal < 0 ? 700 : undefined }}>{extraTotal || '—'}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '7px 10px', background: '#FCFBFF', borderTop: '1px solid #EFEDFF', flexWrap: 'wrap' }}>
        {whoLink}
        <button type="button" disabled={!canEdit} onClick={p.onEditFamily} style={{ ...linkButton, color: '#8A87A8' }} title="Change which family this code belongs to">✎ {g.family}</button>
        {canEdit && (
          <button type="button" style={linkButton} title="Add a size column nobody has ordered yet, e.g. to build extra stock"
            onClick={() => {
              const size = prompt('Type the size you want to add — e.g. 2/10.\nIt will show with 0 ordered, so you can type a MAKE total into it.')?.trim();
              if (!size) return;
              if (sizes.includes(size)) { alert(`Size "${size}" is already shown on this card.`); return; }
              p.onAddSize(size);
            }}>+ Add size</button>
        )}
      </div>

      {showWho && (
        <div style={{ padding: '4px 12px 10px', background: '#FBFAFF', borderTop: '1px dashed #E0DFFF' }}>
          <div style={{ fontSize: 10.5, color: '#A5A2C0', marginBottom: 4 }}>Uncheck a customer to leave their pieces out of this batch — their order is untouched and they stay available to pool next time.</div>
          {g.contributors.map(c => whoRow(c, <> · {c.row.finish}</>))}
          {!!extraTotal && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 12 }}>
              <div>
                <b style={{ color: extraTotal < 0 ? '#C0392B' : '#2E7D32' }}>Extra (buffer/stock)</b>
                <div style={{ fontSize: 10, color: '#8A87A8' }}>{extraTotal < 0 ? 'MAKE is lower than what customers ordered' : 'not promised to anyone — stays with you'}</div>
              </div>
              <b style={{ color: extraTotal < 0 ? '#C0392B' : '#2E7D32' }}>{extraTotal}</b>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
