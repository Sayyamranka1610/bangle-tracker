import { RTDB_BASE } from './firebase';

// The tracker's own database paths (karigarLinks / karigarWork / karigarUpdates).
// Karigar numbers never reach the orders until the owner approves them.

const url = (p: string) => `${RTDB_BASE}/${p}.json`;

async function call(method: string, p: string, body?: unknown) {
  const r = await fetch(url(p), {
    method,
    ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!r.ok) throw new Error(`${method} ${p} ${r.status}`);
  return r.json();
}

export const kgGet = (p: string) => call('GET', p);
export const kgPut = (p: string, v: unknown) => call('PUT', p, v);
export const kgPatch = (p: string, v: unknown) => call('PATCH', p, v);
export const kgDelete = (p: string) => call('DELETE', p);

// The karigar's phone page lives on the main site, so links already sent keep working.
export const KARIGAR_PAGE_URL = 'https://bangle-tracker.pages.dev/k/';
