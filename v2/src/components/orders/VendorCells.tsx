import type { VendorPipelineFields } from '../../types';
import type { Stage } from '../../lib/receivedSync';
import { setPipeVendor, setKarigarVendor, setPlatingVendor } from '../../lib/coStageUtils';
import type { KarigarSuggestion } from '../../lib/karigarHistoryUtils';
import { fmtDate } from '../../lib/dateText';

// The three Pipe / Karigar / Plating cells on a customer-order row, drawn as in
// the current app (_coVendorCells): coloured drop-down plus a received tick.

interface Props {
  holder: VendorPipelineFields;
  pipeVendors: string[];
  karigarVendors: string[];
  platingVendors: string[];
  canEdit: boolean;
  suggestion: KarigarSuggestion | null;
  onChange: (next: VendorPipelineFields) => void;
  onTick: (stage: Stage) => void;
}

const CELL = {
  pipe:    { label: 'Pipe',    color: '#1565C0', own: 'Own (stock)',    blank: '— pipe —' },
  karigar: { label: 'Karigar', color: '#4A148C', own: 'Own (in-house)', blank: '— karigar —' },
  plating: { label: 'Plating', color: '#7B4A00', own: 'Own (in-house)', blank: '— plating —' },
} as const;

function selectLook(stage: Stage, value: string) {
  if (stage === 'pipe') return { border: '1px solid #90CAF9', background: '#EDF4FF', color: '#1565C0' };
  if (stage === 'plating') return value ? { border: '1.5px solid #FFD54F', background: '#FFFDE7', color: '#7B4A00' } : { border: '1.5px solid #FFE082', background: '#FFFFF0', color: '#9E6C00' };
  if (!value) return { border: '1.5px solid #F5A0A0', background: '#FFF0EE', color: '#C0392B' };
  return value === '__own__' ? { border: '1.5px solid #AFA9EC', background: '#f7f6ff', color: '#534AB7' } : { border: '1.5px solid #CE93D8', background: '#F6EEFF', color: '#4A148C' };
}

export default function VendorCells({ holder, pipeVendors, karigarVendors, platingVendors, canEdit, suggestion, onChange, onTick }: Props) {
  const cell = (stage: Stage, value: string, vendors: string[], set: typeof setPipeVendor, received: boolean) => {
    const c = CELL[stage];
    return (
      <td className="no-print" style={{ padding: '3px 4px', minWidth: 105, background: received ? '#E8F5E9' : undefined }}>
        <div style={{ fontSize: 8, fontWeight: 800, color: c.color, letterSpacing: '.04em', marginBottom: 2 }}>{c.label}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          <select value={value} disabled={!canEdit} onChange={e => onChange(set(holder, e.target.value))}
            style={{ fontSize: 9.5, padding: '2px 3px', borderRadius: 5, flex: 1, minWidth: 0, ...selectLook(stage, value) }}>
            <option value="">{c.blank}</option>
            <option value="__own__">{c.own}</option>
            {value && value !== '__own__' && !vendors.includes(value) && <option value={value}>{value}</option>}
            {vendors.map(v => <option key={v} value={v}>{v}</option>)}
          </select>
          <button type="button" disabled={!canEdit} onClick={() => onTick(stage)}
            title={received ? `Unmark ${c.label.toLowerCase()} received` : `Mark ${c.label.toLowerCase()} received`}
            style={{ width: 22, height: 22, minWidth: 22, padding: 0, borderRadius: 5, fontSize: 11, fontWeight: 700, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              ...(received ? { background: '#E1F5EE', color: '#0F6E56', border: '1.5px solid #9FE1CB' } : { background: '#fff', color: '#ccc', border: '1px solid #ddd' }) }}>✓</button>
        </div>
        {stage === 'karigar' && canEdit && !value && suggestion && (
          <div className="no-print" onClick={() => onChange(set(holder, suggestion.vendor))}
            title={`Sent ${suggestion.at ? fmtDate(new Date(suggestion.at).toISOString()) : 'earlier'} · made this design ${suggestion.count} time${suggestion.count === 1 ? '' : 's'} — click to fill in`}
            style={{ marginTop: 3, fontSize: 9, fontWeight: 600, color: '#8A5A00', background: '#FFF8E1', border: '1px solid #FFD54F', borderRadius: 20, padding: '2px 6px', cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            💡 Last: {suggestion.vendor}
          </div>
        )}
      </td>
    );
  };
  return (
    <>
      {cell('pipe', holder.pipeVendor || '', pipeVendors, setPipeVendor, !!holder.pipeReceived)}
      {cell('karigar', holder.assignedVendor || '', karigarVendors, setKarigarVendor, !!holder.karigarReceived)}
      {cell('plating', holder.platingVendor || '', platingVendors, setPlatingVendor, !!holder.platingReceived)}
    </>
  );
}
