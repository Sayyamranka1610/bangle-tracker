// All / Pipe / Karigar / Plating, with live counts of active orders.
export type TypeTab = '' | 'pipe' | 'karigar' | 'plating';

const TABS: { key: TypeTab; icon: string; label: string; color: string; bg: string }[] = [
  { key: '',        icon: '📋', label: 'All',     color: '#534AB7', bg: '#EEEDFE' },
  { key: 'pipe',    icon: '🔩', label: 'Pipe',    color: '#1565C0', bg: '#E3F2FD' },
  { key: 'karigar', icon: '🛠️', label: 'Karigar', color: '#4A148C', bg: '#F3E5F5' },
  { key: 'plating', icon: '🪙', label: 'Plating', color: '#BF360C', bg: '#FFF3E0' },
];

export default function VendorTypeTabs({ value, counts, onChange }: {
  value: TypeTab;
  counts: Record<string, number>;
  onChange: (t: TypeTab) => void;
}) {
  return (
    <div style={{ display: 'flex', gap: 2, borderBottom: '2px solid #E0DFFF', marginBottom: 10, overflowX: 'auto' }}>
      {TABS.map(t => {
        const on = value === t.key;
        return (
          <button key={t.key || 'all'} onClick={() => onChange(t.key)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px', border: 'none', background: on ? t.bg : 'transparent',
              color: on ? t.color : '#777', fontSize: 12.5, fontWeight: on ? 800 : 600, borderBottom: `2.5px solid ${on ? t.color : 'transparent'}`,
              borderRadius: '8px 8px 0 0', whiteSpace: 'nowrap' }}>
            {t.icon} {t.label}
            <span style={{ fontSize: 10.5, fontWeight: 700, background: on ? '#fff' : '#EEEDFE', color: on ? t.color : '#777', borderRadius: 20, padding: '1px 8px' }}>{counts[t.key]}</span>
          </button>
        );
      })}
    </div>
  );
}
