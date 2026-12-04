import type { KeyboardEvent } from 'react';

// Tab / Enter inside the size boxes (Phase 1 f6d8c56). It ONLY moves focus - every box
// already saves into its own size through onChange, so nothing can land under the wrong
// size. Tab: next size box; after the last size, the first size box of the next row.
// Shift+Tab goes backwards. Enter: down the same size column. At the very first/last box
// the browser's normal Tab carries on.
export function qtyTab(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Tab' && e.key !== 'Enter') return;
  const el = e.currentTarget;
  const tr = el.closest('tr');
  const tbl = el.closest('table');
  if (!tr || !tbl) return;
  const boxes = (row: Element) => Array.from(row.querySelectorAll<HTMLInputElement>('input[data-qty]'));
  const rows = Array.from(tbl.querySelectorAll('tbody tr')).filter(r => boxes(r).length > 0);
  const ri = rows.indexOf(tr);
  const inRow = boxes(tr);
  const ci = inRow.indexOf(el);
  if (ri < 0 || ci < 0) return;
  let target: HTMLInputElement | undefined;
  if (e.key === 'Enter' && rows.length > 1) {  // single-row design: Enter acts like Tab (Phase 1)
    const next = rows[(ri + 1) % rows.length];
    target = boxes(next)[ci];
  } else if (e.key === 'Enter' || !e.shiftKey) {
    target = inRow[ci + 1] ?? (rows[ri + 1] ? boxes(rows[ri + 1])[0] : undefined);
  } else {
    target = inRow[ci - 1] ?? (rows[ri - 1] ? boxes(rows[ri - 1]).pop() : undefined);
  }
  if (!target || target === el) return; // nothing to move to - let the browser do its normal thing
  e.preventDefault();
  target.focus();
  target.select();
}

