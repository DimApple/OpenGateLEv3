import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Google Drive backups against a fake Drive (the real one needs Google sign-in, which tests can't do).

const projects = [
  { id: 'p1', title: 'The Last Reel', updatedAt: '2026-12-12T10:00:00.000Z' },
  { id: 'p2', title: 'Short: Kettle', updatedAt: '2026-12-12T09:00:00.000Z' },
];
vi.mock('./store/db', () => ({
  listProjects: vi.fn(async () => projects.map((p) => ({ ...p }))),
  loadProject: vi.fn(async (id: string) => ({ ...projects.find((p) => p.id === id)! })),
}));
vi.mock('./io/files', async (orig) => ({ ...(await orig<typeof import('./io/files')>()), exportProjectFile: vi.fn(async (p: { id: string; updatedAt: string }) => new Blob([`zip of ${p.id} @ ${p.updatedAt}`])) }));
vi.mock('./io/driveConfig', () => ({ GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com' }));
vi.mock('./model/dates', async (orig) => ({ ...(await orig<typeof import('./model/dates')>()), todayISO: vi.fn(() => today) }));

let today = '2026-12-12';

interface FakeFile { id: string; name: string; parents?: string[]; mimeType?: string; trashed?: boolean; appProperties?: Record<string, string>; body?: string }
let files: FakeFile[] = [];
let calls: string[] = [];
let failWith: number | null = null;
const readBlob = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(b); });
let nextId = 1;

/** Just enough of the Drive v3 API: query by name/parent/appProperties, create (multipart), update media/name, get, delete. */
async function fakeFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  const method = init.method ?? 'GET';
  calls.push(`${method} ${url.pathname}${url.search.includes('uploadType') ? '?' + url.searchParams.get('uploadType') : ''}`);
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  if (failWith) return new Response('{}', { status: failWith });
  const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
  const m = url.pathname.match(/\/files\/([^/]+)$/);
  if (url.pathname === '/drive/v3/files' && method === 'GET') {
    const qs = url.searchParams.get('q')!;
    const live = files.filter((f) => !f.trashed);
    const hit = live.filter((f) => {
      const name = qs.match(/name='([^']+)'/); if (name && f.name !== name[1]) return false;
      if (qs.includes("mimeType='application/vnd.google-apps.folder'") && f.mimeType !== 'application/vnd.google-apps.folder') return false;
      const parent = qs.match(/'([^']+)' in parents/); if (parent && !f.parents?.includes(parent[1])) return false;
      for (const [, k, v] of qs.matchAll(/key='(\w+)' and value='([^']+)'/g)) if (f.appProperties?.[k] !== v) return false;
      return true;
    });
    return json({ files: hit.map((f) => ({ id: f.id, appProperties: f.appProperties })) });
  }
  if (url.pathname === '/drive/v3/files' && method === 'POST') {
    const meta = JSON.parse(String(init.body)); const f = { id: 'f' + nextId++, ...meta }; files.push(f); return json({ id: f.id });
  }
  if (url.pathname === '/upload/drive/v3/files' && method === 'POST') {
    const text = await readBlob(init.body as Blob);
    const meta = JSON.parse(text.split('\r\n\r\n')[1].split('\r\n')[0]);
    const body = text.split('\r\n\r\n')[2].split('\r\n--')[0];
    const f = { id: 'f' + nextId++, ...meta, body }; files.push(f); return json({ id: f.id });
  }
  if (m && url.pathname.includes('/upload/') && method === 'PATCH') { files.find((f) => f.id === m[1])!.body = await readBlob(init.body as Blob); return json({}); }
  if (m && method === 'PATCH') { Object.assign(files.find((f) => f.id === m[1])!, JSON.parse(String(init.body))); return json({}); }
  if (m && method === 'DELETE') { files = files.filter((f) => f.id !== m[1]); return new Response(null, { status: 204 }); }
  if (m && method === 'GET') { const f = files.find((x) => x.id === m[1]); return f ? json({ id: f.id, trashed: !!f.trashed }) : new Response('{}', { status: 404 }); }
  throw new Error('unexpected ' + method + ' ' + url);
}

beforeEach(async () => {
  files = []; calls = []; failWith = null; nextId = 1; today = '2026-12-12';
  projects[0].updatedAt = '2026-12-12T10:00:00.000Z';
  localStorage.clear();
  localStorage.setItem('opengate.drive', JSON.stringify({ connected: true, done: {} }));
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  (await import('./io/drive'))._setToken('tok');
});
afterEach(() => vi.unstubAllGlobals());

