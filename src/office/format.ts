import { newId } from '../model/ids';
export const OFFICE_EXT = '.ogoffice';
export const MAX_OFFICE_BYTES = 100 * 1024 * 1024;
export interface OfficeFile {
  id: string; version: 1; title: string; originalFileName: string; updatedAt: string;
  storageMode: 'managed'; blob: Blob; projectId?: string; archiveId?: string;
}
export function managedFile(file: Blob, name: string, projectId?: string): OfficeFile {
  if (file.size > MAX_OFFICE_BYTES) throw new Error('Document exceeds the 100 MiB limit.');
  if (!name.trim() || /[\\/\x00-\x1f]/.test(name)) throw new Error('Invalid document filename.');
  return { id: newId(), version: 1, title: name, originalFileName: name, updatedAt: new Date().toISOString(), storageMode: 'managed', blob: file, projectId };
}
// Binary envelope: magic + JSON metadata line + original bytes. No base64 expansion.
const MAGIC = 'OpenGateOffice/1\n';
export function packOffice(file: OfficeFile): Blob {
  return new Blob([MAGIC, JSON.stringify({ name: file.originalFileName, title: file.title, type: file.blob.type, size: file.blob.size }), '\n', file.blob], { type: 'application/octet-stream' });
}
export async function unpackOffice(blob: Blob, projectId?: string): Promise<OfficeFile> {
  const bytes = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
  const first = bytes.indexOf(10), second = bytes.indexOf(10, first + 1);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  if (first < 0 || second < 0 || decoder.decode(bytes.slice(0, first + 1)) !== MAGIC) throw new Error('Unsupported or damaged Office document.');
  const m = JSON.parse(decoder.decode(bytes.slice(first + 1, second)));
  if (!m || typeof m.name !== 'string' || typeof m.title !== 'string' || typeof m.type !== 'string' || !Number.isSafeInteger(m.size) || m.size !== blob.size - second - 1) throw new Error('Invalid Office document metadata.');
  const row = managedFile(blob.slice(second + 1, blob.size, m.type), m.name, projectId);
  return { ...row, title: m.title };
}
