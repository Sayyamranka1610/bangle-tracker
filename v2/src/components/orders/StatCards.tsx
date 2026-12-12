import type { OrderStats } from '../../lib/orderUtils';

// Mirrors Phase 1's renderStats() exactly: Total / Pending / Completed / Archived.
// There is no deadline-based "on track / due soon / late" card at the order level.

interface Props {
  stats: OrderStats;
  activeFilter: string;
  onFilter: (f: string) => void;
}

const cards = [
  { key: 'all',      label: 'Total orders', colorClass: 'stat-total',    countKey: 'total' as const },
  { key: 'pending',  label: 'Pending',      colorClass: 'stat-late',     countKey: 'pending' as const },
  { key: 'done',     label: 'Completed',    colorClass: 'stat-done',     countKey: 'done' as const },
  { key: 'archived', label: 'Archived',     colorClass: 'stat-archived', countKey: 'archived' as const },
];

export default function StatCards({ stats, activeFilter, onFilter }: Props) {
  return (
    <div className="stats" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
      {cards.map(card => (
        <button key={card.key} onClick={() => onFilter(card.key)}
          className={`stat-card ${card.colorClass} text-left ${activeFilter === card.key ? 'ring-2 ring-[#534AB7]/40' : ''}`}>
          <div className="stat-val">{stats[card.countKey]}</div>
          <div className="stat-lbl">{card.label}</div>
        </button>
      ))}
    </div>
  );
}
