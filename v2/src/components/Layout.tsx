import { useState } from 'react';
import ShareModal from './ShareModal';
import { installApp, isInstalled } from '../lib/install';
import { useMemo } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useApp } from '../store/AppContext';
import { computeFollowUps } from '../lib/followUpUtils';
import ToastContainer from './ToastContainer';
import SaveBar from './safety/SaveBar';
import LockBanner from './safety/LockBanner';
import { orderStatus } from '../lib/orderUtils';

// Same order as the current app's tabs; Audit / Follow-ups / Users sit in the header, as there.
const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: '📊' },
  { to: '/pooling',   label: 'Pooling',   icon: '🧲' },
  { to: '/karigar-history', label: 'Karigar History', icon: '💡' },
  { to: '/orders',    label: 'Customer Orders', icon: '📦' },
  { to: '/designs',   label: 'Design view', icon: '🎨' },
  { to: '/analytics', label: 'Analytics', icon: '📊' },
  { to: '/vendors',   label: 'Vendor Orders', icon: '🏭' },
  { to: '/masters',   label: 'Masters',   icon: '📋' },
  { to: '/library',   label: 'Library',   icon: '🖼️' },
];

export default function Layout() {
  const { state, logout, showToast } = useApp();
  const { session, syncStatus, data } = state;
  const navigate = useNavigate();
  const [sharing, setSharing] = useState(false);

  const followUpCount = useMemo(() => computeFollowUps(data).items.length, [data]);

  const isOwner = session?.role === 'owner';

  const live = (data.orders ?? []).filter(o => !o.archived);
  const done = live.filter(o => orderStatus(o) === 'done').length;

  return (
    <div className="min-h-screen bg-[#f4f3ef] text-[#1a1916] text-[13px]">
      <LockBanner />

      <div className="max-w-[1400px] mx-auto p-2 md:p-4">
        <div className="header-band">
          <div className="flex items-center gap-3">
            <img src="/bangle-logo.jpg" alt="" className="w-11 h-11 rounded-[10px] object-cover" />
            <div>
              <h1>Siddhi Bangle Tracker</h1>
              <p>
                {live.length} orders · {live.length - done} pending · {done} completed · {session?.username} ({session?.role})
                {syncStatus === 'error' && ' · ⚠ Offline'}
                {syncStatus === 'syncing' && ' · ⟳ Syncing…'}
              </p>
            </div>
          </div>
          <div className="header-actions">
            {isOwner && <button onClick={() => navigate('/audit')}>📋 Audit log</button>}
            <button onClick={() => navigate('/followups')}>
              🔔 Follow-ups
              {followUpCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] rounded-full bg-[#E53935] px-1 text-[10px] font-bold">{followUpCount}</span>
              )}
            </button>
            {isOwner && <button onClick={() => navigate('/users')}>👤 Users</button>}
            <button onClick={() => setSharing(true)}>🔗 Share</button>
            {!isInstalled() && (
              <button onClick={() => installApp().then(m => m && showToast(m, 'success'))}>📲 Install app</button>
            )}
            <button onClick={logout}>Sign out</button>
          </div>
        </div>

        {sharing && <ShareModal onClose={() => setSharing(false)} />}

        <nav className="main-tabs">
          {navItems.map(item => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `main-tab ${isActive ? 'active' : ''}`}>
              {item.icon} {item.label}
            </NavLink>
          ))}
        </nav>

        <main className="page-main">
          <SaveBar />
          <Outlet />
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
