import { useState } from 'react';

const TITLE = 'Siddhi Bangle Tracker';
const DESC = 'Production tracking dashboard — orders, designs, inventory & vendor management.';

// Shares this app's own address. Whoever opens it still has to sign in.
export default function ShareModal({ onClose }: { onClose: () => void }) {
  const url = `${window.location.origin}/`;
  const [copied, setCopied] = useState(false);
  const link = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white';

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-3" role="dialog" aria-modal="true">
        <h3 className="font-bold text-[#1a1916]">🔗 Share Dashboard</h3>
        <p className="text-[11px] rounded-lg border border-[#EF9F27] bg-[#FAEEDA] text-[#8a5a10] px-3 py-2">
          Anyone who signs in sees all your data. Only share with people you trust.
        </p>
        <div className="flex gap-2 items-center rounded-lg border border-[#AFA9EC] bg-[#f7f6ff] px-3 py-2">
          <span className="flex-1 text-sm font-semibold text-[#3C3489] break-all">{url}</span>
          <button onClick={() => navigator.clipboard?.writeText(url).then(() => setCopied(true))}
            className="px-3 py-1.5 rounded-md bg-[#534AB7] text-white text-xs font-semibold whitespace-nowrap">{copied ? '✅ Copied' : '📋 Copy'}</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className={`${link} bg-[#25D366]`} target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(`${TITLE}\n${DESC}\n${url}`)}`}>💬 WhatsApp</a>
          <a className={`${link} bg-[#229ED9]`} target="_blank" rel="noopener" href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(`${TITLE} — ${DESC}`)}`}>✈️ Telegram</a>
          <a className={`${link} bg-[#6C64CC]`} href={`mailto:?subject=${encodeURIComponent(TITLE)}&body=${encodeURIComponent(`${DESC}\n\nOpen here: ${url}`)}`}>📧 Email</a>
          {typeof navigator.share === 'function' && (
            <button className={`${link} bg-[#3C3489]`} onClick={() => navigator.share({ title: TITLE, text: DESC, url }).catch(() => {})}>📤 More…</button>
          )}
        </div>
        <div className="text-right"><button onClick={onClose} className="px-4 py-1.5 rounded-lg border border-black/15 text-sm">Close</button></div>
      </div>
    </div>
  );
}
