import { listProjects, loadProject } from '../store/db';
import { todayISO } from '../model/dates';
import { exportProjectFile, PROJECT_EXT, safeName } from './files';
import { markBackup } from './backup';
import { GOOGLE_CLIENT_ID } from './driveConfig';

// Backups to the user's own Google Drive: one .opengate file per project per day in a folder called
// "Open Gate backups", the last KEEP_DAYS days kept. Uses the drive.file permission, so the app can
// only see files it created itself, never the rest of the Drive.
//
// Browser apps get an access token from Google for about an hour (no refresh without a server), so:
// connect with a click, back up automatically while the token lasts, and ask for one click after.

export const FOLDER_NAME = 'Open Gate backups';
export const KEEP_DAYS = 30;
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const STATE_KEY = 'opengate.drive';

export interface DriveState {
  /** The user connected Drive on this device (we may still need a fresh token). */
  connected: boolean;
  folderId?: string;
  /** When the last Drive backup finished. */
  lastAt?: string;
  /** Per project: the `updatedAt` that was last backed up, so unchanged projects are skipped. */
  done: Record<string, string>;
}

export const driveConfigured = () => !!GOOGLE_CLIENT_ID;

export function driveState(): DriveState {
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    if (s && typeof s === 'object') return { connected: !!s.connected, folderId: s.folderId, lastAt: s.lastAt, done: s.done && typeof s.done === 'object' ? s.done : {} };
  } catch { /* ignore */ }
  return { connected: false, done: {} };
}
function saveState(s: DriveState) {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event('opengate:drive'));
}

// ---- Access token (Google Identity Services, loaded only when needed) ----

let token: { value: string; exp: number } | null = null;
export const hasToken = () => !!token && token.exp > Date.now() + 60_000;
/** Tests only. */
export function _setToken(value: string | null, ms = 3_600_000) { token = value ? { value, exp: Date.now() + ms } : null; }

interface Gis { accounts: { oauth2: { initTokenClient(c: object): { requestAccessToken(o?: object): void }; revoke(t: string, cb?: () => void): void } } }
const gis = () => (window as unknown as { google?: Gis }).google;
let loading: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (gis()?.accounts?.oauth2) return Promise.resolve();
  loading ??= new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => res();
    s.onerror = () => { loading = null; rej(new Error('Couldn’t reach Google. Check the internet connection and try again.')); };
    document.head.appendChild(s);
  });
  return loading;
}

/** Ask Google for access (opens Google's window). Call from a click: browsers block it otherwise. */
export async function connectDrive(): Promise<void> {
  if (!GOOGLE_CLIENT_ID) throw new Error('Google Drive backup isn’t set up in this version of the app.');
  await loadGis();
  const g = gis()!;
  await new Promise<void>((res, rej) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: SCOPE,
      callback: (r: { access_token?: string; expires_in?: number; error?: string }) => {
        if (r.error || !r.access_token) { rej(new Error(r.error === 'access_denied' ? 'Google Drive wasn’t connected (permission not given).' : 'Google Drive didn’t connect. Try again.')); return; }
        token = { value: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 };
        res();
      },
      error_callback: () => rej(new Error('The Google window was closed before Drive was connected.')),
    });
    client.requestAccessToken({ prompt: driveState().connected ? '' : 'consent' });
  });
  const s = driveState(); s.connected = true; saveState(s);
}

/** Forget Drive on this device (the backups already in Drive stay there). */
export function disconnectDrive() {
  if (token) gis()?.accounts?.oauth2?.revoke(token.value);
  token = null;
  saveState({ connected: false, done: {} });
}

// ---- Drive calls ----

class NeedsSignIn extends Error {}

