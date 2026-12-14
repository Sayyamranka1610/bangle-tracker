import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../../store/AppContext';
import { buildWork, kRows, updList, type KLinks, type KUpdates, type UpdRef } from '../../lib/karigarTracker';
import { kgDelete, kgGet, kgPut } from '../../lib/karigarDb';

const POLL_MS = 45000, PUBLISH_MS = 20000;

interface Sync {
  links: KLinks;
  upd: KUpdates;
  setLinks: (f: (l: KLinks) => KLinks) => void;
  addUpd: (bucket: string, items: KUpdates[string]) => void;
  removeUpd: (x: UpdRef) => Promise<void>;
  publish: (force?: boolean, links?: KLinks) => Promise<void>;
}

const Ctx = createContext<Sync | null>(null);
export const useKarigar = () => useContext(Ctx)!;

// Runs for whoever is signed in, on every screen: collects what karigars sent,
// and keeps each karigar's phone link up to date while this device can edit.
export function KarigarSyncProvider({ children }: { children: ReactNode }) {
  const { state } = useApp();
  const { data, session, hasLock } = state;
  const [links, setLinksState] = useState<KLinks>({});
  const [upd, setUpd] = useState<KUpdates>({});
  const dataRef = useRef(data);
  const linksRef = useRef(links);
  const published = useRef<Record<string, string>>({});
  useEffect(() => {
    dataRef.current = data;
    linksRef.current = links;
  }, [data, links]);
  const active = !!session && !session.viewOnly;

  const setLinks = useCallback((f: (l: KLinks) => KLinks) => setLinksState(f), []);
  const addUpd = useCallback((bucket: string, items: KUpdates[string]) =>
    setUpd(u => ({ ...u, [bucket]: { ...u[bucket], ...items } })), []);

  const removeUpd = useCallback(async (x: UpdRef) => {
    try { await kgDelete(`karigarUpdates/${x.b}/${x.id}`); } catch (e) { console.warn('[KG] delete update failed', e); }
    setUpd(u => {
      const bucket = { ...u[x.b] };
      delete bucket[x.id];
      return { ...u, [x.b]: bucket };
    });
  }, []);

  const publish = useCallback(async (force?: boolean, override?: KLinks) => {
    const d = dataRef.current;
    // Never publish before the data has loaded — that would empty every karigar's list.
    if (!hasLock || !d.vendorOrders?.length) return;
    const all = override ?? linksRef.current;
    const rows = kRows(d);
    for (const t of Object.keys(all).filter(t => all[t]?.active)) {
      const work = buildWork(rows, all[t].vendor);
      const hash = JSON.stringify(work);
      if (!force && published.current[t] === hash) continue;
      try { await kgPut(`karigarWork/${t}`, { ...work, updatedAt: Date.now() }); published.current[t] = hash; }
      catch (e) { console.warn('[KG] publish failed', e); }
    }
  }, [hasLock]);

  useEffect(() => {
    if (!active) return;
    let stop = false;
    async function poll() {
      try {
        const [l, u] = await Promise.all([kgGet('karigarLinks'), kgGet('karigarUpdates')]);
        if (stop) return;
        setLinksState((l as KLinks) || {});
        setUpd((u as KUpdates) || {});
      } catch (e) { console.warn('[KG] poll failed', e); }
    }
    poll();
    const t = setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);
    return () => { stop = true; clearInterval(t); };
  }, [active]);

  useEffect(() => { publish(); }, [links, publish]);
  useEffect(() => {
    const t = setInterval(() => publish(), PUBLISH_MS);
    return () => clearInterval(t);
  }, [publish]);

  // Updates already applied (id found in a row's log) are leftovers of an interrupted approve.
  useEffect(() => {
    if (!hasLock) return;
    const logged = new Set(kRows(dataRef.current).flatMap(r => (r.holder.kgLog ?? []).map(l => l.id)));
    // A delivery promise is finished with once the design has been ticked received.
    const received = new Set(kRows(dataRef.current).filter(r => r.received).map(r => r.key));
    updList(upd).filter(x => logged.has(x.id) || (x.u.type === 'eta' && received.has(x.u.key!))).forEach(removeUpd);
  }, [upd, hasLock, removeUpd]);

  return <Ctx.Provider value={{ links, upd, setLinks, addUpd, removeUpd, publish }}>{children}</Ctx.Provider>;
}
