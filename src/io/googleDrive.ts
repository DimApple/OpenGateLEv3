import { create } from 'zustand';
import type { Project } from '../model/types';
import { listProjects, loadProject, saveProject } from '../store/db';
import { useStore } from '../store/project';
import { useTabLock } from '../store/tabLock';
import { listOfficeFiles, restoreStandaloneOfficeFiles } from '../office/standaloneStore';
import { readOfficeArchive, writeOfficeArchive } from '../office/archive';
import { markBackup } from './backup';
import { exportProjectFile, PROJECT_EXT, readProjectFile, safeName } from './files';

// Direct browser-to-Google-Drive cloud backup using non-sensitive `drive.file` scope.
// No backend holds OAuth tokens or user project files.

export const GOOGLE_DRIVE_CLIENT_ID = '465025443880-s07at4c1a5h56kfaq3a99n68u0olnppq.apps.googleusercontent.com';
export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const BACKUP_FOLDER_NAME = 'OpenGate Backups';
export const STANDALONE_OFFICE_FILENAME = 'OpenGate Standalone Office.zip';

const GIS_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_ABOUT_URL = 'https://www.googleapis.com/drive/v3/about';
const FILE_FIELDS = 'id,name,description,size,modifiedTime,appProperties';

const SESSION_KEY = 'opengate.gdrive.session';
const META_KEY = 'opengate.gdrive.meta';
const TOKEN_MARGIN_MS = 30_000;

export interface DriveBackupItem {
  fileId: string;
  projectId: string;
  title: string;
  name: string;
  size: number;
  modifiedTime: string;
  projectUpdatedAt: string;
}

export interface DriveOfficeBackupItem {
  fileId: string;
  name: string;
  size: number;
  modifiedTime: string;
  updatedAt: string;
  count: number;
}

export interface DriveBackupConflict {
  projectId: string;
  title: string;
  localUpdatedAt: string;
  driveUpdatedAt: string;
  fileId: string;
}

export interface DriveBackupSummary {
  uploaded: number;
  unchanged: number;
  conflicts: DriveBackupConflict[];
  officeUploaded: boolean;
}

export interface DriveBackupListing {
  folderId: string;
  projects: DriveBackupItem[];
  office: DriveOfficeBackupItem | null;
}

export interface GoogleDriveState {
  connected: boolean;
  email: string | null;
  displayName: string | null;
  expiresAt: number | null;
  lastSyncAt: string | null;
  autoBackup: boolean;
  busy: boolean;
  progress: string | null;
  lastError: string | null;
}

interface StoredSession {
  accessToken: string;
  expiresAt: number;
}

interface StoredMeta {
  email?: string;
  displayName?: string;
  lastSyncAt?: string;
  autoBackup?: boolean;
  folderId?: string;
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface TokenClientConfig {
  client_id: string;
  scope: string;
  callback: (resp: TokenResponse) => void;
  error_callback?: (err: { type?: string; message?: string }) => void;
  hint?: string;
  prompt?: string;
}

interface GoogleGisWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: TokenClientConfig) => {
          requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
        };
        revoke?: (token: string, done: () => void) => void;
      };
    };
  };
}

interface DriveRawFile {
  id: string;
  name: string;
  description?: string;
  size?: string | number;
  modifiedTime?: string;
  trashed?: boolean;
  appProperties?: Record<string, string>;
}

function getGoogle() {
  return typeof window !== 'undefined' ? (window as GoogleGisWindow).google : undefined;
}

function readSession(): StoredSession | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.accessToken !== 'string' || typeof parsed.expiresAt !== 'number') return null;
    return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

function writeSession(session: StoredSession): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch { /* storage blocked */ }
}

function clearSession(): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(SESSION_KEY);
  } catch { /* storage blocked */ }
}

function readMeta(): StoredMeta {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return {};
    return (JSON.parse(raw) as StoredMeta) || {};
  } catch {
    return {};
  }
}

function writeMeta(meta: StoredMeta): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch { /* storage blocked */ }
}

