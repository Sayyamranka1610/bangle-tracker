import { useEffect, useState } from 'react';
import type { VendorOrder } from '../../types';
import { printVendorOrder } from '../../lib/vendorPrintUtils';
import { isAwaitingSend, sentWhen, vendorPdfName, type SentVia } from '../../lib/vendorSend';

interface Props {
  order: VendorOrder;
  canEdit: boolean;
  onMarkSent: (order: VendorOrder, via: SentVia) => void;
  onClose: () => void;
}

const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
// Same localStorage key as Phase 1: which WhatsApp this computer uses.
const WA_KEY = 'bt_wa_pref';
function readPref(): string {
  try { return localStorage.getItem(WA_KEY) || ''; } catch { return ''; }
}

/** Vendor ko bhejo: save the PDF, open WhatsApp, mark as sent. */
export default function SendVendorModal({ order, canEdit, onMarkSent, onClose }: Props) {
  const [pref, setPref] = useState(readPref);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Only opens WhatsApp — the person picks the chat and attaches the saved PDF there.
  function openWhatsApp(kind: 'app' | 'web') {
    try { localStorage.setItem(WA_KEY, kind); } catch { /* private mode */ }
    setPref(kind);
    window.open(kind === 'web' ? 'https://web.whatsapp.com/' : 'whatsapp://send?text=', '_blank');
  }

  const mark = (via: SentVia) => { onMarkSent(order, via); onClose(); };
  const waClass = (k: string) =>
    `flex-1 py-2.5 rounded-lg border-2 border-green-700 font-bold text-sm ${pref === k ? 'bg-green-700 text-white' : 'bg-white text-green-700'}`;

  return (
    <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-black/10 font-semibold text-[#1a1916]">
          📲 {order.orderId} · {order.vendor} ko bhejo
        </div>
        <div className="p-6 flex flex-col gap-3 text-sm text-[#1a1916]">
          {order.sentAt ? (
            <div className="text-xs bg-green-50 text-green-800 rounded-lg px-3 py-2">
              Ye pehle {sentWhen(order.sentAt)} ko bheja ja chuka hai ({order.sentBy || ''}). Dobara bhej rahe ho.
            </div>
          ) : isAwaitingSend(order) ? (
            <div className="text-xs font-bold text-red-700">⚠ Abhi vendor ko nahi bheja</div>
          ) : (
            <div className="text-xs text-[#1a1916]/50">Pehle ka order — status track nahi hota</div>
          )}
          <button onClick={() => printVendorOrder(order, { internal: false })}
            className="py-3 rounded-lg bg-[#534AB7] text-white font-medium">
            1️⃣ PDF kholo → "Save as PDF" dabao
            <span className="block text-[11px] font-normal">file ka naam: <b>{vendorPdfName(order)}</b></span>
          </button>
          <div>
            {isMobile ? (
              <button onClick={() => openWhatsApp('app')} className="w-full py-2.5 rounded-lg bg-green-700 text-white font-bold">
                2️⃣ WhatsApp kholo
              </button>
            ) : (
              <>
                <div className="text-xs font-bold mb-1">2️⃣ WhatsApp kholo — aapke computer par kaun sa hai?</div>
                <div className="flex gap-2">
                  <button onClick={() => openWhatsApp('app')} className={waClass('app')}>💻 WhatsApp Desktop</button>
                  <button onClick={() => openWhatsApp('web')} className={waClass('web')}>🌐 WhatsApp Web</button>
                </div>
              </>
            )}
            <div className="text-[11px] text-[#1a1916]/55 mt-1">Jis chat mein bhejna hai wo aap chuno, PDF attach karke send karo.</div>
          </div>
          <button disabled={!canEdit} onClick={() => mark('whatsapp')}
            className="py-3 rounded-lg border-2 border-[#534AB7] text-[#3C3489] font-bold disabled:opacity-40">
            3️⃣ Bhej diya — "bheja" mark karo
          </button>
          {!order.sentAt && (
            <button disabled={!canEdit} onClick={() => mark('manual')}
              className="py-2 rounded-lg border border-black/15 text-xs disabled:opacity-40">
              ✓ Bheja mark karo (WhatsApp ke bina bheja)
            </button>
          )}
          {!canEdit && <div className="text-xs text-amber-700">🔒 Abhi edit access nahi hai — mark nahi kar sakte.</div>}
          <button onClick={onClose} className="py-2 rounded-lg border border-black/15 text-xs">Baad mein</button>
        </div>
      </div>
    </div>
  );
}