async function api(url: string, init: RequestInit = {}): Promise<Response> {
  if (!hasToken()) throw new NeedsSignIn('Google Drive needs one click to continue: press Back up now.');
  let res: Response;
  try { res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token!.value}` } }); }
  catch { throw new Error('Couldn’t reach Google Drive. The backup will try again when you’re online.'); }
  if (res.status === 401) { token = null; throw new NeedsSignIn('Google Drive needs one click to continue: press Back up now.'); }
  if (!res.ok) throw new Error(`Google Drive refused the backup (${res.status}).`);
  return res;
}

const q = (s: string) => encodeURIComponent(s);

async function ensureFolder(s: DriveState): Promise<string> {
  if (s.folderId) {
    const r = await api(`${API}/files/${s.folderId}?fields=id,trashed`).catch((e) => { if (e instanceof NeedsSignIn) throw e; return null; });
    if (r) { const f = await r.json(); if (!f.trashed) return s.folderId; }
  }
  const found = await (await api(`${API}/files?q=${q(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)`)).json();
  let id: string | undefined = found.files?.[0]?.id;
  if (!id) {
    const made = await (await api(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }) })).json();
    id = made.id as string;
  }
  s.folderId = id;
  return id;
}

/** Upload (or replace today's copy of) one project. */
async function uploadOne(folderId: string, projectId: string, title: string, blob: Blob, day: string): Promise<void> {
  const existing = await (await api(`${API}/files?q=${q(`'${folderId}' in parents and trashed=false and appProperties has { key='ogProject' and value='${projectId}' } and appProperties has { key='ogDay' and value='${day}' }`)}&fields=files(id)`)).json();
  const name = `${day} ${safeName(title)}${PROJECT_EXT}`;
  const fileId: string | undefined = existing.files?.[0]?.id;
  if (fileId) {
    await api(`${UPLOAD}/files/${fileId}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/octet-stream' }, body: blob });
    await api(`${API}/files/${fileId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    return;
  }
  const meta = { name, parents: [folderId], mimeType: 'application/octet-stream', appProperties: { ogProject: projectId, ogDay: day } };
  const boundary = 'og' + Math.random().toString(36).slice(2);
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
    `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`, blob, `\r\n--${boundary}--`,
  ]);
  await api(`${UPLOAD}/files?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
}

/** Delete this project's daily copies beyond the newest KEEP_DAYS. */
async function prune(folderId: string, projectId: string): Promise<void> {
  const list = await (await api(`${API}/files?q=${q(`'${folderId}' in parents and trashed=false and appProperties has { key='ogProject' and value='${projectId}' }`)}&fields=files(id,appProperties)&pageSize=200`)).json();
  const files = ((list.files ?? []) as { id: string; appProperties?: { ogDay?: string } }[]).sort((a, b) => (b.appProperties?.ogDay ?? '').localeCompare(a.appProperties?.ogDay ?? ''));
  for (const f of files.slice(KEEP_DAYS)) await api(`${API}/files/${f.id}`, { method: 'DELETE' }).catch(() => {});
}

let running: Promise<number> | null = null;

/**
 * Back up every project that changed since its last Drive copy. Returns how many were uploaded.
 * Throws a plain-language error if Drive needs a click or can't be reached.
 */
export function backupToDrive(opts: { force?: boolean } = {}): Promise<number> {
  running ??= (async () => {
    try {
      const s = driveState();
      const folderId = await ensureFolder(s);
      const day = todayISO();
      let n = 0;
      for (const row of await listProjects()) {
        if (!opts.force && s.done[row.id] === row.updatedAt) continue;
        const p = await loadProject(row.id);
        if (!p) continue;
        await uploadOne(folderId, row.id, p.title, await exportProjectFile(p), day);
        await prune(folderId, row.id);
        s.done[row.id] = row.updatedAt;
        n++;
        saveState(s);
      }
      s.lastAt = new Date().toISOString();
      saveState(s);
      markBackup(s.lastAt);
      return n;
    } finally { running = null; }
  })();
  return running;
}

/** While the app is open and Drive has a token: back up changed projects every 10 minutes and when the app is put away. */
export function startDriveAutoBackup(): () => void {
  if (!driveConfigured()) return () => {};
  const tick = () => { if (driveState().connected && hasToken()) void backupToDrive().catch(() => {}); };
  const iv = setInterval(tick, 10 * 60_000);
  // A moment after the app is put away, so the edit just saved to the browser is in the copy.
  const onHide = () => { if (document.visibilityState === 'hidden') setTimeout(tick, 1000); };
  document.addEventListener('visibilitychange', onHide);
  return () => { clearInterval(iv); document.removeEventListener('visibilitychange', onHide); };
}
