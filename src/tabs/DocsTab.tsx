import { registerUndo } from '../ui/undo';
import { canEdit, useSync } from '../sync/state';
import { useTabLock } from '../store/tabLock';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Node as PMNode } from 'prosemirror-model';
import { splitListItem, liftListItem, sinkListItem, wrapInList } from 'prosemirror-schema-list';
import { EditorState, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { history, undo, redo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap, toggleMark, setBlockType } from 'prosemirror-commands';
import { inputRules, wrappingInputRule, textblockTypeInputRule } from 'prosemirror-inputrules';
import { useProject, useStore } from '../store/project';
import { newId } from '../model/ids';
import { download, safeName } from '../io/files';
import { docHtml } from '../io/exports';
import { docSchema, templateDoc } from '../script/docSchema';
import { More } from '../components/More';
import type { DocFile } from '../model/types';
import { createTemplateDocument, type Template } from '../office/templates';

const DocumentLibrary = lazy(() => import('../office/StandaloneOffice'));
// Docs: treatments, synopses, director's notes, lookbook text — rich text saved in the project.

const TEMPLATES: { title: string; body: string[] }[] = [
  { title: 'Blank document', body: [] },
  { title: 'Treatment', body: ['# Treatment', '## Logline', '', '## Synopsis', '', '## Characters', '', '## Tone & style', ''] },
  { title: 'Director’s notes', body: ['# Director’s notes', '## Vision', '', '## Visual approach', '', '## Performance', '', '## Sound & music', ''] },
  { title: 'Production notes', body: ['# Production notes', '## Budget', '', '## Schedule', '', '## Risks', ''] },
];

function plugins() {
  const s = docSchema;
  return [
    history(),
    inputRules({ rules: [
      textblockTypeInputRule(/^(#{1,3})\s$/, s.nodes.heading, (m) => ({ level: m[1].length })),
      wrappingInputRule(/^\s*([-+*])\s$/, s.nodes.bullet_list),
      wrappingInputRule(/^(\d+)\.\s$/, s.nodes.ordered_list),
      wrappingInputRule(/^\s*>\s$/, s.nodes.blockquote),
    ] }),
    keymap({
      'Mod-z': undo, 'Mod-y': redo, 'Mod-Shift-z': redo,
      'Mod-b': toggleMark(s.marks.strong), 'Mod-i': toggleMark(s.marks.em), 'Mod-u': toggleMark(s.marks.underline),
      Enter: splitListItem(s.nodes.list_item), Tab: sinkListItem(s.nodes.list_item), 'Shift-Tab': liftListItem(s.nodes.list_item),
      'Mod-Alt-1': setBlockType(s.nodes.heading, { level: 1 }), 'Mod-Alt-2': setBlockType(s.nodes.heading, { level: 2 }), 'Mod-Alt-0': setBlockType(s.nodes.paragraph),
    }),
    keymap(baseKeymap),
  ];
}

export function DocsTab({templateMode=false,onLibraryMode}:{templateMode?:boolean;onLibraryMode?:(value:boolean)=>void}={}) {
  const p = useProject();
  useSync();
  const locked = useTabLock((s) => s.readOnly);
  const update = useStore((s) => s.update);
  const [docId, setDocId] = useState<string | null>(null);
  useEffect(()=>{if(templateMode)setDocId(null);},[templateMode]);
  const doc = p.docs.find((x) => x.id === docId);
  const readOnly = locked || !canEdit('docs');
  const create = (index: number) => {
    if (readOnly) return;
    const t = TEMPLATES[index] ?? TEMPLATES[0];
    const d = { id: newId(), title: t.title === 'Blank document' ? 'Untitled document' : t.title, doc: templateDoc(t.body), updatedAt: new Date().toISOString() };
    update((dr) => { dr.docs.push(d); }, 'New document');
    setDocId(d.id);
  };
  if (doc && !templateMode) return <div className="office-document-editor"><DocEditor key={doc.id} doc={doc} readOnly={readOnly} onBack={() => setDocId(null)} onChange={patch=>update(d=>{const x=d.docs.find(y=>y.id===doc.id);if(x)Object.assign(x,patch);},null)} onDelete={()=>{if(!readOnly&&window.confirm('Delete this document?')){update(d=>{d.docs=d.docs.filter(x=>x.id!==doc.id);},'Delete document');setDocId(null);}}} /></div>;
  return <Suspense fallback={<p className="pad muted">Loading documents…</p>}><DocumentLibrary key={p.id} projectId={p.id} readOnly={readOnly} documents={p.docs} onOpenDocument={id=>{onLibraryMode?.(false);setDocId(id);}} onNewDocument={create} templateMode={templateMode} onLibraryMode={v=>{setDocId(null);onLibraryMode?.(v);}} onCreateTemplate={(t:Template)=>{if(readOnly)return;const d=createTemplateDocument(t);update(dr=>{dr.docs.push(d);},'Create document from template');onLibraryMode?.(false);setDocId(d.id);}}
    onRenameDocument={(id, title) => { if (!readOnly) update(dr => { const d = dr.docs.find(x => x.id === id); if (d) { d.title = title; d.updatedAt = new Date().toISOString(); } }, 'Rename document'); }}
    onDeleteDocument={id => { if (!readOnly) update(dr => { dr.docs = dr.docs.filter(x => x.id !== id); }, 'Delete document'); }} /></Suspense>;
}

export function DocEditor({doc,readOnly=false,onBack,onChange,onDelete}:{doc:DocFile;readOnly?:boolean;onBack?:()=>void;onChange:(patch:Partial<DocFile>)=>void;onDelete:()=>void}) {
  const id=doc.id;
  const callbacks=useRef({onChange,readOnly}); callbacks.current={onChange,readOnly};
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);


  useEffect(() => {
    // A document that can't be read (damaged, or from a newer version) opens empty instead of crashing.
    let start: PMNode | undefined;
    try { start = PMNode.fromJSON(docSchema, doc.doc); } catch { start = undefined; }
    const state = EditorState.create({ ...(start ? { doc: start } : { schema: docSchema }), plugins: plugins() });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dirty=false;
    const v = new EditorView(host.current!, {
      state, editable:()=>!callbacks.current.readOnly,
      dispatchTransaction(tr) {
        if(tr.docChanged && callbacks.current.readOnly)return;
        v.updateState(v.state.apply(tr));
        if (tr.docChanged) {
          dirty=true; clearTimeout(timer);
          timer = setTimeout(() => save(v), 400);
        }
      },
    });
    const save = (vv: EditorView) => { if(dirty && !callbacks.current.readOnly){dirty=false;callbacks.current.onChange({doc:vv.state.doc.toJSON(),updatedAt:new Date().toISOString()});} };
    view.current = v;
    const unregisterUndo = registerUndo({ root: () => v.dom, fallback: () => true, run: action => { if (!callbacks.current.readOnly) { (action === 'undo' ? undo : redo)(v.state, v.dispatch); v.focus(); } } });
    return () => { unregisterUndo(); clearTimeout(timer); save(v); v.destroy(); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const cmd = (c: Command) => () => {
    if(readOnly)return;
    const v = view.current!;
    c(v.state, v.dispatch);
    v.focus();
  };
  const s = docSchema;

  const exportPdf = async () => { const { docPdf } = await import('../pdf/docPdf'); download(`${safeName(doc.title) || 'Untitled'}.pdf`, docPdf(doc.title || 'Untitled', view.current!.state.doc.toJSON()).output('blob'), 'application/pdf'); };
  const exportHtml = () => download(`${safeName(doc.title)}.html`, docHtml(doc.title, view.current!.state.doc), 'text/html');
  const exportMd = () => {
    const out: string[] = [];
    view.current!.state.doc.forEach((n) => {
      if (n.type === s.nodes.heading) out.push('#'.repeat(n.attrs.level) + ' ' + n.textContent);
      else if (n.type === s.nodes.bullet_list) n.forEach((li) => out.push('- ' + li.textContent));
      else if (n.type === s.nodes.ordered_list) { let i = 1; n.forEach((li) => out.push(`${i++}. ${li.textContent}`)); }
      else if (n.type === s.nodes.blockquote) out.push('> ' + n.textContent);
      else out.push(n.textContent);
      out.push('');
    });
    download(`${safeName(doc.title)}.md`, out.join('\n'), 'text/markdown');
  };

  return (
    <section className="main">
      <div className="toolbar of2-doc-bar">
        {onBack && <button className="workspace-back" onClick={onBack}>← Back to documents</button>}
        <input className="doc-title" value={doc.title} readOnly={readOnly} onChange={e=>onChange({title:e.target.value,updatedAt:new Date().toISOString()})} />
        <div className="of2-fmt-group">
          <button onMouseDown={(e) => { e.preventDefault(); cmd(toggleMark(s.marks.strong))(); }} title="Bold (⌘B)"><b>B</b></button>
          <button onMouseDown={(e) => { e.preventDefault(); cmd(toggleMark(s.marks.em))(); }} title="Italic (⌘I)"><i>I</i></button>
          <button onMouseDown={(e) => { e.preventDefault(); cmd(toggleMark(s.marks.underline))(); }} title="Underline (⌘U)"><u>U</u></button>
          <button onMouseDown={(e) => { e.preventDefault(); cmd(setBlockType(s.nodes.heading, { level: 1 }))(); }} title="Heading 1 (or type # )">H1</button>
          <button onMouseDown={(e) => { e.preventDefault(); cmd(setBlockType(s.nodes.heading, { level: 2 }))(); }} title="Heading 2 (or type ## )">H2</button>
          <button onMouseDown={(e) => { e.preventDefault(); cmd(setBlockType(s.nodes.paragraph))(); }}>¶</button>
          <button onMouseDown={(e) => { e.preventDefault(); cmd(wrapInList(s.nodes.bullet_list))(); }} title="Bullets (or type - )">• List</button>
          <button onMouseDown={(e) => { e.preventDefault(); cmd(wrapInList(s.nodes.ordered_list))(); }} title="Numbered (or type 1. )">1. List</button>
        </div>
        <span className="spacer" />
        <More always label="Document actions">
        <button onClick={() => void exportPdf()}>Export PDF</button>
        <button onClick={exportMd}>Export .md</button>
        <button onClick={exportHtml}>Export .html</button>
        <button disabled={readOnly} onClick={onDelete}>Delete</button>
        </More>
      </div>
      <div className="editor-scroll"><div className="doc-page" ref={host} /></div>
    </section>
  );
}
