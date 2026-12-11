import { jsPDF } from 'jspdf';

// Office text documents (ProseMirror JSON, docSchema) laid out as a Letter PDF with jsPDF's built-in fonts.
// Works from the saved JSON, so it needs no editor on screen.

interface PMJson { type: string; attrs?: Record<string, unknown>; content?: PMJson[]; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] }
interface Run { text: string; bold: boolean; italic: boolean; code: boolean; underline: boolean; link?: string }

const PAGE_W = 612, PAGE_H = 792, M = 72;
const BODY = 12, LEAD = 1.4, INDENT = 20;
const HEADING: Record<number, number> = { 1: 20, 2: 16, 3: 14 };

export function docPdf(title: string, json: unknown): jsPDF {
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
  pdf.setProperties({ title });
  let y = M;
  const bottom = PAGE_H - M;
  const room = (h: number) => { if (y + h > bottom) { pdf.addPage(); y = M; } };

  const font = (r: Pick<Run, 'bold' | 'italic' | 'code'>, size: number) => {
    pdf.setFont(r.code ? 'courier' : 'times', r.bold && r.italic ? 'bolditalic' : r.bold ? 'bold' : r.italic ? 'italic' : 'normal');
    pdf.setFontSize(size);
  };

  /** Lays out styled runs between x and the right margin, wrapping on spaces; returns nothing, moves y. */
  const paragraph = (runs: Run[], x: number, size: number, opts: { forceBold?: boolean; firstLinePrefix?: string } = {}) => {
    const lineH = size * LEAD;
    const maxW = PAGE_W - M - x;
    type Piece = Run & { w: number };
    // Split into words (keeping their trailing space) and hard line breaks.
    const words: (Piece | 'br')[] = [];
    for (const r of runs) {
      const run = { ...r, bold: r.bold || !!opts.forceBold };
      const parts = run.text.split(/(\n)/);
      for (const part of parts) {
        if (part === '\n') { words.push('br'); continue; }
        for (const w of part.match(/\S+\s*|\s+/g) ?? []) {
          font(run, size);
          words.push({ ...run, text: w, w: pdf.getTextWidth(w) });
        }
      }
    }
    const lines: Piece[][] = [[]];
    let lineW = 0;
    for (const w of words) {
      if (w === 'br') { lines.push([]); lineW = 0; continue; }
      const cur = lines[lines.length - 1];
      const bare = w.text.trimEnd();
      font(w, size);
      const bareW = pdf.getTextWidth(bare);
      if (cur.length && lineW + bareW > maxW) { lines.push([]); lineW = 0; if (!bare) continue; }
      // A single word wider than the line is broken by characters.
      if (!lines[lines.length - 1].length && bareW > maxW) {
        let chunk = '';
        for (const ch of w.text) {
          if (pdf.getTextWidth(chunk + ch) > maxW && chunk) { lines[lines.length - 1].push({ ...w, text: chunk, w: pdf.getTextWidth(chunk) }); lines.push([]); chunk = ''; }
          chunk += ch;
        }
        const last = { ...w, text: chunk, w: pdf.getTextWidth(chunk) };
        lines[lines.length - 1].push(last); lineW = last.w;
        continue;
      }
      lines[lines.length - 1].push(w); lineW += w.w;
    }
    lines.forEach((line, i) => {
      room(lineH);
      const base = y + size;
      if (i === 0 && opts.firstLinePrefix) { font({ bold: false, italic: false, code: false }, size); pdf.setTextColor(0); pdf.text(opts.firstLinePrefix, x - 4, base, { align: 'right' }); }
      // Join neighbouring words of the same style so the PDF's text copies out as whole phrases.
      const merged: Piece[] = [];
      for (const p of line) {
        const prev = merged[merged.length - 1];
        if (prev && prev.bold === p.bold && prev.italic === p.italic && prev.code === p.code && prev.underline === p.underline && prev.link === p.link) { prev.text += p.text; prev.w += p.w; }
        else merged.push({ ...p });
      }
      let cx = x;
      for (const p of merged) {
        font(p, size);
        pdf.setTextColor(p.link ? 30 : 0, p.link ? 64 : 0, p.link ? 175 : 0);
        pdf.text(p.text, cx, base);
        const tw = pdf.getTextWidth(p.text.trimEnd());
        if (p.underline || p.link) { pdf.setDrawColor(p.link ? 30 : 0, p.link ? 64 : 0, p.link ? 175 : 0); pdf.setLineWidth(0.5); pdf.line(cx, base + 1.5, cx + tw, base + 1.5); }
        if (p.link) pdf.link(cx, base - size, tw, size + 2, { url: p.link });
        cx += p.w;
      }
      y += lineH;
    });
    pdf.setTextColor(0);
  };

  const runsOf = (n: PMJson): Run[] => {
    const out: Run[] = [];
    for (const c of n.content ?? []) {
      if (c.type === 'hard_break') { out.push({ text: '\n', bold: false, italic: false, code: false, underline: false }); continue; }
      if (c.type !== 'text' || !c.text) continue;
      const has = (t: string) => (c.marks ?? []).some((m) => m.type === t);
      const link = (c.marks ?? []).find((m) => m.type === 'link')?.attrs?.href;
      out.push({ text: c.text, bold: has('strong'), italic: has('em'), code: has('code'), underline: has('underline'), link: typeof link === 'string' ? link : undefined });
    }
    return out;
  };

  const image = (n: PMJson, x: number) => {
    const src = String(n.attrs?.src ?? '');
    const m = src.match(/^data:image\/(png|jpe?g);/i);
    if (!m) { paragraph([{ text: `[Image${n.attrs?.alt ? `: ${n.attrs.alt}` : ''}]`, bold: false, italic: true, code: false, underline: false }], x, BODY); return; }
    try {
      const props = pdf.getImageProperties(src);
      const maxW = PAGE_W - M - x;
      let w = Math.min(maxW, props.width * 0.75), h = w * (props.height / props.width);
      const maxH = bottom - M;
      if (h > maxH) { h = maxH; w = h * (props.width / props.height); }
      room(h);
      pdf.addImage(src, m[1].toUpperCase().startsWith('J') ? 'JPEG' : 'PNG', x, y, w, h);
      y += h + 6;
    } catch { paragraph([{ text: '[Image]', bold: false, italic: true, code: false, underline: false }], x, BODY); }
  };

  const blocks = (list: PMJson[], x: number) => {
    for (const n of list) {
      switch (n.type) {
        case 'paragraph': {
          const runs = runsOf(n);
          // Inline images inside a paragraph (the basic schema allows them).
          for (const c of n.content ?? []) if (c.type === 'image') image(c, x);
          if (runs.length) paragraph(runs, x, BODY); else { room(BODY * LEAD); y += BODY * LEAD; }
          y += 4;
          break;
        }
        case 'heading': {
          const lvl = Number(n.attrs?.level ?? 1);
          const size = HEADING[lvl] ?? BODY;
          y += lvl <= 2 ? 10 : 6;
          room(size * LEAD * 2); // keep a heading with the line after it
          paragraph(runsOf(n), x, size, { forceBold: true });
          y += 4;
          break;
        }
        case 'blockquote': {
          const top = y, page = pdf.getNumberOfPages();
          blocks(n.content ?? [], x + INDENT);
          if (pdf.getNumberOfPages() === page) { pdf.setDrawColor(190); pdf.setLineWidth(2); pdf.line(x + 6, top, x + 6, y - 4); }
          break;
        }
        case 'code_block': {
          const text = (n.content ?? []).map((c) => c.text ?? '').join('');
          for (const line of text.split('\n')) paragraph([{ text: line || ' ', bold: false, italic: false, code: true, underline: false }], x + 8, 10);
          y += 6;
          break;
        }
        case 'horizontal_rule':
          room(16); y += 8; pdf.setDrawColor(170); pdf.setLineWidth(0.75); pdf.line(x, y, PAGE_W - M, y); y += 8;
          break;
        case 'image': image(n, x); break;
        case 'bullet_list':
        case 'ordered_list': {
          const start = Number(n.attrs?.order ?? 1);
          (n.content ?? []).forEach((item, i) => {
            const prefix = n.type === 'bullet_list' ? '•' : `${start + i}.`;
            const kids = item.content ?? [];
            const [first, ...rest] = kids;
            if (first?.type === 'paragraph') { paragraph(runsOf(first).length ? runsOf(first) : [{ text: ' ', bold: false, italic: false, code: false, underline: false }], x + INDENT, BODY, { firstLinePrefix: prefix }); y += 2; blocks(rest, x + INDENT); }
            else blocks(kids, x + INDENT);
          });
          y += 4;
          break;
        }
        default:
          if (n.content) blocks(n.content, x);
      }
    }
  };

  const root = json as PMJson;
  blocks(root?.content ?? [], M);

  const pages = pdf.getNumberOfPages();
  if (pages > 1) {
    for (let i = 1; i <= pages; i++) {
      pdf.setPage(i);
      pdf.setFont('times', 'normal'); pdf.setFontSize(9); pdf.setTextColor(120);
      pdf.text(`${title} · ${i} of ${pages}`, PAGE_W / 2, PAGE_H - 36, { align: 'center' });
    }
    pdf.setTextColor(0);
  }
  return pdf;
}
