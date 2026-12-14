import type { DesignImage } from '../../types';
import { useLightbox } from '../lightboxContext';
import { photoSrc } from '../../lib/photoUtils';
import DevicePhotoTile from '../DevicePhotoTile';

// Photos the way the current app shows them in a designs table: a large labelled
// strip above the table, and small thumbnails with x and + inside each row.

export function GroupGallery({ photos }: { photos: { img: DesignImage; label: string }[] }) {
  const lightbox = useLightbox();
  const shown = photos.filter(p => photoSrc(p.img));
  if (!shown.length) return null;
  const full = shown.map(p => photoSrc(p.img, true));
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: '10px 12px 4px' }}>
      {shown.map((p, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <img loading="lazy" src={photoSrc(p.img)} alt={p.label} onClick={() => lightbox.open(full, i)}
            style={{ width: 100, height: 100, objectFit: 'cover', borderRadius: 8, border: '1.5px solid #AFA9EC', cursor: 'zoom-in', boxShadow: '0 2px 6px rgba(83,74,183,.12)' }} />
          <span style={{ fontSize: 10, fontWeight: 600, color: '#3C3489', maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.label}</span>
        </div>
      ))}
    </div>
  );
}

// Customer orders draw a small round x on the photo's corner; vendor orders a button beside it.
const cornerCross = { position: 'absolute', top: 3, right: 3, width: 12, height: 12, borderRadius: '50%', background: '#fff', color: '#555', border: '1px solid #ddd', boxShadow: '0 1px 3px rgba(0,0,0,.3)', fontSize: 7, lineHeight: '12px', padding: 0, fontWeight: 700, zIndex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' } as const;

export function RowThumbs({ images, label, canEdit, onAdd, onRemove, corner }: {
  images: DesignImage[];
  label?: string;
  canEdit: boolean;
  onAdd: () => void;
  onRemove: (index: number) => void;
  corner?: boolean;
}) {
  const lightbox = useLightbox();
  const full = images.map(g => photoSrc(g, true)).filter(Boolean);
  return (
    <div className="variety-img-cell">
      {images.map((img, i) => {
        const src = photoSrc(img);
        return (
          <span key={i} style={corner ? { position: 'relative', display: 'inline-block', flexShrink: 0 } : { display: 'contents' }}>
            {src
              ? <img loading="lazy" className="variety-thumb" src={src} alt={label ?? ''} onClick={() => lightbox.open(full, Math.max(0, full.indexOf(photoSrc(img, true))))} />
              : <DevicePhotoTile />}
            {canEdit && <button type="button" tabIndex={-1} className={corner ? 'no-print' : 'del-img no-print'} style={corner ? cornerCross : { width: 'auto' }} title="Remove photo" onClick={() => onRemove(i)}>✕</button>}
          </span>
        );
      })}
      {canEdit && (
        <button type="button" tabIndex={-1} className="variety-img-add no-print" title="Choose from library or upload new photo" onClick={onAdd}>
          <span style={{ fontSize: 16, lineHeight: 1 }}>+</span>
        </button>
      )}
    </div>
  );
}
