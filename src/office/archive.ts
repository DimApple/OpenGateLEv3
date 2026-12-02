import type JSZip from 'jszip';
import { packOffice, unpackOffice, type OfficeFile } from './format';

// Internal archive entries only; no separate Office file format is required by users.
export async function writeOfficeArchive(zip: JSZip, files: OfficeFile[]) {
  const ids: string[] = [];
  for (const file of files) {
    const id = file.archiveId ?? file.id;
    if (ids.includes(id) || !/^[a-zA-Z0-9-]+$/.test(id)) throw new Error('Invalid Office attachment ID.');
    ids.push(id);
    zip.file(`office/${id}.bin`, await packOffice(file).arrayBuffer());
  }
  if (ids.length) zip.file('office/manifest.json', JSON.stringify({ version: 1, ids }));
}
export async function readOfficeArchive(zip: JSZip): Promise<OfficeFile[]> {
  const files: OfficeFile[] = [];
  for (const entry of zip.file(/^office\/[^/]+\.bin$/)) {
    const id = entry.name.slice(7, -4);
    if (!/^[a-zA-Z0-9-]+$/.test(id)) throw new Error('Invalid Office attachment ID.');
    try {
      const file = await unpackOffice(new Blob([await entry.async('arraybuffer')]));
      files.push({ ...file, id });
    } catch { throw new Error(`Damaged Office attachment (${id}). Project import stopped; original archive unchanged.`); }
  }
  const manifest = zip.file('office/manifest.json');
  if (manifest) {
    const meta = JSON.parse(await manifest.async('string'));
    if (meta?.version !== 1 || !Array.isArray(meta.ids) || meta.ids.length !== files.length || new Set(meta.ids).size !== files.length || !files.every(f => meta.ids.includes(f.id))) throw new Error('Missing or invalid Office attachments. Project import stopped.');
  }
  return files;
}
