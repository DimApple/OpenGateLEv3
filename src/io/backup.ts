import { listProjects, loadProject } from '../store/db';
import { todayISO } from '../model/dates';
import { download, exportProjectFile, PROJECT_EXT, safeName } from './files';

// Backups that live outside the browser: "Back up all projects" (.zip) and project files.
// The last time one was made is remembered on this device so the home page can say when you're overdue.

const LAST_KEY = 'opengate.lastBackup';

export function lastBackupAt(): string | null {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
}

/** Call after anything that puts a copy of the work outside the browser (zip, project file, file autosave). */
export function markBackup(at = new Date().toISOString()) {
  try { localStorage.setItem(LAST_KEY, at); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event('opengate:backup'));
}

/** "3 days ago", "today", "never". */
export function backupAge(iso: string | null, now = Date.now()): { label: string; days: number | null } {
  if (!iso) return { label: 'never', days: null };
  const days = Math.floor((now - new Date(iso).getTime()) / 86_400_000);
  if (Number.isNaN(days)) return { label: 'never', days: null };
  return { label: days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`, days: Math.max(0, days) };
}

/** Every project in this browser as one .zip of project files. Returns how many were saved. */
export async function exportAllProjects(): Promise<number> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const names = new Set<string>();
  for (const row of await listProjects()) {
    const p = await loadProject(row.id);
    if (!p) continue;
    let n = safeName(p.title); let i = 2;
    while (names.has(n)) n = `${safeName(p.title)} ${i++}`;
    names.add(n);
    zip.file(`${n}${PROJECT_EXT}`, await exportProjectFile(p));
  }
  download(`${todayISO()} Open Gate projects.zip`, await zip.generateAsync({ type: 'blob' }), 'application/zip');
  markBackup();
  return names.size;
}
