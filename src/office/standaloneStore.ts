import { newId } from '../model/ids';
import Dexie, { type Table } from 'dexie';
import { managedFile, unpackOffice, OFFICE_EXT, MAX_OFFICE_BYTES, type OfficeFile } from './format';
export type { OfficeFile } from './format';
class OfficeDB extends Dexie {
  files!: Table<OfficeFile, string>;
  constructor() { super('opengate-office'); this.version(1).stores({ files: 'id, updatedAt' }); this.version(2).stores({ files: 'id, updatedAt, projectId' }); }
}
const db = new OfficeDB();
export const listOfficeFiles = (projectId?: string) => db.files.orderBy('updatedAt').reverse().filter((row) => row.projectId === projectId).toArray();
export async function importOfficeFile(file: File, projectId?: string) {
  const row = file.name.toLowerCase().endsWith(OFFICE_EXT) ? await unpackOffice(file, projectId) : managedFile(file.slice(0, file.size, file.type), file.name, projectId);
  await db.files.add(row);
  return row;
}
export const removeOfficeFile = (id: string) => db.files.delete(id);

/** Merge archive attachments without deleting local documents or sharing IDs across projects. */
export async function restoreOfficeFiles(projectId: string, files: OfficeFile[]) {
  await db.transaction('rw', db.files, async () => {
    const existing = await db.files.where('projectId').equals(projectId).toArray();
    for (const file of files) {
      const duplicate = existing.some(row => row.id === file.id || row.archiveId === file.id);
      if (duplicate) continue;
      const id = await db.files.get(file.id) ? newId() : file.id;
      const row = { ...file, id, archiveId: file.id, projectId };
      await db.files.add(row);
      existing.push(row);
    }
  });
}
/** Merge standalone Office attachments without duplicating existing standalone docs or colliding with project-scoped IDs. */
export async function restoreStandaloneOfficeFiles(files: OfficeFile[]): Promise<number> {
  let added = 0;
  await db.transaction('rw', db.files, async () => {
    const existing = await db.files.filter((row) => row.projectId === undefined).toArray();
    for (const file of files) {
      const duplicate = existing.some((row) => row.id === file.id || row.archiveId === file.id);
      if (duplicate) continue;
      const id = await db.files.get(file.id) ? newId() : file.id;
      const row: OfficeFile = { ...file, id, archiveId: file.id, projectId: undefined };
      await db.files.add(row);
      existing.push(row);
      added++;
    }
  });
  return added;
}
export const removeProjectOfficeFiles = (projectId: string) => db.files.where('projectId').equals(projectId).delete();

export const renameOfficeFile = (id: string, title: string) => db.files.update(id, { title, updatedAt: new Date().toISOString() });

/** Replace only the managed copy, never the user's source file. */
export async function replaceOfficePdf(id: string, blob: Blob) {
  if (!blob.size || blob.type !== 'application/pdf') throw new Error('Invalid PDF output.');
  if (blob.size > MAX_OFFICE_BYTES) throw new Error('Document exceeds the 100 MiB limit.');
  await db.transaction('rw', db.files, async () => {
    const existing = await db.files.get(id);
    if (!existing) throw new Error('Document no longer exists.');
    // Put the complete record atomically: retain identity, title and project association.
    await db.files.put({...existing, blob, updatedAt: new Date().toISOString()});
  });
}
