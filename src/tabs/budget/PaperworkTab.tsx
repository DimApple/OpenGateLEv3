import { useEffect, useMemo, useState } from 'react';
import { RateLink } from '../../components/PlanBudget';
import { MoneyInput, NumberInput } from '../../components/NumberInput';
import { create } from 'zustand';
import { useDerived, useProject, useStore } from '../../store/project';
import type { DealTerms, PaperDoc, PaperKind, PersonRef, Project } from '../../model/types';
import { formatDate } from '../../model/dates';
import { breakdownFacts, personWorkDays } from '../../budget/fromBreakdown';
import { PAPER_KINDS, dealWarnings, docsFor, isDone, isForm, missingFor, newDoc, paperLabel, people, refKey, syncPaperworkLines, unionCounts, type Person } from '../../paperwork/paperwork';
import { rulesOf } from '../../paperwork/timecards';
import { newCastMember, taftHartleyNeeded, unionBadge } from '../../paperwork/unions';
import { newId } from '../../model/ids';
import { CrewRolePicker } from '../../components/CrewRolePicker';
import { paperDocPdfAsync } from '../../pdf/paperworkPdf';
import { canEdit, useSync } from '../../sync/state';
import { getMedia, putMedia } from '../../store/media';
import { safeName, dated } from '../../io/files';
import { openActions } from '../../components/ActionSheet';
import { askConfirm } from '../../components/dialogs';
import { deletedToast } from '../../components/deleted';
import { toast } from '../../components/common';
import { Hint } from '../../components/Hint';
import { UnionPicker } from '../../components/UnionPicker';
import { SocietiesPicker } from '../../components/SocietiesPicker';
import { RefLink } from '../ReferenceTab';
import { societyLetters } from '../../paperwork/societies';
import { BudgetHidden } from './BudgetTab';

// More → Cast & crew (the "paperwork" tab): everyone on the shoot, and for each person the signed
// documents you upload (deal memos, releases, start forms). Documents are signed outside the app; this
// keeps the signed copy and the deal's terms (its rate goes into the budget). It travels with the
// budget's private key, so only people who can see the budget see it.

type View = 'people' | 'docs';
const FILE_TYPES = /^(image\/|application\/pdf$|text\/|message\/)/;
const okFiles = (files: File[]) => files.filter((f) => FILE_TYPES.test(f.type) || /\.(pdf|eml|txt|png|jpe?g|heic)$/i.test(f.name));

/** Opens Paperwork at a view (and document) from another tab, e.g. a location's clearance. */
const usePaperFocus = create<{ view?: View; doc?: string; n?: number }>(() => ({}));
export function openPaperwork(view: View, doc?: string) {
  usePaperFocus.setState({ view, doc, n: Date.now() });
  window.dispatchEvent(new CustomEvent('opengate:goto', { detail: 'paperwork' }));
}

export function PaperworkTab() {
  const visible = useSync((s) => s.write === null || s.admin || s.budget);
  return visible ? <PaperworkScreen /> : <BudgetHidden />;
}

