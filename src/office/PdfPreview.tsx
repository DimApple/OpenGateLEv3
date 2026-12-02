import { useEffect, useRef, useState } from 'react';
import type { OfficeFile } from './format';
import type { RenderTask } from 'pdfjs-dist';
export default function PdfPreview({ file, maxWidth=140, maxHeight=170 }: { file: OfficeFile; maxWidth?:number; maxHeight?:number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setVisible(true); observer.disconnect(); } });
    observer.observe(canvas); return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || file.blob.size > 20 * 1024 * 1024) return;
    let cancelled = false;
    let destroy: (() => Promise<void>) | undefined;
    let render: RenderTask | undefined;
    const canvas = ref.current;
    void (async () => {
      const pdfjs = await import('pdfjs-dist');
      const worker = await import('pdfjs-dist/build/pdf.worker.min.js?url');
      const data = new Uint8Array(await file.blob.arrayBuffer());
      if (cancelled || !canvas) return;
      const workerUrl = new URL(worker.default, document.baseURI).href;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const port = location.protocol === 'opengate:' ? new Worker(workerUrl) : undefined;
      const ownedWorker = port ? new pdfjs.PDFWorker({ port: port as any }) : undefined;
      let loading: ReturnType<typeof pdfjs.getDocument>;
      try { loading = pdfjs.getDocument({ data, isEvalSupported: false, ...(ownedWorker ? { worker: ownedWorker } : {}) }); }
      catch (e) { ownedWorker?.destroy(); port?.terminate(); throw e; }
      destroy = async () => { try { await loading.destroy(); } finally { ownedWorker?.destroy(); port?.terminate(); } };
      loading.onPassword = () => { if (destroy) void destroy().catch(() => {}); destroy = undefined; };
      const doc = await loading.promise;
      if (cancelled) return;
      const page = await doc.getPage(1);
      if (cancelled) return;
      const base = page.getViewport({scale:1});
      const viewport = page.getViewport({scale:Math.min(maxWidth/base.width, maxHeight/base.height)});
      const context = canvas.getContext('2d');
      if (!context) return;
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      render = page.render({canvasContext:context, viewport});
      await render.promise;
      if (!cancelled) setReady(true);
    })().catch(() => {}).finally(() => { if (destroy) void destroy().catch(() => {}); destroy = undefined; });
    return () => { cancelled = true; render?.cancel(); if (destroy) void destroy().catch(() => {}); destroy = undefined; };
  }, [visible, file.blob,maxWidth,maxHeight]);
  return <span className="office-preview-inner">{!ready && <span className="office-file-symbol">PDF</span>}<canvas ref={ref} aria-hidden="true" style={{opacity:ready?1:0}} /></span>;
}
