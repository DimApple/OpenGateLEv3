import { MoreMenu } from '../components/More';
import { useUndoContext } from '../ui/undo';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { lazy, Suspense } from 'react';
import { Modal } from '../components/common';
import { download } from '../io/files';
import { uiZoom } from '../prefs';
import type { OfficeFile } from './format';
import { clampPage, pdfTextMatches, thumbnailPages } from './pdfReaderUtils';

const AnnotationEditor = lazy(() => import('./PdfAnnotationEditor'));
const PageEditor = lazy(() => import('./PdfPageEditor'));
function PageCanvas({ doc, page, scale, rotation, thumbnail = false, query = '', activeMatch = -1 }: { doc: PDFDocumentProxy; page: number; scale: number; rotation: number; thumbnail?: boolean; query?: string; activeMatch?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const highlights = useRef<HTMLDivElement>(null);
  const textDivs = useRef<HTMLElement[]>([]);
  const textParts = useRef<string[]>([]);
  const [textReady, setTextReady] = useState(false);
  const [textError, setTextError] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | undefined;
    let textTask: { cancel(): void } | undefined;
    const surface = canvas.current;
    setError(''); setLoading(true); setTextReady(false); setTextError(false);
    void (async () => {
      const p = await doc.getPage(page);
      if (cancelled || !surface) return;
      const angle = (p.rotate + rotation) % 360;
      const base = p.getViewport({ scale: 1, rotation: angle });
      const requested = thumbnail ? Math.min(1, 110 / base.width, 150 / base.height) : scale;
      const viewport = p.getViewport({ scale: requested, rotation: angle });
      const ratio = Math.min(thumbnail ? 1 : window.devicePixelRatio || 1, 4096 / Math.max(viewport.width, viewport.height), Math.sqrt(12000000 / (viewport.width * viewport.height)));
      const context = surface.getContext('2d');
      if (!context) throw new Error('Canvas unavailable.');
      surface.width = Math.max(1, Math.floor(viewport.width * ratio));
      surface.height = Math.max(1, Math.floor(viewport.height * ratio));
      surface.style.width = `${viewport.width}px`; surface.style.height = `${viewport.height}px`;
      task = p.render({ canvasContext: context, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
      await task.promise;
      if (cancelled) return;
      setLoading(false);
      if (!thumbnail && layer.current) try {
        const pdfjs = await import('pdfjs-dist');
        const content = await p.getTextContent();
        if (cancelled || !layer.current) return;
        const container = layer.current;
        container.replaceChildren();
        container.style.width = `${viewport.width}px`;
        container.style.height = `${viewport.height}px`;
        container.style.setProperty('--scale-factor', String(requested));
        const divs: HTMLElement[] = [], parts: string[] = [];
        const render = pdfjs.renderTextLayer({ textContentSource: content, container, viewport, textDivs: divs, textContentItemsStr: parts });
        textTask = render;
        await render.promise;
        if (!cancelled) { textDivs.current = divs; textParts.current = parts; setTextReady(true); }
      } catch { if (!cancelled) setTextError(true); }
    })().catch((e: unknown) => { if (!cancelled) { setError(String(e)); setLoading(false); } });
    return () => { cancelled = true; task?.cancel(); textTask?.cancel(); };
  }, [doc, page, scale, rotation, thumbnail]);
  useEffect(() => {
    const overlay = highlights.current;
    if (!overlay) return;
    overlay.replaceChildren();
    if (!textReady || !query.trim()) return;
    const origin = overlay.getBoundingClientRect();
    let current: HTMLElement | undefined;
    const matches = pdfTextMatches(textParts.current, query);
    matches.forEach((match, index) => {
      let offset = 0;
      textParts.current.forEach((part, i) => {
        const start = Math.max(0, match.start - offset), end = Math.min(part.length, match.end - offset);
        const div = textDivs.current[i];
        const node = div?.firstChild;
        if (start < end && node?.nodeType === Node.TEXT_NODE && end <= (node.textContent?.length ?? 0)) {
          const range = document.createRange(); range.setStart(node, start); range.setEnd(node, end);
          for (const rect of Array.from(range.getClientRects())) {
            const z = uiZoom();
            const mark = document.createElement('span');
            mark.className = index === activeMatch ? 'office-pdf-hit active' : 'office-pdf-hit';
            Object.assign(mark.style, { left: `${(rect.left-origin.left)/z}px`, top: `${(rect.top-origin.top)/z}px`, width: `${rect.width/z}px`, height: `${rect.height/z}px` });
            overlay.append(mark); if (index === activeMatch && !current) current = mark;
          }
        }
        offset += part.length + 1;
      });
    });
    current?.scrollIntoView({block:'center', inline:'nearest'});
  }, [textReady, query, activeMatch]);
  return <div className="office-pdf-page">{loading && <span className="muted" role="status">Rendering…</span>}{error && <span role="alert">{error}</span>}<canvas ref={canvas} aria-label={`PDF page ${page}`} style={{ visibility: loading || error ? 'hidden' : 'visible' }} />{!thumbnail && <><div ref={highlights} className="office-pdf-highlights" aria-hidden="true"/><div ref={layer} className="office-pdf-text-layer" />{textError && <span className="office-pdf-text-warning" role="status">Text selection unavailable on this page.</span>}</>}</div>;
}

export default function PdfReader({ file, onClose, readOnly = false, onSaved }: { file: OfficeFile; onClose: () => void; readOnly?: boolean; onSaved: () => Promise<void> }) {
  const readerUndoRoot = useRef<HTMLElement>(null);
  useUndoContext(() => readerUndoRoot.current, () => {});
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [thumbs, setThumbs] = useState(true);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{page:number; index:number}[]>([]);
  const [active, setActive] = useState(0);
  const [editing, setEditing] = useState(false);
  const [annotating, setAnnotating] = useState(false);
  const [notes,setNotes]=useState<string[]>([]);
  const [showNotes,setShowNotes]=useState(false);
  useEffect(()=>{let live=true;setNotes([]);setShowNotes(false);if(doc)void doc.getPage(page).then(p=>p.getAnnotations()).then(a=>{if(live)setNotes(a.flatMap(x=>{const text=x.contentsObj?.str??x.contents;return typeof text==='string'&&text.trim()?[text]:[];}));}).catch(()=>{});return()=>{live=false;};},[doc,page]);
  const [searchStatus, setSearchStatus] = useState('');
  const [searchRequest, setSearchRequest] = useState(0);
  const [passwordNeeded, setPasswordNeeded] = useState(false);
  const [password, setPassword] = useState('');
  const passwordCallback = useRef<((password: string) => void) | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => { const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && !editing && !annotating) { e.preventDefault(); searchInput.current?.focus(); searchInput.current?.select(); } }; window.addEventListener('keydown',key); return () => window.removeEventListener('keydown',key); }, [editing, annotating]);
  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;
    void (async () => {
      const pdfjs = await import('pdfjs-dist');
      const worker = await import('pdfjs-dist/build/pdf.worker.min.js?url');
      const data = new Uint8Array(await file.blob.arrayBuffer());
      if (cancelled) return;
      const workerUrl = new URL(worker.default, document.baseURI).href;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      // Electron's custom scheme can be treated as an opaque origin by URL checks.
      // Supply the worker directly instead of relying on PDF.js's cross-origin wrapper.
      const port = location.protocol === 'opengate:' ? new Worker(workerUrl) : undefined;
      const ownedWorker = port ? new pdfjs.PDFWorker({ port: port as any }) : undefined;
      let loading: ReturnType<typeof pdfjs.getDocument>;
      try { loading = pdfjs.getDocument({ data, isEvalSupported: false, ...(ownedWorker ? { worker: ownedWorker } : {}) }); }
      catch (e) { ownedWorker?.destroy(); port?.terminate(); throw e; }
      destroy = async () => { try { await loading.destroy(); } finally { ownedWorker?.destroy(); port?.terminate(); } };
      loading.onPassword = (updatePassword: (password: string) => void) => { if (!cancelled) { passwordCallback.current = updatePassword; setPasswordNeeded(true); } };
      const loaded = await loading.promise;
      if (!cancelled) { setDoc(loaded); setPasswordNeeded(false); }
    })().catch((e: unknown) => { if (!cancelled) setError(String(e)); });
    return () => { cancelled = true; passwordCallback.current = null; if (destroy) void destroy().catch(() => {}); };
  }, [file.blob]);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [page]);
  useEffect(() => {
    if (!doc || !searchRequest || !query.trim()) { setResults([]); setSearchStatus(''); return; }
    let cancelled = false;
    setResults([]); setSearchStatus('Searching…');
    void (async () => {
      const hits: {page:number; index:number}[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        if (cancelled) return;
        const p = await doc.getPage(n);
        const content = await p.getTextContent();
        if (cancelled) return;
        const parts = content.items.flatMap(item => 'str' in item ? [item.str] : []);
        pdfTextMatches(parts, query).forEach((_, index) => hits.push({page:n,index}));
        setSearchStatus(`Searching ${n} / ${doc.numPages}…`);
      }
      if (!cancelled) { setResults(hits); setActive(0); if (hits.length) setPage(hits[0].page); setSearchStatus(hits.length ? `${hits.length} matches` : 'No matching text. Scanned pages may require OCR.'); }
    })().catch((e: unknown) => { if (!cancelled) setSearchStatus(`Search failed: ${String(e)}`); });
    return () => { cancelled = true; };
  }, [doc, query, searchRequest]);
  const total = doc?.numPages ?? 0;
  const go = (n: number) => setPage(clampPage(n, total));
  const fitWidth = async () => {
    if (!doc || !scroll.current) return;
    try { const p = await doc.getPage(page); const v = p.getViewport({ scale: 1, rotation: (p.rotate + rotation) % 360 }); if (scroll.current) setScale(Math.max(.25, Math.min(3, (scroll.current.clientWidth - 40) / v.width))); } catch (e) { setError(String(e)); }
  };
  const batch = thumbnailPages(page, total);
  const selectMatch = (n: number) => { if (!results.length) return; const i = (n + results.length) % results.length; setActive(i); go(results[i].page); };
  if (annotating && doc) return <Suspense fallback={<p>Loading annotation tools…</p>}><AnnotationEditor file={file} doc={doc} initialPage={page} renderPage={(n, preview) => <PageCanvas key={n} doc={preview ?? doc} page={n} scale={1} rotation={0}/>} onClose={() => setAnnotating(false)} onSaved={onSaved}/></Suspense>;
  if (editing && doc) return <Suspense fallback={<p>Loading page tools…</p>}><PageEditor file={file} total={total} renderOriginal={(index,angle) => <PageCanvas doc={doc} page={index+1} scale={1} rotation={angle} thumbnail />} onClose={() => setEditing(false)} onSaved={onSaved} /></Suspense>;
  return <section className="office-pdf" ref={readerUndoRoot} aria-label="PDF reader">
    <div className="toolbar office-pdf-modebar"><button onClick={onClose}>← Documents</button><strong className="office-pdf-title">{file.title}</strong><span className="spacer"/><button aria-current="page" disabled>Read</button><button disabled={!doc || readOnly} onClick={() => setEditing(true)}>Organize pages</button><button disabled={!doc || readOnly} onClick={() => setAnnotating(true)}>Annotate / fill forms</button><MoreMenu label="PDF actions"><button onClick={() => download(file.originalFileName, file.blob)}>Export PDF</button></MoreMenu></div>
    {error && <p role="alert">Unable to display PDF: {error}</p>}
    {passwordNeeded && <form className="toolbar" onSubmit={e => { e.preventDefault(); const cb = passwordCallback.current; passwordCallback.current = null; setPasswordNeeded(false); cb?.(password); setPassword(''); }}><label>PDF password <input type="password" value={password} onChange={e => setPassword(e.target.value)} /></label><button type="submit">Unlock</button></form>}
    {!doc && !error && !passwordNeeded && <p role="status">Loading PDF…</p>}
    {doc && <><div className="toolbar office-pdf-tools">
      <button aria-pressed={thumbs} onClick={() => setThumbs(!thumbs)}>Thumbnails</button>
      <button disabled={page === 1} onClick={() => go(page - 1)}>Previous</button>
      <label>Page <input aria-label="Page number" type="number" min={1} max={total} key={page} defaultValue={page} onBlur={e => go(Number(e.target.value))} onKeyDown={e => { if (e.key === 'Enter') { go(Number(e.currentTarget.value)); e.currentTarget.blur(); } }} /></label><span>/ {total}</span>
      <button disabled={page === total} onClick={() => go(page + 1)}>Next</button>
      <button disabled={scale <= .25} onClick={() => setScale(s => Math.max(.25, s - .25))} aria-label="Zoom out">−</button><span>{Math.round(scale * 100)}%</span><button disabled={scale >= 3} onClick={() => setScale(s => Math.min(3, s + .25))} aria-label="Zoom in">+</button><button onClick={() => void fitWidth()}>Fit width</button>
      <button onClick={() => setRotation(r => (r + 90) % 360)}>Rotate view</button><button disabled={!notes.length} onClick={()=>setShowNotes(true)}>Notes ({notes.length})</button>
      <form className="office-pdf-search" onSubmit={e => { e.preventDefault(); setSearchRequest(n => n + 1); }}><input ref={searchInput} aria-label="Find text in PDF" placeholder="Find text" value={query} onChange={e => { setSearchRequest(0); setQuery(e.target.value); }} /><button type="submit" disabled={!query.trim()}>Find</button></form>
    </div>
    {!!searchStatus && <div className="toolbar"><span role="status">{searchStatus}</span>{results.length > 0 && <><button onClick={() => selectMatch(active-1)}>Previous match</button><span>{active+1} of {results.length}</span><button onClick={() => selectMatch(active+1)}>Next match</button></>}<button onClick={() => { setSearchRequest(0); setQuery(''); }}>Clear search</button></div>}
    <div className="office-pdf-body">
      {thumbs && <aside className="office-pdf-thumbs" aria-label="Page thumbnails"><div className="office-pdf-batch"><button disabled={batch[0] === 1} onClick={() => go(batch[0] - 1)}>‹</button><span>{batch[0]}–{batch[batch.length - 1]}</span><button disabled={batch[batch.length - 1] === total} onClick={() => go(batch[batch.length - 1] + 1)}>›</button></div>{batch.map(n => <button key={n} className="office-pdf-thumb" aria-current={page === n ? 'page' : undefined} onClick={() => go(n)}><PageCanvas doc={doc} page={n} scale={1} rotation={rotation} thumbnail /><span>{n}</span></button>)}</aside>}
      <div className="office-pdf-scroll" ref={scroll}><PageCanvas key={`${page}-${scale}-${rotation}`} doc={doc} page={page} scale={scale} rotation={rotation} query={searchRequest ? query : ''} activeMatch={results[active]?.page === page ? results[active].index : -1} /></div>
    </div></>}
    {showNotes&&<Modal title={`Notes on page ${page}`} onClose={()=>setShowNotes(false)} footer={<button onClick={()=>setShowNotes(false)}>Close</button>}>{notes.map((note,i)=><div key={i}><strong>Note {i+1}</strong><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{note}</p></div>)}</Modal>}
  </section>;
}
