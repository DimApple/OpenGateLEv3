import { describe, expect, it } from 'vitest';
import { isPdfFile, clampPage, thumbnailPages, matchesPdfText, pdfTextMatches } from './pdfReaderUtils';
describe('Office PDF reader helpers', () => {
  it('recognizes PDF names and MIME types', () => { expect(isPdfFile('FILE.PDF', '')).toBe(true); expect(isPdfFile('file', 'application/pdf')).toBe(true); expect(isPdfFile('file.docx', '')).toBe(false); });
  it('clamps page numbers', () => { expect(clampPage(-2, 10)).toBe(1); expect(clampPage(99, 10)).toBe(10); expect(clampPage(NaN, 10)).toBe(1); });
  it('bounds thumbnail batches', () => { expect(thumbnailPages(13, 15)).toEqual([13,14,15]); expect(thumbnailPages(1, 0)).toEqual([]); });
  it('finds normalized case-insensitive text', () => { expect(matchesPdfText('Hello\n  WORLD', 'hello world')).toBe(true); expect(matchesPdfText('anything', ' ')).toBe(false); expect(matchesPdfText('abc', 'xyz')).toBe(false); });
});

it('finds every occurrence across text spans', () => { expect(pdfTextMatches(['Hello','world hello','world'], 'hello world')).toEqual([{start:0,end:11},{start:12,end:23}]); });
it('treats search punctuation literally', () => { expect(pdfTextMatches(['a.b aXb a.b'], 'a.b')).toEqual([{start:0,end:3},{start:8,end:11}]); expect(pdfTextMatches(['abc'], ' ')).toEqual([]); });
