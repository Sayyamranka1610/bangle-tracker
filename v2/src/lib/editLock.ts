import { db, PATHS } from './firebase';
import type { AccessRequest, EditLock, Session } from '../types';

// The edit lock is shared with the current app (bangle_v19.html), so the record
// shape and the 5-minute expiry must stay identical to it (a 15-minute trial on 18 Dec made
// a closed window block everyone too long — reverted). If either app wrote
// something the other could not read, both would think they were the only editor.

export const LOCK_EXPIRE_MS = 5 * 60 * 1000;

export function lockExpired(lock: EditLock | null, now = Date.now()): boolean {
  if (!lock || !lock.heartbeat) return true;
  return now - new Date(lock.heartbeat).getTime() > LOCK_EXPIRE_MS;
}

/** Someone else holds a live lock. */
export function heldByOther(lock: EditLock | null, deviceId: string, now = Date.now()): boolean {
  return !lockExpired(lock, now) && lock!.deviceId !== deviceId;
}

export const readLock = () => db.get<EditLock>(PATHS.editLock);

export async function writeLock(session: Session): Promise<void> {
  const at = new Date().toISOString();
  await db.set(PATHS.editLock, { user: session.username, deviceId: session.deviceId, lockedAt: at, heartbeat: at });
}

export async function deleteLockIfMine(deviceId: string): Promise<void> {
  const lock = await readLock();
  if (lock?.deviceId === deviceId) await db.delete(PATHS.editLock);
}

export const readRequest = () => db.get<AccessRequest>(PATHS.accessRequest);
export const deleteRequest = () => db.delete(PATHS.accessRequest);

export async function writeRequest(session: Session): Promise<void> {
  const lock = await readLock();
  await db.set(PATHS.accessRequest, {
    fromDevice: session.deviceId,
    fromUser: session.username,
    toDevice: lock?.deviceId ?? '',
    requestedAt: new Date().toISOString(),
    status: 'pending',
  });
}