async function openFile(fileId: string) {
  const blob = await getMedia(fileId);
  if (!blob) { toast('This file hasn’t arrived on this device yet'); return; }
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function usePaperwork() {
  const p = useProject();
  const update = useStore((s) => s.update);
  useSync((s) => s.write);
  const ro = !canEdit('budget');
  const editDocs = (fn: (docs: PaperDoc[], d: Project) => void, label: string | null = 'Edit paperwork') => update((d) => {
    d.budget.paperwork ??= [];
    fn(d.budget.paperwork, d as Project);
    syncPaperworkLines(d);
  }, label);
  const setDoc = (id: string, patch: Partial<PaperDoc>, label: string | null = null) => editDocs((docs) => {
    const x = docs.find((y) => y.id === id);
    if (x) { Object.assign(x, patch); x.updated = new Date().toISOString(); }
  }, label);
  const addDoc = (kind: PaperKind, person: PersonRef, extra: Partial<PaperDoc> = {}) => {
    const doc = { ...newDoc(p, kind, person), ...extra };
    editDocs((docs) => { docs.push(doc); }, `Add ${paperLabel(kind).toLowerCase()}`);
    return doc;
  };
  return { p, update, ro, editDocs, setDoc, addDoc };
}

/** Which page shows: the list of people, or one person's documents. */
type Page = { kind: 'list' } | { kind: 'person'; key: string; doc?: string; isNew?: boolean };

function PaperworkScreen() {
  const { p, ro } = usePaperwork();
  const focus = usePaperFocus();
  // A document opened from elsewhere (the budget, a location) opens on its person's page.
  const pageFor = (view?: View, doc?: string): Page => {
    const d = view === 'docs' && doc ? p.budget.paperwork?.find((x) => x.id === doc) : undefined;
    return d ? { kind: 'person', key: refKey(d.person), doc: d.id } : { kind: 'list' };
  };
  const [page, setPage] = useState<Page>(() => pageFor(focus.view, focus.doc));
  useEffect(() => { if (focus.n) setPage(pageFor(focus.view, focus.doc)); }, [focus.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="paperwork-tab pw pad scroll">
      {page.kind === 'list'
        ? <PeopleList ro={ro} onOpen={(key, doc, isNew) => setPage({ kind: 'person', key, doc, isNew })} />
        : <><button className="link pw-back" onClick={() => setPage({ kind: 'list' })}>‹ Cast & crew</button><PersonPage key={page.key} personKey={page.key} openDoc={page.doc} isNew={page.isNew} onGone={() => setPage({ kind: 'list' })} /></>}
    </div>
  );
}

// ---------------------------------------------------------------------------------- Cast & crew

/** Opens the file picker; resolves with the files chosen (none if cancelled). */
function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = true; input.accept = 'application/pdf,image/*,.eml,.txt';
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.click();
  });
}

/**
 * Signed copies: files picked or dropped on a person. With a kind they're filed straight away;
 * without one the person is asked what they are. Calls `after` with the new document's id.
 */
function useAttach() {
  const { p, addDoc } = usePaperwork();
  const file = async (x: Person, k: PaperKind, files: File[], after?: (id: string) => void) => {
    const ok = okFiles(files);
    if (!ok.length) { if (files.length) toast('Use a PDF, photo or email'); return; }
    let last = '';
    for (const f of ok) {
      const fileId = await putMedia(p.id, f);
      last = addDoc(k, x.ref, { fileId, status: isForm(k) ? 'received' : 'signed', title: `${paperLabel(k)} — ${x.name}` }).id;
    }
    toast(`Added to ${x.name}`);
    after?.(last);
  };
  const ask = (x: Person, files: File[], at: { x: number; y: number }, after?: (id: string) => void) => {
    if (!okFiles(files).length) { toast('Use a PDF, photo or email'); return; }
    openActions(`What is ${files.length > 1 ? 'this' : `“${files[0].name}”`}?`, kindsFor(x).map((k) => ({ label: k.label, run: () => void file(x, k.id, files, after) })), at);
  };
  /** Pick the kind first, then the file. */
  const add = (x: Person, at: { x: number; y: number }, after?: (id: string) => void) =>
    openActions('Add a signed document', kindsFor(x).map((k) => ({ label: k.label, run: async () => file(x, k.id, await pickFiles(), after) })), at);
  return { file, ask, add };
}
const kindsFor = (x: Person) => PAPER_KINDS.filter((k) => x.group !== 'Location' || k.id === 'location' || k.id === 'other');

/** One line of plain status for a person: what's still needed, or that it's all done. */
function statusLine(p: Project, x: Person): { text: string; tone: 'todo' | 'done' | 'none' } {
  const docs = docsFor(p, x.ref);
  const missing = missingFor(p, x);
  if (missing.length) return { text: `Needs ${missing.map((k) => shortKind(k)).join(', ')}`, tone: 'todo' };
  if (docs.length) return { text: docs.every(isDone) ? 'All done' : `${docs.filter((d) => !isDone(d)).length} in progress`, tone: docs.every(isDone) ? 'done' : 'todo' };
  return { text: 'No documents', tone: 'none' };
}

