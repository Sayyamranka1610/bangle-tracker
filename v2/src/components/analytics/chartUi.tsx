import type { ReactNode } from 'react';

// Card and pie in the current app's analytics style.

export function Card({ title, subtitle, half, children }: { title: string; subtitle?: string; half?: boolean; children: ReactNode }) {
  return (
    <div className={half ? 'chart-card' : 'chart-card full'}>
      <div className="chart-title">{title}</div>
      {subtitle && <div className="chart-sub">{subtitle}</div>}
      {!subtitle && <div style={{ marginBottom: 10 }} />}
      {children}
    </div>
  );
}

export function Pie({ items }: { items: [string, number, string][] }) {
  const total = items.reduce((a, [, v]) => a + v, 0);
  let cum = 0;
  const point = (share: number) => {
    const a = share * 2 * Math.PI - Math.PI / 2;
    return `${(60 + 54 * Math.cos(a)).toFixed(1)},${(60 + 54 * Math.sin(a)).toFixed(1)}`;
  };
  return (
    <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
      <svg width="120" height="120" viewBox="0 0 120 120">
        {items.map(([label, v, color]) => {
          if (!v || !total) return null;
          const share = v / total, from = cum;
          cum += share;
          if (share >= 0.9999) return <circle key={label} cx="60" cy="60" r="54" fill={color} />;
          return <path key={label} d={`M60,60 L${point(from)} A54,54 0 ${share > 0.5 ? 1 : 0},1 ${point(cum)} Z`} fill={color} />;
        })}
        <circle cx="60" cy="60" r="28" fill="#fff" />
      </svg>
      <div className="pie-legend">
        {items.map(([label, v, color]) => (
          <div key={label} className="pie-leg-item"><div className="pie-leg-dot" style={{ background: color }} />{label}: <strong>{v}</strong></div>
        ))}
      </div>
    </div>
  );
}
