import { useCallback, useEffect, useRef, useState } from 'react';
import * as lockDb from '../lib/editLock';
import type { AccessRequest, Session } from '../types';

export interface EditLockControls {
  /** Who is editing, when it is not us. */
  holder: string | null;
  /** We asked for access and are waiting for an answer. */
  waiting: boolean;
  /** Someone is asking us for access. */
  incoming: AccessRequest | null;
  request: () => Promise<void>;
  cancel: () => Promise<void>;
  take: () => Promise<void>;
  grant: () => Promise<void>;
  deny: () => Promise<void>;
}

interface Options {
  session: Session | null;
  setHasLock: (v: boolean) => void;
  /** Runs before we become editor, so we never edit an out-of-date copy. */
  beforeGain: () => Promise<void>;
  /** Editor status went away: drop anything not yet saved. */
  onLose: () => void;
  notify: (msg: string, type: 'success' | 'info' | 'error') => void;
}

export function useEditLock({ session, setHasLock, beforeGain, onLose, notify }: Options) {
  const [holder, setHolder] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [incoming, setIncoming] = useState<AccessRequest | null>(null);
  const mine = useRef(false);
  const waitingRef = useRef(false);
  const lastPoll = useRef(0);
  const lastBeat = useRef(0);
  const lastOk = useRef(0); // last time we SAW that the lock is really ours
  const busy = useRef(false);
  const cb = useRef({ setHasLock, beforeGain, onLose, notify });
  useEffect(() => { cb.current = { setHasLock, beforeGain, onLose, notify }; });

  const setWait = useCallback((v: boolean) => { waitingRef.current = v; setWaiting(v); }, []);

  const gain = useCallback(async (s: Session, announce: boolean) => {
    await cb.current.beforeGain();
    await lockDb.writeLock(s);
    mine.current = true;
    lastBeat.current = Date.now();
    lastOk.current = Date.now();
    setWait(false);
    setHolder(null);
    cb.current.setHasLock(true);
    void lockDb.deleteRequest().catch(() => {});
    if (announce) cb.current.notify('Edit access acquired — you can now make changes', 'success');
  }, [setWait]);

  const lose = useCallback((by: string) => {
    mine.current = false;
    setIncoming(null);
    setHolder(by);
    cb.current.setHasLock(false);
    cb.current.onLose();
  }, []);

  const active = !!session && !session.viewOnly;

  useEffect(() => {
    if (!session || session.viewOnly) return;
    let stopped = false;

    async function tick(first: boolean) {
      if (busy.current || stopped) return;
      busy.current = true;
      try {
        const now = Date.now();
        if (mine.current) {
          // Holding: notice a take-over, keep the heartbeat, watch for requests.
          const lock = await lockDb.readLock();
          if (lock && lock.deviceId === session!.deviceId) {
            lastOk.current = now;
          } else if (!lockDb.heldByOther(lock, session!.deviceId, now)) {
            // The lock is simply missing (someone's window closed or signed out) or its owner is long
            // gone: nobody else claimed it, so the person actually editing takes it back.
            if (stopped) return;
            await lockDb.writeLock(session!); lastBeat.current = now; lastOk.current = now;
          } else {
            const by = lock?.user || 'another user';
            lose(by);
            cb.current.notify(`Edit access was taken by ${by} — you are now read-only`, 'info');
            return;
          }
          // (stopped / not ours any more = signing out: never bring the lock back to life)
          if (stopped || !mine.current) return;
          if (now - lastBeat.current >= 60_000) { await lockDb.writeLock(session!); lastBeat.current = now; }
          const req = await lockDb.readRequest();
          setIncoming(req && req.status === 'pending' && req.toDevice === session!.deviceId ? req : null);
        } else {
          // Read-only: every 10 s (2 s while waiting for approval) see if the lock is free.
          if (!first && now - lastPoll.current < (waitingRef.current ? 2000 : 10_000)) return;
          lastPoll.current = now;
          const lock = await lockDb.readLock();
          if (lockDb.heldByOther(lock, session!.deviceId, now)) {
            setHolder(lock!.user || 'another user');
            if (first) cb.current.notify(`${lock!.user || 'Another user'} is editing. You can view but not save.`, 'info');
          } else {
            await gain(session!, !first);
          }
        }
      } catch {
        // Network trouble: keep the current state and try again.
      } finally {
        busy.current = false;
      }
    }

    lastPoll.current = Date.now();
    void tick(true);
    const timer = setInterval(() => void tick(false), 3000);
    // A sleeping phone or background tab slows its timers down. On waking, check at
    // once whether someone took over, and send the "still here" signal straight away.
    const wake = () => { if (document.visibilityState === 'visible') { lastBeat.current = 0; lastPoll.current = 0; void tick(false); } };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('focus', wake);
    const release = (e?: BeforeUnloadEvent) => {
      if (!mine.current) return;
      // A window that has been asleep may only THINK it holds the lock: release only if ownership was seen in the last 15 s.
      if (Date.now() - lastOk.current > 15_000) return;
      // Reminder to sign out first. Browsers show only their own standard box, so the
      // same message is also shown on the page.
      if (e) { e.preventDefault(); e.returnValue = 'Please sign out before closing this window.'; }
      cb.current.notify('Please press Sign out before closing this window — then the next person can edit straight away.', 'info');
      // keepalive lets the request finish while the tab is closing
      void fetch('https://bangle-tracker-default-rtdb.firebaseio.com/editLock.json', { method: 'DELETE', keepalive: true });
    };
    window.addEventListener('beforeunload', release);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('beforeunload', release);
      if (mine.current) {
        mine.current = false;
        void lockDb.deleteLockIfMine(session.deviceId).catch(() => {});
      }
      setHolder(null);
      setIncoming(null);
      setWait(false);
      cb.current.setHasLock(false);
    };
  }, [session, gain, lose, setWait]);

  /** Checked before every save, so a taken-over editor cannot overwrite. */
  const stillMine = useCallback(async (s: Session): Promise<boolean> => {
    let lock;
    try { lock = await lockDb.readLock(); } catch { return true; } // offline: the save itself will fail
    if (!lockDb.heldByOther(lock, s.deviceId)) return true;
    lose(lock!.user || 'another user');
    return false;
  }, [lose]);

  const controls: EditLockControls = {
    holder: active ? holder : null,
    waiting,
    incoming,
    request: async () => {
      if (!session || mine.current || waitingRef.current) return;
      setWait(true);
      try { await lockDb.writeRequest(session); cb.current.notify('Access request sent — waiting for approval', 'info'); }
      catch { setWait(false); cb.current.notify('Could not send the request — check your connection', 'error'); }
    },
    cancel: async () => {
      setWait(false);
      await lockDb.deleteRequest().catch(() => {});
    },
    take: async () => {
      if (!session || session.role !== 'owner' || mine.current) return;
      try { await gain(session, true); } catch { cb.current.notify('Could not take over — check your connection', 'error'); }
    },
    grant: async () => {
      if (!session) return;
      lastPoll.current = Date.now(); // give the requester time to pick the lock up first
      lose(incoming?.fromUser || 'the user you handed over to');
      await lockDb.deleteLockIfMine(session.deviceId).catch(() => {});
      await lockDb.deleteRequest().catch(() => {});
      cb.current.notify('Edit access handed over — you are now read-only', 'info');
    },
    deny: async () => {
      setIncoming(null);
      await lockDb.deleteRequest().catch(() => {});
    },
  };

  return { controls, stillMine };
}