function PeopleList({ ro, onOpen }: { ro: boolean; onOpen: (key: string, doc?: string, isNew?: boolean) => void }) {
  const { p, update } = usePaperwork();
  const d = useDerived();
  const attach = useAttach();
  const [q, setQ] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [showLocations, setShowLocations] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const facts = useMemo(() => breakdownFacts(p, d), [p, d]);
  const list = people(p, { locations: true });
  const shown = list.filter((x) => (!q || `${x.name} ${x.role}`.toLowerCase().includes(q.toLowerCase())) && (!onlyMissing || missingFor(p, x).length));
  const th = taftHartleyNeeded(p);
  const warnings = dealWarnings(p, (r) => personWorkDays(p, facts, r));
  const counts = unionCounts(p, d);
  const row = (x: Person) => {
    const st = statusLine(p, x);
    return (
      <li key={x.key} className={over === x.key ? 'drop-hover' : ''}
        onContextMenu={(e) => { if (ro) return; e.preventDefault(); attach.add(x, { x: e.clientX, y: e.clientY }, (id) => onOpen(x.key, id)); }}
        onDragOver={(e) => { if (!ro && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(x.key); } }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.preventDefault(); setOver(null); if (!ro) attach.ask(x, [...e.dataTransfer.files], { x: e.clientX, y: e.clientY }); }}>
        <button className="pw-row" onClick={() => onOpen(x.key)}>
          <span className="pw-name">{x.name}</span>
          <span className="pw-role">{x.role}</span>
          {unionBadge(x) && <span className="union-badge">{unionBadge(x)}</span>}
          <span className={`pw-status ${st.tone}`}>{st.text}</span>
          <span className="pw-chev" aria-hidden>›</span>
        </button>
      </li>
    );
  };
  const group = (g: Person['group'], title: string) => {
    const xs = shown.filter((x) => x.group === g);
    return xs.length ? <section className="pw-group" key={g}><h4>{title} <span className="muted">{xs.length}</span></h4><ul className="pw-list">{xs.map(row)}</ul></section> : null;
  };
  const locs = shown.filter((x) => x.group === 'Location');
  return (
    <>
      <div className="pw-head">
        <h2 className="pw-title">Cast & crew</h2>
        <input type="search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search cast and crew" />
        <label className="check small"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} /> Missing paperwork only</label>
        <span className="spacer" />
        {ro ? <span className="muted small">View only</span> : <>
          <button onClick={() => {
            const c = newCastMember(p, Math.max(0, ...p.cast.map((x) => x.castNumber)) + 1, d.characters.find((ch) => !p.cast.some((x) => x.characterName === ch.name))?.name);
            update((dr) => { dr.cast.push(c); }, 'Add cast');
            onOpen(`cast:${c.id}`, undefined, true);
          }}>＋ Cast</button>
          <button onClick={() => {
            const id = newId();
            update((dr) => { dr.crew.push({ id, name: '', role: '', dailyDefault: true }); }, 'Add crew');
            onOpen(`crew:${id}`, undefined, true);
          }}>＋ Crew</button>
        </>}
      </div>
      <p className="muted small paper-privacy"><Hint>{'Private like the budget: only people whose invite includes the Budget see this. Open Gate never stores SSNs, tax IDs, bank details or union member numbers; for start forms it records only that one was received and where it’s kept.'}</Hint></p>
      {(th.length > 0 || warnings.length > 0) && (
        <ul className="license-warnings">
          {th.map((x) => <li key={x.id}>⚠ {x.name} isn’t marked as SAG-AFTRA, and this is a SAG-AFTRA show: file a Taft-Hartley report for them, or set their union. <RefLink page="guild-taft-hartley" /></li>)}
          {warnings.map((w) => { const dd = p.budget.paperwork?.find((y) => y.id === w.docId); return <li key={w.docId}><button className="link small" onClick={() => dd && onOpen(refKey(dd.person), dd.id)}>⚠ {w.text}</button></li>; })}
        </ul>
      )}
      {group('Cast', 'Cast')}
      {group('Crew', 'Crew')}
      {locs.length > 0 && (
        <section className="pw-group">
          <h4><button className="link pw-fold" aria-expanded={showLocations} onClick={() => setShowLocations((v) => !v)}>{showLocations ? '▾' : '▸'} Locations <span className="muted">{locs.length}</span></button></h4>
          {showLocations && <ul className="pw-list">{locs.map(row)}</ul>}
        </section>
      )}
      {!shown.length && <p className="muted pad"><Hint>{list.length ? 'Nobody matches.' : 'Nobody yet. ＋ Cast or ＋ Crew adds a person; then keep their signed deal memos, releases and start forms on their page.'}</Hint></p>}
      {counts.length > 0 && (
        <p className="muted small union-counts">Union / non-union on set: {counts.map((c) => <span key={c.day.id} className="chip small">{formatDate(c.day.date)} · {c.union} / {c.nonUnion}</span>)}</p>
      )}
      <p className="muted small"><Hint>{'Click a name to see their documents and add signed copies · or drop a signed PDF or photo on a name.'}</Hint></p>
    </>
  );
}

