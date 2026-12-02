// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { managedFile, packOffice, unpackOffice } from './format';
describe('portable Office envelope', () => {
  it('round trips binary data and metadata into a new managed copy', async () => {
    const original = managedFile(new Blob([new Uint8Array([0, 255, 10])], { type: 'application/pdf' }), 'test.pdf', 'old');
    const restored = await unpackOffice(packOffice(original), 'new');
    expect(restored.id).not.toBe(original.id);
    expect(restored.projectId).toBe('new');
    expect(restored.originalFileName).toBe('test.pdf');
    expect(restored.blob.type).toBe('application/pdf');
    expect(new Uint8Array(await restored.blob.arrayBuffer())).toEqual(new Uint8Array([0, 255, 10]));
  });
  it('rejects invalid and truncated files', async () => {
    await expect(unpackOffice(new Blob(['bad']))).rejects.toThrow();
    const packed = packOffice(managedFile(new Blob(['abc']), 'test.txt'));
    await expect(unpackOffice(packed.slice(0, packed.size - 1))).rejects.toThrow();
  });
});
