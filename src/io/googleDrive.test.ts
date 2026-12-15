// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newProject } from '../model/defaults';
import { db, deleteProject, listProjects, loadProject, saveProject } from '../store/db';
import { useStore } from '../store/project';
import { importOfficeFile, listOfficeFiles, removeProjectOfficeFiles } from '../office/standaloneStore';
import {
  BACKUP_FOLDER_NAME,
  GOOGLE_DRIVE_CLIENT_ID,
  GOOGLE_DRIVE_SCOPE,
  STANDALONE_OFFICE_FILENAME,
  backupAllToDrive,
  backupSingleProjectToDrive,
  connectGoogleDrive,
  deleteDriveBackup,
  disconnectGoogleDrive,
  ensureBackupFolder,
  getValidToken,
  listDriveBackups,
  reloadGoogleDriveState,
  restoreProjectFromDrive,
  restoreStandaloneOfficeFromDrive,
} from './googleDrive';

interface MockDriveFile {
  id: string;
  name: string;
  description?: string;
  mimeType: string;
  parents?: string[];
  trashed?: boolean;
  modifiedTime: string;
  appProperties?: Record<string, string>;
  content?: Uint8Array;
}

class MockDriveServer {
  files = new Map<string, MockDriveFile>();
  uploads = new Map<string, { existingId?: string; meta: Record<string, unknown> }>();
  calls: { method: string; url: string; body?: unknown }[] = [];
  nextId = 1;
  failAbout = false;
  force401 = false;

  install() {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init.method || 'GET').toUpperCase();

