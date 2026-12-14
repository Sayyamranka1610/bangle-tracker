// ─── Core types — mirror the Phase 1 Firebase schema exactly ────────────────

export type Role = 'owner' | 'member' | 'worker';  // 'worker' is a legacy alias for 'member'
export type Priority = 'normal' | 'urgent' | 'critical';
export type BangleType = 'dye_gold' | 'cnc' | 'both';
export type AlertLevel = 'ok' | 'warn' | 'late' | 'done';
export type StageStatus = 'pending' | 'done' | 'delayed';
export type StageGroup = 'raw' | 'semi' | 'finished';

// ─── Stage template (from DEFAULT_STAGES) ────────────────────────────────────

export interface StageTemplate {
  id: string;       // 's1' – 's9'
  name: string;
  loc: string;
  days: number;
  urgDays: number;
  group: StageGroup;
}

// ─── Stage instance stored on a design ───────────────────────────────────────

export interface DesignStage {
  stageId: string;          // references StageTemplate.id
  // Inline copies from the template (stored on the stage in Phase 1)
  name?: string;
  loc?: string;
  group?: string;
  status: StageStatus;
  completionDate?: string;  // YYYY-MM-DD
  qty?: number;
  vendor?: string;
  stageNote?: string;
  days?: number;            // custom effDays override
}

// ─── Design image ─────────────────────────────────────────────────────────────

export interface DesignImage {
  data: string;   // base64 data URL or R2 URL
  hqData?: string; // full-quality version when Phase 1 stored one — preferred in the photo viewer
  name?: string;
}

// ─── Vendor-pipeline linkage (mirrors Phase 1's _coStage system) ────────────
// Lives on either a design (flat/CNC rows) or a variety (dye-gold rows) — the
// same fields Phase 1 calls "holder" fields, set via setCOPipeVo/setCOPlatingVo/
// upDesignVendor/upVarietyVendor/toggleCOStageRcvd. This is what ACTUALLY
// drives an order's production status — the design.stages[] 9-step checklist
// below is a separate, mostly-cosmetic per-row deadline badge, not this.
export interface VendorPipelineFields {
  pipeVendor?: string;       // vendor name, or '__own__' for in-house stock
  pipeVendorAt?: number;
  pipeReceived?: boolean;
  pipeReceivedAt?: number;
  assignedVendor?: string;   // karigar vendor name, or '__own__'
  assignedVendorAt?: number;
  karigarReceived?: boolean;
  karigarReceivedAt?: number;
  platingVendor?: string;
  platingVendorAt?: number;
  platingReceived?: boolean;
  platingReceivedAt?: number;
  importedToVOId?: string | null; // which VendorOrder this row was added to
  // Dispatch shortcut fields — set together by "mark complete", at EITHER the
  // design level (markDesignComplete, flat/CNC rows) or the variety level
  // (markVarietyDone, dye-gold rows) — both are real, independent toggles.
  receivedFromKarigar?: boolean;
  dispatchedToClient?: boolean;
  dispatchedAt?: number;
  done?: boolean;
  // ── Retail additions (Aug 2026) — all optional, older rows simply lack them ──
  // Free-text special request for this exact row ("wants lighter weight").
  // Surfaced as a tap-to-open badge; never silently truncated.
  note?: string;
  // Per-size quantities actually received back GOOD (after rejections).
  // The existing pipe/karigar/platingReceived booleans keep working exactly as
  // before — this is an extra detail layer, not a replacement.
  recvQty?: Record<string, number>;
  // Per-size quantities rejected by QC on arrival.
  rejQty?: Record<string, number>;
  // Production deliberately paused on this exact row (rate hold, client
  // changed mind, waiting on material...) — works identically on a customer
  // order OR vendor order, design OR variety holder. A required reason
  // (never blank) is the whole point: it shows up as a badge next to the
  // code so nobody has to ask why nothing's moving on that row.
  onHold?: boolean;
  holdReason?: string;
}

