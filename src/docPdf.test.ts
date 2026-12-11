import { describe, expect, it } from 'vitest';
import { docPdf } from './pdf/docPdf';
import { templateDoc } from './script/docSchema';

const t = (text: string, marks: string[] = []) => ({ type: 'text', text, marks: marks.map((m) => ({ type: m })) });
const p = (...content: unknown[]) => ({ type: 'paragraph', content });

describe('Office documents as PDF', () => {
  it('lays out every kind of block the editor makes', () => {
    const doc = { type: 'doc', content: [
      { type: 'heading', attrs: { level: 1 }, content: [t('Invoice 042')] },
      p(t('Bill to: '), t('Levi Films', ['strong']), t(' for '), t('colour grading', ['em']), t(' and '), t('sound', ['underline'])),
      { type: 'bullet_list', content: [{ type: 'list_item', content: [p(t('Day one'))] }, { type: 'list_item', content: [p(t('Day two'))] }] },
      { type: 'ordered_list', attrs: { order: 1 }, content: [{ type: 'list_item', content: [p(t('First'))] }] },
      { type: 'blockquote', content: [p(t('Payment due in 30 days'))] },
      { type: 'horizontal_rule' },
      { type: 'code_block', content: [t('REF-1\nREF-2')] },
      p(),
      p(t('Line one'), { type: 'hard_break' }, t('Line two')),
    ] };
    const pdf = docPdf('Invoice', doc);
    const raw = pdf.output();
    for (const s of ['Invoice 042', 'Levi Films', 'colour grading', 'Day one', 'First', 'Payment due in 30 days', 'REF-2', 'Line two']) expect(raw).toContain(s);
    expect(pdf.getNumberOfPages()).toBe(1);
  });

  it('wraps long paragraphs and flows onto new pages with page numbers', () => {
    const long = Array.from({ length: 60 }, (_, i) => `Paragraph ${i} ` + 'word '.repeat(60)).map((x) => x.trim());
    const pdf = docPdf('Treatment', templateDoc(long));
    expect(pdf.getNumberOfPages()).toBeGreaterThan(3);
    expect(pdf.output()).toContain('Treatment · 1 of');
  });

  it('survives an empty document and a word wider than the page', () => {
    expect(docPdf('Blank', templateDoc([])).getNumberOfPages()).toBe(1);
    expect(() => docPdf('Wide', templateDoc(['x'.repeat(400)]))).not.toThrow();
  });
});
