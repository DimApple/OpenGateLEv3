import { jsPDF } from 'jspdf';
import type { DerivedScene, Project, Shot } from '../model/types';
import type { Derived } from '../script/derive';
import { formatEighths } from '../model/dates';
import { stripColor } from '../schedule/engine';
import { sortedShots } from '../io/reports';
import { clip, hexToRgb, textColorFor } from './schedulePdf';

// Shot list PDF: landscape letter, shots grouped under stripboard-coloured scene bars (the same
// colours as the Stripboard), column headers once per page, long text wrapped rather than cut.
// Shot order and grouping match the CSV / Excel exports (sortedShots).

export type ShotPdfColumn = Exclude<keyof Shot, 'id' | 'sceneId' | 'order' | 'color' | 'kind'>;

/** Every column the PDF can show, with its heading and relative width. Shot # is always first. */
export const SHOT_PDF_COLUMNS: { key: ShotPdfColumn; label: string; weight: number }[] = [
  { key: 'shotNumber', label: 'Shot', weight: 0.6 },
  { key: 'setup', label: 'Setup', weight: 0.6 },
  { key: 'name', label: 'Description', weight: 3 },
  { key: 'subject', label: 'Subject', weight: 1.4 },
  { key: 'shotType', label: 'Size', weight: 0.7 },
  { key: 'angle', label: 'Angle', weight: 1 },
  { key: 'lens', label: 'Lens', weight: 0.8 },
  { key: 'move', label: 'Move', weight: 1 },
  { key: 'equipment', label: 'Equipment', weight: 1.2 },
  { key: 'focus', label: 'Focus', weight: 1 },
  { key: 'lighting', label: 'Lighting', weight: 1.2 },
  { key: 'sound', label: 'Sound', weight: 1 },
  { key: 'vfx', label: 'VFX / SFX', weight: 1 },
  { key: 'action', label: 'Action', weight: 2.2 },
  { key: 'duration', label: 'Dur.', weight: 0.7 },
  { key: 'priority', label: 'Priority', weight: 0.8 },
  { key: 'notes', label: 'Notes', weight: 2.2 },
  { key: 'quote', label: 'Script text', weight: 2.6 },
];

export const DEFAULT_SHOT_PDF_COLUMNS: ShotPdfColumn[] = ['shotNumber', 'name', 'shotType', 'angle', 'lens', 'move', 'subject', 'duration', 'notes'];

const PW = 792, PH = 612, M = 36, CW = PW - 2 * M;
const TOP = 74, BOTTOM = PH - 40, FONT = 8.5, LINE = 10.5, PAD = 4;

export function shotListPdf(p: Project, d: Derived, columns: ShotPdfColumn[] = DEFAULT_SHOT_PDF_COLUMNS): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'landscape' });
  doc.setLineWidth(0.5);
  const keys = ['shotNumber', ...columns.filter((k) => k !== 'shotNumber')] as ShotPdfColumn[];
  const cols = keys.map((k) => SHOT_PDF_COLUMNS.find((c) => c.key === k)!).filter(Boolean);
  const total = cols.reduce((s, c) => s + c.weight, 0);
  let x = M;
  const layout = cols.map((c) => { const w = (c.weight / total) * CW; const col = { ...c, x, w }; x += w; return col; });

  const shots = sortedShots(p, d);
  const groups: { scene: DerivedScene | null; shots: Shot[] }[] = [];
  for (const s of shots) {
    const scene = s.sceneId ? d.sceneById.get(s.sceneId) ?? null : null;
    const last = groups[groups.length - 1];
    if (last && last.scene?.id === scene?.id) last.shots.push(s);
    else groups.push({ scene, shots: [s] });
  }

  let y = TOP;
  const pageHead = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(0);
    doc.text(p.title || 'Untitled', M, 40);
    doc.setFontSize(10); doc.text('SHOT LIST', PW - M, 40, { align: 'right' });
    doc.setDrawColor(160); doc.line(M, 50, PW - M, 50);
    // Column headings, once per page.
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(90);
    for (const c of layout) doc.text(clip(doc, c.label.toUpperCase(), c.w - 2 * PAD), c.x + PAD, 64);
    doc.setDrawColor(200); doc.line(M, 68, PW - M, 68);
    y = TOP;
  };
  const newPage = () => { doc.addPage(); pageHead(); };
  pageHead();

  if (!shots.length) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(0);
    doc.text('No shots yet.', M, TOP + 14);
  }

  const cellText = (s: Shot, k: ShotPdfColumn) => String(s[k] ?? '').trim() || (k === 'name' ? s.quote.trim().slice(0, 120) : '');
  const rowLines = (s: Shot) => layout.map((c) => {
    doc.setFont('helvetica', c.key === 'shotNumber' ? 'bold' : 'normal'); doc.setFontSize(FONT);
    return doc.splitTextToSize(cellText(s, c.key), c.w - 2 * PAD) as string[];
  });
  const rowHeight = (lines: string[][]) => Math.max(1, ...lines.map((l) => l.length)) * LINE + 2 * PAD - 2;

  for (const g of groups) {
    const firstH = rowHeight(rowLines(g.shots[0]));
    if (y + 20 + firstH > BOTTOM) newPage(); // never leave a scene bar alone at the foot of a page
    drawSceneBar(doc, p, g.scene, g.shots.length, y);
    y += 24;
    for (const s of g.shots) {
      const lines = rowLines(s);
      const h = rowHeight(lines);
      if (y + h > BOTTOM) { newPage(); drawSceneBar(doc, p, g.scene, g.shots.length, y, true); y += 24; }
      layout.forEach((c, i) => {
        doc.setFont('helvetica', c.key === 'shotNumber' ? 'bold' : 'normal'); doc.setFontSize(FONT); doc.setTextColor(c.key === 'quote' ? 80 : 0);
        doc.text(lines[i], c.x + PAD, y + PAD + 7);
      });
      y += h;
      doc.setDrawColor(225); doc.line(M, y, PW - M, y);
    }
    y += 6;
  }

  // Footer on every page: totals and page numbers.
  const pages = doc.getNumberOfPages();
  const scenesWithShots = groups.filter((g) => g.scene).length;
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(110);
    doc.text(`${shots.length} ${shots.length === 1 ? 'shot' : 'shots'} in ${scenesWithShots} ${scenesWithShots === 1 ? 'scene' : 'scenes'}  ·  Issued ${new Date().toLocaleDateString()}`, M, PH - 22);
    doc.text(`Page ${i} of ${pages}`, PW - M, PH - 22, { align: 'right' });
  }
  return doc;
}

function drawSceneBar(doc: jsPDF, p: Project, scene: DerivedScene | null, count: number, y: number, continued = false) {
  const color = scene ? stripColor(p, scene) : '#D1D5DB';
  doc.setFillColor(...hexToRgb(color));
  doc.setDrawColor(150);
  doc.rect(M, y, CW, 18, 'FD');
  const ink = textColorFor(color);
  doc.setTextColor(ink);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
  const right = scene ? `${count} ${count === 1 ? 'shot' : 'shots'}  ·  ${formatEighths(scene.eighths)} pg` : `${count} ${count === 1 ? 'shot' : 'shots'}`;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  const rw = doc.getTextWidth(right);
  doc.text(right, PW - M - 6, y + 12.5, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
  const label = scene ? `${scene.number}   ${scene.heading}${continued ? '  (continued)' : ''}` : `No scene${continued ? '  (continued)' : ''}`;
  doc.text(clip(doc, label, CW - rw - 24), M + 6, y + 12.5);
  doc.setTextColor(0);
}