// ─── Variety (sub-design per code) ───────────────────────────────────────────

export interface DesignVariety extends VendorPipelineFields {
  // Karigar Tracker: quantity the karigar says is made, its log, queue order and date.
  kgDone?: number;
  kgLog?: KarigarLog[];
  kgSeq?: number;
  kgDue?: string;
  id: string;
  name: string;
  sizes: Record<string, number>;  // e.g. { "2/2": 50, "2/4": 100 }
  images?: DesignImage[];
  unit?: string;
  rate?: number;
  // Phase 1's per-row "received from vendor" tick (set on vendor-order varieties).
  received?: boolean;
  receivedAt?: number;
  // Customer order a vendor-order line was imported from.
  sourceCoId?: string;
}

// ─── Design embedded inside an order ─────────────────────────────────────────

export interface EmbeddedDesign extends VendorPipelineFields {
  id: string;
  name: string;
  code?: string;
  sizes?: Record<string, number>;  // aggregate across varieties
  sizesLocked?: boolean;
  images?: DesignImage[];
  varieties?: DesignVariety[];
  stages: DesignStage[];
  unit?: string;
  rate?: number;
  bangleType?: 'cnc';  // set only for CNC designs
}

// ─── Order ───────────────────────────────────────────────────────────────────

export interface Order {
  id: string;
  orderId: string;        // ORD-001 assigned by renumberOrders()
  createdAt: string;      // ISO string
  client: string;
  startDate: string;      // YYYY-MM-DD
  priority: Priority;
  notes?: string;
  bangleType: BangleType;
  designs: EmbeddedDesign[];
  attachedFile?: { name: string; type: string; data?: string } | null;
  archived?: boolean;
  archivedAt?: number;
  // ── Retail additions (Aug 2026) — all optional ──
  promisedDate?: string;   // YYYY-MM-DD — what you told the customer
  phone?: string;          // customer contact
  tags?: string[];         // cohorts, e.g. ["Exhibition Aug 2026", "Retail"]
}

// ─── Inventory ledger entry ───────────────────────────────────────────────────

export interface LedgerEntry {
  id: string;
  date: string;                 // YYYY-MM-DD
  designName?: string;
  designCode?: string;
  type: string;                 // raw_in | raw_out | raw_rejection | semi_in | ... | fin_rejection
  qty: number;
  qtyKg?: number;               // legacy field (always 0 in new entries)
  qtySets?: number;             // legacy field
  orderId?: string;
  vendor?: string;
  note?: string;
  source?: string;
  autoType?: string;
  stageRef?: { oi: number; di: number; si: number; groupId: string } | null;
  rejections?: number;
}

// ─── Audit log entry ──────────────────────────────────────────────────────────

export interface AuditEntry {
  id: string;
  ts: string;             // ISO string (Phase 1 field name)
  action: string;
  detail?: string;
  user?: string;
}

// ─── Vocabulary (autocomplete data) ──────────────────────────────────────────

export interface Vocabulary {
  clients?: string[];
  vendors?: string[];
  dnames?: string[];
  dcodes?: string[];
  units?: string[];
  // How many actual bangle pieces one unit contains (1 jotta = 4, 1 pair = 2,
  // ...) — owner-defined in Masters → Units. Needed to safely convert
  // quantities between units when linking a customer order in a different
  // unit onto an existing vendor-order row (see vendorWhoUtils.ts).
  unitPieces?: Record<string, number>;
}

// ─── Vendor orders ────────────────────────────────────────────────────────────

export type VendorStatus =
  | 'pending'
  | 'processing'
  | 'in_progress'
  | 'qa'
  | 'dispatched'
  | 'delivered';

export interface KarigarLog { id: string; n: number; at: number; ap: number; by: string; via: string; vb: string }

