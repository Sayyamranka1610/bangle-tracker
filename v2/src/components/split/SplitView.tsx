import type { ReactNode } from 'react';

// The current app's split screen: name list on the left, search and filters on
// top, a purple band naming what is shown, then the cards. Used by the Vendor
// Orders and Customer Orders screens. Styles: styles/currentApp.css.

export interface SidebarItem {
  key: string;
  label: string;
  done: number;
  pending: number;
}

/** Green count of finished, red count of pending (current app's _sbStatusDots). */
function StatusDots({ done, pending }: { done: number; pending: number }) {
  const part = (count: number, color: string, gap: boolean) => count > 0 && (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: gap ? 4 : 0 }}>
      <span style={{ fontSize: 11, fontWeight: 700, color }}>{count}</span>
      <span style={{ width: 9, height: 9, borderRadius: '50%', background: color, display: 'inline-block', flexShrink: 0 }} />
    </span>
  );
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
      {part(done, '#22C55E', false)}
      {part(pending, '#E24B4A', done > 0)}
    </div>
  );
}

interface Props {
  sidebarTitle: string;
  items: SidebarItem[];
  activeKey: string | null;
  onSelect: (key: string) => void;
  topBar: ReactNode;
  icon: string;
  title: string;
  meta: string;
  actions?: ReactNode;
  children: ReactNode;
}

export default function SplitView({ sidebarTitle, items, activeKey, onSelect, topBar, icon, title, meta, actions, children }: Props) {
  return (
    <div className="orders-split">
      <div className="orders-sidebar">
        <div className="orders-sidebar-hd">{sidebarTitle} ({items.length})</div>
        {items.map(it => (
          <div key={it.key} className={`orders-sb-item${it.key === activeKey ? ' active' : ''}`} onClick={() => onSelect(it.key)}>
            <span className="orders-sb-name">{icon} {it.label}</span>
            <StatusDots done={it.done} pending={it.pending} />
          </div>
        ))}
      </div>
      <div className="orders-main-wrap">
        <div className="orders-top-bar">{topBar}</div>
        <div className="orders-section-hd">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 1, minWidth: 0 }}>
            <span style={{ fontSize: 18 }}>{icon}</span>
            <div style={{ minWidth: 0 }}>
              <div className="orders-section-name">{title}</div>
              <div className="orders-section-meta">{meta}</div>
            </div>
          </div>
          {actions && <div className="orders-section-acts">{actions}</div>}
        </div>
        <div className="orders-cards-list">{children}</div>
      </div>
    </div>
  );
}
