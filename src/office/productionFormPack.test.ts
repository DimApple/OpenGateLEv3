// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFTextField } from 'pdf-lib';
import { readProductionFormPack, wanderingRoseForms } from './productionFormPack';
import { templateCopyKind } from './templateCopyKind';

describe('Wandering Rose production forms pack', () => {
  it('loads all 18 blank fillable PDF templates with unique IDs and PDF copy routing', async () => {
    const zipBytes = fs.readFileSync(path.join(import.meta.dirname, 'wandering-rose-forms.zip'));
    const rows = await readProductionFormPack(new Blob([zipBytes]));
    expect(rows).toHaveLength(wanderingRoseForms.length);
    expect(new Set(rows.map((r) => r.id)).size).toBe(18);
    for (const row of rows) {
      expect(templateCopyKind(row)).toBe('pdf');
      expect(row.badge).toBe('Wandering Rose');
      expect(row.originals?.pdf.size).toBeGreaterThan(1000);
      expect(row.originals?.docx).toBeUndefined();
      // Verify every bundled PDF is valid and has zero pre-filled personal form values.
      const pdf = await PDFDocument.load(await row.originals!.pdf.arrayBuffer());
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
      for (const field of pdf.getForm().getFields()) {
        if (field instanceof PDFTextField) {
          expect(field.getText()?.trim() || '').toBe('');
        }
      }
    }
  });
});
