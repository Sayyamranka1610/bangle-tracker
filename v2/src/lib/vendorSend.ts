import type { VendorOrder } from '../types';
import { isVoDone } from './vendorUtils';

// "Sent to vendor / not sent" tracking (Phase 1 7ed1a91). Field names match
// Phase 1 exactly, since both apps share the same data. Only orders created
// after the feature existed carry `madeAt`, so older ones are never flagged.

export type SentVia = 'whatsapp' | 'manual';

/** Call on every newly created vendor order. */
export function markNewVendorOrder(vo: VendorOrder): VendorOrder {
  const next = { ...vo, madeAt: Date.now() };
  delete next.sentAt;
  delete next.sentBy;
  delete next.sentVia;
  return next;
}

export function isAwaitingSend(vo: VendorOrder): boolean {
  return !!(vo.madeAt && !vo.sentAt && !vo.archived && !isVoDone(vo));
}

/** PDF file name / print title: VENDOR NAME_VORD-156 */
export function vendorPdfName(vo: VendorOrder): string {
  return `${vo.vendor || 'Vendor'}_${vo.orderId || ''}`.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
}

export function sentWhen(ms: number): string {
  return new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
