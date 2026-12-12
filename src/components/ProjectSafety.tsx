import { useEffect, useState } from 'react';
import { backupAge, exportAllProjects, lastBackupAt } from '../io/backup';
import { fileAccessSupported } from '../io/fileSave';
import { toast } from './common';
import { backupToDrive, connectDrive, disconnectDrive, driveConfigured, driveState, hasToken, KEEP_DAYS } from '../io/drive';

/**
 * Home page: keep your work safe. Projects live in this browser, so (1) ask the browser never to
 * clear them, (2) back everything up outside the browser, and (3) say when the last backup was.
 */
export function ProjectSafety({ hasProjects }: { hasProjects: boolean }) {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [last, setLast] = useState(lastBackupAt);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
    const onBackup = () => setLast(lastBackupAt());
    window.addEventListener('opengate:backup', onBackup);
    return () => window.removeEventListener('opengate:backup', onBackup);
  }, []);
  const age = backupAge(last);
  const overdue = hasProjects && (age.days === null || age.days >= 3);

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
      {hasProjects && driveConfigured() && <DriveRow />}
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
    </section>
  );
}

/** Google Drive backup: connect once; it then backs up by itself while Google's sign-in lasts (about an hour). */
function DriveRow() {
  const [st, setSt] = useState(driveState);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const on = () => setSt(driveState());
    window.addEventListener('opengate:drive', on);
    const iv = setInterval(() => tick((n) => n + 1), 60_000); // "live" vs "needs a click" changes with time
    return () => { window.removeEventListener('opengate:drive', on); clearInterval(iv); };
  }, []);
  const run = async (connectFirst: boolean) => {
    setBusy(true);
    try {
      if (connectFirst || !hasToken()) await connectDrive();
      const n = await backupToDrive();
      toast(n ? `Backed up ${n} project${n === 1 ? '' : 's'} to Google Drive` : 'Google Drive is up to date');
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const age = backupAge(st.lastAt ?? null);
  if (!st.connected) return (
    <div className="ps-row">
      <span className="ps-dot warn" aria-hidden />
      <div className="ps-text">
        <b>Back up to Google Drive</b>
        <span className="muted small">A copy of every project in your own Google Drive, in a folder called “Open Gate backups”, so a lost laptop or a cleared browser can’t take the film with it. The app can only see the files it puts there.</span>
      </div>
      <button disabled={busy} onClick={() => void run(true)}>{busy ? 'Connecting…' : 'Connect Google Drive'}</button>
    </div>
  );
  const live = hasToken();
  return (
    <div className="ps-row">
      <span className={`ps-dot ${age.days !== null && age.days < 1 ? 'ok' : 'warn'}`} aria-hidden />
      <div className="ps-text">
        <b>Google Drive: last copy {age.label}</b>
        <span className="muted small">{live
          ? `Backing up by itself while the app is open. Keeps the last ${KEEP_DAYS} days of each project.`
          : `Google asks again after about an hour: press Back up now (one click) to keep going. Keeps the last ${KEEP_DAYS} days of each project.`}
          {' '}<button className="link small" onClick={() => { disconnectDrive(); toast('Google Drive disconnected on this device. Backups already in Drive stay there.'); }}>Disconnect</button></span>
      </div>
      <button disabled={busy} onClick={() => void run(false)}>{busy ? 'Backing up…' : 'Back up now'}</button>
    </div>
  );
}
