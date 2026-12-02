import { toast } from './components/common';

// Offline support: the service worker (built by vite.config.ts) caches the app, so once
// it has been opened online it also opens with no internet. Projects live in this browser's
// storage, which we ask to keep for good. The desktop app (opengate: protocol) serves its
// files locally and needs no service worker.

export type OfflineStatus = 'preparing' | 'ready' | 'unavailable';

let status: OfflineStatus = 'preparing';
let updateReady = false;
let deferred: (Event & { prompt: () => Promise<void> }) | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const setStatus = (s: OfflineStatus) => { status = s; notify(); };

export const isDesktopApp = () => typeof location !== 'undefined' && location.protocol === 'opengate:';
export const offlineStatus = () => status;
/** A new version is downloaded and waits until every OpenGate window is closed. */
export const offlineUpdateReady = () => updateReady;
export const canInstall = () => !!deferred;
export function onOfflineChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

export function startOffline() {
  if (typeof window === 'undefined') return;
  // Ask the browser not to clear project storage when space runs low (or after weeks unused).
  void navigator.storage?.persist?.().catch(() => {});

  if (isDesktopApp()) {
    window.addEventListener('offline', () => toast("You're offline — keep working. Everything saves here and syncs when you're back."));
    window.addEventListener('online', () => toast('Back online'));
    return;
  }

  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) {
    setStatus('unavailable');
  } else {
    const register = async () => {
      try {
        const sw = navigator.serviceWorker;
        const reg = await sw.register('./sw.js', { updateViaCache: 'none' });
        // A waiting worker while a page is already controlled means an update is downloaded.
        // It is not activated here: the open page may still need the old version's files.
        const checkWaiting = () => {
          if (reg.waiting && sw.controller && !updateReady) {
            updateReady = true;
            notify();
            toast('OpenGate update downloaded. Close all OpenGate windows, then reopen to update.');
          }
        };
        const watchInstalling = () => {
          const w = reg.installing;
          w?.addEventListener('statechange', () => {
            if (w.state === 'installed') checkWaiting();
            if (w.state === 'redundant' && !reg.active) setStatus('unavailable');
          });
        };
        reg.addEventListener('updatefound', watchInstalling);
        watchInstalling();
        checkWaiting();
        void sw.ready.then(() => setStatus('ready'));
      } catch (e) {
        setStatus('unavailable');
        console.warn('Offline support unavailable', e);
      }
    };
    if (document.readyState === 'complete') void register();
    else window.addEventListener('load', () => void register(), { once: true });
  }

  window.addEventListener('offline', () => toast("You're offline — local projects can still be edited. Online resources are unavailable."));
  window.addEventListener('online', () => toast('Back online'));
}

/** Install prompt for the web app (Chrome / Edge). */
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as typeof deferred; notify(); });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
}

export async function installApp() {
  const e = deferred;
  if (!e) return;
  try { await e.prompt(); } catch (err) { toast(`Could not open installation prompt: ${(err as Error).message}`); } finally { deferred = null; notify(); }
}
