import { useSyncExternalStore } from 'react';
import { canInstall, installApp, offlineStatus, offlineUpdateReady, onOfflineChange } from '../offline';

// Home panel for the web app: whether it works offline, whether an update is waiting,
// and an Install button when the browser offers one.

export function WebAppStatus({ compact = false }: { compact?: boolean } = {}) {
  const status = useSyncExternalStore(onOfflineChange, offlineStatus);
  const installable = useSyncExternalStore(onOfflineChange, canInstall);
  const update = useSyncExternalStore(onOfflineChange, offlineUpdateReady);
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone;
  if (compact) {
    if (!update && !(installable && !installed)) return null;
    return (
      <div className="film-webapp-notice" role="region" aria-label="Web app status">
        <span>{update ? 'Update downloaded. Close all OpenGate windows and reopen to update.' : 'Install OpenGate for quick offline access.'}</span>
        {installable && !installed && <button type="button" onClick={() => void installApp()}>Install OpenGate</button>}
      </div>
    );
  }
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