export interface VendorDesign {
  id: string;
  // Karigar Tracker: quantity the karigar says is made, its log, queue order and date.
  kgDone?: number;
  kgLog?: KarigarLog[];
  kgSeq?: number;
  kgDue?: string;
  name?: string;
  code?: string;
  sizesLocked?: boolean;
  sizes?: Record<string, number>;
  images?: DesignImage[];
  varieties?: DesignVariety[];
  unit?: string;
  rate?: number;
  // ── Retail additions (Aug 2026) ──
  // WHERE the pooled quantity came from. Without this, clubbing several
  // customers into one batch loses track of who is owed what — see
  // PoolSource below. Absent on every pre-existing vendor order, which is
  // fine: those were always one-order-to-one-vendor.
  sources?: PoolSource[];
  // Extra pieces deliberately made beyond customer demand, per size, tracked
  // in `extraUnit` (which can be a FINER unit than the row's own — "1 pair"
  // reads as a real quantity, "0.5 jotta" for the same amount looks like a
  // fraction of a piece). Supersedes the older bufferSizes/stockSizes split
  // (kept below, read-only, for vendor designs created before they were
  // merged into this one field — see vendorWhoUtils.ts's extraInRowUnit()).
  extraSizes?: Record<string, number>;
  extraUnit?: string;
  /** @deprecated superseded by extraSizes/extraUnit — still read for old data */
  bufferSizes?: Record<string, number>;  // cover for rejections
  /** @deprecated superseded by extraSizes/extraUnit — still read for old data */
  stockSizes?: Record<string, number>;   // speculative / for stock
  // Phase 1's per-row "received" tick + when. Production data has 400+ of
  // these; Phase 2 reads them and also writes them when a row's quantities
  // are fully back, so both apps agree about what is still outstanding.
  received?: boolean;
  receivedAt?: number;
  // What the vendor actually returned for this line, per size (cumulative
  // across several part-deliveries).
  recvQty?: Record<string, number>;
  rejQty?: Record<string, number>;
  // Same Hold concept as VendorPipelineFields (Sept 2026) — a VendorDesign
  // isn't part of that shared interface, so repeated here rather than
  // reshaping the type hierarchy for two fields.
  onHold?: boolean;
  holdReason?: string;
  // True once this row's own quantity has been treated as independent of
  // its linked customers — set the first time a customer is linked to a row
  // that had a non-zero quantity but no sources yet (i.e. it was typed by
  // hand or created before the multi-customer system existed, never built
  // by Pooling). A genuinely Pooling-built row is defined AS the sum of its
  // sources and is never flagged this way — linking/unlinking there
  // continues to grow/shrink the row exactly as before. See
  // vendorWhoUtils.ts's addSourcesToVendorDesign() for the real bug this
  // fixed: linking a customer to a manually-typed row used to silently ADD
  // their quantity on top of the number already there.
  manualSizes?: boolean;
  sourceCoId?: string;
  sourceCoNum?: string;
}

// One customer's contribution to a pooled vendor-order line.
export interface PoolSource {
  orderDbId: string;         // Order.id
  orderLabel: string;        // ORD-014 / RET-003, for display
  client: string;
  designId: string;
  varietyId: string | null;  // null = flat/CNC row
  sizes: Record<string, number>;  // already converted into the vendor row's own unit
  // The customer's own unit and sizes BEFORE conversion — kept for audit and
  // so vendorWhoUtils.ts's finerUnitFor() can offer Extra in whichever unit
  // among the row's own and its real contributors' is more natural.
  origUnit?: string;
  origSizes?: Record<string, number>;
}

// ─── Finished-goods stock ─────────────────────────────────────────────────────
// Created by the retail work (Aug 2026). Phase 1 has an empty `stockItems`
// array that was never used; this is a fresh, real implementation.
export interface StockItem {
  id: string;
  code: string;
  name: string;
  family?: string;
  finish?: string;
  sizes: Record<string, number>;
  images?: DesignImage[];
  updatedAt: number;
}

