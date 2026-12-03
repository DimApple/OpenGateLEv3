import { jsPDF } from 'jspdf';
import { clip } from './schedulePdf';

// A scene's shot plans on paper, for the DP, gaffer and AD on the day: the set first, then one
// landscape page per shot with its diagram and a list of what's in it. The plan pictures are drawn in
// the browser (visualize/planImage.ts) and passed in, so this module stays testable.

export interface PlanPage {
  /** "Set: Projection Booth" or "Shot 17A". */
  title: string;
  /** Size, lens, movement… shown after the title. */
  facts: string[];
  /** What happens in the shot (or where the set is). */
  note?: string;
  /** Headed lists on the right: "Cameras", "Lights", "Actors", "Furniture moved". */
  lists: { head: string; items: string[] }[];
  /** PNG data URL of the plan and its size in pixels. */
  image?: { data: string; w: number; h: number };
}

const PW = 792, PH = 612, M = 36;

export function shotPlansPdf(projectTitle: string, sceneLine: string, pages: PlanPage[]): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'landscape' });
  if (!pages.length) pages = [{ title: 'No plans yet', facts: [], lists: [] }];
  pages.forEach((pg, i) => {
    if (i) doc.addPage();
    // Header: project and scene on the left, page on the right.
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(110);
    doc.text(clip(doc, `${projectTitle || 'Untitled'}  ·  ${sceneLine}`, PW - 2 * M - 80), M, M);
    doc.text(`Page ${i + 1} of ${pages.length}`, PW - M, M, { align: 'right' });
    doc.setDrawColor(200); doc.setLineWidth(0.5); doc.line(M, M + 6, PW - M, M + 6);
    // Title and facts.
    doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.setTextColor(20);
    doc.text(pg.title, M, M + 34);
    const tw = doc.getTextWidth(pg.title);
    if (pg.facts.length) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor(70);
      doc.text(clip(doc, pg.facts.join('  ·  '), PW - 2 * M - tw - 16), M + tw + 14, M + 34);
    }
    let top = M + 46;
    if (pg.note) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(40);
      const lines = (doc.splitTextToSize(pg.note, PW - 2 * M) as string[]).slice(0, 2);
      doc.text(lines, M, top + 8);
      top += 8 + lines.length * 14;
    }
    // The plan, as large as it fits on the left; the lists on the right.
    const listW = 190, boxW = PW - 2 * M - listW - 16, boxH = PH - top - M - 14;
    doc.setDrawColor(210); doc.rect(M, top, boxW, boxH);
    if (pg.image) {
      const k = Math.min((boxW - 8) / pg.image.w, (boxH - 8) / pg.image.h);
      const w = pg.image.w * k, h = pg.image.h * k;
      doc.addImage(pg.image.data, 'PNG', M + (boxW - w) / 2, top + (boxH - h) / 2, w, h);
    } else {
      doc.setFontSize(11); doc.setTextColor(140); doc.text('Nothing drawn for this shot yet.', M + boxW / 2, top + boxH / 2, { align: 'center' });
    }
    let y = top + 4;
    const lx = PW - M - listW;
    for (const l of pg.lists) {
      if (!l.items.length) continue;
      if (y > PH - M - 40) break;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(120);
      doc.text(l.head.toUpperCase(), lx, y + 8);
      y += 22;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(30);
      for (const it of l.items) {
        const lines = (doc.splitTextToSize(it, listW) as string[]).slice(0, 2);
        if (y + lines.length * 13 > PH - M - 10) break;
        doc.text(lines, lx, y);
        y += lines.length * 13 + 2;
      }
      y += 8;
    }
    doc.setFontSize(8); doc.setTextColor(150);
    doc.text('Top-down plan, drawn to scale. Dotted lines: the edges of each camera\'s frame.', M, PH - M + 10);
  });
  return doc;
}