/** Official blank forms, from the government's own site (always the current year's version). */
const BLANK_FORMS: Partial<Record<PaperKind, { url: string; from: string }>> = {
  w4: { url: 'https://www.irs.gov/pub/irs-pdf/fw4.pdf', from: 'IRS' },
  w9: { url: 'https://www.irs.gov/pub/irs-pdf/fw9.pdf', from: 'IRS' },
  i9: { url: 'https://www.uscis.gov/sites/default/files/document/forms/i-9.pdf', from: 'USCIS' },
};
const blankLink = (k: PaperKind) => BLANK_FORMS[k] && (
  <a className="small pw-blank" href={BLANK_FORMS[k]!.url} target="_blank" rel="noopener noreferrer" title={`The blank ${paperLabel(k)} from the ${BLANK_FORMS[k]!.from}`}>Blank form ↗</a>
);

/** One person's page: rate, union, and their signed documents. */
function PersonPage({ personKey, openDoc, isNew, onGone }: { personKey: string; openDoc?: string; isNew?: boolean; onGone: () => void }) {
  const { p, update, ro } = usePaperwork();
  const d = useDerived();
  const attach = useAttach();
  const [open, setOpen] = useState<string | null>(openDoc ?? null);
  const x = people(p, { contacts: true, locations: true }).find((y) => y.key === personKey);
  if (!x) return <p className="muted pad">This person is no longer in the project.</p>;
  const docs = docsFor(p, x.ref);
  const missing = missingFor(p, x).filter((k) => !docs.some((dd) => dd.kind === k));
  const setUnion = (patch: Partial<Person>) => update((dr) => {
    const c = x.ref.kind === 'cast' ? dr.cast.find((y) => y.id === x.ref.id) : x.ref.kind === 'crew' ? dr.crew.find((y) => y.id === x.ref.id) : dr.contacts.find((y) => y.id === x.ref.id);
    if (!c) return;
    for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete (c as Record<string, unknown>)[k]; else (c as Record<string, unknown>)[k] = v; }
    syncPaperworkLines(dr);
  }, 'Union');
  return (
    <div className="pw-person">
      <div className="pw-person-head">
        <h2 className="pw-title">{x.name}</h2>
        <span className="muted">{x.group}{x.role ? ` · ${x.role}` : ''}</span>
        {unionBadge(x) && <span className="union-badge">{unionBadge(x)}</span>}{societyLetters(p, x).map((l) => <span key={l} className="union-badge society">{l}</span>)}
      </div>
      {(x.ref.kind === 'cast' || x.ref.kind === 'crew') && <PersonDetails personKey={personKey} ro={ro} isNew={isNew} characters={d.characters.map((c) => c.name)} onGone={onGone} />}
      <div className="pw-facts">
        {(x.ref.kind === 'cast' || x.ref.kind === 'crew' || x.ref.kind === 'location') && <div className="field"><span>{x.ref.kind === 'location' ? 'Fee' : 'Rate'}</span><RateLink target={x.ref as never} /></div>}
        {x.group !== 'Location' && <div className="field"><span>Union</span><UnionPicker ro={ro} value={x} onChange={setUnion} /></div>}
        {x.group !== 'Location' && <div className="field"><span>Honorary societies (letters in the credits)</span><SocietiesPicker ro={ro} value={x} onChange={setUnion} /></div>}
      </div>
      <div className="pw-docs-head">
        <h3>Documents</h3>
        <span className="spacer" />
        {!ro && <button className="primary small" onClick={(e) => attach.add(x, { x: e.clientX, y: e.clientY }, setOpen)}>＋ Add document</button>}
      </div>
      {!ro && missing.length > 0 && (
        <ul className="pw-needs">
          {missing.map((k) => (
            <li key={k}>
              <span className="pw-need-name">{paperLabel(k)}</span>
              <span className="pw-status todo small">Missing</span>
              <span className="spacer" />
              {blankLink(k)}
              <button className="small" onClick={async () => attach.file(x, k, await pickFiles(), setOpen)}>Upload signed copy…</button>
            </li>
          ))}
        </ul>
      )}
      <ul className="pw-docs">
        {docs.map((doc) => <FileDoc key={doc.id} doc={doc} ro={ro} open={open === doc.id} onToggle={() => setOpen(open === doc.id ? null : doc.id)} />)}
      </ul>
      {!docs.length && !missing.length && <p className="muted pad"><Hint>{ro ? 'No documents yet.' : 'No documents yet. ＋ Add document: pick what it is, then the signed PDF or photo.'}</Hint></p>}
      <p className="muted small"><Hint>{'Get documents signed outside the app (on paper or with a signing service), then upload the signed copy here. Drop a file on this page’s name in the list to add it too.'}</Hint></p>
      {(x.ref.kind === 'cast' || x.ref.kind === 'crew') && <PersonDetails removeOnly personKey={personKey} ro={ro} characters={[]} onGone={onGone} />}
    </div>
  );
}

