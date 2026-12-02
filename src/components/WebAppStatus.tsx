import { useSyncExternalStore } from 'react';
import { canInstall, installApp, isDesktopApp, offlineStatus, offlineUpdateReady, onOfflineChange } from '../offline';

// Home panel for the web app: whether it works offline, whether an update is waiting,
// and an Install button when the browser offers one. Hidden in the desktop app.

export function WebAppStatus() {
  const status = useSyncExternalStore(onOfflineChange, offlineStatus);
  const installable = useSyncExternalStore(onOfflineChange, canInstall);
  const update = useSyncExternalStore(onOfflineChange, offlineUpdateReady);
  if (isDesktopApp()) return null;
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone;
  return (
    <div className="pwa-home-status" role="region" aria-label="Web app status">
      <p>
        <b>{status === 'ready' ? 'Ready for offline use' : status === 'preparing' ? 'Preparing offline files…' : 'Offline installation unavailable'}</b>
        <br />
        {update ? 'Update downloaded. Close all OpenGate windows and reopen to update.' : 'Projects are stored in this browser. Export .opengate backups regularly.'}
        {!installed && !installable && <> To install, use your browser’s Install app or Add to Home Screen option, if available.</>}
      </p>
      {installable && !installed && <button type="button" onClick={() => void installApp()}>Install OpenGate</button>}
    </div>
  );
}