function initialState(): GoogleDriveState {
  const session = readSession();
  const meta = readMeta();
  const active = Boolean(session && session.expiresAt > Date.now() + TOKEN_MARGIN_MS);
  if (session && !active) clearSession();
  return {
    connected: active,
    email: meta.email ?? null,
    displayName: meta.displayName ?? null,
    expiresAt: active && session ? session.expiresAt : null,
    lastSyncAt: meta.lastSyncAt ?? null,
    autoBackup: Boolean(meta.autoBackup),
    busy: false,
    progress: null,
    lastError: null,
  };
}

export const useGoogleDrive = create<GoogleDriveState>(() => initialState());

export function reloadGoogleDriveState(): void {
  useGoogleDrive.setState(initialState());
}

function clearSessionState(errorMsg?: string): void {
  clearSession();
  useGoogleDrive.setState({
    connected: false,
    expiresAt: null,
    ...(errorMsg ? { lastError: errorMsg } : {}),
  });
}

export function getValidToken(): string | null {
  const session = readSession();
  if (!session || session.expiresAt <= Date.now() + TOKEN_MARGIN_MS) {
    if (session || useGoogleDrive.getState().connected) clearSessionState();
    return null;
  }
  if (!useGoogleDrive.getState().connected) {
    useGoogleDrive.setState({ connected: true, expiresAt: session.expiresAt });
  }
  return session.accessToken;
}

function requireToken(): string {
  const token = getValidToken();
  if (!token) throw new Error('Connect Google Drive first.');
  return token;
}

// ---------- GIS script loader ----------

let gisPromise: Promise<void> | null = null;

function gisReady(): boolean {
  return Boolean(getGoogle()?.accounts?.oauth2?.initTokenClient);
}

/** Silently preload Google Identity Services so clicks stay inside the user gesture on Safari/iPad. */
export function prefetchGisScript(): void {
  if (typeof document === 'undefined' || gisReady() || gisPromise) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  void loadGisScript().catch(() => {});
}

export function loadGisScript(): Promise<void> {
  if (gisReady()) return Promise.resolve();
  if (gisPromise) return gisPromise;
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('Google Sign-In is only available in a browser.'));
  }
  gisPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_URL}"]`);
    const script = existing ?? document.createElement('script');
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
      if (err) {
        gisPromise = null;
        reject(err);
      } else {
        resolve();
      }
    };
    const onLoad = () => {
      if (gisReady()) finish();
      else finish(new Error('Could not reach Google Sign-In. Check your internet connection and try again.'));
    };
    const onError = () => finish(new Error('Could not reach Google Sign-In. Check your internet connection and try again.'));
    const timer = setTimeout(() => {
      finish(new Error('Could not reach Google Sign-In. Check your internet connection and try again.'));
    }, 10_000);
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    if (!existing) {
      script.src = GIS_URL;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    } else if (gisReady()) {
      finish();
    }
  });
  return gisPromise;
}

