import { useEffect, useState } from 'react';
import type { VendorOrder } from '../../types';
import { printVendorOrder } from '../../lib/vendorPrintUtils';
import { buildVendorPdf, type VendorPdf } from '../../lib/vendorPdf';
import type { SentVia } from '../../lib/vendorSend';
import { useApp } from '../../store/AppContext';

interface Props {
  order: VendorOrder;
  canEdit: boolean;
  onMarkSent: (order: VendorOrder, via: SentVia) => void;
  onClose: () => void;
}

const canShare = (f: File) => {
  try { return !!navigator.canShare?.({ files: [f] }); } catch { return false; }
};

function download(f: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/** Vendor ko bhejo: makes the PDF file and hands it to WhatsApp (as in the current app). */
export default function SendVendorModal({ order, canEdit, onMarkSent, onClose }: Props) {
  const { showToast } = useApp();
  const [pdf, setPdf] = useState<VendorPdf | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Built once per opening (or "try again"), so a data refresh does not rebuild it.
  useEffect(() => {
    let live = true;
    buildVendorPdf(order)
      .then(r => { if (live) setPdf(r); })
      .catch(e => { console.warn('[share] pdf failed', e); if (live) setFailed(true); });
    return () => { live = false; };
  }, [order.id, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const okToSend = () => !pdf?.missing || confirm(`${pdf.missing} photo is PDF mein nahi aayi. Phir bhi bhejna hai?`);

  async function share() {
    if (!pdf || !okToSend()) return;
    try {
      await navigator.share({ files: [pdf.file] });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') showToast('Share nahi hua — neeche "WhatsApp Web" use karo', 'error');
    }
  }
  function web() {
    if (!pdf || !okToSend()) return;
    download(pdf.file);
    window.open('https://web.whatsapp.com/', '_blank');
    showToast('PDF download ho gaya — chat kholo aur file attach karo', 'success');
  }

  const big = 'py-3 rounded-lg bg-[#1B7A43] text-white font-bold';
  const plain = 'py-2.5 rounded-lg border border-black/15';
  const hint = 'text-[11px] text-[#1a1916]/60 -mt-1';

  return (
    <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-black/10 font-semibold text-[#1a1916]">
          📲 {order.orderId} · {order.vendor} ko bhejo
        </div>
        <div className="p-6 flex flex-col gap-3 text-sm text-[#1a1916]">
          {failed ? (
            <>
              <div className="font-bold text-[13px] text-red-700">⚠ PDF nahi ban paya — internet check karo.</div>
              <button className={plain} onClick={() => { setFailed(false); setAttempt(a => a + 1); }}>Dobara try karo</button>
              <button className={plain} onClick={() => printVendorOrder(order, { internal: false })}>Purana tareeka: Print → Save as PDF</button>
            </>
          ) : !pdf ? (
            <div className="text-center py-5 font-bold text-[#534AB7]">⏳ PDF ban raha hai…</div>
          ) : (
            <>
              <div className="text-xs bg-[#F3FBF6] border border-[#A9DFBF] rounded-lg px-3 py-2">
                ✅ <b>{pdf.file.name}</b><br />
                <span className="text-[#666]">{pdf.pages} page · {(pdf.file.size / 1048576).toFixed(1)} MB · taiyaar</span>
              </div>
              {pdf.missing > 0 && <div className="text-xs font-bold text-red-700">⚠ {pdf.missing} photo PDF mein nahi aa payi.</div>}
              {canShare(pdf.file) ? (
                <>
                  <button className={big} onClick={share}>📲 PDF WhatsApp par bhejo</button>
                  <div className={hint}>Share menu khulega → WhatsApp chuno → chat chuno. PDF saath mein jayega.</div>
                  <button className={plain} onClick={web}>🌐 WhatsApp Web (PDF download hoga)</button>
                </>
              ) : (
                <>
                  <button className={big} onClick={web}>🌐 PDF download karo + WhatsApp Web kholo</button>
                  <div className={hint}>Is browser mein seedha attach nahi ho sakta — chat mein downloaded PDF attach karo.</div>
                </>
              )}
              <button className={plain} onClick={() => { if (okToSend()) download(pdf.file); }}>⬇ Sirf PDF save karo</button>
            </>
          )}
          {!order.sentAt && (
            <button disabled={!canEdit} onClick={() => { onMarkSent(order, 'whatsapp'); onClose(); }}
              className="py-3 rounded-lg border-2 border-[#534AB7] text-[#3C3489] font-bold disabled:opacity-40">
              ✔ Bhej diya — "bheja" mark karo
            </button>
          )}
          {!canEdit && <div className="text-xs text-amber-700">🔒 Abhi edit access nahi hai — mark nahi kar sakte.</div>}
          <button onClick={onClose} className="py-2 rounded-lg border border-black/15 text-xs">Band karo</button>
        </div>
      </div>
    </div>
  );
}
