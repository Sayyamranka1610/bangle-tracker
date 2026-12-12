import { useNavigate } from 'react-router-dom';
import type { AnalyticsRow } from '../../lib/analyticsRows';
import { CO_STAGE_DEFS, type CoStageKey } from '../../lib/coStageUtils';
import { photoSrc } from '../../lib/photoUtils';
import { useLightbox } from '../lightboxContext';

export type Drill = { stage: CoStageKey } | { client: string };

// "Which rows are these?" — opened from the pipeline's stage labels and customer names.
export default function Drilldown({ drill, rows, onClose }: { drill: Drill; rows: AnalyticsRow[]; onClose: () => void }) {
  const navigate = useNavigate();
  const lightbox = useLightbox();
  const list = rows.filter(r => ('stage' in drill ? r.stage === drill.stage : r.client === drill.client));
  const title = 'stage' in drill ? CO_STAGE_DEFS.find(s => s.k === drill.stage)!.lbl : drill.client;

  return (
    <div className="mt-3 rounded-xl border border-[#AFA9EC] bg-[#F8F7FF] p-3 max-h-[55vh] overflow-y-auto">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-sm font-bold text-[#3C3489]">{title} — {list.length} row{list.length === 1 ? '' : 's'}</span>
        <button onClick={onClose} className="ml-auto text-xs border border-[#AFA9EC] rounded px-2 py-0.5">✕ Close</button>
      </div>
      {list.length === 0 && <p className="text-xs text-[#1a1916]/45 text-center py-3">Nothing here right now.</p>}
      <div className="divide-y divide-[#EAE9F8]">
        {list.map((r, i) => {
          const stage = CO_STAGE_DEFS.find(s => s.k === r.stage)!;
          const photos = r.images.map(img => ({ thumb: photoSrc(img), full: photoSrc(img, true) })).filter(p => p.thumb);
          return (
            <div key={i} className="flex items-center gap-2 py-1.5 cursor-pointer hover:bg-black/[0.04]" onClick={() => navigate(`/orders?focus=${r.orderDbId}`)}>
              {photos.slice(0, 3).map((p, j) => (
                <img key={j} src={p.thumb} alt="" loading="lazy" className="w-12 h-12 rounded-md object-cover border border-[#D0CDEF]"
                  onClick={e => { e.stopPropagation(); lightbox.open(photos.map(x => x.full), j); }} />
              ))}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-[#534AB7] truncate">{r.code || '—'} <span className="font-normal text-[#1a1916]/65">{r.name}</span></p>
                <p className="text-[10px] text-[#1a1916]/45">{r.orderId} · {r.client}</p>
              </div>
              <span className="text-[11px] text-[#1a1916]/60 whitespace-nowrap">{r.qty} {r.unit}</span>
              <span className="text-[10px] font-semibold rounded px-1.5 py-0.5 whitespace-nowrap" style={{ background: stage.bg, color: stage.tx }}>{stage.lbl}</span>
              {r.vendor && <span className="text-[10px] font-semibold whitespace-nowrap">{r.vendor}</span>}
              <span className="text-[10px] text-[#534AB7]">→</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