export async function connectGoogleDrive(): Promise<void> {
  useGoogleDrive.setState({ busy: true, progress: 'Signing in to Google…', lastError: null });
  try {
    if (!gisReady()) await loadGisScript();
    const oauth2 = getGoogle()?.accounts?.oauth2;
    if (!oauth2?.initTokenClient) {
      throw new Error('Could not reach Google Sign-In. Check your internet connection and try again.');
    }
    const meta = readMeta();
    const resp = await new Promise<TokenResponse>((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: GOOGLE_DRIVE_CLIENT_ID,
        scope: GOOGLE_DRIVE_SCOPE,
        hint: meta.email || undefined,
        callback: (r) => {
          if (r.error || !r.access_token) {
            const msg = r.error === 'access_denied'
              ? 'Google Drive access was denied.'
              : (r.error_description || r.error || 'Could not sign in to Google.');
            reject(new Error(msg));
            return;
          }
          resolve(r);
        },
        error_callback: (err) => {
          if (err?.type === 'popup_closed') reject(new Error('Sign-in cancelled.'));
          else if (err?.type === 'popup_failed_to_open') reject(new Error('Your browser blocked the Google sign-in popup. Allow popups and try again.'));
          else reject(new Error(err?.message || 'Google sign-in failed.'));
        },
      });
      client.requestAccessToken({
        prompt: meta.email ? '' : 'select_account',
        ...(meta.email ? { hint: meta.email } : {}),
      });
    });

    const accessToken = resp.access_token!;
    const expiresInSec = Number(resp.expires_in ?? 3600);
    const expiresAt = Date.now() + Math.max(60, (Number.isFinite(expiresInSec) ? expiresInSec : 3600) - 60) * 1000;
    writeSession({ accessToken, expiresAt });

    let email = meta.email ?? null;
    let displayName = meta.displayName ?? null;
    try {
      const aboutRes = await fetch(`${DRIVE_ABOUT_URL}?fields=user(displayName,emailAddress)`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (aboutRes.ok) {
        const about = (await aboutRes.json()) as { user?: { displayName?: string; emailAddress?: string } };
        if (about.user?.emailAddress) email = about.user.emailAddress;
        if (about.user?.displayName) displayName = about.user.displayName;
      }
    } catch { /* best-effort profile lookup */ }

    writeMeta({
      ...meta,
      ...(email ? { email } : {}),
      ...(displayName ? { displayName } : {}),
    });
    useGoogleDrive.setState({
      connected: true,
      email,
      displayName,
      expiresAt,
      busy: false,
      progress: null,
      lastError: null,
    });
  } catch (e) {
    const msg = (e as Error).message || 'Could not connect Google Drive.';
    useGoogleDrive.setState({ busy: false, progress: null, lastError: msg });
    throw e;
  }
}

export function disconnectGoogleDrive(): void {
  const session = readSession();
  if (session?.accessToken) {
    try { getGoogle()?.accounts?.oauth2?.revoke?.(session.accessToken, () => {}); } catch { /* ignore */ }
  }
  clearSession();
  const meta = readMeta();
  const nextMeta: StoredMeta = {
    ...(meta.lastSyncAt ? { lastSyncAt: meta.lastSyncAt } : {}),
    ...(meta.autoBackup !== undefined ? { autoBackup: meta.autoBackup } : {}),
  };
  writeMeta(nextMeta);
  useGoogleDrive.setState({
    connected: false,
    email: null,
    displayName: null,
    expiresAt: null,
    progress: null,
    lastError: null,
  });
}

export function setGoogleDriveAutoBackup(on: boolean): void {
  const meta = readMeta();
  writeMeta({ ...meta, autoBackup: on });
  useGoogleDrive.setState({ autoBackup: on });
}

// ---------- Drive REST helpers ----------

let driveQueue: Promise<unknown> = Promise.resolve();
function queuedDrive<T>(fn: () => Promise<T>): Promise<T> {
  const run = driveQueue.catch(() => {}).then(fn);
  driveQueue = run.catch(() => {});
  return run;
}

async function driveFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearSessionState('Google Drive session expired. Click Connect Google Drive to reconnect.');
    throw new Error('Google Drive session expired. Click Connect Google Drive to reconnect.');
  }
  return res;
}

async function readDriveError(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    const parsed = JSON.parse(text) as { error?: { message?: string } | string };
    if (typeof parsed?.error === 'string') return parsed.error;
    if (parsed?.error?.message) return parsed.error.message;
    if (text.trim()) return `${fallback} (${res.status}): ${text.slice(0, 120)}`;
  } catch { /* ignore */ }
  return `${fallback} (HTTP ${res.status})`;
}

/** Keeps every `appProperties` entry strictly under Drive's 124-byte UTF-8 key+value limit. */
function safeAppProps(raw: Record<string, string>): Record<string, string> {
  const enc = new TextEncoder();
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const keyBytes = enc.encode(k).length;
    const maxValBytes = Math.max(0, 120 - keyBytes);
    let val = v;
    while (enc.encode(val).length > maxValBytes && val.length > 0) val = val.slice(0, -1);
    out[k] = val;
  }
  return out;
}

