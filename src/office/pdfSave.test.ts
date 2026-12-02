// @vitest-environment node
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { managedFile } from './format';
import { listOfficeFiles, replaceOfficePdf, restoreOfficeFiles, removeOfficeFile } from './standaloneStore';

describe('managed PDF replacement', () => {
  it('replaces bytes without adding a document or changing project identity', async () => {
    const project = 'pdf-save-test';
    const original = managedFile(new Blob(['%PDF-old'], {type:'application/pdf'}), 'original.pdf', project);
    await restoreOfficeFiles(project, [original]);
    try {
      await replaceOfficePdf(original.id, new Blob(['%PDF-new'], {type:'application/pdf'}));
      const rows = await listOfficeFiles(project);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({id:original.id, projectId:project, title:original.title, originalFileName:original.originalFileName});
      expect(await rows[0].blob.text()).toBe('%PDF-new');
      await expect(replaceOfficePdf(original.id, new Blob([],{type:'application/pdf'}))).rejects.toThrow('Invalid PDF');
      expect(await (await listOfficeFiles(project))[0].blob.text()).toBe('%PDF-new');
    } finally { await removeOfficeFile(original.id); }
  });
  it('rejects replacement of a missing document', async () => {
    await expect(replaceOfficePdf('missing-pdf-save-test', new Blob(['%PDF-new'],{type:'application/pdf'}))).rejects.toThrow('no longer exists');
  });
});
