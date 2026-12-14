import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

// Draws a pop-up directly under <body>, so the current-app styles of the screen
// behind it (.p1) do not restyle it.
export default function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}
