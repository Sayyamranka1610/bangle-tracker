import type { DesignEntry } from '../../lib/designUtils';
import { exportDesignCSV, printDesignGroup, designTotalQty, stageName, DEFAULT_STAGES } from '../../lib/designUtils';
import type { DesignStage, EmbeddedDesign, Order } from '../../types';
import { fmtDate } from '../../lib/dateText';
import { qtyByUnitText } from '../../lib/qtyText';
import { lineCode } from '../../lib/lineCode';
import { useLightbox } from '../lightboxContext';
import DevicePhotoTile from '../DevicePhotoTile';
import { isDeviceOnly, photoSrc } from '../../lib/photoUtils';

// One design code on the Design view, as in the current app (renderDesignView):
// every photo of it, then each order it appears in with its stage pills.

/** Pill colour of one stage (current app: pillCls / designStageAlert). */
function pillClass(order: Order, stages: DesignStage[], i: number): string {
  const st = stages[i];
  if (st.status === 'done') return 'sp-done';
  const today = new Date(new Date().toDateString());
  const deadline = new Date(order.startDate + 'T00:00:00');
  deadline.setDate(deadline.getDate() + stages.slice(0, i + 1).reduce((days, s) => {
    const t = DEFAULT_STAGES.find(x => x.id === s.stageId);
    return days + (order.priority === 'normal' ? t?.days ?? 1 : t?.urgDays ?? t?.days ?? 1);
  }, 0));
  const left = Math.ceil((deadline.getTime() - today.getTime()) / 864e5);
  const passed = !!st.completionDate && new Date(st.completionDate + 'T00:00:00') < today;
  if (passed || left < 0 || st.status === 'delayed') return 'sp-late';
  if (left <= 1) return 'sp-warn';
  return (st.status as string) === 'in progress' ? 'sp-active' : 'sp-idle';
}

const linePhotos = (d: EmbeddedDesign) => [...(d.images ?? []), ...(d.varieties ?? []).flatMap(v => v.images ?? [])];

export default function DesignBlock({ code, entries }: { code: string; entries: DesignEntry[] }) {
  const lightbox = useLightbox();
  const name = entries[0]?.design.name ?? '';
  const images = entries.flatMap(e => linePhotos(e.design));
  const full = images.map(i => photoSrc(i, true));

  return (
    <div className="design-stage-block">
      <div className="design-stage-header">
        <span>🎨</span>
        <span>{name} <span style={{ fontWeight: 400, color: '#AFA9EC' }}>[{code}]</span></span>
        <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 400, color: '#AFA9EC' }}>{entries.length} order{entries.length !== 1 ? 's' : ''} · {images.length} images</span>
        <button className="sm" style={{ marginLeft: 8, fontSize: 10 }} onClick={() => exportDesignCSV(code, entries)}>📥 Export</button>
        <button className="sm" style={{ marginLeft: 4, fontSize: 10 }} onClick={() => printDesignGroup(code, entries)}>🖨️ Print</button>
      </div>
      <div className="design-stage-body">
        {images.length > 0 && (
          <>
            <div style={{ fontSize: 11, fontWeight: 600, color: '#534AB7', marginBottom: 6 }}>All images for {name}</div>
            <div className="design-imgs-gallery" style={{ marginBottom: 12 }}>
              {images.map((img, i) => (
                <div key={i} className="gallery-img-card">
                  {isDeviceOnly(img.data) ? <DevicePhotoTile className="w-full h-[108px]" />
                    : <img loading="lazy" src={photoSrc(img)} alt={`${name} ${i + 1}`} onClick={() => lightbox.open(full, i)} />}
                  <div className="img-footer"><span className="img-num">#{i + 1}</span></div>
                </div>
              ))}
            </div>
          </>
        )}
        {entries.map(({ order, design }) => (
          <div key={`${order.id}-${design.id}`} className="design-sub-card">
            <div className="design-sub-head">
              <span className="design-order-badge">{order.orderId}</span>
              <span style={{ fontSize: 12, fontWeight: 600 }}>{order.client}</span>
              <span style={{ fontSize: 11, color: '#888', marginLeft: 'auto' }}>
                {design.varieties?.length ? qtyByUnitText([design]) : `${designTotalQty(design)} ${design.unit || 'pcs'}`} · Started {fmtDate(order.startDate)}
              </span>
            </div>
            <div className="stage-flow">
              {design.stages.map((s, i) => (
                <span key={i} style={{ display: 'contents' }}>
                  <span className={`stage-pill ${pillClass(order, design.stages, i)}`}>{s.status === 'done' ? '✓' : s.status === 'delayed' ? '!' : i + 1} {stageName(s)}</span>
                  {i < design.stages.length - 1 && <span className="stage-arrow">›</span>}
                </span>
              ))}
            </div>
            {(design.varieties?.length ?? 0) > 1 && (
              <div style={{ fontSize: 10, color: '#666', marginTop: 4 }}>
                {design.varieties!.map(v => (
                  <span key={v.id} style={{ background: '#f0efff', borderRadius: 4, padding: '2px 6px', marginRight: 4 }}>
                    {lineCode(design, v)}: {Object.values(v.sizes ?? {}).reduce((a, x) => a + (Number(x) || 0), 0)} {v.unit || design.unit || 'pcs'}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
