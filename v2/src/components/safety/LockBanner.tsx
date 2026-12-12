import { useApp } from '../../store/AppContext';

// The current app's read-only and "someone is asking for access" banners.
export default function LockBanner() {
  const { state, lock } = useApp();
  const { session, hasLock } = state;
  if (!session) return null;

  const btn = 'ml-2 rounded-md px-3 py-1 text-xs font-bold';
  const plain = `${btn} border border-white/40 bg-white/20`;

  if (hasLock) {
    if (!lock.incoming) return null;
    return (
      <div className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-1 bg-gradient-to-br from-[#534AB7] to-[#3C3489] px-4 py-3 text-sm font-semibold text-white">
        🔔 <strong>{lock.incoming.fromUser}</strong> is requesting edit access — do you want to hand over control?
        <button onClick={lock.grant} className={`${btn} bg-[#E1F5EE] text-[#0F6E56]`}>✅ Grant access</button>
        <button onClick={lock.deny} className={plain}>Deny</button>
      </div>
    );
  }

  return (
    <div className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-1 bg-red-600 px-3 py-1.5 text-xs font-medium text-white">
      {session.viewOnly ? (
        <>READ-ONLY MODE — You can view everything but cannot make changes</>
      ) : lock.waiting ? (
        <>
          ⏳ <strong>Access requested</strong> — waiting for {lock.holder ?? 'the current editor'} to approve…
          <button onClick={lock.cancel} className={plain}>Cancel request</button>
        </>
      ) : lock.holder ? (
        <>
          🔒 <strong>Read-only</strong> — {lock.holder} is currently editing. Your changes won't be saved.
          <button onClick={lock.request} className={plain}>🙋 Request access</button>
          {session.role === 'owner' && (
            <button onClick={lock.take} className={`${btn} bg-[#E1F5EE] text-[#0F6E56]`}>Take over</button>
          )}
        </>
      ) : (
        <>🔒 Read-only — checking who is editing…</>
      )}
    </div>
  );
}
