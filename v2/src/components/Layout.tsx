import { useState, Fragment } from 'react';
import ShareModal from './ShareModal';
import Portal from './Portal';
import FollowUps from '../pages/FollowUps';
import Audit from '../pages/Audit';
import { installApp, isInstalled } from '../lib/install';
import { useMemo } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useApp } from '../store/AppContext';
import { computeFollowUps } from '../lib/followUpUtils';
import ToastContainer from './ToastContainer';
import SaveBar from './safety/SaveBar';
import LockBanner from './safety/LockBanner';
import { orderStatus, computeStats } from '../lib/orderUtils';
import StatCards from './orders/StatCards';
import ExportPrintMenus from './orders/ExportPrintMenus';
import { KarigarSyncProvider, useKarigar } from './karigar/KarigarSync';
import { isNumUpd, kRows, pipeList, updList } from '../lib/karigarTracker';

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

// Owner-only tab, with the number of karigar updates waiting (current app's badge).
function TrackerTab() {
  const { state } = useApp();
  const { upd } = useKarigar();
  const waiting = useMemo(() => updList(upd).filter(isNumUpd).length + pipeList(kRows(state.data), upd).length, [state.data, upd]);
  return (
    <NavLink to="/karigar-tracker" className={({ isActive }) => `main-tab ${isActive ? 'active' : ''}`}>
      🧵 Karigar Tracker
      {waiting > 0 && <span className="ml-1 rounded-full bg-[#E24B4A] px-1.5 text-[10px] text-white">{waiting}</span>}
    </NavLink>
  );
}

export default function Layout() {
  return <KarigarSyncProvider><Shell /></KarigarSyncProvider>;
}

function Shell() {
  const { state, logout, showToast } = useApp();
  const { session, syncStatus, data, hasLock } = state;
  const navigate = useNavigate();
  const [sharing, setSharing] = useState(false);
  const [followUps, setFollowUps] = useState(false);
  const [audit, setAudit] = useState(false);

  const followUpCount = useMemo(() => computeFollowUps(data).items.length, [data]);

  const isOwner = session?.role === 'owner';

  const live = (data.orders ?? []).filter(o => !o.archived);
  const done = live.filter(o => orderStatus(o) === 'done').length;
  const stats = useMemo(() => computeStats(data.orders ?? []), [data.orders]);

  return (
    <div className="min-h-screen bg-[#f4f3ef] text-[#1a1916] text-[13px]">
      <LockBanner />
      <SaveBar />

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
            <button onClick={() => setSharing(true)}>🔗 Share</button>
            <ExportPrintMenus data={data} />
            {isOwner && <button onClick={() => setAudit(true)}>📋 Audit log</button>}
            <button onClick={() => setFollowUps(true)}>
              🔔 Follow-ups
              {followUpCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] rounded-full bg-[#E53935] px-1 text-[10px] font-bold">{followUpCount}</span>
              )}
            </button>
            {!isInstalled() && (
              <button onClick={() => installApp().then(m => m && showToast(m, 'success'))}>📲 Install app</button>
            )}
            <button onClick={logout}>Sign out</button>
            {!!session && hasLock && (
              <button className="primary" onClick={() => navigate('/orders', { state: { newOrder: true } })}>+ New order</button>
            )}
          </div>
        </div>

        {sharing && <ShareModal onClose={() => setSharing(false)} />}
        {audit && isOwner && (
          <Portal>
            <div className="fixed inset-0 z-40 bg-black/50 flex items-start justify-center p-3 overflow-y-auto"
              onClick={e => { if (e.target === e.currentTarget) setAudit(false); }}>
              <div className="w-full max-w-4xl bg-[#f4f3ef] rounded-2xl shadow-2xl text-[13px] text-[#1a1916]">
                <Audit />
                <div className="px-6 pb-5 flex justify-end">
                  <button onClick={() => setAudit(false)} className="text-sm font-semibold bg-[#534AB7] text-white rounded-lg px-4 py-2">Close</button>
                </div>
              </div>
            </div>
          </Portal>
        )}
        {followUps && (
          <Portal>
            <div className="fixed inset-0 z-40 bg-black/50 flex items-start justify-center p-3 overflow-y-auto"
              onClick={e => { if (e.target === e.currentTarget) setFollowUps(false); }}>
              <div className="w-full max-w-2xl bg-[#f4f3ef] rounded-2xl shadow-2xl text-[13px] text-[#1a1916]">
                <FollowUps onClose={() => setFollowUps(false)} />
              </div>
            </div>
          </Portal>
        )}

        {/* Customer-order counts, on every screen as in the current app */}
        <StatCards stats={stats} activeFilter="" onFilter={f => navigate('/orders', { state: { filter: f } })} />

        <nav className="main-tabs">
          {navItems.map(item => (
            <Fragment key={item.to}>
              {isOwner && item.to === '/masters' && <TrackerTab />}
              <NavLink to={item.to} className={({ isActive }) => `main-tab ${isActive ? 'active' : ''}`}>
                {item.icon} {item.label}
              </NavLink>
            </Fragment>
          ))}
        </nav>

        <main className="page-main">
          <Outlet />
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
