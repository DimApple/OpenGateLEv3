import { useUndoContext } from '../ui/undo';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import { PdfSaveAsDialog } from './PdfSaveAsDialog';
import { download } from '../io/files';
import { importOfficeFile, replaceOfficePdf } from './standaloneStore';
import type { OfficeFile } from './format';
import { MAX_OFFICE_BYTES } from './format';
type Entry = { id: number; source: number; index: number; rotation: number };
type Source = { name: string; blob: Blob };
export default function PdfPageEditor({file,total,onClose,onSaved,renderOriginal}: {file:OfficeFile;total:number;onClose:()=>void;onSaved:()=>Promise<void>;renderOriginal:(index:number,angle:number)=>ReactNode}) {
  const [sources,setSources] = useState<Source[]>([{name:file.originalFileName,blob:file.blob}]);
  const [pages,setPages] = useState<Entry[]>(() => Array.from({length:total},(_,index)=>({id:index,source:0,index,rotation:0})));
  const [past,setPast] = useState<Entry[][]>([]), [future,setFuture] = useState<Entry[][]>([]);
  const [selected,setSelected] = useState<number[]>([]);
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  const [name,setName] = useState(file.originalFileName.replace(/\.pdf$/i,'')+' - edited.pdf');
  const [confirmClose,setConfirmClose] = useState(false), [saveAs,setSaveAs] = useState(false);
  const nextId = useRef(total), drag = useRef<number|null>(null), inFlight = useRef(false);
  const commit = (next:Entry[]) => {setPast(h=>[...h.slice(-49),pages]);setFuture([]);setPages(next);};
  const run = async (fn:()=>Promise<void>) => {if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(String(e));}finally{inFlight.current=false;setBusy(false);}};
  const picked = pages.filter(p=>selected.includes(p.id));
  const move = (from:number,to:number) => {if(from===to || to<0 || to>=pages.length)return;const next=pages.slice();next.splice(to,0,next.splice(from,1)[0]);commit(next);};
  const build = async (entries:Entry[]) => {
    if (!entries.length) throw new Error('Select at least one page.');
    const {PDFDocument,degrees} = await import('pdf-lib');
    const out = await PDFDocument.create();
    const docs = new Map<number,Awaited<ReturnType<typeof PDFDocument.load>>>();
    for (const entry of entries) {
      let source = docs.get(entry.source);
      if (!source) {source=await PDFDocument.load(await sources[entry.source].blob.arrayBuffer());docs.set(entry.source,source);}
      const [page] = await out.copyPages(source,[entry.index]);
      page.setRotation(degrees((page.getRotation().angle+entry.rotation)%360));out.addPage(page);
    }
    const bytes=await out.save(); if(bytes.byteLength>MAX_OFFICE_BYTES)throw new Error('Output exceeds the 100 MiB limit.');
    return new Blob([new Uint8Array(bytes)],{type:'application/pdf'});
  };
  const undoRoot=useRef<HTMLElement>(null);
  const undoDraft=()=>{if(busy||confirmClose||saveAs||!past.length)return;setFuture(f=>[pages,...f]);setPages(past[past.length-1]);setPast(h=>h.slice(0,-1));};
  const redoDraft=()=>{if(busy||confirmClose||saveAs||!future.length)return;setPast(h=>[...h,pages]);setPages(future[0]);setFuture(f=>f.slice(1));};
  useUndoContext(()=>undoRoot.current,action=>{if(action==='undo')undoDraft();else redoDraft();});
  const dirty = past.length > 0;
  useEffect(() => {
    const beforeNavigate = (event: Event) => {
      if (busy || (dirty && !window.confirm('Discard unsaved PDF changes?'))) event.preventDefault();
    };
    window.addEventListener('opengate:before-navigate', beforeNavigate);
    return () => window.removeEventListener('opengate:before-navigate', beforeNavigate);
  }, [busy, dirty]);
  const save = () => run(async()=>{await replaceOfficePdf(file.id,await build(pages));await onSaved();});
  useEffect(()=>{
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!busy && dirty && !confirmClose && !saveAs) void save();
      }
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  });
  const insert = (files:File[]) => run(async()=>{
    const {PDFDocument}=await import('pdf-lib');const added:Source[]=[], entries:Entry[]=[];
    let size=sources.reduce((s,x)=>s+x.blob.size,0);
    for(const f of files){size+=f.size;if(size>MAX_OFFICE_BYTES)throw new Error('Combined source files exceed 100 MiB.');const doc=await PDFDocument.load(await f.arrayBuffer());const source=sources.length+added.length;added.push({name:f.name,blob:f});for(let index=0;index<doc.getPageCount();index++)entries.push({id:nextId.current++,source,index,rotation:0});}
    setSources(s=>[...s,...added]);const at=picked.length?pages.findIndex(p=>p.id===picked[picked.length-1].id)+1:pages.length;commit([...pages.slice(0,at),...entries,...pages.slice(at)]);
  });
  const filename=name.trim().replace(/[\\/:*?"<>|]/g,'_').replace(/\.pdf$/i,'')+'.pdf';
  return <section className="office-pdf" ref={undoRoot}><div className="toolbar office-pdf-modebar"><button disabled={busy} onClick={()=>past.length?setConfirmClose(true):onClose()}>← Reader</button><strong className="office-pdf-title">{file.title}</strong><span className="spacer"/><button disabled aria-current="page">Organize pages</button>{dirty&&<span role="status">Unsaved changes</span>}</div>
    <div className="office-page-organizer"><p>Save updates the existing managed PDF; Save As creates a separate document or exports a renamed PDF. The original imported file on disk is untouched. Page copies may not preserve forms, bookmarks, signatures or document-level metadata. Use Save As for important documents.</p>
    {confirmClose&&<div className="toolbar"><span>Discard draft?</span><button onClick={onClose}>Discard</button><button onClick={()=>setConfirmClose(false)}>Keep editing</button></div>}
    {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Processing PDF…</p>}
    <div className="toolbar"><button disabled={busy||!past.length} onClick={undoDraft}>Undo</button><button disabled={busy||!future.length} onClick={redoDraft}>Redo</button><label className="office-import-button">Insert / merge PDFs<input type="file" accept=".pdf,application/pdf" multiple disabled={busy} onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';if(files.length)void insert(files);}}/></label><button disabled={busy||!picked.length||picked.length===pages.length} onClick={()=>{commit(pages.filter(p=>!selected.includes(p.id)));setSelected([]);}}>Delete selected</button><button disabled={busy||!picked.length} onClick={()=>commit(pages.map(p=>selected.includes(p.id)?{...p,rotation:(p.rotation+90)%360}:p))}>Rotate selected 90°</button><button disabled={busy} onClick={()=>setSelected(pages.map(p=>p.id))}>Select all</button><button disabled={busy} onClick={()=>setSelected([])}>Clear selection</button></div>
    <p>{pages.length} pages · {picked.length} selected. Drag cards or use arrow buttons to reorder. Insert adds pages after the last selected page, or at the end.</p>
    <div className="office-page-rows">{pages.map((p,i)=><article className="office-page-card" key={p.id} draggable={!busy} onDragStart={()=>{drag.current=i;}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(drag.current!==null&&!busy)move(drag.current,i);drag.current=null;}} onDragEnd={()=>{drag.current=null;}}><label><input type="checkbox" disabled={busy} checked={selected.includes(p.id)} onChange={e=>setSelected(s=>e.target.checked?[...s,p.id]:s.filter(id=>id!==p.id))}/> Page {i+1}</label>{p.source===0 && i<48 ? renderOriginal(p.index,p.rotation) : null}<span>{sources[p.source].name}</span><small>Original page {p.index+1} · +{p.rotation}°</small><div><button disabled={busy||i===0} onClick={()=>move(i,i-1)}>←</button> <button disabled={busy||i===pages.length-1} onClick={()=>move(i,i+1)}>→</button></div></article>)}</div>
    <div className="toolbar"><label>Output name <input value={name} disabled={busy} onChange={e=>setName(e.target.value)}/></label><button disabled={busy||!pages.length||!name.trim()} onClick={()=>setSaveAs(true)}>Save As</button><button disabled={busy||!pages.length||!dirty} onClick={()=>void save()} title="Update the existing managed PDF (Ctrl+S)">Save</button><button disabled={busy||!pages.length} onClick={()=>void run(async()=>download(filename,await build(pages)))}>Export draft</button><button disabled={busy||!picked.length} onClick={()=>void run(async()=>download('extracted-'+filename,await build(picked)))}>Extract selected</button><button disabled={busy||!picked.length||picked.length===pages.length} onClick={()=>void run(async()=>{const a=await build(picked),b=await build(pages.filter(p=>!selected.includes(p.id)));download('selected-'+filename,a);download('remaining-'+filename,b);})}>Split selected / remaining</button></div>
    </div>{saveAs&&<PdfSaveAsDialog initialName={filename} busy={busy} error={error} onClose={()=>setSaveAs(false)} onSave={(output,destination)=>void run(async()=>{const blob=await build(pages);if(destination==='library'){await importOfficeFile(new File([blob],output,{type:'application/pdf'}),file.projectId);setSaveAs(false);await onSaved();}else{download(output,blob);setSaveAs(false);}})}/>}</section>;
}