function escapeQueryValue(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function ensureBackupFolder(token: string): Promise<string> {
  const meta = readMeta();
  if (meta.folderId) {
    const check = await driveFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(meta.folderId)}?fields=id,name,trashed`, token);
    if (check.ok) {
      const f = (await check.json()) as DriveRawFile;
      if (f.id && !f.trashed) return f.id;
    }
    if (check.status !== 404 && !check.ok) {
      throw new Error(await readDriveError(check, 'Could not verify backup folder in Google Drive'));
    }
    writeMeta({ ...meta, folderId: undefined });
  }

  const queries = [
    `mimeType='application/vnd.google-apps.folder' and trashed=false and appProperties has { key='ogRole' and value='backupRoot' }`,
    `name='${escapeQueryValue(BACKUP_FOLDER_NAME)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  ];

  for (const q of queries) {
    const url = `${DRIVE_FILES_URL}?spaces=drive&pageSize=10&fields=files(id,name,appProperties)&q=${encodeURIComponent(q)}`;
    const res = await driveFetch(url, token);
    if (!res.ok) throw new Error(await readDriveError(res, 'Could not search Google Drive'));
    const data = (await res.json()) as { files?: DriveRawFile[] };
    const found = data.files?.[0];
    if (found?.id) {
      writeMeta({ ...readMeta(), folderId: found.id });
      return found.id;
    }
  }

  const createRes = await driveFetch(`${DRIVE_FILES_URL}?fields=id`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      name: BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      appProperties: safeAppProps({ ogRole: 'backupRoot', ogVer: '1' }),
    }),
  });
  if (!createRes.ok) throw new Error(await readDriveError(createRes, 'Could not create OpenGate Backups folder'));
  const created = (await createRes.json()) as DriveRawFile;
  writeMeta({ ...readMeta(), folderId: created.id });
  return created.id;
}

async function listDriveBackupsInternal(token: string): Promise<DriveBackupListing> {
  const folderId = await ensureBackupFolder(token);
  const rawFiles: DriveRawFile[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      q: `'${escapeQueryValue(folderId)}' in parents and trashed=false`,
      fields: `nextPageToken,files(${FILE_FIELDS})`,
      orderBy: 'modifiedTime desc',
      pageSize: '100',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await driveFetch(`${DRIVE_FILES_URL}?${params.toString()}`, token);
    if (!res.ok) throw new Error(await readDriveError(res, 'Could not list Google Drive backups'));
    const data = (await res.json()) as { nextPageToken?: string; files?: DriveRawFile[] };
    if (data.files) rawFiles.push(...data.files);
    pageToken = data.nextPageToken;
  } while (pageToken);

  const projects: DriveBackupItem[] = [];
  let office: DriveOfficeBackupItem | null = null;

  for (const f of rawFiles) {
    const role = f.appProperties?.ogRole;
    if (role === 'office' || (!role && f.name === STANDALONE_OFFICE_FILENAME)) {
      if (!office) {
        office = {
          fileId: f.id,
          name: f.name,
          size: Number(f.size ?? 0),
          modifiedTime: f.modifiedTime ?? '',
          updatedAt: f.appProperties?.ogAt ?? f.modifiedTime ?? '',
          count: Number(f.appProperties?.ogCount ?? 0) || 0,
        };
      }
      continue;
    }
    if (role === 'project' || (!role && f.name.toLowerCase().endsWith(PROJECT_EXT))) {
      const titleFromName = f.name.replace(/\.opengate$/i, '');
      projects.push({
        fileId: f.id,
        projectId: f.appProperties?.ogId ?? '',
        title: f.description?.trim() || titleFromName || 'Untitled',
        name: f.name,
        size: Number(f.size ?? 0),
        modifiedTime: f.modifiedTime ?? '',
        projectUpdatedAt: f.appProperties?.ogAt ?? f.modifiedTime ?? '',
      });
    }
  }

  return { folderId, projects, office };
}

export function listDriveBackups(tokenOverride?: string): Promise<DriveBackupListing> {
  const token = tokenOverride ?? requireToken();
  return queuedDrive(() => listDriveBackupsInternal(token));
}

