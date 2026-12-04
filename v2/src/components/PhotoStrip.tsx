import type { DesignImage } from '../types';
import { useLightbox } from './lightboxContext';

// Small thumbnail strip + "add from library" button — shared by the design
// header (flat/CNC images) and each variety row (dye-gold images).
export default function PhotoStrip({ images, viewAll, canEdit, onAdd, onRemove }: {
  images: DesignImage[];
  /** Photos the viewer pages through when one is clicked — defaults to `images`. A design-level strip passes
   *  its own photos plus every variety's, like Phase 1's openDesignImgsLb. */
  viewAll?: DesignImage[];
  canEdit: boolean;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const lightbox = useLightbox();
  const gallery = viewAll ?? images;
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {images.map((img, i) => (
        <div key={i} className="relative group flex-shrink-0">
          <img src={img.data} alt={img.name ?? ''} title={`${img.name || 'Photo'} — click to enlarge`}
            onClick={() => lightbox.open(gallery.map(g => g.hqData || g.data), Math.max(0, gallery.indexOf(img)))}
            className="w-9 h-9 rounded-[5px] object-cover border border-[#AFA9EC] cursor-zoom-in hover:brightness-95 transition-[filter]" />
          {canEdit && (
            <button onClick={() => onRemove(i)} title="Remove photo"
              className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-red-500 text-white text-[8px] leading-none flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">✕</button>
          )}
        </div>
      ))}
      {canEdit && (
        <button onClick={onAdd} title="Add photo from library or upload new"
          className="w-9 h-9 rounded-[5px] border border-dashed border-black/20 text-[#1a1916]/55 hover:text-[#1a1916] hover:border-black/30 flex items-center justify-center text-sm flex-shrink-0 transition-colors">+</button>
      )}
    </div>
  );
}