const backups = () => files.filter((f) => f.mimeType !== 'application/vnd.google-apps.folder').map((f) => f.name).sort();

describe('Google Drive backups', () => {
  it('makes the folder once and puts one dated copy of each project in it', async () => {
    const { backupToDrive, driveState, FOLDER_NAME } = await import('./io/drive');
    expect(await backupToDrive()).toBe(2);
    const folders = files.filter((f) => f.mimeType === 'application/vnd.google-apps.folder');
    expect(folders.map((f) => f.name)).toEqual([FOLDER_NAME]);
    expect(backups()).toEqual(['2026-12-12 Short Kettle.opengate', '2026-12-12 The Last Reel.opengate'].sort());
    expect(files.every((f) => f.mimeType === 'application/vnd.google-apps.folder' || f.parents?.[0] === folders[0].id)).toBe(true);
    expect(files.find((f) => f.name.includes('Last Reel'))!.body).toBe('zip of p1 @ 2026-12-12T10:00:00.000Z');
    expect(driveState().lastAt).toBeTruthy();
    expect(localStorage.getItem('opengate.lastBackup')).toBe(driveState().lastAt); // the home page's "Last backup"
  });

  it('skips projects that haven’t changed, and replaces today’s copy (no duplicates) when one has', async () => {
    const { backupToDrive } = await import('./io/drive');
    await backupToDrive();
    calls = [];
    expect(await backupToDrive()).toBe(0);
    expect(calls.filter((c) => c.startsWith('POST') || c.startsWith('PATCH'))).toEqual([]); // nothing uploaded
    projects[0].updatedAt = '2026-12-12T11:30:00.000Z';
    expect(await backupToDrive()).toBe(1);
    expect(backups()).toHaveLength(2);
    expect(files.find((f) => f.name.includes('Last Reel'))!.body).toBe('zip of p1 @ 2026-12-12T11:30:00.000Z');
  });

  it('keeps a new copy each day and only the newest 30 days', async () => {
    const { backupToDrive, KEEP_DAYS } = await import('./io/drive');
    for (let d = 1; d <= 33; d++) {
      today = `2027-01-${String(d).padStart(2, '0')}`;
      projects[0].updatedAt = `${today}T10:00:00.000Z`;
      await backupToDrive();
    }
    const reel = backups().filter((n) => n.includes('Last Reel'));
    expect(reel).toHaveLength(KEEP_DAYS);
    expect(reel[0]).toBe('2027-01-04 The Last Reel.opengate'); // the 3 oldest were removed
    expect(reel[reel.length - 1]).toBe('2027-01-33 The Last Reel.opengate');
    expect(backups().filter((n) => n.includes('Kettle'))).toHaveLength(1); // unchanged project: one copy, untouched
  });

  it('remakes the folder if it was deleted from Drive', async () => {
    const { backupToDrive } = await import('./io/drive');
    await backupToDrive();
    for (const f of files) f.trashed = true;
    await backupToDrive({ force: true });
    expect(files.filter((f) => !f.trashed && f.mimeType === 'application/vnd.google-apps.folder')).toHaveLength(1);
    expect(files.filter((f) => !f.trashed && f.mimeType !== 'application/vnd.google-apps.folder')).toHaveLength(2);
  });

  it('says in plain words when Google needs a click, and when Drive is unreachable; nothing is marked as backed up', async () => {
    const { backupToDrive, driveState, _setToken } = await import('./io/drive');
    _setToken(null);
    await expect(backupToDrive()).rejects.toThrow(/one click/);
    _setToken('tok');
    failWith = 401;
    await expect(backupToDrive()).rejects.toThrow(/one click/);
    _setToken('tok');
    failWith = null;
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(backupToDrive()).rejects.toThrow(/Couldn’t reach Google Drive/);
    expect(driveState().done).toEqual({});
    expect(localStorage.getItem('opengate.lastBackup')).toBeNull();
  });

  it('disconnecting forgets Drive on this device', async () => {
    const { disconnectDrive, driveState, hasToken } = await import('./io/drive');
    disconnectDrive();
    expect(driveState().connected).toBe(false);
    expect(hasToken()).toBe(false);
  });
});