/** Name, role and how to reach a cast or crew member: the same record Contacts, call sheets and the schedule use. */
function PersonDetails({ personKey, ro, isNew, characters, onGone, removeOnly }: { personKey: string; ro: boolean; isNew?: boolean; characters: string[]; onGone: () => void; removeOnly?: boolean }) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const [kind, id] = personKey.split(':') as ['cast' | 'crew', string];
  const cast = kind === 'cast' ? p.cast.find((c) => c.id === id) : undefined;
  const crew = kind === 'crew' ? p.crew.find((c) => c.id === id) : undefined;
  if (!cast && !crew) return null;
  const set = (field: 'name' | 'role' | 'phone' | 'email', v: string, label: string | null = null) => update((dr) => {
    if (kind === 'cast') {
      const c = dr.cast.find((y) => y.id === id); if (!c) return;
      if (field === 'name') c.actorName = v; else if (field === 'role') c.characterName = v; else c[field] = v;
    } else {
      const c = dr.crew.find((y) => y.id === id); if (!c) return;
      if (field === 'name') c.name = v; else c[field] = v;
    }
    syncPaperworkLines(dr);
  }, label);
  const person = (cast ?? crew)!;
  const name = cast ? cast.actorName : crew!.name;
  const remove = async () => {
    const who = name || (cast ? cast.characterName : 'this crew member');
    if (!(await askConfirm(`Remove ${who} from the production?`, { message: 'They come off this list and Contacts. Their documents stay in the project file, and Undo brings them back.', confirmLabel: 'Remove' }))) return;
    update((dr) => { if (kind === 'cast') dr.cast = dr.cast.filter((y) => y.id !== id); else dr.crew = dr.crew.filter((y) => y.id !== id); syncPaperworkLines(dr); }, 'Remove person');
    deletedToast(who);
    onGone();
  };
  if (removeOnly) return ro ? null : <p className="pw-remove"><button className="link small danger-text" onClick={() => void remove()}>Remove {name || 'this person'} from the production…</button></p>;
  const roles = cast && !characters.includes(cast.characterName) ? [cast.characterName, ...characters] : characters;
  return (
    <div className="pw-details">
      <label className="field"><span>{cast ? 'Actor' : 'Name'}</span>
        <input autoFocus={isNew} disabled={ro} value={name} placeholder={cast ? 'Actor’s name' : 'Name'} onChange={(e) => set('name', e.target.value)} /></label>
      <label className="field"><span>{cast ? 'Plays' : 'Role'}</span>
        {cast
          ? <select disabled={ro} value={cast.characterName} onChange={(e) => set('role', e.target.value, 'Change character')}>{roles.map((r) => <option key={r} value={r}>{r}</option>)}</select>
          : <CrewRolePicker ro={ro} value={crew!.role} onChange={(v) => set('role', v)} />}</label>
      <label className="field"><span>Phone</span>
        <input disabled={ro} type="tel" value={person.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></label>
      <label className="field"><span>Email</span>
        <input disabled={ro} type="email" value={person.email ?? ''} onChange={(e) => set('email', e.target.value)} /></label>
    </div>
  );
}