      if (url.startsWith('https://upload.session/')) {
        const sid = url.slice('https://upload.session/'.length);
        const pending = this.uploads.get(sid);
        this.calls.push({ method, url, body: pending?.meta });
        if (this.force401) return new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), { status: 401 });
        if (!pending) return new Response('No session', { status: 404 });
        const blob = init.body as Blob;
        const buf = new Uint8Array(await blob.arrayBuffer());
        const id = pending.existingId ?? `file-${this.nextId++}`;
        const prev = pending.existingId ? this.files.get(pending.existingId) : undefined;
        const meta = pending.meta as {
          name?: string;
          description?: string;
          mimeType?: string;
          parents?: string[];
          appProperties?: Record<string, string>;
        };
        const record: MockDriveFile = {
          id,
          name: meta.name ?? prev?.name ?? 'file',
          description: meta.description ?? prev?.description,
          mimeType: meta.mimeType ?? prev?.mimeType ?? 'application/octet-stream',
          parents: prev?.parents ?? meta.parents,
          trashed: false,
          modifiedTime: new Date().toISOString(),
          appProperties: meta.appProperties ?? prev?.appProperties,
          content: buf,
        };
        this.files.set(id, record);
        return new Response(JSON.stringify(this.serialize(record)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      this.calls.push({ method, url, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });

      if (this.force401) {
        return new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), { status: 401 });
      }

      if (url.startsWith('https://www.googleapis.com/drive/v3/about')) {
        if (this.failAbout) return new Response('Forbidden', { status: 403 });
        return new Response(JSON.stringify({ user: { displayName: 'Levi Crew', emailAddress: 'crew@example.com' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
        const parsed = new URL(url);
        const pathTail = parsed.pathname.replace(/^\/upload\/drive\/v3\/files\/?/, '');
        const existingId = pathTail ? decodeURIComponent(pathTail) : undefined;
        const meta = JSON.parse(init.body as string) as Record<string, unknown>;
        const sid = `s-${this.nextId++}`;
        this.uploads.set(sid, { existingId, meta });
        return new Response('', {
          status: 200,
          headers: { Location: `https://upload.session/${sid}` },
        });
      }

      if (url.startsWith('https://www.googleapis.com/drive/v3/files')) {
        const parsed = new URL(url);
        const pathTail = parsed.pathname.replace(/^\/drive\/v3\/files\/?/, '');

        if (!pathTail && method === 'GET') {
          const q = parsed.searchParams.get('q') ?? '';
          const matched = [...this.files.values()].filter((f) => {
            if (q.includes('trashed=false') && f.trashed) return false;
            if (q.includes("mimeType='application/vnd.google-apps.folder'") && f.mimeType !== 'application/vnd.google-apps.folder') return false;
            if (q.includes("value='backupRoot'") && f.appProperties?.ogRole !== 'backupRoot') return false;
            const nameMatch = q.match(/name='([^']+)'/);
            if (nameMatch && f.name !== nameMatch[1]) return false;
            const parentMatch = q.match(/'([^']+)' in parents/);
            if (parentMatch && !f.parents?.includes(parentMatch[1])) return false;
            return true;
          }).sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
          return new Response(JSON.stringify({ files: matched.map((f) => this.serialize(f)) }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        if (!pathTail && method === 'POST') {
          const body = JSON.parse(init.body as string) as { name: string; mimeType: string; appProperties?: Record<string, string> };
          const id = `folder-${this.nextId++}`;
          const rec: MockDriveFile = {
            id,
            name: body.name,
            mimeType: body.mimeType,
            appProperties: body.appProperties,
            trashed: false,
            modifiedTime: new Date().toISOString(),
          };
          this.files.set(id, rec);
          return new Response(JSON.stringify(this.serialize(rec)), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        const fileId = decodeURIComponent(pathTail);
        const existing = this.files.get(fileId);
        if (!existing) return new Response(JSON.stringify({ error: { message: 'Not Found' } }), { status: 404 });

        if (method === 'GET' && parsed.searchParams.get('alt') === 'media') {
          const bytes = existing.content ?? new Uint8Array();
          return new Response(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), { status: 200 });
        }

        if (method === 'GET') {
          return new Response(JSON.stringify(this.serialize(existing)), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        if (method === 'PATCH') {
          const patch = JSON.parse(init.body as string) as { trashed?: boolean };
          if (typeof patch.trashed === 'boolean') existing.trashed = patch.trashed;
          return new Response(JSON.stringify(this.serialize(existing)), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      return new Response('Unhandled URL: ' + url, { status: 500 });
    }));
  }

  private serialize(f: MockDriveFile) {
    return {
      id: f.id,
      name: f.name,
      description: f.description,
      mimeType: f.mimeType,
      size: String(f.content?.byteLength ?? 0),
      modifiedTime: f.modifiedTime,
      trashed: Boolean(f.trashed),
      appProperties: f.appProperties,
    };
  }
}

async function clearDb() {
  for (const row of await listProjects()) await deleteProject(row.id);
  await removeProjectOfficeFiles(undefined as unknown as string).catch(() => {});
  const standalone = await listOfficeFiles(undefined);
  if (standalone.length) {
    const officeDb = (await import('dexie')).default;
    void officeDb;
  }
}

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => { data.delete(k); },
    setItem: (k: string, v: string) => { data.set(k, String(v)); },
  };
}

describe('Google Drive cloud backup', () => {
  let server: MockDriveServer;
  let revokeMock: ReturnType<typeof vi.fn>;
  let initTokenClientMock: ReturnType<typeof vi.fn>;
  let requestAccessTokenMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();
    const win = { dispatchEvent: vi.fn() } as unknown as Record<string, unknown>;
    vi.stubGlobal('localStorage', ls);
    vi.stubGlobal('sessionStorage', ss);
    vi.stubGlobal('window', win);
    vi.stubGlobal('FileReader', class {
      result: ArrayBuffer | null = null;
      onload: ((e: { target: { result: ArrayBuffer } }) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      readAsArrayBuffer(blob: Blob) {
        void blob.arrayBuffer().then((buf) => {
          this.result = buf;
          this.onload?.({ target: { result: buf } });
        }, (err) => this.onerror?.(err));
      }
    });

    localStorage.clear();
    sessionStorage.clear();
    useStore.setState({ project: null, past: [], future: [], saveState: 'saved' });
    await db.projects.clear();
    await db.media.clear();
    await db.sync.clear();
    await db.meta.clear();
    await db.fileHandles.clear();
    // Ensure standalone Office DB is empty between tests
    for (const f of await listOfficeFiles(undefined)) {
      const { removeOfficeFile } = await import('../office/standaloneStore');
      await removeOfficeFile(f.id);
    }

    server = new MockDriveServer();
    server.install();

    revokeMock = vi.fn((_tok: string, done: () => void) => done());
    requestAccessTokenMock = vi.fn();
    initTokenClientMock = vi.fn((cfg: { client_id: string; scope: string; callback: (r: { access_token: string; expires_in: number }) => void }) => ({
      requestAccessToken: (override?: unknown) => {
        requestAccessTokenMock(cfg, override);
        cfg.callback({ access_token: 'tok-123', expires_in: 3600 });
      },
    }));
    win.google = {
      accounts: {
        oauth2: {
          initTokenClient: initTokenClientMock,
          revoke: revokeMock,
        },
      },
    };
    reloadGoogleDriveState();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('connects via GIS, persists session token, handles expiry/401, and disconnects cleanly', async () => {
    await connectGoogleDrive();

    expect(initTokenClientMock).toHaveBeenCalledWith(expect.objectContaining({
      client_id: GOOGLE_DRIVE_CLIENT_ID,
      scope: GOOGLE_DRIVE_SCOPE,
    }));
    expect(getValidToken()).toBe('tok-123');
    expect(sessionStorage.getItem('opengate.gdrive.session')).toContain('tok-123');

    // Simulating a page reload restores the session while within expiry
    reloadGoogleDriveState();
    expect(getValidToken()).toBe('tok-123');

    // Expired token clears itself cleanly
    sessionStorage.setItem('opengate.gdrive.session', JSON.stringify({ accessToken: 'old', expiresAt: Date.now() - 5000 }));
    expect(getValidToken()).toBeNull();

    // 401 from Drive invalidates the stored token
    await connectGoogleDrive();
    expect(getValidToken()).toBe('tok-123');
    server.force401 = true;
    await expect(listDriveBackups()).rejects.toThrow(/session expired/i);
    expect(getValidToken()).toBeNull();
    server.force401 = false;

    // Disconnect revokes token and clears session/account info
    await connectGoogleDrive();
    disconnectGoogleDrive();
    expect(revokeMock).toHaveBeenCalledWith('tok-123', expect.any(Function));
    expect(getValidToken()).toBeNull();
    expect(sessionStorage.getItem('opengate.gdrive.session')).toBeNull();
  });

  it('creates OpenGate Backups folder once and reuses it on later calls', async () => {
    await connectGoogleDrive();
    const id1 = await ensureBackupFolder('tok-123');
    const id2 = await ensureBackupFolder('tok-123');

    expect(id1).toBe(id2);
    const folders = [...server.files.values()].filter((f) => f.name === BACKUP_FOLDER_NAME);
    expect(folders).toHaveLength(1);
    expect(folders[0].appProperties?.ogRole).toBe('backupRoot');
  });

  it('uses POST with parents on initial upload and PATCH without parents on updates, keeping appProperties under 124 UTF-8 bytes', async () => {
    await connectGoogleDrive();
    const unicodeTitle = 'Wandering Rose 🎬 — 日本語テスト非常に長いタイトルあいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめも';
    const p = { ...newProject(unicodeTitle), updatedAt: '2026-12-15T10:00:00.000Z' };
    await saveProject(p);

    const first = await backupSingleProjectToDrive(p);
    expect(first.status).toBe('uploaded');
    const postInit = server.calls.find((c) => c.method === 'POST' && c.url.includes('/upload/drive/v3/files'));
    expect(postInit).toBeDefined();
    expect((postInit!.body as { parents?: string[] }).parents).toBeDefined();

    // Verify all appProperties entries are strictly under Google Drive's 124-byte UTF-8 limit
    const enc = new TextEncoder();
    const storedFile = server.files.get(first.fileId!)!;
    for (const [k, v] of Object.entries(storedFile.appProperties ?? {})) {
      expect(enc.encode(k).length + enc.encode(v).length).toBeLessThan(124);
    }
    expect(storedFile.description).toBe(unicodeTitle);

    // Same updatedAt skips redundant upload
    const skipped = await backupSingleProjectToDrive(p);
    expect(skipped.status).toBe('unchanged');

    // Newer local edit updates in-place via PATCH without `parents`
    const edited = { ...p, updatedAt: '2026-12-15T11:00:00.000Z' };
    await saveProject(edited);
    const second = await backupSingleProjectToDrive(edited);
    expect(second.status).toBe('uploaded');
    expect(second.fileId).toBe(first.fileId);

    const patchInit = server.calls.find((c) => c.method === 'PATCH' && c.url.includes('/upload/drive/v3/files/'));
    expect(patchInit).toBeDefined();
    expect((patchInit!.body as { parents?: string[] }).parents).toBeUndefined();
  });

  it('detects conflicts when Drive copy is newer and allows force overwrite', async () => {
    await connectGoogleDrive();
    const p = { ...newProject('Conflict Film'), updatedAt: '2026-12-15T12:00:00.000Z' };
    await backupSingleProjectToDrive(p);

    const staleLocal = { ...p, updatedAt: '2026-12-15T09:00:00.000Z' };
    const res = await backupSingleProjectToDrive(staleLocal);
    expect(res.status).toBe('conflict');
    expect(res.conflict?.driveUpdatedAt).toBe('2026-12-15T12:00:00.000Z');

    const forced = await backupSingleProjectToDrive(staleLocal, { force: true });
    expect(forced.status).toBe('uploaded');
    const listing = await listDriveBackups();
    expect(listing.projects[0].projectUpdatedAt).toBe('2026-12-15T09:00:00.000Z');
  });

  it('restores a project cleanly to IndexedDB (both Replace local and Restore as copy)', async () => {
    await connectGoogleDrive();
    const original = { ...newProject('Moonlight Cut'), updatedAt: '2026-12-15T10:00:00.000Z' };
    await saveProject(original);
    await backupSingleProjectToDrive(original);

    const { projects } = await listDriveBackups();
    expect(projects).toHaveLength(1);

    // Clear local storage as on a brand new device and restore directly
    await clearDb();
    expect(await listProjects()).toHaveLength(0);
    const restored = await restoreProjectFromDrive(projects[0], { asCopy: false });
    expect(restored.id).toBe(original.id);
    expect(restored.title).toBe('Moonlight Cut');
    expect((await loadProject(original.id))?.title).toBe('Moonlight Cut');

    // Restore as copy preserves existing project and adds a distinct copy ID
    const copy = await restoreProjectFromDrive(projects[0], { asCopy: true });
    expect(copy.id).not.toBe(original.id);
    const allLocal = await listProjects();
    expect(allLocal).toHaveLength(2);
  });

  it('backs up and restores standalone Office documents without creating duplicates, and trashes backups', async () => {
    await connectGoogleDrive();
    const docBlob = new Blob(['Call sheet draft notes'], { type: 'text/plain' });
    await importOfficeFile(new File([docBlob], 'Prod Notes.txt', { type: 'text/plain' }), undefined);
    expect(await listOfficeFiles(undefined)).toHaveLength(1);

    const summary = await backupAllToDrive();
    expect(summary.officeUploaded).toBe(true);

    const listing = await listDriveBackups();
    expect(listing.office).not.toBeNull();
    expect(listing.office?.name).toBe(STANDALONE_OFFICE_FILENAME);
    expect(listing.office?.count).toBe(1);

    // Clear standalone Office DB then restore from Drive
    for (const f of await listOfficeFiles(undefined)) {
      const { removeOfficeFile } = await import('../office/standaloneStore');
      await removeOfficeFile(f.id);
    }
    expect(await listOfficeFiles(undefined)).toHaveLength(0);

    const addedFirst = await restoreStandaloneOfficeFromDrive(listing.office!);
    expect(addedFirst).toBe(1);
    const restoredDocs = await listOfficeFiles(undefined);
    expect(restoredDocs).toHaveLength(1);
    expect(restoredDocs[0].originalFileName).toBe('Prod Notes.txt');

    // Second restore skips duplicates
    const addedSecond = await restoreStandaloneOfficeFromDrive(listing.office!);
    expect(addedSecond).toBe(0);
    expect(await listOfficeFiles(undefined)).toHaveLength(1);

    // Trash removes backup from Drive listing
    await deleteDriveBackup(listing.office!.fileId);
    const afterTrash = await listDriveBackups();
    expect(afterTrash.office).toBeNull();
  });
});
