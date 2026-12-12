import type { DesignImage } from '../types';

/** A photo that was never uploaded: it lives only in one device's local storage. */
export function isDeviceOnly(src: string | null | undefined): boolean {
  return !!src && src.startsWith('__IDB__');
}

/** The best source that can actually be shown, or '' when there is none here. */
export function photoSrc(img: DesignImage, full = false): string {
  const list = full ? [img.hqData, img.data] : [img.data, img.hqData];
  return list.find(s => typeof s === 'string' && !!s && !isDeviceOnly(s)) ?? '';
}