async function resumableUpload(
  token: string,
  blob: Blob,
  metadata: {
    name: string;
    description?: string;
    mimeType?: string;
    parents?: string[];
    appProperties?: Record<string, string>;
  },
  existingFileId?: string,
): Promise<DriveRawFile> {
  const contentType = metadata.mimeType || 'application/octet-stream';
  const url = existingFileId
    ? `${DRIVE_UPLOAD_URL}/${encodeURIComponent(existingFileId)}?uploadType=resumable&fields=${encodeURIComponent(FILE_FIELDS)}`
    : `${DRIVE_UPLOAD_URL}?uploadType=resumable&fields=${encodeURIComponent(FILE_FIELDS)}`;
  const method = existingFileId ? 'PATCH' : 'POST';
  // Drive PATCH forbids `parents` in the metadata body.
  const payload = existingFileId
    ? {
        name: metadata.name,
        ...(metadata.description !== undefined ? { description: metadata.description } : {}),
        mimeType: contentType,
        ...(metadata.appProperties ? { appProperties: safeAppProps(metadata.appProperties) } : {}),
      }
    : {
        name: metadata.name,
        ...(metadata.description !== undefined ? { description: metadata.description } : {}),
        mimeType: contentType,
        ...(metadata.parents ? { parents: metadata.parents } : {}),
        ...(metadata.appProperties ? { appProperties: safeAppProps(metadata.appProperties) } : {}),
      };

  const initRes = await driveFetch(url, token, {
    method,
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': contentType,
      'X-Upload-Content-Length': String(blob.size),
    },
    body: JSON.stringify(payload),
  });
  if (!initRes.ok) throw new Error(await readDriveError(initRes, 'Could not start Google Drive upload'));

  const uploadUrl = initRes.headers.get('Location') || initRes.headers.get('location');
  if (!uploadUrl) throw new Error('Google Drive did not return an upload address.');

  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: blob,
  });
  if (putRes.status === 401) {
    clearSessionState('Google Drive session expired. Click Connect Google Drive to reconnect.');
    throw new Error('Google Drive session expired. Click Connect Google Drive to reconnect.');
  }
  if (!putRes.ok) throw new Error(await readDriveError(putRes, 'Could not upload backup file to Google Drive'));
  return (await putRes.json()) as DriveRawFile;
}

function isDriveNewer(driveIso: string, localIso: string): boolean {
  const driveMs = Date.parse(driveIso);
  const localMs = Date.parse(localIso);
  if (Number.isFinite(driveMs) && Number.isFinite(localMs)) return driveMs > localMs;
  return driveIso > localIso;
}

function recordSyncTimestamp(): void {
  const now = new Date().toISOString();
  writeMeta({ ...readMeta(), lastSyncAt: now });
  useGoogleDrive.setState({ lastSyncAt: now });
  markBackup(now);
}

async function backupProjectInternal(
  token: string,
  folderId: string,
  existingProjects: DriveBackupItem[],
  project: Project,
  force: boolean,
): Promise<{ status: 'uploaded' | 'unchanged' | 'conflict'; fileId?: string; conflict?: DriveBackupConflict }> {
  const existing = existingProjects.find((x) => x.projectId === project.id);
  if (existing && !force) {
    if (existing.projectUpdatedAt === project.updatedAt) {
      return { status: 'unchanged', fileId: existing.fileId };
    }
    if (isDriveNewer(existing.projectUpdatedAt, project.updatedAt)) {
      return {
        status: 'conflict',
        conflict: {
          projectId: project.id,
          title: project.title || 'Untitled',
          localUpdatedAt: project.updatedAt,
          driveUpdatedAt: existing.projectUpdatedAt,
          fileId: existing.fileId,
        },
      };
    }
  }

  const blob = await exportProjectFile(project);
  const uploaded = await resumableUpload(
    token,
    blob,
    {
      name: `${safeName(project.title)}${PROJECT_EXT}`,
      description: project.title || 'Untitled',
      mimeType: 'application/octet-stream',
      parents: [folderId],
      appProperties: {
        ogRole: 'project',
        ogId: project.id,
        ogAt: project.updatedAt,
        ogVer: '1',
      },
    },
    existing?.fileId,
  );
  return { status: 'uploaded', fileId: uploaded.id };
}

