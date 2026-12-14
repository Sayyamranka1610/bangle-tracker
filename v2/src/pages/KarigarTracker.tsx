import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useApp } from '../store/AppContext';
import { useLightbox } from '../components/lightboxContext';
import { useKarigar } from '../components/karigar/KarigarSync';
import { buildAuditLog } from '../lib/auditUtils';
import { karigarHistory } from '../lib/karigarHistoryUtils';
import { familyOf } from '../lib/familyUtils';
import { kgDelete, kgPatch, kgPut, KARIGAR_PAGE_URL } from '../lib/karigarDb';
import {
  DAY, REMIND_DAYS, applyOne, bucketOf, candidates, cap1, editRows, isNumUpd, kRows, linkOf, madeList, num, num2,
  etaList, openRows, options, pendFor, pipeList, pipeTitle, todayIN, qList, r2, undoDone, updList, vendorStats,
  type KRow, type KStat, type Similar, type UpdRef,
} from '../lib/karigarTracker';
import type { AppData } from '../types';
import './karigarTracker.css';

type Sub = 'board' | 'review' | 'made' | 'pipe' | 'eta' | 'queue' | 'vo' | 'ai' | 'calls' | 'links';

const SAID = ['Maal bana, update diya', 'Kal bhejega', 'Phone nahi utha', 'Kaarigar kam hain', 'Machine kharab', 'Maal / pipe nahi aaya'];
const FLAG_TEXT: Record<string, string> = { kam: '👷 Kaarigar kam hain', mach: '🔧 Machine kharab', maal: '📦 Maal / pipe nahi aaya' };
const dayText = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const shortDate = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function newToken() {
  const a = crypto.getRandomValues(new Uint8Array(24));
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(a, x => c[x % c.length]).join('');
}

const Chip = ({ k, children, onClick }: { k: 'g' | 'o' | 'r' | 'n' | 'p' | 'y'; children: ReactNode; onClick?: () => void }) =>
  <span className={`kg-chip kg-${k}`} style={onClick ? { cursor: 'pointer' } : undefined} onClick={onClick}>{children}</span>;

function Copy({ text, label }: { text: () => string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="kg-btn" onClick={() => {
      const t = text();
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(t).then(() => setDone(true), () => prompt('Copy karo:', t));
      else prompt('Copy karo:', t);
    }}>{done ? '✓ Copy ho gaya' : label}</button>
  );
}

function Thumb({ r, large }: { r: { img: string }; large?: boolean }) {
  const lightbox = useLightbox();
  const cls = `kg-th${large ? ' kg-lg' : ''}`;
  if (!r.img) return <div className={`${cls} kg-none`}>PHOTO NAHI</div>;
  return <img className={cls} loading="lazy" src={r.img} alt="" onClick={() => lightbox.open([r.img])}
    onError={e => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }} />;
}

function Links({ r }: { r: KRow }) {
  if (!r.srcs.length) return <Chip k="n">Stock / seedha</Chip>;
  return <>{r.srcs.map((s, i) => <span key={i}><Chip k="p">{s.o}</Chip> <span className="kg-sub">{s.c}</span> </span>)}</>;
}

function LastChip({ s }: { s: KStat }) {
  if (!s.lines) return null;
  if (!s.last) return <Chip k="r">kabhi nahi aaya</Chip>;
  const d = Math.floor((Date.now() - s.last) / DAY);
  if (d <= 0) return <Chip k="g">Aaj aaya</Chip>;
  if (d === 1) return <Chip k="o">Kal aaya</Chip>;
  return <Chip k="r">{d} din se nahi</Chip>;
}

const Modal = ({ children, onClose }: { children: ReactNode; onClose: () => void }) => (
  <div className="kg-ov" onClick={e => e.target === e.currentTarget && onClose()}><div className="kg-modal">{children}</div></div>
);

