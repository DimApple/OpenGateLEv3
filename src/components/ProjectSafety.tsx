import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Project } from '../model/types';
import { backupAge, exportAllProjects, lastBackupAt } from '../io/backup';
import { fileAccessSupported } from '../io/fileSave';
import {
  backupAllToDrive,
  connectGoogleDrive,
  disconnectGoogleDrive,
  prefetchGisScript,
  useGoogleDrive,
  type DriveBackupConflict,
} from '../io/googleDrive';
import { offlineStatus, onOfflineChange } from '../offline';
import { toast } from './common';
import { GoogleDriveModal } from './GoogleDriveModal';

/**
 * Home page: keep your work safe. Projects live in this browser, so (1) ask the browser never to
 * clear them, (2) back everything up outside the browser (to file or Google Drive), and (3) say when the last backup was.
 */
export function ProjectSafety({
  hasProjects,
  onRestored,
  onOpen,
  compact = false,
}: {
  hasProjects: boolean;
  onRestored?: () => void;
  onOpen?: (p: Project) => void;
  compact?: boolean;
}) {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [last, setLast] = useState(lastBackupAt);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const [initialConflicts, setInitialConflicts] = useState<DriveBackupConflict[]>([]);
  const drive = useGoogleDrive();
  const offline = useSyncExternalStore(onOfflineChange, offlineStatus);

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
    prefetchGisScript();
    const onBackup = () => setLast(lastBackupAt());
    window.addEventListener('opengate:backup', onBackup);
    return () => window.removeEventListener('opengate:backup', onBackup);
  }, []);

  const age = backupAge(last);
  const driveAge = backupAge(drive.lastSyncAt);
  const overdue = hasProjects && (age.days === null || age.days >= 3);
  const needsPersist = persisted === false;

  const protect = async () => {
    const ok = await navigator.storage?.persist?.().catch(() => false);
    setPersisted(!!ok);
    setRefused(!ok);
    toast(ok ? 'Done: this browser will keep your projects, even when space runs low' : 'The browser said not yet. Install the app, then try again; until then, back up.');
  };
  const backUp = async () => {
    setBusy(true);
    try { const n = await exportAllProjects(); toast(`Backed up ${n} project${n === 1 ? '' : 's'}. Keep the file somewhere other than this computer.`); }
    catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };

  const connectDrive = async () => {
    try {
      await connectGoogleDrive();
      setInitialConflicts([]);
      setDriveOpen(true);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const backUpDriveNow = async () => {
    try {
      const res = await backupAllToDrive();
      if (res.conflicts.length) {
        setInitialConflicts(res.conflicts);
        setDriveOpen(true);
        toast(`Backed up ${res.uploaded} project${res.uploaded === 1 ? '' : 's'}; ${res.conflicts.length} skipped (Drive copy is newer).`);
      } else if (res.uploaded || res.officeUploaded) {
        toast(`Backed up ${res.uploaded} project${res.uploaded === 1 ? '' : 's'}${res.officeUploaded ? ' and standalone Office' : ''} to Google Drive.`);
      } else {
        toast('Google Drive backups are already up to date.');
      }
    } catch (e) {
      toast((e as Error).message);
    }
  };

  if (compact) {
    const parts = [
      offline === 'ready' ? 'Ready offline' : offline === 'preparing' ? 'Preparing offline…' : 'Offline unavailable',
      persisted ? 'Stored safely' : null,
      hasProjects && !overdue ? `Backed up ${age.label}` : null,
      drive.connected ? `Google Drive${drive.lastSyncAt ? ` (${driveAge.label})` : ''}` : 'Google Drive not connected',
    ].filter(Boolean);
    return (
      <section className="film-safety" aria-label="Keep your work safe">
        {(needsPersist || overdue) && (
          <div className="film-safety-alerts">
            {needsPersist && (
              <div className="film-safety-alert">
                <span className="ps-dot warn" aria-hidden />
                <span><b>Keep your projects safe.</b> {refused ? 'The browser said not yet — install the app and try again, or back up.' : 'Ask the browser never to clear your projects.'}</span>
                <button type="button" onClick={() => void protect()}>{refused ? 'Try again' : 'Keep my projects safe'}</button>
              </div>
            )}
            {overdue && (
              <div className="film-safety-alert">
                <span className="ps-dot warn" aria-hidden />
                <span><b>Last backup: {age.label}.</b> Keep a copy outside this browser.</span>
                <button type="button" disabled={busy} onClick={() => void backUp()}>{busy ? 'Backing up…' : 'Back up all projects'}</button>
              </div>
            )}
          </div>
        )}
        <div className="film-safety-line">
          <span className="film-safety-summary">{parts.join(' · ')}</span>
          <span className="film-safety-actions">
            {hasProjects && !overdue && (
              <button type="button" disabled={busy} onClick={() => void backUp()}>{busy ? 'Backing up…' : 'Back up now'}</button>
            )}
            {!drive.connected ? (
              <button type="button" disabled={drive.busy} onClick={() => void connectDrive()}>{drive.busy ? 'Connecting…' : 'Connect Google Drive'}</button>
            ) : (
              <>
                {hasProjects && <button type="button" disabled={drive.busy} onClick={() => void backUpDriveNow()}>{drive.busy ? 'Working…' : 'Sync Drive'}</button>}
                <button type="button" disabled={drive.busy} onClick={() => { setInitialConflicts([]); setDriveOpen(true); }}>Restore / Manage…</button>
                <button type="button" disabled={drive.busy} onClick={() => disconnectGoogleDrive()}>Sign out</button>
              </>
            )}
          </span>
        </div>
        {driveOpen && (
          <GoogleDriveModal
            initialConflicts={initialConflicts}
            onRestored={onRestored}
            onOpen={onOpen}
            onClose={() => { setDriveOpen(false); setInitialConflicts([]); }}
          />
        )}
      </section>
    );
  }

  return (
    <section className="project-safety" aria-label="Keep your work safe">
      <div className="ps-row">
        <span className={`ps-dot ${persisted ? 'ok' : 'warn'}`} aria-hidden />
        <div className="ps-text">
          <b>{persisted ? 'Your projects are kept safe in this browser' : 'Keep your projects safe'}</b>
          <span className="muted small">{persisted
            ? 'The browser won’t clear them to free up space.'
            : refused
              ? 'The browser decides this itself and said not yet. It usually says yes once the app is installed (Install app, or Add to Home Screen on iPad), so do that and try again. Until then, back up.'
              : 'Projects live in this browser. Ask it never to clear them to free up space.'}</span>
        </div>
        {persisted === false && <button onClick={() => void protect()}>{refused ? 'Try again' : 'Keep my projects safe'}</button>}
        {persisted === null && !('storage' in navigator) && <span className="muted small">This browser can’t promise it. Keep backups.</span>}
      </div>
      {hasProjects && (
        <div className="ps-row">
          <span className={`ps-dot ${overdue ? 'warn' : 'ok'}`} aria-hidden />
          <div className="ps-text">
            <b>Last backup: {age.label}</b>
            <span className="muted small">{fileAccessSupported()
              ? 'A copy outside this browser. Export in a project also saves it to a file on this computer and keeps that file up to date.'
              : 'A copy outside this browser. This browser can’t keep a file updated by itself, so back up after each day’s work.'}</span>
          </div>
          <button disabled={busy} onClick={() => void backUp()}>{busy ? 'Backing up…' : 'Back up all projects'}</button>
        </div>
      )}
      <div className="ps-row">
        <span className={`ps-dot ${drive.connected ? 'ok' : ''}`} aria-hidden />
        <div className="ps-text">
          <b>{drive.connected ? `Google Drive · ${drive.email || drive.displayName || 'Connected'}` : 'Google Drive cloud backup'}</b>
          <span className="muted small">
            {drive.connected
              ? (drive.progress
                || `Backs up directly to your My Drive / OpenGate Backups folder${drive.lastSyncAt ? ` · Last synced ${driveAge.label}` : ''}.`)
              : (drive.email
                ? `Previously synced ${driveAge.label} as ${drive.email}. Reconnect to back up or restore.`
                : 'Back up and restore across devices directly in your own Google Drive ($0, no OpenGate server).')}
          </span>
        </div>
        <div className="ps-actions">
          {!drive.connected ? (
            <button disabled={drive.busy} onClick={() => void connectDrive()}>
              {drive.busy ? 'Connecting…' : 'Connect Google Drive'}
            </button>
          ) : (
            <>
              {hasProjects && (
                <button className="primary" disabled={drive.busy} onClick={() => void backUpDriveNow()}>
                  {drive.busy ? 'Working…' : 'Back up now'}
                </button>
              )}
              <button disabled={drive.busy} onClick={() => { setInitialConflicts([]); setDriveOpen(true); }}>
                Restore / Manage…
              </button>
              <button disabled={drive.busy} onClick={() => disconnectGoogleDrive()}>Sign out</button>
            </>
          )}
        </div>
      </div>
      {driveOpen && (
        <GoogleDriveModal
          initialConflicts={initialConflicts}
          onRestored={onRestored}
          onOpen={onOpen}
          onClose={() => { setDriveOpen(false); setInitialConflicts([]); }}
        />
      )}
    </section>
  );
}