export type VendorOrderType = 'pipe' | 'karigar' | 'plating';

export interface VendorOrder {
  id: string;
  orderId: string;          // VORD-01, VORD-02...
  vendor: string;
  type?: VendorOrderType;   // defaults to 'karigar' when absent (Phase 1 behavior)
  startDate: string;        // YYYY-MM-DD
  deliveryDate?: string;    // YYYY-MM-DD — absence means no deadline
  priority: Priority;
  status: VendorStatus;
  notes?: string;
  designs?: VendorDesign[];
  bangleType?: 'dye_gold' | 'cnc' | 'both';
  attachedFile?: { name: string; data: string } | null;
  // Phase 1 "📦 Archive": hidden from the active list but kept for analytics.
  // 140 of the 225 production vendor orders carry this.
  archived?: boolean;
  archivedAt?: number;
  createdAt?: number;
  // "Sent to vendor" tracking (lib/vendorSend.ts). madeAt is only set on orders
  // created after the feature existed, so older ones are never flagged.
  madeAt?: number;
  sentAt?: number;
  sentBy?: string;
  sentVia?: 'whatsapp' | 'manual';
}

// ─── Top-level appData stored at /appData in Firebase ────────────────────────

export interface AppData {
  /** Karigar Tracker: what each karigar last said on the phone. */
  kgMeta?: { said: Record<string, { at: number; text: string; by: string }> };
  orders?: Order[];
  vendorOrders?: VendorOrder[];
  invLedger?: LedgerEntry[];
  auditLog?: AuditEntry[];
  vocabulary?: Vocabulary;
  vocabularyManual?: Vocabulary;
  vendorTypes?: Record<string, VendorOrderType>; // vendor name -> default segment (Masters page)
  // ── Retail additions (Aug 2026) — all optional ──
  designFamilies?: Record<string, string>; // UPPERCASED design code -> family name
  familyNotes?: Record<string, string>;    // family name -> standing notes
  stockItems?: StockItem[];                // finished-goods stock
  // ── Follow-up ledger ("Kya Bola?", Sept 2026) — see lib/followUpUtils.ts ──
  // Per-entity scheduling state, keyed by a stable "kind:id:ruleKey" string.
  followUps?: Record<string, FollowUpEntry>;
  // Append-only record of every response ever submitted, bounded to a
  // rolling 90-day window (older entries are dropped on each write).
  followUpLog?: FollowUpLogEntry[];
}

// ─── Follow-up ledger ("Kya Bola?") ───────────────────────────────────────────
// See lib/followUpUtils.ts for the rules engine that reads/writes these.

export interface FollowUpEntry {
  firstSeenAt: number;
  lastFollowUpAt: number | null;
  timesFollowedUp: number;
  nextDueOverride?: number;
  overrideKind?: 'promised_date' | 'retry_tomorrow';
  promisedDate?: string;
}

export interface FollowUpLogEntry {
  key: string;
  ruleKey: string;
  kind: 'vo' | 'co';
  vendor: string | null;
  title: string;
  subtitle: string;
  reasonKey: string;
  reasonLabel: string;
  detail: string;
  loggedBy: string;
  loggedAt: number;
}

// ─── Edit lock ───────────────────────────────────────────────────────────────

// Shared with the current app (bangle_v19.html) — do not change the shape.
export interface EditLock {
  user: string;
  deviceId: string;
  lockedAt: string;
  heartbeat: string;
}

export interface AccessRequest {
  fromDevice: string;
  fromUser: string;
  toDevice: string;
  requestedAt: string;
  status: 'pending';
}

// ─── Auth session ─────────────────────────────────────────────────────────────

export interface Session {
  username: string;
  role: Role;
  token: string;
  deviceId: string;
  /** Dev preview only: never takes the edit lock. */
  viewOnly?: boolean;
}
