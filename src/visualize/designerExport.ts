/** Export the actual designer artwork rather than the viewport or the storyboard thumbnail. */
export function exportFrame(b: { x: number; y: number; width: number; height: number }) {
  if (![b.x, b.y, b.width, b.height].every(Number.isFinite) || b.width < 0 || b.height < 0) throw new Error('Invalid plan bounds.');
  const pad = Math.max(1, Math.max(b.width, b.height) * 0.04);
  const width = b.width + 2 * pad, height = b.height + 2 * pad;
  const scale = Math.min(120, 4096 / Math.max(width, height));
  return { x: b.x - pad, y: b.y - pad, width, height, pixelsWide: Math.max(1, Math.round(width * scale)), pixelsHigh: Math.max(1, Math.round(height * scale)) };
}
const NS = 'http://www.w3.org/2000/svg';
const paint = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'paint-order', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'opacity'];
function imageReady(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Could not render plan image.')); img.src = src; });
}
function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Could not read set drawing.')); reader.readAsDataURL(blob); });
}
export async function designerPng(source: SVGSVGElement, background: Blob | null | Promise<Blob | null>, includeGrid = false): Promise<Blob> {
  const clone = source.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('.grid, .scale-bar, .rot-handle, .size-handle, .dist, .measure, .op-measure-live, .draw-preview, .draw-dot, .draw-size').forEach((el) => el.remove());
  clone.querySelectorAll('.sel').forEach((el) => el.classList.remove('sel'));
  const bg = clone.querySelector<SVGImageElement>('image.bg');
  const backgroundBlob = await background;
  if (backgroundBlob) {
    if (!bg) throw new Error('Wait for the set drawing to load before exporting.');
    const url = await dataUrl(backgroundBlob);
    const image = await imageReady(url);
    const w = Number(bg.getAttribute('width'));
    if (!(w > 0 && image.naturalWidth > 0 && image.naturalHeight > 0)) throw new Error('Invalid set drawing dimensions.');
    bg.setAttribute('height', String(w * image.naturalHeight / image.naturalWidth));
    bg.setAttribute('href', url);
  } else if (bg) { throw new Error('Set drawing is unavailable.'); }
  if (!clone.children.length) throw new Error('Add content to the plan before exporting.');
  // Keep the clone in the designer's CSS scope for accurate font and shape bounds.
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-100000px;top:0;width:800px;height:800px;pointer-events:none;';
  const parent = source.parentElement;
  if (!parent) throw new Error('The plan is no longer open.');
  parent.appendChild(host); host.appendChild(clone);
  let markup: string;
  let frame: ReturnType<typeof exportFrame>;
  try {
    const backgroundColor = getComputedStyle(parent).backgroundColor;
    const gridColor = getComputedStyle(source.querySelector('.grid line') ?? source).stroke;
    // Use a locally available font in both measurement and the standalone SVG image.
    clone.querySelectorAll('text').forEach((el) => { el.style.fontFamily = 'Arial, sans-serif'; });
    const bounds = clone.getBBox();
    frame = exportFrame(bounds);
    // Resolve theme variables and inherited styles before the SVG leaves the document (skip gradient/filter defs).
    clone.querySelectorAll<SVGElement>('*').forEach((el) => {
      if (el.tagName.toLowerCase() === 'defs' || el.closest('defs')) return;
      const style = getComputedStyle(el);
      for (const prop of paint) el.style.setProperty(prop, style.getPropertyValue(prop));
    });
    clone.setAttribute('xmlns', NS);
    clone.setAttribute('viewBox', `${frame.x} ${frame.y} ${frame.width} ${frame.height}`);
    clone.setAttribute('width', String(frame.pixelsWide)); clone.setAttribute('height', String(frame.pixelsHigh));
    const rect = document.createElementNS(NS, 'rect');
    for (const [k,v] of Object.entries({ x: frame.x, y: frame.y, width: frame.width, height: frame.height })) rect.setAttribute(k, String(v));
    rect.setAttribute('fill', backgroundColor === 'rgba(0, 0, 0, 0)' ? '#fff' : backgroundColor);
    clone.prepend(rect);
    if (includeGrid) {
      const defs = document.createElementNS(NS, 'defs');
      const pattern = document.createElementNS(NS, 'pattern');
      pattern.setAttribute('id', 'export-grid'); pattern.setAttribute('patternUnits', 'userSpaceOnUse');
      pattern.setAttribute('width', '5'); pattern.setAttribute('height', '5');
      const line = document.createElementNS(NS, 'path'); line.setAttribute('d', 'M 5 0 H 0 V 5'); line.setAttribute('fill', 'none');
      line.setAttribute('stroke', gridColor === 'none' ? '#888' : gridColor); line.setAttribute('stroke-width', '0.07');
      pattern.append(line); defs.append(pattern); clone.prepend(defs);
      const grid = rect.cloneNode() as SVGRectElement; grid.setAttribute('fill', 'url(#export-grid)');
      (bg ?? rect).after(grid);
    }
    markup = new XMLSerializer().serializeToString(clone);
  } finally { host.remove(); }
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = await imageReady(url);
    const canvas = document.createElement('canvas'); canvas.width = frame.pixelsWide; canvas.height = frame.pixelsHigh;
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Could not create PNG canvas.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error('Could not encode PNG.')), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
