export function isPdfFile(name: string, type: string): boolean {
  return /\.pdf$/i.test(name) || type.toLowerCase() === 'application/pdf';
}
export function clampPage(value: number, total: number): number {
  return Math.max(1, Math.min(Math.max(1, total), Number.isFinite(value) ? Math.trunc(value) : 1));
}
export function thumbnailPages(page: number, total: number, batch = 12): number[] {
  const start = Math.floor((clampPage(page, total) - 1) / batch) * batch + 1;
  return Array.from({ length: Math.max(0, Math.min(batch, total - start + 1)) }, (_, i) => start + i);
}
export function matchesPdfText(text: string, query: string): boolean {
  const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  return !!normalize(query) && normalize(text).includes(normalize(query));
}

/** Match offsets into the same joined text used by the selectable text layer. */
export function pdfTextMatches(parts: string[], query: string): { start: number; end: number }[] {
  const needle = query.trim();
  if (!needle) return [];
  const pattern = needle.split(/\s+/).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  return Array.from(parts.join(' ').matchAll(new RegExp(pattern, 'giu')), m => ({ start: m.index!, end: m.index! + m[0].length }));
}