export default function KarigarTracker() {
  const { state, saveAppData, showToast } = useApp();
  const { data, session, hasLock } = state;
  const { links, upd, setLinks, addUpd, removeUpd, publish } = useKarigar();
  const navigate = useNavigate();

  const [sub, setSub] = useState<Sub>('board');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [filt, setFilt] = useState<Record<string, string>>({});
  const [voMore, setVoMore] = useState(40);
  const [aiMore, setAiMore] = useState(12);
  const [aiSel, setAiSel] = useState<Record<string, number>>({});
  const [queueOf, setQueueOf] = useState('');
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [entry, setEntry] = useState<string | null>(null);
  const [split, setSplit] = useState<{ code: string; q: Record<string, number> } | null>(null);
  const [similar, setSimilar] = useState<Similar | null>(null);

  useEffect(() => {
    if (sub !== 'ai' || similar) return;
    fetch('/karigar-similar.json').then(r => r.ok ? r.json() : {}).then(setSimilar, () => setSimilar({}));
  }, [sub, similar]);

  const rows = useMemo(() => kRows(data), [data]);
  const st = useMemo(() => vendorStats(data, rows, links, upd), [data, rows, links, upd]);
  const pend = useMemo(() => pendFor(upd), [upd]);
  const nums = updList(upd).filter(isNumUpd);
  const pipes = pipeList(rows, upd);
  const made = madeList(rows, upd);
  const etas = etaList(rows, upd);
  const nLate = etas.filter(x => x.e?.date && x.e.date < todayIN()).length;
  const byKey = useMemo(() => new Map(rows.map(r => [r.key, r])), [rows]);
  const list = Object.values(st).sort((a, b) => b.pcs - a.pcs);

  if (session?.role !== 'owner') return <Navigate to="/orders" replace />;
  const user = session.username;

  // ─── saving ───────────────────────────────────────────────────────────────
  function canWrite() {
    if (!hasLock) showToast('🔒 Abhi edit access nahi hai — pehle access lo, phir approve karo', 'error');
    return hasLock;
  }
  async function save(patch: Partial<AppData>, action: string, detail: string) {
    await saveAppData({ ...patch, auditLog: buildAuditLog(action, detail, user, data.auditLog ?? []) }, { immediate: true });
  }
  const said = (vendor: string, text: string) =>
    ({ said: { ...data.kgMeta?.said, [vendor]: { at: Date.now(), text, by: user } } });

  // ─── review ───────────────────────────────────────────────────────────────
  async function approve(items: UpdRef[], override?: number) {
    if (!canWrite()) return;
    let next: AppData = data;
    const done: UpdRef[] = [], bad: string[] = [], completed: string[] = [], log: string[] = [];
    let last = '';
    for (const x of items) {
      const res = applyOne(kRows(next), x, items.length === 1 && override != null ? override : null, user);
      if (!res.ok) { bad.push(`${res.row ? res.row.code : '?'}: ${res.msg}`); continue; }
      done.push(x);
      if (res.already) continue;
      next = { ...next, vendorOrders: editRows(next, [{ row: res.row, fields: res.fields }]) };
      log.push(`${res.row.vendor} · ${res.row.code} (${res.row.voId}): +${num2(res.n)} ${res.row.unit} (${x.u.via === 'caller' ? 'caller ' + (x.u.by || '') : 'karigar link'})`);
      last = `➕ ${res.row.code}: +${num2(res.n)} ${res.row.unit} jud gaya`;
      if (res.completed) { completed.push(res.row.code); last = `🏭 ${res.row.code} karigar ke yahan poora — "Ban gaya" list mein. Order nahi badla.`; }
    }
    if (log.length) await save({ vendorOrders: next.vendorOrders }, 'Karigar update', log.join(' | '));
    for (const x of done) await removeUpd(x);
    if (items.length === 1) showToast(bad.length ? '⚠ ' + bad[0] : last || '✔ Lag gaya', bad.length ? 'error' : 'success');
    else showToast(`✔ ${done.length} update lag gaye${completed.length ? ` · ${completed.length} design karigar ke yahan poore` : ''}${bad.length ? ` · ${bad.length} nahi lage — dekho` : ''}`, bad.length ? 'error' : 'success');
    publish();
  }

  async function reject(x: UpdRef) {
    if (!canWrite()) return;
    const r = byKey.get(x.u.key!);
    await removeUpd(x);
    await save(r ? { kgMeta: said(r.vendor, 'Update galat laga — dobara poochna hai') } : {},
      'Karigar update rejected', `${r ? `${r.vendor} · ${r.code}` : x.u.key}: ${num2(Number(x.u.n))} (${x.u.via || ''})`);
    showToast('↩ Update hata diya — change nahi hua. Calls mein "dobara poocho" aa gaya.', 'info');
  }

  async function sendBack(r: KRow) {
    if (!canWrite() || !confirm(`${r.vendor} · ${pipeTitle(r)} — ye abhi nahi bana? Unke link par wapas aa jayega.`)) return;
    await save({ vendorOrders: editRows(data, [{ row: r, fields: undoDone(r) }]) },
      'Karigar update rejected', `${r.vendor} · ${pipeTitle(r)} (${r.voId}): "poora" wapas link par bheja`);
    for (const x of updList(upd).filter(x => isNumUpd(x) && x.u.key === r.key)) await removeUpd(x);
    showToast('↩ Link par wapas bhej diya', 'info');
  }

  async function pipeDone(x: UpdRef & { r: KRow }) {
    if (!canWrite()) return;
    await removeUpd(x);
    await save({}, 'Karigar pipe', `${x.r.vendor} · ${pipeTitle(x.r)} (${x.r.voId}): pipe de diya`);
    showToast('✓ Pipe list se hata diya', 'success');
  }

  // ─── queue ────────────────────────────────────────────────────────────────
  async function move(q: KRow[], key: string, pos: number) {
    const i = q.findIndex(r => r.key === key);
    const p = Math.max(1, Math.min(q.length, Math.round(pos) || 0));
    if (i < 0 || !Math.round(pos) || p === i + 1 || !canWrite()) return;
    const next = [...q];
    const [r] = next.splice(i, 1);
    next.splice(p - 1, 0, r);
    await saveAppData({ vendorOrders: editRows(data, next.map((row, n) => ({ row, fields: { kgSeq: n + 1 } }))) }, { immediate: true });
    publish();
  }
  async function setDue(r: KRow, val: string) {
    if (!canWrite()) return;
    await saveAppData({ vendorOrders: editRows(data, [{ row: r, fields: { kgDue: /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : undefined } }]) }, { immediate: true });
    publish();
  }

  // ─── links ────────────────────────────────────────────────────────────────
  async function makeLink(v: string) {
    if (!canWrite()) return;
    const old = linkOf(links, v);
    if (old && !confirm(`${v} ka purana link band ho jayega (jo link unhe bheja tha wo kaam nahi karega). Naya banaye?`)) return;
    try {
      const next = { ...links };
      if (old) {
        await kgPatch(`karigarLinks/${old.t}`, { active: false });
        await kgDelete(`karigarWork/${old.t}`);
        next[old.t] = { ...next[old.t], active: false };
      }
      const t = newToken();
      const rec = { vendor: v, active: true, createdAt: Date.now(), createdBy: user };
      await kgPut(`karigarLinks/${t}`, rec);
      next[t] = rec;
      setLinks(() => next);
      await save({}, 'Karigar link', `${v}: naya link banaya${old ? ' (purana band)' : ''}`);
      await publish(true, next);
      showToast(`🔗 ${v} ka link ban gaya`, 'success');
    } catch (e) { console.warn(e); showToast('Link nahi bana — net check karo', 'error'); }
  }
  async function revoke(v: string) {
    const l = linkOf(links, v);
    if (!l || !canWrite() || !confirm(`${v} ka link band kar de? Unke phone par kaam dikhna band ho jayega.`)) return;
    try {
      await kgPatch(`karigarLinks/${l.t}`, { active: false });
      await kgDelete(`karigarWork/${l.t}`);
      setLinks(x => ({ ...x, [l.t]: { ...x[l.t], active: false } }));
      await save({}, 'Karigar link', `${v}: link band kiya`);
      showToast('Link band ho gaya', 'info');
    } catch { showToast('Nahi hua — net check karo', 'error'); }
  }
  const linkUrl = (v: string) => `${KARIGAR_PAGE_URL}?t=${linkOf(links, v)?.t}`;

  const openVO = (v: string) => navigate('/vendors', { state: { search: v } });

  // ─── views ────────────────────────────────────────────────────────────────
  const tabs: [Sub, string][] = [
    ['board', '1. Kiske paas kitna kaam'], ['review', `2. Review${nums.length ? ` (${nums.length})` : ''}`],
    ['made', `🏭 Ban gaya${made.length ? ` (${made.length})` : ''}`], ['pipe', `📦 Pipe chahiye${pipes.length ? ` (${pipes.length})` : ''}`],
    ['eta', `📅 Delivery${nLate ? ` (${nLate} late)` : ''}`], ['queue', '🗓 Kaam ka kram'], ['vo', '3. Vendor order-wise'], ['ai', '4. 🤖 Kisko kya do'], ['calls', '5. Reminder'], ['links', '6. 🔗 Links'],
  ];

  function board() {
    const act = list.filter(s => s.lines > 0);
    const tot = act.reduce((a, s) => a + s.pcs, 0), totL = act.reduce((a, s) => a + s.lines, 0);
    const mx = Math.max(1, ...act.map(s => s.pcs));
    const nounit = act.reduce((a, s) => a + s.nounit, 0);
    return (
      <>
        <div className="kg-stats">
          <div className="kg-stat"><b>{list.length}</b><span>Karigar</span></div>
          <div className="kg-stat"><b>{num(totL)}</b><span>Khule design lines</span></div>
          <div className="kg-stat"><b>{num(tot)}</b><span>Kul pieces baaki</span></div>
          <div className="kg-stat"><b>{list.filter(s => !s.lines).length}</b><span>Khaali (koi kaam nahi)</span></div>
          <div className="kg-stat" style={{ cursor: 'pointer' }} onClick={() => setSub('review')}><b>{nums.length}</b><span>Review baaki →</span></div>
        </div>
        <div className="kg-card">
          <div className="kg-sub" style={{ marginBottom: 6 }}>
            Sirf yeh dikhata hai ki <b>abhi kiske paas kitna kaam laga hai</b> (design lines aur pieces) — taaki aap barabari se tay karo. Koi capacity / din / free-date nahi. Pieces mein: jotta = 4, pair = 2 (aapke Masters → Units se).
            {nounit > 0 && <b style={{ color: '#B71C1C' }}> {nounit} line ki unit set nahi hai — Masters → Units mein set karo, tab tak ye pieces mein nahi gini.</b>}
          </div>
          <div className="kg-row kg-hd"><span>Karigar</span><span>Pieces baaki</span><span>Design lines</span><span>Share</span><span>Last update</span><span /></div>
          {list.map(s => {
            const f = filt[s.name] || 'all';
            const ls = s.rows.filter(r => f === 'all' || (f === 'photo' && r.issue === 'photo') || (f === 'rev' && pend[r.key]));
            return (
              <div key={s.name}>
                <div className="kg-row" onClick={() => setOpen(o => ({ ...o, [s.name]: !o[s.name] }))}>
                  <span><b>{s.name}</b></span>
                  <span><div className="kg-ld"><i style={{ width: `${s.pcs ? Math.max(2, s.pcs / mx * 100) : 0}%` }} /></div><div className="kg-sub"><b>{num(s.pcs)}</b> pcs</div></span>
                  <span><b>{s.lines}</b> <span className="kg-sub">lines{s.noimg > 0 && <> · <span style={{ color: '#B71C1C' }}>{s.noimg} bina photo</span></>}</span></span>
                  <span>{s.lines ? `${tot ? Math.round(s.pcs / tot * 100) : 0}% of kul` : <Chip k="p">Khaali</Chip>}</span>
                  <span><LastChip s={s} /></span>
                  <span>{open[s.name] ? '▲' : '▼'}</span>
                </div>
                {open[s.name] && (
                  <div className="kg-lines">
                    <div className="kg-fl" style={{ marginTop: 0 }}>
                      <Chip k={f === 'all' ? 'p' : 'n'} onClick={() => setFilt(x => ({ ...x, [s.name]: 'all' }))}>Sab {s.rows.length}</Chip>
                      <Chip k={f === 'rev' ? 'p' : 'n'} onClick={() => setFilt(x => ({ ...x, [s.name]: 'rev' }))}>Review baaki</Chip>
                      {s.noimg > 0 && <Chip k="r" onClick={() => setFilt(x => ({ ...x, [s.name]: 'photo' }))}>⚠ Bina photo {s.noimg}</Chip>}
                    </div>
                    {s.noimg > 0 && <div className="kg-eff kg-bad">⚠ {s.noimg} line mein photo (cloud par) nahi hai — karigar ko ye <b>bina photo</b> ke dikhengi. Vendor Orders mein photo lagao to pehchan aasaan hogi.</div>}
                    <div className="kg-scroll">
                      {ls.map(r => (
                        <div key={r.key} className="kg-ln">
                          <Thumb r={r} />
                          <div>
                            <b>{r.code}</b> {pend[r.key] ? <Chip k="p">📥 review</Chip> : null}{' '}
                            {r.issue === 'photo' && <Chip k="r">⚠ photo nahi</Chip>}{r.issue === 'unit' && <Chip k="r">⚠ unit set karo</Chip>}
                            <div className="kg-sub">{r.name}</div>
                          </div>
                          <div>{r.voId}<div><Links r={r} /></div></div>
                          <div>
                            <div className="kg-bar"><i style={{ width: `${Math.min(100, r.done / r.total * 100) || 0}%` }} /></div>
                            <div className="kg-sub">{num2(r.total)} {r.unit}{r.done ? ` · ${num2(r.done)} bana` : ' · abhi 0'}</div>
                          </div>
                        </div>
                      ))}
                      {!ls.length && <div className="kg-sub" style={{ padding: 6 }}>Koi line nahi.</div>}
                    </div>
                    <div className="kg-fl" style={{ marginTop: 8 }}>
                      <button className="kg-btn" onClick={() => canWrite() && setEntry(s.name)}>✍ Update likho (phone par poochkar)</button>
                      <button className="kg-btn" onClick={() => setSub('links')}>🔗 Link</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </>
    );
  }

  function review() {
    const flags = updList(upd).filter(x => x.u.type === 'flag');
    const g: Record<string, (UpdRef & { r?: KRow })[]> = {};
    nums.forEach(x => {
      const r = byKey.get(x.u.key!);
      const v = r?.vendor ?? links[x.b]?.vendor ?? '(pata nahi)';
      (g[v] ??= []).push({ ...x, r });
    });
    return (
      <div className="kg-card">
        <div style={{ fontWeight: 700, fontSize: 15 }}>📥 Updates review — pehle aap dekho, phir hi app mein lagega</div>
        <div className="kg-sub">Karigar ke link se aaye aur caller ke likhe — <b>dono</b> yahin aate hain. Ye sirf tracker ka hisaab hai — vendor / customer order kabhi apne aap nahi badalta. Number galat lage to box mein badal ke "Sahi hai" dabao.</div>
        {!nums.length && !flags.length && <div className="kg-eff" style={{ marginTop: 10 }}>Abhi kuch review ke liye nahi hai.</div>}
        {flags.map(x => (
          <div key={x.id} className="kg-ib" style={{ gridTemplateColumns: '1fr auto' }}>
            <div><b>{links[x.b]?.vendor ?? '?'}</b> ne bataya: <Chip k="o">{FLAG_TEXT[x.u.flag!] || x.u.flag}</Chip> <span className="kg-sub">{new Date(x.u.at!).toLocaleString('en-IN')}</span></div>
            <button className="kg-btn" onClick={() => canWrite() && removeUpd(x)}>Dekh liya</button>
          </div>
        ))}
        {Object.keys(g).sort().map(v => (
          <div key={v} className="kg-oc">
            <div className="kg-fl" style={{ justifyContent: 'space-between' }}>
              <span><b>{v}</b> <span className="kg-sub">· {g[v].length} line</span></span>
              <button className="kg-btn kg-gr" onClick={() => approve(g[v].filter(x => x.r))}>✔ {cap1(v.split(' ')[0])} ke sab {g[v].length} sahi hain</button>
            </div>
            {g[v].map(x => {
              const r = x.r;
              if (!r) return (
                <div key={x.id} className="kg-ib" style={{ gridTemplateColumns: '1fr auto' }}>
                  <div><b>Line nahi mili</b> <span className="kg-sub">(vendor order se hat gayi ya green ho chuki)</span></div>
                  <button className="kg-btn kg-rd" onClick={() => reject(x)}>Hata do</button>
                </div>
              );
              const value = edited[x.id] ?? String(Number(x.u.n));
              const full = r.done + (Number(value) || 0) >= r.total - 1e-9;
              return (
                <div key={x.id} className="kg-ib">
                  <Thumb r={r} />
                  <div>
                    <b>{r.code}</b> <span className="kg-sub">{r.voId} · {x.u.via === 'caller' ? `📞 caller (${x.u.by || ''})` : '📱 karigar ne bheja'}</span>
                    <div className="kg-flow">
                      <Chip k="n">Abhi: {num2(r.done)} / {num2(r.total)} {r.unit}</Chip><span className="kg-arrow">→</span>
                      <Chip k={full ? 'g' : 'y'}>+ <input className="kg-in kg-nbox" type="number" step="any" value={value} onChange={e => setEdited(m => ({ ...m, [x.id]: e.target.value }))} /> {r.unit}</Chip>
                    </div>
                    {full
                      ? <div className="kg-eff">Karigar ke yahan <b>poora</b> — "Ban gaya" list mein rahega. Vendor / customer order <b>nahi badlega</b>; maal factory pahunche tab ✓ aap lagao.</div>
                      : <div className="kg-sub">Abhi poora nahi — sirf tracker mein progress badhegi.</div>}
                  </div>
                  <div className="kg-fl" style={{ flexDirection: 'column', alignItems: 'stretch', margin: 0 }}>
                    <button className="kg-btn kg-gr" onClick={() => approve([x], parseFloat(value))}>Sahi hai</button>
                    <button className="kg-btn kg-rd" onClick={() => reject(x)}>Galat hai</button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  }

  function madeView() {
    const g: Record<string, typeof made> = {};
    made.forEach(x => (g[x.r.vendor] ??= []).push(x));
    return (
      <div className="kg-card">
        <div style={{ fontWeight: 700, fontSize: 15 }}>🏭 Karigar ke yahan ban gaya — factory aana baaki</div>
        <div className="kg-sub">Ye sirf aapko dikhta hai. Isse vendor ya customer order <b>nahi badalta</b>. Maal factory pahunche to Vendor Orders mein ✓ lagao — tab ye yahan se apne aap hat jayega.</div>
        {!made.length && <div className="kg-eff" style={{ marginTop: 10 }}>Abhi aisa koi design nahi.</div>}
        {Object.keys(g).sort().map(v => (
          <div key={v} className="kg-oc">
            <div className="kg-fl" style={{ justifyContent: 'space-between' }}>
              <span><b>{v}</b> <span className="kg-sub">· {g[v].length} design</span></span>
              <button className="kg-btn" onClick={() => openVO(v)}>Vendor order kholo ↗</button>
            </div>
            {g[v].map(({ r, at, unseen }) => (
              <div key={r.key} className="kg-ib">
                <Thumb r={r} />
                <div>
                  <b>{pipeTitle(r)}</b> <span className="kg-sub">{r.voId} · {num2(r.total)} {r.unit}</span>
                  <div><Links r={r} /></div>
                  <Chip k={unseen ? 'o' : 'g'}>{unseen ? 'Naya — Review baaki' : 'Aapne dekh liya'}</Chip> <span className="kg-sub">{at ? `bataya ${shortDate(at)}` : ''}</span>
                </div>
                <button className="kg-btn kg-rd" onClick={() => sendBack(r)}>↩ Nahi bana</button>
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  function etaView() {
    const today = todayIN();
    const got = etas.filter(x => x.e?.date).sort((a, b) => a.e!.date!.localeCompare(b.e!.date!));
    const linked = new Set(Object.values(links).filter(l => l?.active).map(l => l.vendor));
    const none: Record<string, number> = {};
    etas.filter(x => !x.e && linked.has(x.r.vendor)).forEach(x => { none[x.r.vendor] = (none[x.r.vendor] || 0) + 1; });
    const silent = Object.entries(none).sort((a, b) => b[1] - a[1]);
    return (
      <div className="kg-card">
        <div style={{ fontWeight: 700, fontSize: 15 }}>📅 Delivery dates</div>
        <div className="kg-sub">Karigar ne link par jitne din bataye, unse bani tareekh. Late sabse upar. Isse vendor ya customer order <b>nahi badalta</b>.</div>
        {!got.length && <div className="kg-eff" style={{ marginTop: 10 }}>Abhi kisi ne date nahi di.</div>}
        {got.map(({ r, e }) => {
          const diff = Math.round((Date.parse(e!.date!) - Date.parse(today)) / DAY);
          return (
            <div key={r.key} className="kg-ib">
              <Thumb r={r} />
              <div>
                <b>{r.vendor} · {pipeTitle(r)}</b> <span className="kg-sub">{r.voId} · baaki {num2(r.left)} {r.unit}</span>
                <div>
                  <Chip k={diff < 0 ? 'r' : diff <= 2 ? 'o' : 'g'}>{diff < 0 ? `${-diff} din late` : diff === 0 ? 'Aaj dena hai' : `${diff} din baaki`}</Chip>{' '}
                  <b>{dayText(e!.date!)}</b>{' '}
                  <span className="kg-sub">{dayText(new Date((e!.at || 0) + 19800000).toISOString().slice(0, 10))} ko {e!.days} din bola</span>
                  {!!e!.changes && <> <Chip k="p">date badli {e!.changes} baar{e!.prev ? ` (pehle ${dayText(e!.prev)})` : ''}</Chip></>}
                </div>
              </div>
            </div>
          );
        })}
        {silent.length > 0 && (
          <div className="kg-oc">
            <b>Date abhi nahi di</b> <span className="kg-sub">(jinko link diya hai)</span>
            {silent.map(([v, n]) => <div key={v} className="kg-sub">{v} — {n} design</div>)}
          </div>
        )}
      </div>
    );
  }

  function pipeView() {
    const g: Record<string, typeof pipes> = {};
    pipes.forEach(x => (g[x.r.vendor] ??= []).push(x));
    return (
      <div className="kg-card">
        <div style={{ fontWeight: 700, fontSize: 15 }}>📦 Pipe chahiye</div>
        <div className="kg-sub">Karigar ne link par bataya ki in design ka pipe nahi aaya. Pipe de do to <b>"Pipe de diya"</b> dabao — karigar ke link se bhi nishaan hat jayega.</div>
        {!pipes.length && <div className="kg-eff" style={{ marginTop: 10 }}>Abhi kisi ne pipe nahi maanga.</div>}
        {Object.keys(g).sort().map(v => (
          <div key={v} className="kg-oc">
            <div className="kg-fl" style={{ justifyContent: 'space-between' }}>
              <span><b>{v}</b> <span className="kg-sub">· {g[v].length} design</span></span>
              <Copy label="📋 List copy" text={() => `Pipe chahiye — ${cap1(v)}\n` + g[v].map((x, i) => `${i + 1}. ${pipeTitle(x.r)} (${x.r.voId}) — ${x.r.sizes || `${num2(x.r.left)} ${x.r.unit}`}`).join('\n')} />
            </div>
            {g[v].map(x => {
              const d = Math.floor((Date.now() - (x.u.at || Date.now())) / DAY);
              return (
                <div key={x.id} className="kg-ib">
                  <Thumb r={x.r} />
                  <div>
                    <b>{pipeTitle(x.r)}</b> <span className="kg-sub">{x.r.voId} · baaki {num2(x.r.left)} {x.r.unit}</span>
                    <div className="kg-sub">Size: {x.r.sizes || '—'}</div>
                    <Chip k={d >= 2 ? 'r' : 'o'}>{d <= 0 ? 'Aaj bataya' : `${d} din se`}</Chip>
                  </div>
                  <button className="kg-btn kg-gr" onClick={() => pipeDone(x)}>✓ Pipe de diya</button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  }

  function queue() {
    const names = Object.keys(st).filter(n => st[n].lines > 0).sort((a, b) => st[b].lines - st[a].lines);
    const v = st[queueOf]?.lines ? queueOf : names[0] || '';
    const q = v ? qList(rows, v) : [];
    const today = new Date().toISOString().slice(0, 10);
    return (
      <div className="kg-card">
        <div style={{ fontWeight: 700 }}>🗓 Kaam ka kram — karigar kaunsa design kab karega</div>
        <div className="kg-sub" style={{ margin: '3px 0 8px' }}>Karigar ko apne phone par isi kram mein (1, 2, 3…) dikhega. <b>Number badal kar</b> ya ▲▼ se design aage-peeche karo. Chaho to har design ki <b>"Kab tak"</b> date likho — wahi date customer ko bataane mein kaam aayegi. Kuch apne aap tay nahi hota.</div>
        <div className="kg-fl" style={{ margin: '0 0 10px' }}>
          {names.map(n => <span key={n} className={`kg-chip ${n === v ? 'kg-p' : 'kg-n'}`} style={{ cursor: 'pointer', padding: '5px 10px' }} onClick={() => setQueueOf(n)}>{cap1(n)} ({st[n].lines})</span>)}
        </div>
        {!q.length && <div className="kg-eff">Koi line nahi.</div>}
        {q.map((r, i) => (
          <div key={r.key} className="kg-ib" style={{ gridTemplateColumns: '58px 54px 1fr 150px 80px' }}>
            <input key={i} className="kg-in" type="number" min={1} defaultValue={i + 1} style={{ width: 54, textAlign: 'center', fontWeight: 800 }}
              onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              onBlur={e => move(q, r.key, Number(e.target.value))} />
            <Thumb r={r} />
            <div><b>{r.code}</b> <span className="kg-sub">{r.voId} · baaki {num2(r.left)} {r.unit}</span><div><Links r={r} /></div></div>
            <div><div className="kg-sub">Kab tak</div><input className="kg-in" type="date" value={r.due} style={r.due && r.due < today ? { borderColor: '#E24B4A' } : undefined} onChange={e => setDue(r, e.target.value)} /></div>
            <div className="kg-fl" style={{ margin: 0 }}>
              <button className="kg-btn" onClick={() => move(q, r.key, i)} disabled={i === 0}>▲</button>
              <button className="kg-btn" onClick={() => move(q, r.key, i + 2)} disabled={i === q.length - 1}>▼</button>
            </div>
          </div>
        ))}
      </div>
    );
  }

  function byOrder() {
    const g: Record<string, { vendor: string; L: KRow[] }> = {};
    rows.forEach(r => (g[r.voId] ??= { vendor: r.vendor, L: [] }).L.push(r));
    const n = (s: string) => parseInt(s.replace(/\D/g, '')) || 0;
    const ids = Object.keys(g).filter(id => g[id].L.some(r => !r.received)).sort((a, b) => n(b) - n(a));
    const linked = ids.filter(i => g[i].L.some(r => r.srcs.length)).length;
    return (
      <div className="kg-card">
        <div style={{ fontWeight: 700, marginBottom: 4 }}>Vendor order-wise progress</div>
        <div className="kg-sub">Order se link <b>vendor order</b> ke through hi hota hai. Har vendor order: kis karigar ke paas, kitne design poore, aur kis customer order ke liye — ya <Chip k="n">Stock / seedha</Chip>. {ids.length} khule vendor orders: {linked} customer se jude, {ids.length - linked} stock/seedha.</div>
        {ids.slice(0, voMore).map(id => {
          const { vendor, L } = g[id];
          const t = L.reduce((a, x) => a + x.total * (x.per || 1), 0);
          const d = L.reduce((a, x) => a + (x.received ? x.total : Math.min(x.total, x.done)) * (x.per || 1), 0);
          const p = t ? Math.round(d / t * 100) : 0;
          const cos = [...new Set(L.flatMap(x => x.srcs.map(s => `${s.o} ${s.c}`)))];
          return (
            <div key={id} className="kg-oc">
              <div className="kg-vh">
                <span><b>{id}</b> · {cap1(vendor)} · {cos.length ? cos.map(c => <span key={c}><Chip k="p">{c}</Chip> </span>) : <Chip k="n">Stock / seedha</Chip>}</span>
                <span><Chip k="g">{L.filter(x => x.received).length} / {L.length} design poore</Chip> <Chip k={p >= 100 ? 'g' : 'p'}>{p}%</Chip></span>
              </div>
              <div className="kg-bar" style={{ marginTop: 5 }}><i style={{ width: `${p}%` }} /></div>
              {L.slice(0, 6).map(x => (
                <div key={x.key} className="kg-ln" style={{ gridTemplateColumns: '48px 90px 1fr 1.2fr', padding: '5px 0' }}>
                  <Thumb r={x} /><b>{x.code}</b><span className="kg-sub">{num2(x.total)} {x.unit}</span>
                  <div>
                    {x.received ? <Chip k="g">✅ Received</Chip>
                      : x.done >= x.total ? <Chip k="o">🏭 Karigar ke yahan ban gaya</Chip>
                      : x.done ? <Chip k="y">🟡 {num2(x.done)} / {num2(x.total)} {x.unit}</Chip>
                      : <Chip k="n">⏳ abhi nahi</Chip>}
                    {pend[x.key] ? <> <Chip k="p">📥 review</Chip></> : null}
                  </div>
                </div>
              ))}
              {L.length > 6 && <div className="kg-sub">+ {L.length - 6} aur lines</div>}
            </div>
          );
        })}
        {ids.length > voMore && <div className="kg-fl"><button className="kg-btn" onClick={() => setVoMore(v => v + 40)}>Aur dikhao ({ids.length - voMore} baaki)</button></div>}
      </div>
    );
  }

  function suggestions() {
    const most = list[0];
    const idle = list.filter(s => !s.lines).map(s => cap1(s.name));
    const C = candidates(data);
    const history = karigarHistory(data);
    const load = (n: string) => st[n] ? <><b>{st[n].lines}</b> lines · <b>{num(st[n].pcs)}</b> pcs abhi</> : '—';
    return (
      <>
        <div className="kg-card">
          <div style={{ fontWeight: 700, fontSize: 15 }}>🤖 Kisko kya do — sujhav</div>
          <div className="kg-sub" style={{ marginTop: 3 }}>Sirf <b>sujhav</b> — kuch apne aap assign nahi hota. "Pooling mein banao" dabate ho tab hi Pooling screen khulti hai, vendor order aap hi banate ho. Capacity ka koi hisaab nahi — bas "kisne pehle banaya", "milta-julta design" aur "abhi kitna kaam laga hai".</div>
          {most && <div className="kg-eff" style={{ marginTop: 8 }}>📊 Abhi sabse zyada: <b>{cap1(most.name)}</b> ({most.lines} lines, {num(most.pcs)} pcs). {idle.length > 0 && <>Khaali: <b>{idle.join(', ')}</b>.</>}</div>}
        </div>
        <div className="kg-card">
          <div style={{ fontWeight: 700 }}>Kaise sochta hai?</div>
          <div className="kg-sub" style={{ lineHeight: 1.7 }}>
            ① <b>Pehle ka record</b> (aapka "Karigar History") — jisne ye design banaya wo pehle.<br />
            ② <b>Ek hi design, kai customers</b> — sab ek karigar ko ek saath (pooling).<br />
            ③ <b>Naya design</b> — <span className="kg-ai">AI</span> aapke design-search ke descriptions se milte-julte purane design dhundhta hai{similar && Object.keys(similar).length ? '' : ' (abhi ye list load nahi hui)'}.<br />
            ④ <b>Kam load waala</b> bhi option mein dikhta hai taaki aap tulna kar sako.<br />
            Asli numbers: {C.length} design codes abhi kisi karigar ko nahi diye, jinme {C.filter(c => c.rows.length > 1).length} ko 2+ customers ne manga hai.
          </div>
        </div>
        <div style={{ fontWeight: 700, margin: '10px 0 2px' }}>Pooling ke mauke (asli data)</div>
        {C.slice(0, aiMore).map(c => {
          const ops = options(c, st, history, similar ?? {});
          const sel = aiSel[c.code] ?? 0;
          const pick = ops[sel];
          return (
            <div key={c.code} className="kg-sg">
              <Thumb r={c} large />
              <div>
                <div className="kg-fl" style={{ margin: 0, justifyContent: 'space-between' }}>
                  <span><b style={{ fontSize: 17 }}>{c.code}</b> <span className="kg-sub">{c.name}</span></span>
                  <Chip k="p">{familyOf(data, c.code, c.name)}</Chip>
                </div>
                <div style={{ margin: '3px 0 4px' }}>
                  <Chip k="g">{num(c.pcs)} pcs kul</Chip> {c.rows.length > 1 ? <Chip k="o">{c.rows.length} customers ne manga</Chip> : <Chip k="n">1 customer</Chip>}
                  {c.unknown > 0 && <> <Chip k="r">unit set nahi: {num(c.unknown)}</Chip></>}
                  {' '}<span className="kg-sub">{c.rows.map(r => `${r.o} ${r.c} (${num(r.pcs)})`).join(' · ')}</span>
                </div>
                {ops.map((o, i) => (
                  <div key={o.n} className={`kg-opt${i === sel ? ' best' : ''}`} style={{ cursor: 'pointer' }} onClick={() => setAiSel(m => ({ ...m, [c.code]: i }))}>
                    <b>{i === sel ? '✔ ' : ''}{cap1(o.n)}</b> {o.tag === 'best' ? <Chip k="g">Sabse sahi</Chip> : o.tag === 'bal' ? <Chip k="p">Kam load</Chip> : null}
                    <div>
                      {o.hist ? <>Ye design pehle <b>{o.hist} baar</b> bana chuka hai. Abhi inke paas: {load(o.n)}.</>
                        : o.like ? <><span className="kg-ai">AI</span>Is code ka koi record nahi, par dikhne mein milte design bana chuka: {o.like.map((x, j) => <span key={x.c}>{j > 0 && ', '}<b>{x.c}</b> ({x.s}% milta)</span>)}. Abhi inke paas: {load(o.n)}.</>
                        : <>Kam load waala: abhi inke paas {load(o.n)}. {ops.length > 1 && '(Ye design inhone pehle nahi banaya — pehli baar hoga.)'}</>}
                    </div>
                  </div>
                ))}
                {pick && (
                  <div className="kg-fl">
                    <button className="kg-btn kg-pr" onClick={() => navigate('/pooling', { state: { search: c.code, vendor: pick.n } })}>🧲 Pooling mein banao → {cap1(pick.n)}</button>
                    <button className="kg-btn" onClick={() => setSplit({ code: c.code, q: {} })}>Kai karigar mein baanto…</button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {C.length > aiMore && <div className="kg-fl"><button className="kg-btn" onClick={() => setAiMore(v => v + 12)}>Aur dikhao ({C.length - aiMore} baaki)</button></div>}
      </>
    );
  }

  function calls() {
    const since = new Date(new Date().toDateString()).getTime() - (REMIND_DAYS - 1) * DAY;
    const busy = Object.values(st).filter(s => s.lines > 0);
    const L = busy.filter(s => !(s.last >= since)).sort((a, b) => a.last - b.last);
    return (
      <div className="kg-card">
        <div style={{ fontWeight: 700 }}>Reminder — {L.length} karigar se {REMIND_DAYS} din se update nahi <span className="kg-sub">({busy.length - L.length} ka aa chuka)</span></div>
        <div className="kg-sub" style={{ marginBottom: 6 }}>"Reminder copy" karke unki WhatsApp chat mein paste karo. Ya phone karke yahin number bharo — wo bhi Review mein jaata hai.</div>
        {!L.length && <div className="kg-eff">Sabka update aa gaya 🎉</div>}
        {L.map(s => {
          const sd = data.kgMeta?.said?.[s.name];
          return (
            <div key={s.name} className="kg-oc">
              <div className="kg-fl" style={{ justifyContent: 'space-between' }}>
                <span><b>{s.name}</b> <span className="kg-sub">· {s.lines} lines · {num(s.pcs)} pcs baaki</span></span><LastChip s={s} />
              </div>
              <div className="kg-sub">{sd ? `Pichli baar (${new Date(sd.at).toLocaleDateString('en-IN')}) bola: “${sd.text}”` : 'Pehle koi record nahi'}</div>
              <div className="kg-fl">
                <button className="kg-btn kg-gr" onClick={() => canWrite() && setEntry(s.name)}>✍ Update likho</button>
                {linkOf(links, s.name) && <Copy label="📋 Reminder copy" text={() => `${cap1(s.name)}\nReminder: apne pinned link par bhar do — kya ready hai, kiska pipe baaki hai, aur delivery kitne din mein.\n${linkUrl(s.name)}`} />}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  function linksView() {
    const names = Object.keys(st).filter(n => st[n].lines > 0 || linkOf(links, n)).sort();
    const orphan = Object.values(links).filter(l => l.active && !st[l.vendor]).map(l => l.vendor);
    const cols = { gridTemplateColumns: '150px 1fr 150px 230px' };
    return (
      <div className="kg-card">
        <div style={{ fontWeight: 700 }}>🔗 Karigar ke private links</div>
        <div className="kg-sub" style={{ marginBottom: 6 }}>Har karigar ka apna link. Wo sirf apna kaam dekhta hai (customer ka naam / rate nahi). Link ek baar bhejo, karigar use pin kar le — wahi link hamesha chalega. "♻ Naya" sirf tab dabao jab purana link galat haath mein ho. Link par kaam tab naya hota hai jab ye app kisi computer/phone par khula ho (edit access ke saath).</div>
        {orphan.length > 0 && <div className="kg-warn">⚠ In naam ka link hai par ab koi karigar is naam se nahi (naam badla?): <b>{orphan.join(', ')}</b>. Naye naam ka link banao.</div>}
        <div className="kg-row kg-hd" style={cols}><span>Karigar</span><span>Link ki halat</span><span>Last khola</span><span /></div>
        {names.map(n => {
          const l = linkOf(links, n), s = st[n];
          return (
            <div key={n} className="kg-row" style={{ ...cols, cursor: 'default' }}>
              <b>{n}</b>
              <span>{l ? <><Chip k="g">Chalu</Chip> <span className="kg-sub">link par {s.lines - s.nounit} line dikhti hain{s.noimg ? ` · ${s.noimg} bina photo` : ''}{s.nounit ? ` · ${s.nounit} chhupi (unit)` : ''}</span></> : <Chip k="n">Link nahi bana</Chip>}</span>
              <span className="kg-sub">{l?.lastSeen ? new Date(l.lastSeen).toLocaleString('en-IN') : '—'}</span>
              <span className="kg-fl" style={{ margin: 0 }}>
                {l ? (
                  <>
                    <Copy label="📋 Message copy" text={() => `${cap1(n)}\nYe link pin karke rakho. Maal bane ya pipe na aaye to yahan bharo:\n${linkUrl(n)}`} />
                    <button className="kg-btn" onClick={() => makeLink(n)}>♻ Naya</button>
                    <button className="kg-btn kg-rd" onClick={() => revoke(n)}>Band</button>
                  </>
                ) : <button className="kg-btn kg-pr" onClick={() => makeLink(n)}>+ Link banao</button>}
              </span>
            </div>
          );
        })}
        <div className="kg-fl" style={{ marginTop: 10 }}>
          <button className="kg-btn" onClick={() => canWrite() && publish(true).then(() => showToast('Links ka kaam naya ho gaya', 'success'))}>⟳ Abhi sab links ka kaam naya karo</button>
          <span className="kg-sub">Link page: {KARIGAR_PAGE_URL}</span>
        </div>
      </div>
    );
  }

  const views: Record<Sub, () => ReactNode> = { board, review, made: madeView, pipe: pipeView, eta: etaView, queue, vo: byOrder, ai: suggestions, calls, links: linksView };
  const sp = split && candidates(data).find(c => c.code === split.code);

  return (
    <div className="kg-root">
      <div className="kg-pills">
        {tabs.map(([k, label]) => <button key={k} className={`kg-pill${sub === k ? ' on' : ''}`} onClick={() => { setSub(k); scrollTo(0, 0); }}>{label}</button>)}
      </div>
      {!hasLock && <div className="kg-warn">🔒 Read-only mode — dekh sakte ho, par approve / link / update likhne ke liye edit access chahiye.</div>}
      {views[sub]()}

      {entry && <EntryModal vendor={entry} rows={openRows(rows).filter(r => r.vendor === entry && r.issue !== 'unit')} pend={pend} onClose={() => setEntry(null)}
        onSave={async (items, text) => {
          const b = bucketOf(links, entry), sid = newId(), at = Date.now();
          const patch = Object.fromEntries(items.map((it, i) => [`${sid}_${i}`, { key: it.key, n: it.n, at, via: 'caller', by: user }]));
          if (items.length) { await kgPatch(`karigarUpdates/${b}`, patch); addUpd(b, patch); }
          await saveAppData({ kgMeta: said(entry, text) }, { immediate: true });
          setEntry(null);
          showToast(`📥 ${items.length} update Review mein gaya`, 'success');
        }} />}

      {split && sp && (
        <Modal onClose={() => setSplit(null)}>
          <h3>{sp.code} — {num(sp.pcs)} pcs kisko kitna?</h3>
          <div className="kg-sub">Aap tay karo. Saath mein dikhta hai har karigar ke paas pehle se kitna hai aur ye dene ke baad kitna ho jayega. (Ye sirf hisaab hai — vendor order Pooling se banta hai.)</div>
          {(() => {
            const used = Object.values(split.q).reduce((a, b) => a + (b || 0), 0);
            return <Chip k={used === sp.pcs ? 'g' : 'o'}>Bacha: {num(sp.pcs - used)} pcs</Chip>;
          })()}
          {Object.values(st).sort((a, b) => a.pcs - b.pcs).map(s => (
            <div key={s.name} className="kg-fl">
              <b style={{ minWidth: 130 }}>{cap1(s.name)}</b>
              <span className="kg-sub" style={{ minWidth: 150 }}>Abhi: {s.lines} lines · {num(s.pcs)} pcs</span>
              <input type="number" className="kg-in" style={{ width: 90 }} placeholder="0" value={split.q[s.name] || ''}
                onChange={e => setSplit({ ...split, q: { ...split.q, [s.name]: Number(e.target.value) || 0 } })} />
              {split.q[s.name] ? <Chip k="p">baad mein: {num(s.pcs + split.q[s.name])} pcs</Chip> : null}
            </div>
          ))}
          <div className="kg-fl"><button className="kg-btn" onClick={() => setSplit(null)}>Band karo</button></div>
        </Modal>
      )}
    </div>
  );
}

function EntryModal({ vendor, rows, pend, onSave, onClose }: {
  vendor: string; rows: KRow[]; pend: Record<string, number>;
  onSave: (items: { key: string; n: number }[], said: string) => Promise<void>; onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [said, setSaid] = useState(SAID[0]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const list = rows.map(r => ({ ...r, avail: r2(r.left - (pend[r.key] || 0)) })).filter(r => r.avail > 0);

  async function submit() {
    const items: { key: string; n: number }[] = [];
    let over = false;
    list.forEach(r => {
      const n = parseFloat(values[r.key]);
      if (!(n > 0)) return;
      if (n > r.avail + 1e-9) over = true;
      items.push({ key: r.key, n: r2(n) });
    });
    if (over) return setError('Number baaki se zyada hai (laal box).');
    if (!items.length && !/nahi utha|kam hain|kharab|Kal|pipe/.test(said)) return setError('Kam se kam ek number bharo, ya "Kya bola?" mein wajah chuno.');
    setBusy(true);
    try { await onSave(items, said); } catch { setError('Net nahi — dobara try karo.'); setBusy(false); }
  }

  return (
    <Modal onClose={onClose}>
      <h3>✍ {vendor} ka update (phone par poochkar)</h3>
      <div className="kg-sub" style={{ marginBottom: 8 }}>Jo design bane uske saamne number likho (us design ki apni unit mein). Baaki khaali chhodo. Ye bhi pehle <b>Review</b> mein jaata hai — seedha order mein nahi lagta.</div>
      <div className="kg-scroll" style={{ maxHeight: '46vh' }}>
        {list.map(r => (
          <div key={r.key} className="kg-ln" style={{ gridTemplateColumns: '54px 1fr 150px' }}>
            <Thumb r={r} />
            <div><b>{r.code}</b><div className="kg-sub">{r.voId} · baaki {num2(r.avail)} {r.unit}</div></div>
            <div>
              <input type="number" step="any" min={0} className="kg-in" placeholder="0" value={values[r.key] ?? ''}
                style={{ width: 96, ...(Number(values[r.key]) > r.avail + 1e-9 && { borderColor: '#E24B4A' }) }}
                onChange={e => setValues(v => ({ ...v, [r.key]: e.target.value }))} /> <span className="kg-sub">{r.unit}</span>
            </div>
          </div>
        ))}
        {!list.length && <div className="kg-sub" style={{ padding: 6 }}>Koi line nahi.</div>}
      </div>
      <div className="kg-fl"><label>Kya bola?</label><select className="kg-in" value={said} onChange={e => setSaid(e.target.value)}>{SAID.map(s => <option key={s}>{s}</option>)}</select></div>
      {error && <div className="kg-err">{error}</div>}
      <div className="kg-fl"><button className="kg-btn kg-gr" disabled={busy} onClick={submit}>Review mein bhejo</button><button className="kg-btn" onClick={onClose}>Band karo</button></div>
    </Modal>
  );
}