const SHORT: Partial<Record<PaperKind, string>> = { deal: 'Deal', crew: 'Agreement', talent: 'Release', appearance: 'Release', location: 'Location', nda: 'NDA', minor: 'Permit', w9: 'W-9', w4: 'W-4', i9: 'I-9', other: 'Doc' };
const shortKind = (k: PaperKind) => SHORT[k] ?? k;

/** Where a document stands, in plain words: its signed copy, or what it's waiting for. */
function docState(doc: PaperDoc): { text: string; tone: 'done' | 'todo' | 'none' } {
  if (doc.status === 'na') return { text: 'Not needed', tone: 'none' };
  if (doc.fileId) return { text: isForm(doc.kind) ? '✓ Received' : '✓ Signed copy', tone: 'done' };
  if (doc.signature) return { text: '✓ Signed in the app', tone: 'done' };
  if (doc.status === 'received' || doc.status === 'signed') return { text: isForm(doc.kind) ? '✓ Received (kept elsewhere)' : '✓ Signed (no copy here)', tone: 'done' };
  return { text: 'Waiting for the signed copy', tone: 'todo' };
}

/** One document: its signed file (open, replace), deal terms for a deal memo, notes. */
function FileDoc({ doc, ro, open, onToggle }: { doc: PaperDoc; ro: boolean; open: boolean; onToggle: () => void }) {
  const { p, setDoc, editDocs } = usePaperwork();
  const st = docState(doc);
  const deal = doc.deal;
  const set = (patch: Partial<PaperDoc>, label: string | null = null) => setDoc(doc.id, patch, label);
  const setDeal = (patch: Partial<DealTerms>, label: string | null = null) => set({ deal: { ...(deal ?? { rate: 0, per: 'day' }), ...patch } }, label);
  const putFile = async () => {
    const f = okFiles(await pickFiles())[0];
    if (!f) return;
    set({ fileId: await putMedia(p.id, f), status: isForm(doc.kind) ? 'received' : 'signed' }, doc.fileId ? 'Replace file' : 'Add signed copy');
  };
  const remove = async () => {
    if (!(await askConfirm(`Delete “${paperLabel(doc.kind)}”?`, { message: doc.kind === 'deal' ? 'Its kit fee line leaves the budget; the person’s rate stays.' : 'Its file goes too.' }))) return;
    editDocs((all) => { const i = all.findIndex((y) => y.id === doc.id); if (i >= 0) all.splice(i, 1); }, 'Delete document');
    deletedToast(doc.title);
  };
  return (
    <li className={`pw-doc ${open ? 'open' : ''}`}>
      <div className="pw-doc-row">
        <button className="pw-doc-name" onClick={onToggle} aria-expanded={open}>{paperLabel(doc.kind)}{doc.expires && <span className="muted small"> · expires {formatDate(doc.expires)}</span>}</button>
        <span className={`pw-status ${st.tone} small`}>{st.text}</span>
        <span className="spacer" />
        {!doc.fileId && st.tone === 'todo' && blankLink(doc.kind)}
        {doc.fileId
          ? <button className="small" onClick={() => void openFile(doc.fileId!)}>Open</button>
          : !ro && doc.status !== 'na' && <button className="small" onClick={() => void putFile()}>Upload signed copy…</button>}
        <button className="pw-chev link" onClick={onToggle} aria-label={open ? 'Less' : 'More'}>{open ? '▾' : '▸'}</button>
      </div>
      {open && (
        <div className="pw-doc-body">
          {doc.kind === 'deal' && (
            <div className="form-grid deal-grid">
              <label className="field"><span>Rate</span><MoneyInput min={0} disabled={ro} per={deal?.per === 'flat' ? 'flat' : deal?.per === 'week' ? 'week' : 'day'} value={deal?.rate ?? 0} onChange={(n) => setDeal({ rate: n ?? 0 })} /></label>
              <label className="field"><span>Per</span><select disabled={ro} value={deal?.per ?? 'day'} onChange={(e) => setDeal({ per: e.target.value as DealTerms['per'] }, 'Deal rate basis')}><option value="day">Day</option><option value="week">Week</option><option value="flat">Flat (whole job)</option></select></label>
              <label className="field"><span>Kit / box fee</span><MoneyInput min={0} disabled={ro} per={deal?.kitPer === 'flat' ? 'flat' : deal?.kitPer === 'week' ? 'week' : 'day'} value={deal?.kitFee} onChange={(n) => setDeal({ kitFee: n })} /></label>
              <label className="field"><span>Kit per</span><select disabled={ro} value={deal?.kitPer ?? 'day'} onChange={(e) => setDeal({ kitPer: e.target.value as DealTerms['per'] }, 'Kit basis')}><option value="day">Day</option><option value="week">Week</option><option value="flat">Flat</option></select></label>
              <label className="field"><span>Guaranteed days</span><NumberInput suffix="days" min={0} decimals={1} disabled={ro} value={deal?.guaranteedDays} onChange={(n) => setDeal({ guaranteedDays: n })} /></label>
              <label className="field"><span>Overtime after</span><NumberInput suffix="h" min={1} decimals={1} disabled={ro} value={deal?.otAfter} placeholder={String(rulesOf(p).otAfter)} onChange={(n) => setDeal({ otAfter: n })} /></label>
              <label className="field"><span>Overtime pay</span><NumberInput suffix="×" min={1} decimals={2} disabled={ro} value={deal?.otMult} placeholder="1.5" onChange={(n) => setDeal({ otMult: n })} /></label>
              <label className="check field"><input type="checkbox" disabled={ro} checked={!!deal?.contractor} onChange={(e) => setDeal({ contractor: e.target.checked || undefined }, 'Contractor')} /> Contractor (W-9 / 1099)</label>
              <p className="muted small wide">The terms of the signed deal. The rate goes into this person’s budget line{deal?.kitFee ? ', and the kit fee becomes its own line' : ''}.</p>
            </div>
          )}
          <div className="form-grid">
            {(doc.kind === 'minor' || doc.kind === 'location' || doc.kind === 'other') && <label className="field"><span>Expires</span><input type="date" disabled={ro} value={doc.expires ?? ''} onChange={(e) => set({ expires: e.target.value || undefined })} /></label>}
            {isForm(doc.kind) && <label className="field wide"><span>Where the original is kept</span><input disabled={ro} value={doc.where ?? ''} placeholder="Accountant’s folder, payroll company…" onChange={(e) => set({ where: e.target.value || undefined })} /></label>}
          </div>
          <label className="field wide"><span>Notes</span><textarea rows={2} disabled={ro} value={doc.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} /></label>
          {!ro && (
            <div className="row wrap">
              <button className="small" onClick={() => void putFile()}>{doc.fileId ? 'Replace file…' : 'Upload signed copy…'}</button>
              {doc.signature && !doc.fileId && <button className="small" onClick={async () => (await paperDocPdfAsync(useStore.getState().project!, doc)).save(dated(`${safeName(doc.title)}.pdf`))}>PDF of the copy signed in the app</button>}
              <label className="check small"><input type="checkbox" checked={doc.status === 'na'} onChange={(e) => set({ status: e.target.checked ? 'na' : doc.fileId ? (isForm(doc.kind) ? 'received' : 'signed') : 'draft' }, 'Not needed')} /> Not needed</label>
              <span className="spacer" />
              <button className="small danger-text" onClick={() => void remove()}>Delete</button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
