import { useEffect, useMemo, useState } from 'react';
import type { AppData } from '../../types';
import type { LibEntry } from '../../lib/imageLibrary';
import { COVERAGE_LABELS, coverageCsvRows, groupByFamily, photoCoverage, type CoverageRow, type CoverageStatus } from '../../lib/photoCoverage';
import { csvEncode, downloadCSV } from '../../lib/csvUtils';
import { useLightbox } from '../lightboxContext';

type Filter = CoverageStatus | 'all';

const TONE: Record<Filter, { icon: string; on: string; chip: string }> = {
  shoot:   { icon: '❌', on: 'bg-[#FCEBEB] border-[#F09595] text-[#A32D2D]', chip: 'bg-[#FCEBEB] text-[#A32D2D]' },
  attach:  { icon: '🔗', on: 'bg-[#E6F1FB] border-[#A8CBEA] text-[#185FA5]', chip: 'bg-[#E6F1FB] text-[#185FA5]' },
  partial: { icon: '🟡', on: 'bg-[#FAEEDA] border-[#EBCB94] text-[#854F0B]', chip: 'bg-[#FAEEDA] text-[#854F0B]' },
  done:    { icon: '✅', on: 'bg-[#E1F5EE] border-[#9FE1CB] text-[#0F6E56]', chip: 'bg-[#E1F5EE] text-[#0F6E56]' },
  all:     { icon: '',   on: 'bg-[#EDEBFF] border-[#AFA9EC] text-[#534AB7]', chip: '' },
};

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export default function PhotoCoverageModal({ data, library, onClose }: { data: AppData; library: LibEntry[]; onClose: () => void }) {
  const lightbox = useLightbox();
  const [filter, setFilter] = useState<Filter>('shoot');
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [closed, setClosed] = useState<Set<string>>(new Set());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const { list, stats } = useMemo(() => photoCoverage(data, library, archived), [data, library, archived]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return list.filter(r => (filter === 'all' || r.status === filter)
      && (!s || `${r.code} ${r.family} ${r.names.join(' ')} ${r.clients.join(' ')}`.toLowerCase().includes(s)));
  }, [list, filter, q]);
  const groups = useMemo(() => groupByFamily(rows), [rows]);

  function toggle(f: string) {
    setClosed(prev => {
      const next = new Set(prev);
      if (next.has(f)) next.delete(f); else next.add(f);
      return next;
    });
  }

  function exportList() {
    downloadCSV(csvEncode(coverageCsvRows(rows)), `photo_shoot_list_${new Date().toISOString().slice(0, 10)}.csv`);
  }

  // Exactly what is on screen (filter + search) — this is what goes to the shop floor.
  function printList() {
    const w = window.open('', '_blank', 'width=980,height=780');
    if (!w) { alert('Pop-up blocked — please allow pop-ups for this page.'); return; }
    const title = filter === 'all' ? 'All codes' : COVERAGE_LABELS[filter];
    const when = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    w.document.write('<!DOCTYPE html><html><head><title>Photo shoot list</title><style>'
      + 'body{font-family:system-ui;margin:0;padding:10mm 12mm;color:#1a1916;font-size:12px}h1{font-size:17px;margin:0 0 2px}'
      + '.sub{font-size:11px;color:#666;margin-bottom:10px}.famh{background:#EDEBFF;border-radius:6px;padding:5px 9px;font-weight:700;font-size:12.5px;margin:12px 0 5px;page-break-after:avoid}'
      + '.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:3px 12px}.it{display:flex;align-items:baseline;gap:6px;font-size:11.5px;padding:2px 0;border-bottom:1px dotted #ddd;break-inside:avoid}'
      + '.bx{display:inline-block;width:11px;height:11px;border:1.4px solid #666;border-radius:2px;flex-shrink:0}.cd{font-weight:700;min-width:52px}'
      + '.nm{color:#666;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}@media print{@page{margin:10mm}}</style></head><body>'
      + '<h1>📷 Photo shoot list</h1>'
      + `<div class="sub">${plural(rows.length, 'design code')} · ${esc(title)} · ${plural(groups.length, 'family', 'families')} · ${when}${archived ? ' · includes archived orders' : ''}</div>`
      + groups.map(g => `<div class="famh">${esc(g.family)} — ${plural(g.rows.length, 'code')}</div><div class="grid">`
        + g.rows.map(r => `<div class="it"><span class="bx"></span><span class="cd">${esc(r.code)}</span><span class="nm">${esc((r.names[0] ?? '').slice(0, 28))}</span></div>`).join('')
        + '</div>').join('')
      + '<script>window.addEventListener("load",function(){setTimeout(function(){window.print();},350);});</script></body></html>');
    w.document.close();
  }

  const tile = (key: Filter, n: number, label: string) => (
    <button key={key} onClick={() => setFilter(key)}
      className={`flex-1 min-w-[104px] text-left rounded-xl border-[1.5px] px-3 py-2 ${filter === key ? TONE[key].on : 'bg-[#f7f6f2] border-[#E8E7E0] text-[#555]'}`}>
      <div className="text-xl font-extrabold">{n.toLocaleString()}</div>
      <div className="text-[11px]">{TONE[key].icon} {label}</div>
    </button>
  );

  function row(r: CoverageRow) {
    const who = r.clients.slice(0, 3).join(', ') + (r.clients.length > 3 ? ` +${r.clients.length - 3}` : '');
    return (
      <div key={r.key} className="flex items-center gap-2.5 px-3 py-2 border-t border-[#EFEDFF]">
        {r.libUrl ? (
          <img src={r.libUrl} alt="" loading="lazy" onClick={() => lightbox.open([r.libUrl])}
            className="w-11 h-11 rounded-lg object-cover border-[1.5px] border-[#E0DFFF] flex-shrink-0 cursor-zoom-in" />
        ) : <div className="w-11 h-11 rounded-lg border-[1.5px] border-dashed border-[#D9D7EC] flex items-center justify-center flex-shrink-0 text-[#C6C3E0]">📷</div>}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 flex-wrap">
            <b className="text-[13px] text-[#2A2458]">{r.code}</b>
            <span className={`text-[10px] font-bold rounded-full px-2 py-0.5 ${TONE[r.status].chip}`}>{TONE[r.status].icon} {COVERAGE_LABELS[r.status]}</span>
            {r.libCount > 0 && <span className="text-[10px] text-[#185FA5]">{r.libCount} in library{r.libFolder ? ` · ${r.libFolder}` : ''}</span>}
          </div>
          <div className="text-[11px] text-[#8A87A8] truncate">{r.names.slice(0, 2).join(' · ') || '—'}{who && ` · ${who}`} · {r.sources.join(', ')}</div>
        </div>
        <div className="text-right flex-shrink-0">
          <div className="text-xs font-bold text-[#534AB7]">{r.qty.toLocaleString()}</div>
          <div className="text-[10px] text-[#aaa]">pcs · {r.attached}/{r.rows} shown</div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/70 z-[100] flex items-center justify-center p-2">
      <div className="bg-white rounded-2xl w-full max-w-5xl h-[92vh] flex flex-col p-4 gap-3 overflow-hidden">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[15px] font-bold text-[#534AB7]">📷 Photo coverage — what still needs shooting</div>
            <div className="text-[11.5px] text-[#666] mt-0.5">
              <b>{stats.shoot.toLocaleString()}</b> of {stats.total.toLocaleString()} design codes have no photo anywhere
              {stats.shoot > 0 && <> · across <b>{stats.shootFams}</b> {stats.shootFams === 1 ? 'family' : 'families'} · {stats.shootQty.toLocaleString()} pcs on order</>}
            </div>
          </div>
          <button onClick={onClose} className="px-3 py-1.5 rounded-lg border border-black/15 text-sm flex-shrink-0">✕ Close</button>
        </div>
        <div className="flex gap-2 flex-wrap">
          {tile('shoot', stats.shoot, 'Needs photo')}{tile('attach', stats.attach, 'In library')}
          {tile('partial', stats.partial, 'Partly done')}{tile('done', stats.done, 'Covered')}{tile('all', stats.total, 'All codes')}
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search code, family, design or client…"
            className="flex-1 min-w-[220px] border-[1.5px] border-[#E0DFFF] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#534AB7]" />
          <label className="flex items-center gap-1.5 text-xs text-[#555] cursor-pointer whitespace-nowrap">
            <input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> Include archived orders
          </label>
        </div>
        {stats.orphanLib > 0 && (
          <div className="text-[11px] text-[#854F0B] bg-[#FAEEDA] border border-[#EBCB94] rounded-lg px-2.5 py-1.5">
            ⚠ {plural(stats.orphanLib, 'library photo code')} {stats.orphanLib === 1 ? 'matches' : 'match'} no design in any order or stock record — usually a typo in the file name.
          </div>
        )}
        <div className="flex-1 overflow-y-auto min-h-0">
          {!rows.length ? (
            <p className="text-center py-14 text-[13px] text-[#8A87A8]">{q ? 'No design codes match that search.' : 'Nothing in this group — every code here is covered. 🎉'}</p>
          ) : groups.map(g => (
            <div key={g.family} className="border-[1.5px] border-[#E0DFFF] rounded-xl mb-2 overflow-hidden">
              <button onClick={() => toggle(g.family)} className="w-full text-left bg-[#F7F6FF] px-3 py-2 flex items-center gap-2 flex-wrap">
                <span className="text-[11px] text-[#8A87A8] w-2.5">{closed.has(g.family) ? '▸' : '▾'}</span>
                <b className="text-[13px] text-[#3C3489]">{g.family}</b>
                <span className="text-[11px] text-[#8A87A8]">{plural(g.rows.length, 'code')}</span>
                <span className="flex-1" />
                <span className="text-[10.5px] text-[#6B6797]">Suggested library folder: <b>{g.family}</b>{' '}
                  {g.rows[0].folderExists ? <span className="text-[#0F6E56]">✓ exists</span> : <span className="text-[#B07C1E]">· not created yet</span>}</span>
              </button>
              {!closed.has(g.family) && g.rows.map(row)}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap border-t border-black/10 pt-2">
          <button onClick={exportList} disabled={!rows.length} className="px-4 py-2 rounded-lg bg-[#0F6E56] text-white text-xs font-semibold disabled:opacity-40">📄 Export list ({rows.length}) to Excel</button>
          <button onClick={printList} disabled={!rows.length} className="px-4 py-2 rounded-lg bg-[#534AB7] text-white text-xs font-semibold disabled:opacity-40">🖨️ Print shoot list</button>
          <span className="flex-1" />
          <span className="text-[11px] text-[#aaa]">Covered = a photo is attached in the app, or the Library holds that code</span>
        </div>
      </div>
    </div>
  );
}