export function backupSingleProjectToDrive(
  project: Project,
  opts: { force?: boolean; silent?: boolean } = {},
): Promise<{ status: 'uploaded' | 'unchanged' | 'conflict'; fileId?: string; conflict?: DriveBackupConflict }> {
  const token = requireToken();
  return queuedDrive(async () => {
    if (!opts.silent) {
      useGoogleDrive.setState({ busy: true, progress: `Backing up ${project.title || 'project'}…`, lastError: null });
    }
    try {
      const listing = await listDriveBackupsInternal(token);
      const res = await backupProjectInternal(token, listing.folderId, listing.projects, project, !!opts.force);
      if (res.status === 'uploaded') recordSyncTimestamp();
      if (!opts.silent) useGoogleDrive.setState({ busy: false, progress: null, lastError: null });
      return res;
    } catch (e) {
      const msg = (e as Error).message || 'Google Drive backup failed.';
      if (!opts.silent) useGoogleDrive.setState({ busy: false, progress: null, lastError: msg });
      throw e;
    }
  });
}

export function backupAllToDrive(
  opts: { force?: boolean; onProgress?: (msg: string) => void } = {},
): Promise<DriveBackupSummary> {
  const token = requireToken();
  return queuedDrive(async () => {
    const report = (msg: string) => {
      useGoogleDrive.setState({ busy: true, progress: msg, lastError: null });
      opts.onProgress?.(msg);
    };
    report('Checking Google Drive backups…');
    try {
      const listing = await listDriveBackupsInternal(token);
      const rows = await listProjects();
      const summary: DriveBackupSummary = { uploaded: 0, unchanged: 0, conflicts: [], officeUploaded: false };

      for (let i = 0; i < rows.length; i++) {
        const p = await loadProject(rows[i].id);
        if (!p) continue;
        report(`Backing up ${p.title || 'Untitled'} (${i + 1}/${rows.length})…`);
        const res = await backupProjectInternal(token, listing.folderId, listing.projects, p, !!opts.force);
        if (res.status === 'uploaded') summary.uploaded++;
        else if (res.status === 'unchanged') summary.unchanged++;
        else if (res.status === 'conflict' && res.conflict) summary.conflicts.push(res.conflict);
      }

      if (typeof indexedDB !== 'undefined') {
        const standaloneFiles = await listOfficeFiles(undefined);
        if (standaloneFiles.length > 0) {
          const newest = standaloneFiles.reduce((max, f) => (f.updatedAt > max ? f.updatedAt : max), '');
          const needsOffice = opts.force
            || !listing.office
            || listing.office.updatedAt !== newest
            || listing.office.count !== standaloneFiles.length;
          if (needsOffice) {
            report('Backing up standalone Office documents…');
            const { default: JSZip } = await import('jszip');
            const zip = new JSZip();
            await writeOfficeArchive(zip, standaloneFiles);
            const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
            await resumableUpload(
              token,
              blob,
              {
                name: STANDALONE_OFFICE_FILENAME,
                description: `Standalone Office (${standaloneFiles.length})`,
                mimeType: 'application/zip',
                parents: [listing.folderId],
                appProperties: {
                  ogRole: 'office',
                  ogAt: newest,
                  ogCount: String(standaloneFiles.length),
                  ogVer: '1',
                },
              },
              listing.office?.fileId,
            );
            summary.officeUploaded = true;
          }
        }
      }

      if (summary.uploaded > 0 || summary.officeUploaded || summary.conflicts.length === 0) {
        recordSyncTimestamp();
      }
      useGoogleDrive.setState({ busy: false, progress: null, lastError: null });
      return summary;
    } catch (e) {
      const msg = (e as Error).message || 'Google Drive backup failed.';
      useGoogleDrive.setState({ busy: false, progress: null, lastError: msg });
      throw e;
    }
  });
}

