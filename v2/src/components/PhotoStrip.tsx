import type { DesignImage } from '../types';
import { useLightbox } from './lightboxContext';
import { photoSrc } from '../lib/photoUtils';
import DevicePhotoTile from './DevicePhotoTile';

// Labelled photo gallery + "add from library" button — shared by the design
// header (flat/CNC images), each variety row (dye-gold images) and the vendor
// order tables.
export default function PhotoStrip({ images, viewAll, label, canEdit, onAdd, onRemove }: {
  images: DesignImage[];
  /** Photos the viewer pages through when one is clicked — defaults to `images`. A design-level strip passes
   *  its own photos plus every variety's, like Phase 1's openDesignImgsLb. */
  viewAll?: DesignImage[];
  /** Caption used when a photo has no name of its own (usually the design code). */
  label?: string;
  canEdit: boolean;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const lightbox = useLightbox();
  const gallery = (viewAll ?? images).filter(g => photoSrc(g, true));
  return (
    <div className={`flex items-start gap-2 flex-wrap ${canEdit && images.length ? 'min-w-[156px]' : 'min-w-[100px]'}`}>
      {images.map((img, i) => {
        const src = photoSrc(img);
        const caption = (img.name || '').replace(/\.(jpe?g|png|webp)$/i, '') || label || '';
        return (
          <figure key={i} className="relative group flex-shrink-0 w-[100px]">
            {src ? (
              <img src={src} alt={caption} loading="lazy" title={`${caption || 'Photo'} — click to enlarge`}
                onClick={() => lightbox.open(gallery.map(g => photoSrc(g, true)), Math.max(0, gallery.indexOf(img)))}
                className="w-[100px] h-[100px] rounded-lg object-cover border-[1.5px] border-[#AFA9EC] cursor-zoom-in hover:brightness-95 transition-[filter]" />
            ) : <DevicePhotoTile />}
            {caption && <figcaption className="text-[11px] font-semibold text-[#3C3489] text-center truncate mt-0.5" title={caption}>{caption}</figcaption>}
            {canEdit && (
              <button onClick={() => onRemove(i)} title="Remove photo"
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-500 text-white text-[10px] leading-none flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity">✕</button>
            )}
          </figure>
        );
      })}
      {canEdit && (
        <button onClick={onAdd} title="Add photo from library or upload new"
          className={`${images.length ? 'w-12 h-[100px]' : 'w-12 h-12'} rounded-lg border border-dashed border-black/20 text-[#1a1916]/55 hover:text-[#1a1916] hover:border-black/30 flex items-center justify-center text-lg flex-shrink-0 transition-colors`}>+</button>
      )}
    </div>
  );
}
