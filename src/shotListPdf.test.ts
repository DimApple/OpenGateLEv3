import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { buildSampleProduction } from './model/sampleProduction';
import { derive } from './script/derive';
import { newProject } from './model/defaults';
import { DEFAULT_SHOT_PDF_COLUMNS, shotListPdf } from './pdf/shotListPdf';
import { sortedShots } from './io/reports';

// Shot list PDF (new in 1.1): grouped by scene with strip colours, chosen columns, every shot present.

const p = buildSampleProduction();
const d = derive(p.scriptDoc, p.sceneNumbersLocked);
/** The text jsPDF wrote, from the uncompressed content streams. */
const textOf = (pdf: ReturnType<typeof shotListPdf>) => pdf.output();

describe('shot list PDF', () => {
  it('is a landscape PDF listing every shot, grouped under its scene', () => {
    const pdf = shotListPdf(p, d);
    if (process.env.SHOT_PDF_OUT) writeFileSync(process.env.SHOT_PDF_OUT, Buffer.from(pdf.output('arraybuffer')));
    const out = textOf(pdf);
    expect(out.startsWith('%PDF-')).toBe(true);
    expect(pdf.internal.pageSize.getWidth()).toBeGreaterThan(pdf.internal.pageSize.getHeight());
    for (const s of sortedShots(p, d)) if (s.shotNumber) expect(out).toContain(`(${s.shotNumber})`);
    const withShots = d.scenes.filter((sc) => p.shots.some((s) => s.sceneId === sc.id));
    for (const sc of withShots) expect(out).toContain(sc.heading.slice(0, 20));
    expect(out).toContain(`${p.shots.length} shots in ${withShots.length} scenes`);
    expect(out).toMatch(/Page 1 of \d+/);
  });

  it('shows only the chosen columns, always starting with the shot number', () => {
    const out = textOf(shotListPdf(p, d, ['lens', 'notes']));
    expect(out).toContain('(SHOT)');
    expect(out).toContain('(LENS)');
    expect(out).toContain('(NOTES)');
    expect(out).not.toContain('(DESCRIPTION)');
    expect(out).not.toContain('(ANGLE)');
    expect(DEFAULT_SHOT_PDF_COLUMNS[0]).toBe('shotNumber');
  });

  it('handles a project with no shots', () => {
    const empty = newProject('Empty');
    const out = textOf(shotListPdf(empty, derive(empty.scriptDoc, false)));
    expect(out).toContain('(No shots yet.)');
    expect(out).toContain('Page 1 of 1');
  });
});

describe('strip text colour', () => {
  it('picks the more readable of black or white text for every default strip colour', async () => {
    const { textColorFor } = await import('./pdf/schedulePdf');
    const { DEFAULT_STRIP_COLORS } = await import('./model/defaults');
    for (const hex of Object.values(DEFAULT_STRIP_COLORS)) expect(textColorFor(hex)).toBe(20); // all default strips are light enough for dark text
    expect(textColorFor('#F05AB4')).toBe(20); // magenta dusk: black reads at 6.8:1, white only at 3.1:1
    expect(textColorFor('#DC2626')).toBe(255); // red banner keeps white text
    expect(textColorFor('#64748B')).toBe(255); // slate banner keeps white text
  });
});
