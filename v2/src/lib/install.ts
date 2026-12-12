// "Install app": Chrome/Edge/Android offer an install prompt once, early. Keep it
// so the header button can show it later.
interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let pending: InstallPrompt | null = null;

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  pending = e as InstallPrompt;
});

export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Returns a message to show the user, or '' when the browser's own window handled it. */
export async function installApp(): Promise<string> {
  if (isInstalled()) return 'The app is already installed — you are using it now.';
  if (pending) {
    const p = pending;
    pending = null;
    await p.prompt();
    const { outcome } = await p.userChoice;
    return outcome === 'accepted' ? '🎉 App installed' : '';
  }
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return 'On iPhone / iPad: open this page in Safari, tap Share, then "Add to Home Screen".';
  return 'The browser has not offered installing yet. Use its menu (⋮) and choose "Install app" or "Add to Home screen". It may already be installed.';
}
