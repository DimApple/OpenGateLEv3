import { MoreMenu } from '../components/More';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { DocFile } from '../model/types';
import { download, safeName } from '../io/files';
import { importOfficeFile, listOfficeFiles, removeOfficeFile, renameOfficeFile, type OfficeFile } from './standaloneStore';
import { isPdfFile } from './pdfReaderUtils';
import { docHtml } from '../io/exports';
import { docSchema } from '../script/docSchema';
import { Node as PMNode } from 'prosemirror-model';
import { createTemplateDocument, type Template } from './templates';
import { listStandaloneDocs, putStandaloneDoc, removeStandaloneDoc } from './templateStore';
const TemplateLibrary=lazy(()=>import('./TemplateLibrary'));
const NativeEditor=lazy(()=>import('../tabs/DocsTab').then(m=>({default:m.DocEditor})));
const PdfReader = lazy(() => import('./PdfReader'));
const PdfPreview = lazy(() => import('./PdfPreview'));
type Props = { templateMode?:boolean; onLibraryMode?:(v:boolean)=>void; onCreateTemplate?:(t:Template)=>void; projectId?: string; readOnly?: boolean; documents?: DocFile[]; onOpenDocument?: (id: string) => void; onNewDocument?: (index: number) => void; onRenameDocument?: (id: string, title: string) => void; onDeleteDocument?: (id: string) => void };
export default function StandaloneOffice({ projectId, readOnly = false, documents = [], onOpenDocument, onNewDocument, onRenameDocument, onDeleteDocument, templateMode, onLibraryMode, onCreateTemplate }: Props = {}) {
  const [localMode,setLocalMode]=useState(false);
  const [localDocs,setLocalDocs]=useState<DocFile[]>([]);
  const [localId,setLocalId]=useState<string|null>(null);
  const localDoc=localDocs.find(d=>d.id===localId);
  const latestDocs=useRef(localDocs); latestDocs.current=localDocs;
  const showTemplates=templateMode??localMode;
  const setMode=(v:boolean)=>{setLocalMode(v);onLibraryMode?.(v);};
  useEffect(()=>{if(!projectId)void listStandaloneDocs().then(setLocalDocs).catch(e=>setError(String(e)));},[projectId]);
  const createLocal=async(t:Template)=>{const d=createTemplateDocument(t);await putStandaloneDoc(d);setLocalDocs(old=>[...old,d]);setLocalId(d.id);setMode(false);};
  const updateLocal=(patch:Partial<DocFile>)=>{if(!localDoc)return;const current=latestDocs.current.find(x=>x.id===localDoc.id);if(!current)return;const d={...current,...patch};latestDocs.current=latestDocs.current.map(x=>x.id===d.id?d:x);setLocalDocs(latestDocs.current);void putStandaloneDoc(d).catch(e=>setError(String(e)));};
  const deleteLocal=async(id:string)=>{latestDocs.current=latestDocs.current.filter(d=>d.id!==id);setLocalDocs(latestDocs.current);setLocalId(null);await removeStandaloneDoc(id);};
  const nativeDocs=projectId?documents:localDocs;
  const [opened, setOpened] = useState<OfficeFile | null>(null);
  const [files, setFiles] = useState<OfficeFile[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recent');
  const [layout, setLayout] = useState('grid');
  const [newType, setNewType] = useState('0');
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const refresh = async () => { setFiles(await listOfficeFiles(projectId)); };
  useEffect(() => { let active = true; void listOfficeFiles(projectId).then(rows => { if (active) setFiles(rows); }).catch((e: unknown) => { if (active) setError(String(e)); }); return () => { active = false; }; }, [projectId]);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await action(); await refresh(); } catch (e) { setError(String(e)); } finally { setBusy(false); }
  };
  const importFiles=(selected:File[])=>{if(!busy&&!readOnly&&selected.length)void run(async()=>{for(const file of selected)await importOfficeFile(file,projectId);});};
  const rows = [...nativeDocs.map(doc => ({ id: `doc:${doc.id}`, title: doc.title, date: doc.updatedAt, kind: 'document', doc, file: undefined as OfficeFile | undefined })), ...files.map(file => ({ id: `file:${file.id}`, title: file.title, date: file.updatedAt, kind: isPdfFile(file.originalFileName, file.blob.type) ? 'pdf' : /\.(xlsx?|csv|ods)$/i.test(file.originalFileName) ? 'spreadsheet' : /\.(docx?|odt|rtf|txt|md|html)$/i.test(file.originalFileName) ? 'document' : 'file', doc: undefined as DocFile | undefined, file }))]
    .filter(row => (filter === 'all' || row.kind === filter) && `${row.title} ${row.file?.originalFileName ?? ''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a,b) => sort === 'name' ? a.title.localeCompare(b.title) : b.date.localeCompare(a.date));
  if(showTemplates)return <Suspense fallback={<p>Loading templates…</p>}><TemplateLibrary documents={nativeDocs} readOnly={readOnly} onBack={projectId && templateMode !== undefined ? undefined : ()=>setMode(false)} onCreate={onCreateTemplate??createLocal} onPdfCopy={async t=>{if(!t.originals||readOnly)return;const copy=await importOfficeFile(new File([t.originals.pdf],t.originals.basename+'.pdf',{type:'application/pdf'}),projectId);await refresh();setMode(false);setOpened(copy);}}/></Suspense>;
  if(localDoc&&!projectId)return <div className="office-document-editor"><div className="toolbar"><button onClick={()=>setLocalId(null)}>← Documents</button></div>{error&&<p role="alert">{error}</p>}<Suspense fallback={<p>Loading editor…</p>}><NativeEditor key={localDoc.id} doc={localDoc} onChange={updateLocal} onDelete={()=>{if(window.confirm('Delete this document?'))void deleteLocal(localDoc.id).catch(e=>setError(String(e)));}}/></Suspense></div>;
  if (opened && opened.projectId === projectId) return <Suspense fallback={<p>Loading PDF reader…</p>}><PdfReader key={opened.id} file={opened} readOnly={readOnly} onSaved={async () => { await refresh(); setOpened(null); }} onClose={() => setOpened(null)} /></Suspense>;
  return <section className="office-library pad" onDragOver={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect=readOnly||busy?'none':'copy';}}} onDrop={e=>{if(e.dataTransfer.files.length){e.preventDefault();importFiles(Array.from(e.dataTransfer.files));}}}>
    <div className="toolbar"><h1>{projectId ? 'Documents' : 'Office documents'}</h1><span className="spacer"/>{(!projectId || templateMode === undefined)&&<button onClick={()=>setMode(true)}>Templates</button>}{!projectId&&<button onClick={()=>void createLocal({id:"blank",title:"Untitled document",category:"Custom",description:"",body:[],source:""}).catch(e=>setError(String(e)))}>+ New document</button>}<label className="office-import-button">Import files<input type="file" multiple disabled={busy || readOnly} onChange={e => { const selected = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; importFiles(selected); }} /></label>{onNewDocument && <><select aria-label="Document template" value={newType} onChange={e => setNewType(e.target.value)}><option value="0">Blank document</option><option value="1">Treatment</option><option value="2">Director’s notes</option><option value="3">Production notes</option></select><button disabled={readOnly} onClick={() => onNewDocument(Number(newType))}>+ New</button></>}</div>
    <div className="toolbar"><input placeholder="Search documents" aria-label="Search documents" value={query} onChange={e => setQuery(e.target.value)}/><select aria-label="Filter file type" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All files</option><option value="pdf">PDFs</option><option value="document">Documents</option><option value="spreadsheet">Spreadsheets</option><option value="file">Other files</option></select><select aria-label="Sort documents" value={sort} onChange={e => setSort(e.target.value)}><option value="recent">Recently updated</option><option value="name">Name</option></select><span className="spacer"/><button aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}>Grid</button><button aria-pressed={layout === 'list'} onClick={() => setLayout('list')}>List</button></div>
    {error && <p role="alert">{error}</p>}{busy && <p role="status">Working…</p>}
    {!rows.length && <p className="muted">{nativeDocs.length || files.length ? 'No matching documents.' : 'No documents yet. Import a file to get started.'}</p>}
    <div className={`office-document-grid ${layout === 'list' ? 'office-document-list' : ''}`}>{rows.map(row => {
      const open = () => { if (row.doc) {if(projectId)onOpenDocument?.(row.doc.id);else setLocalId(row.doc.id);} else if (row.file && row.kind === 'pdf') setOpened(row.file); };
      const canOpen = !!row.doc || row.kind === 'pdf';
      return <article className="office-document-card" key={row.id} onDoubleClick={canOpen ? e => { if (!(e.target as HTMLElement).closest('button,input,form')) open(); } : undefined}>
        <button className="office-document-preview" disabled={!canOpen} onClick={open} aria-label={`Open ${row.title}`}>
          {row.file && row.kind === 'pdf' && layout === 'grid' ? <Suspense fallback={<span>PDF</span>}><PdfPreview file={row.file}/></Suspense> : <span className="office-file-symbol">{row.kind === 'pdf' ? 'PDF' : row.kind === 'document' ? 'DOC' : row.kind === 'spreadsheet' ? 'SHEET' : 'FILE'}</span>}
        </button>
        <div className="office-document-info"><strong title={row.title}>{row.title || 'Untitled'}</strong><small className="muted">{row.kind.toUpperCase()} · {new Date(row.date).toLocaleDateString()}</small></div>
        <div className="office-document-actions"><MoreMenu label={`Actions for ${row.title}`}>{canOpen && <button onClick={open}>{row.kind === 'pdf' ? 'Open PDF' : 'Open'}</button>}
        {row.file && <button onClick={() => { try { download(row.file!.originalFileName, row.file!.blob, undefined, { asIs: true }); } catch(e) { setError(String(e)); } }}>Export</button>}
        {row.doc && <button onClick={() => { const d = row.doc!; void import('../pdf/docPdf').then(({ docPdf }) => download(`${safeName(d.title) || 'Untitled'}.pdf`, docPdf(d.title || 'Untitled', d.doc).output('blob'), 'application/pdf')).catch(e => setError(String(e))); }}>Export PDF</button>}
        {row.doc && <button onClick={() => { try { download(`${safeName(row.doc!.title) || 'Untitled'}.html`, docHtml(row.doc!.title, PMNode.fromJSON(docSchema, row.doc!.doc)), 'text/html'); } catch(e) { setError(String(e)); } }}>Export .html</button>}
        <button disabled={readOnly || busy} onClick={() => setRenaming({id: row.id, title: row.title})}>Rename</button>
        <button disabled={readOnly || busy} onClick={() => setDeleting(row.id)}>Delete</button></MoreMenu></div>
        {renaming?.id === row.id && <form className="office-document-actions" onSubmit={e => { e.preventDefault(); const title = renaming.title.trim(); if (!title || readOnly) return; if (row.file) void run(() => renameOfficeFile(row.file!.id, title)); else if (row.doc) {if(projectId)onRenameDocument?.(row.doc.id,title);else {const d={...row.doc,title,updatedAt:new Date().toISOString()};void run(async()=>{await putStandaloneDoc(d);setLocalDocs(old=>old.map(x=>x.id===d.id?d:x));});}} setRenaming(null); }}><input aria-label="New document name" value={renaming.title} onChange={e => setRenaming({id: row.id, title:e.target.value})}/><button type="submit" disabled={readOnly || !renaming.title.trim()}>Save name</button><button type="button" onClick={() => setRenaming(null)}>Cancel</button></form>}
        {deleting === row.id && <div className="office-document-actions"><span>Remove this document?</span><button disabled={readOnly || busy} onClick={() => { if (row.file) void run(() => removeOfficeFile(row.file!.id)); else if (row.doc) {if(projectId)onDeleteDocument?.(row.doc.id);else void run(()=>deleteLocal(row.doc!.id));} setDeleting(null); }}>Confirm removal</button><button onClick={() => setDeleting(null)}>Cancel</button></div>}
      </article>;
    })}</div>
    <p className="muted">{rows.length} document(s). {projectId ? 'Imported files travel with project archives; they are not live-synced.' : 'Imported files are managed locally.'} Imported non-PDF files can be exported; native documents can be edited.</p>
  </section>;
}
