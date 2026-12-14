import type { VendorOrder } from '../types';
import { buildVendorPrintDocument } from './vendorPrintUtils';
import { vendorPdfName } from './vendorSend';
import { photoSrc } from './photoUtils';

// ─── Vendor order → real PDF file (port of the current app's "📲 WhatsApp" build) ──
// The PDF is drawn from the SAME layout as the Print button. Nothing is saved to
// the database. The two libraries are the same versions the current app uses and
// are only downloaded when someone actually sends an order.

const LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
];

type Html2Canvas = (el: HTMLElement, options: Record<string, unknown>) => Promise<HTMLCanvasElement>;
interface Pdf {
  addPage(): void;
  addImage(data: string, format: string, x: number, y: number, w: number, h: number): void;
  output(type: 'blob'): Blob;
  getNumberOfPages(): number;
}
type PdfWindow = Window & {
  html2canvas?: Html2Canvas;
  jspdf?: { jsPDF: new (options: Record<string, unknown>) => Pdf };
};

let libs: Promise<unknown> | null = null;
function loadLibs(): Promise<unknown> {
  if (!libs) {
    libs = Promise.all(LIBS.map(src => new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => { s.remove(); reject(new Error('Could not load the PDF tools')); };
      document.head.appendChild(s);
    }))).catch(e => { libs = null; throw e; });
  }
  return libs;
}

const W = 890;                              // page width in screen pixels
const PAGE_H = Math.floor((W * 287) / 200); // A4 minus 5 mm margins

/** Photos that only exist on another device cannot go into the file. */
function deviceOnlyPhotos(vo: VendorOrder): number {
  return (vo.designs ?? [])
    .flatMap(d => [...(d.images ?? []), ...(d.varieties ?? []).flatMap(v => v.images ?? [])])
    .filter(i => !photoSrc(i, true)).length;
}

export interface VendorPdf { file: File; pages: number; missing: number }

export async function buildVendorPdf(vo: VendorOrder): Promise<VendorPdf> {
  await loadLibs();
  const { html2canvas, jspdf } = window as PdfWindow;
  if (!html2canvas || !jspdf) throw new Error('Could not load the PDF tools');
  const name = vendorPdfName(vo);
  const frame = document.createElement('iframe');
  frame.style.cssText = `position:fixed;left:-12000px;top:0;width:${W}px;height:${PAGE_H}px;border:0;visibility:hidden`;
  document.body.appendChild(frame);
  try {
    const d = frame.contentDocument!;
    // Photos must be fetched with permission headers, otherwise they cannot be
    // drawn into the file. "?pdf=1" skips a copy cached without that permission.
    const html = buildVendorPrintDocument([vo], name, { internal: false, photos: 'top' })
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<img\b/gi, '<img crossorigin="anonymous"')
      .replace(/(src=")(https:\/\/pub-[a-z0-9]+\.r2\.dev\/[^"?]+)(")/gi, '$1$2?pdf=1$3');
    d.open(); d.write(html); d.close();
    const st = d.createElement('style');
    st.textContent = `html{background:#fff}body{width:${W}px;box-sizing:border-box;background:#fff}.print-toolbar{display:none!important}`;
    d.head.appendChild(st);

    const imgs = [...d.images];
    await Promise.all(imgs.map(i => i.complete ? null : new Promise(r => {
      i.onload = i.onerror = () => r(null);
      setTimeout(() => r(null), 25000);
    })));
    const missing = imgs.filter(i => !i.naturalWidth).length + deviceOnlyPhotos(vo);

    // Cut pages only between rows / photos, never through one.
    const total = Math.ceil(d.body.scrollHeight);
    frame.style.height = `${total}px`;
    const blocks = [...d.querySelectorAll('tr,h1,h2,h3,p,figure,img,[style*="break-inside:avoid"]')]
      .map(el => { const r = el.getBoundingClientRect(); return [Math.floor(r.top), Math.ceil(r.bottom)]; })
      .filter(([a, b]) => b > a && b - a < PAGE_H);
    const cuts = [0];
    while (total - cuts[cuts.length - 1] > PAGE_H) {
      const from = cuts[cuts.length - 1];
      let cut = from + PAGE_H, moved = true;
      while (moved) {
        moved = false;
        for (const [a, b] of blocks) if (a < cut && b > cut && a > from + 200) { cut = a; moved = true; }
      }
      cuts.push(cut);
    }
    cuts.push(total);

    const pdf = new jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    for (let p = 0; p < cuts.length - 1; p++) {
      const h = cuts[p + 1] - cuts[p];
      if (h < 4) continue;
      const cv = await html2canvas(d.body, {
        y: cuts[p], height: h, width: W, windowWidth: W, windowHeight: total,
        scale: 1.6, useCORS: true, backgroundColor: '#ffffff', logging: false, imageTimeout: 25000,
      });
      if (p) pdf.addPage();
      pdf.addImage(cv.toDataURL('image/jpeg', 0.86), 'JPEG', 5, 5, 200, (200 * h) / W);
      cv.width = cv.height = 0; // free memory at once
    }
    const file = new File([pdf.output('blob')], `${name}.pdf`, { type: 'application/pdf' });
    return { file, pages: pdf.getNumberOfPages(), missing };
  } finally {
    frame.remove();
  }
}