export function restoreProjectFromDrive(item: DriveBackupItem, opts: { asCopy: boolean }): Promise<Project> {
  const token = requireToken();
  return queuedDrive(async () => {
    useGoogleDrive.setState({ busy: true, progress: `Downloading ${item.title}…`, lastError: null });
    try {
      const res = await driveFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(item.fileId)}?alt=media`, token);
      if (!res.ok) throw new Error(await readDriveError(res, `Could not download ${item.title}`));
      const blob = await res.blob();
      const filename = item.name.toLowerCase().endsWith(PROJECT_EXT) ? item.name : `${safeName(item.title)}${PROJECT_EXT}`;
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      const restored = await readProjectFile(file, opts.asCopy);
      await saveProject(restored);
      if (!opts.asCopy && useStore.getState().project?.id === restored.id) {
        const { session } = await import('../script/session');
        session.reset();
        useStore.getState().open(restored);
        useStore.setState({ saveState: 'saved' });
      }
      useGoogleDrive.setState({ busy: false, progress: null, lastError: null });
      return restored;
    } catch (e) {
      const msg = (e as Error).message || `Could not restore ${item.title}.`;
      useGoogleDrive.setState({ busy: false, progress: null, lastError: msg });
      throw e;
    }
  });
}

export function restoreStandaloneOfficeFromDrive(item: DriveOfficeBackupItem): Promise<number> {
  const token = requireToken();
  return queuedDrive(async () => {
    useGoogleDrive.setState({ busy: true, progress: 'Restoring standalone Office documents…', lastError: null });
    try {
      const res = await driveFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(item.fileId)}?alt=media`, token);
      if (!res.ok) throw new Error(await readDriveError(res, 'Could not download Office documents backup'));
      const data = await res.arrayBuffer();
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(data);
      const files = await readOfficeArchive(zip);
      const added = await restoreStandaloneOfficeFiles(files);
      useGoogleDrive.setState({ busy: false, progress: null, lastError: null });
      return added;
    } catch (e) {
      const msg = (e as Error).message || 'Could not restore Office documents.';
      useGoogleDrive.setState({ busy: false, progress: null, lastError: msg });
      throw e;
    }
  });
}

export function deleteDriveBackup(fileId: string): Promise<void> {
  const token = requireToken();
  return queuedDrive(async () => {
    useGoogleDrive.setState({ busy: true, progress: 'Moving backup to Google Drive Trash…', lastError: null });
    try {
      const res = await driveFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?fields=id,trashed`, token, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ trashed: true }),
      });
      if (!res.ok) throw new Error(await readDriveError(res, 'Could not delete Google Drive backup'));
      useGoogleDrive.setState({ busy: false, progress: null, lastError: null });
    } catch (e) {
      const msg = (e as Error).message || 'Could not delete Google Drive backup.';
      useGoogleDrive.setState({ busy: false, progress: null, lastError: msg });
      throw e;
    }
  });
}

// ---------- Auto-backup subscription ----------

export function startGoogleDriveAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastKey = '';

  const check = () => {
    const state = useStore.getState();
    const project = state.project;
    if (!project) return;
    if (state.saveState !== 'saved' || useTabLock.getState().readOnly) return;
    if (!useGoogleDrive.getState().autoBackup) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (!getValidToken()) return;
    const key = `${project.id}:${project.updatedAt}`;
    if (key === lastKey) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const cur = useStore.getState();
      if (cur.project !== project || cur.saveState !== 'saved' || useTabLock.getState().readOnly) return;
      if (!useGoogleDrive.getState().autoBackup || !getValidToken()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      lastKey = key;
      void backupSingleProjectToDrive(project, { silent: true }).catch((err) => {
        lastKey = '';
        console.warn('Google Drive auto-backup failed', err);
      });
    }, 15_000);
  };

  const unsubStore = useStore.subscribe(check);
  const unsubDrive = useGoogleDrive.subscribe((s, prev) => {
    if (s.autoBackup !== prev.autoBackup || s.connected !== prev.connected) check();
  });
  return () => {
    clearTimeout(timer);
    unsubStore();
    unsubDrive();
  };
}
