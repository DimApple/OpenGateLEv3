import { useEffect, useState } from 'react';
import { backupAge, exportAllProjects, lastBackupAt } from '../io/backup';
import { fileAccessSupported } from '../io/fileSave';
import { toast } from './common';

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
