// @vitest-environment node
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { managedFile } from './format';
import { readOfficeArchive, writeOfficeArchive } from './archive';
describe('project Office archive', () => {
  it('round trips original bytes and stable attachment IDs', async () => {
    const zip = new JSZip();
    const file = managedFile(new Blob(['hello'], { type: 'text/plain' }), 'note.txt', 'old');
    await writeOfficeArchive(zip, [file]);
    const loaded = await JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }));
    const [restored] = await readOfficeArchive(loaded);
    expect(restored.id).toBe(file.id);
    expect(restored.originalFileName).toBe('note.txt');
    expect(await restored.blob.text()).toBe('hello');
  });
  it('accepts older archives without attachments', async () => {
    expect(await readOfficeArchive(new JSZip())).toEqual([]);
  });
  it('rejects missing listed attachments', async () => {
    const zip = new JSZip();
    await writeOfficeArchive(zip, [managedFile(new Blob(['a']), 'a.txt')]);
    zip.remove(zip.file(/^office\/[^/]+\.bin$/)[0].name);
    await expect(readOfficeArchive(zip)).rejects.toThrow('Missing or invalid');
  });
  it('rejects damaged attachment data', async () => {
    const zip = new JSZip(); zip.file('office/id-1.bin', 'broken');
    await expect(readOfficeArchive(zip)).rejects.toThrow('Damaged Office attachment');
  });
});
