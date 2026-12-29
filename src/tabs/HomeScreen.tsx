import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ProjectSafety } from '../components/ProjectSafety';
import { HelpDialogs, HelpLinks } from '../help/HelpMenu';
import { listProjects, loadProject, deleteProject } from '../store/db';
import { useStore } from '../store/project';
import { newProject } from '../model/defaults';
import { ImportDialog } from '../components/ImportDialog';
import { pickFile, readProjectFile, PROJECT_ACCEPT } from '../io/files';
import { openProjectFilePicker, rememberFile, fileAccessSupported } from '../io/fileSave';
import { isCineSchedProject, importCineSched } from '../io/cinesched';
import { session } from '../script/session';
import { toast } from '../components/common';
import { askConfirm, DialogHost } from '../components/dialogs';
import { migrate } from '../store/migrate';
import { ThemeToggle } from '../components/ThemeToggle';
import { setPrefs, usePrefs } from '../prefs';
import { Logo } from '../components/Logo';
import { WorkspaceIcon } from '../ui/WorkspaceIcon';
import { ToolbarIcon } from '../ui/ToolbarIcon';
import { StartFromBudget } from '../components/StartFromBudget';
import { HomeReference } from './HomeReference';
import { PROJECT_FOLDERS_URL } from '../model/links';
import { WebAppStatus } from '../components/WebAppStatus';

// Home: a sidebar with the Open Gate tools. It always opens on Open Gate, where projects start.

const StandaloneOffice = lazy(() => import('../office/StandaloneOffice'));

type Section = 'office' | 'app' | 'folders' | 'resources';
const SECTIONS: { id: Section; label: string; soon?: boolean }[] = [
  { id: 'app', label: 'Open Gate' },
  { id: 'office', label: 'Office' },
  { id: 'folders', label: 'Project Folders' },
  { id: 'resources', label: 'Reference' },
];

const Benefit = ({ title, children }: { title: string; children: string }) => <div className="home-benefit"><b>{title}</b><span className="muted">{children}</span></div>;

export function HomeScreen() {
  const { filmLook } = usePrefs();
  const [projects, setProjects] = useState<{ id: string; title: string; updatedAt: string }[]>([]);
  const [importing, setImporting] = useState(false);
  const [section, setSection] = useState<Section>('app');
  const [dropping, setDropping] = useState(false);
  const [query, setQuery] = useState('');
  const [projectLayout, setProjectLayout] = useState<'grid'|'list'>('grid');
  const visibleProjects = projects.filter(p => (p.title || 'Untitled').toLowerCase().includes(query.trim().toLowerCase()));
  const page = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const pick = (id: Section) => {
    setSection(id);
    // The main area scrolls on wide screens; the whole page scrolls on phones.
    main.current?.scrollTo?.(0, 0);
    page.current?.scrollTo?.(0, 0);
  };
  const open = (p: Parameters<ReturnType<typeof useStore.getState>['open']>[0], dirty = false) => {
    session.reset();
    useStore.getState().open(p);
    if (dirty) useStore.setState({ saveState: 'dirty' });
  };

  const refresh = () => { void listProjects().then(setProjects); };
  useEffect(refresh, []);

  const openProject = async (f: File, handle?: FileSystemFileHandle) => {
    try {
      if (f.name.toLowerCase().endsWith('.json')) {
        const json = JSON.parse(await f.text());
        if (isCineSchedProject(json)) {
          open(importCineSched(json), true);
          toast('Opened CineSched project');
          return;
        }
        open(migrate(json), true);
        return;
      }
      const p = await readProjectFile(f);
      if (handle) await rememberFile(p.id, handle);
      open(p, true);
      if (p.share) toast('Linked project — reconnecting to the shared copy and merging changes…');
    } catch (e) {
      toast(`Could not open ${f.name}: ${(e as Error).message}`);
    }
  };
  const openFile = async () => {
    // Chrome / Edge: remember the file so Save writes back to it.
    const picked = await openProjectFilePicker();
    const f = picked?.file ?? (fileAccessSupported() ? null : await pickFile(PROJECT_ACCEPT));
    if (f) await openProject(f, picked?.handle);
  };
  const dropFile = (e: React.DragEvent) => {
    e.preventDefault();
    setDropping(false);
    const f = e.dataTransfer.files[0];
    if (!f) return;
    // Chrome / Edge: a dropped file can be linked too, so changes save back to it wherever it lives.
    const item = e.dataTransfer.items?.[0] as (DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }) | undefined;
    const handleP = fileAccessSupported() && item?.getAsFileSystemHandle ? item.getAsFileSystemHandle().catch(() => null) : Promise.resolve(null);
    if (PROJECT_ACCEPT.split(',').some((x) => f.name.toLowerCase().endsWith(x))) void handleP.then((h) => openProject(f, h?.kind === 'file' ? h as FileSystemFileHandle : undefined));
    else toast('Drop a project file (.opengate) to open it.');
  };

  // The sample production: every section filled in, with a few problems to fix. A fresh copy each time.
  const [building, setBuilding] = useState(false);
  const [fromBudget, setFromBudget] = useState(false);
  const sampleProduction = async () => {
    setBuilding(true);
    try {
      const { buildSampleProduction } = await import('../model/sampleProduction');
      const { addSampleMedia } = await import('../model/sampleMedia');
      open(await addSampleMedia(buildSampleProduction()), true);
    } catch (e) {
      toast(`Could not build the sample production: ${(e as Error).message}`);
    } finally { setBuilding(false); }
  };

  const help = <div className="home-help"><HelpLinks home /></div>;
  return (
    <div className={`home ui2-home${filmLook ? ' film-look' : ''}`} ref={page}>
      <aside className="home-side">
        <Logo className="home-logo" />
        <div className="home-side-theme">
          <ThemeToggle />
          <button type="button" className="film-look-toggle" aria-pressed={filmLook} onClick={() => setPrefs({ filmLook: !filmLook })}>
            {filmLook ? 'New look: On' : 'New look (preview)'}
          </button>
        </div>
        <nav className="home-nav" aria-label="Open Gate tools">
          {SECTIONS.map((x) => (
            <button key={x.id} className={section === x.id ? 'on' : ''} aria-current={section === x.id ? 'page' : undefined} onClick={() => pick(x.id)}>
              <span>{x.label}</span>{x.soon && <span className="home-soon">Coming soon</span>}
            </button>
          ))}
        </nav>
        <div className="home-side-foot">
          {help}
          <p className="muted small rc-version">OpenGate Levi Edition · {typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'}</p>
          <p className="muted small">Free and open source (GPL-3.0)</p>
          <p className="muted small"><a href="./privacy.html" target="_blank" rel="noreferrer noopener">Privacy policy</a></p>
        </div>
      </aside>
      <main className="home-main" ref={main}>
        <div className="home-inner">
          {section === 'office' && <Suspense fallback={<p>Loading Office…</p>}><StandaloneOffice /></Suspense>}
          {section === 'app' && <div className={`home-app ${dropping ? 'drop-hover' : ''}`} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false); }} onDrop={dropFile}>
        <div className="ui2-home-heading"><div><span className="ui2-eyebrow">YOUR WORKSPACE</span><h1>Projects</h1><p className="tagline">Open a recent project or start something new.</p></div><div className="ui2-project-count"><WorkspaceIcon tab="docs"/><strong>{projects.length}</strong><span>Local projects</span></div></div>
        <WebAppStatus />
        <div className="home-actions">
          <button className="home-card primary" onClick={() => open(newProject(), true)}><b>+ New screenplay</b></button>
          <button className="home-card" onClick={openFile}><b>Open project file</b></button>
          <details className="home-more">
            <summary>More options</summary>
            <div className="home-more-actions">
              <button className="home-card" onClick={() => setFromBudget(true)}><b>Start from a budget</b></button>
              <button className="home-card" onClick={() => setImporting(true)}><b>Import a screenplay</b></button>
              <button className="home-card" onClick={() => void sampleProduction()} disabled={building}><b>{building ? 'Building the sample…' : 'Try the sample production'}</b></button>
            </div>
          </details>
        </div>
        <ProjectSafety hasProjects={projects.length > 0} onRestored={refresh} onOpen={(p) => open(p)} />
        <div className="home-recent-heading"><h2>Recent projects</h2><div className="ui2-project-controls"><div className="seg" role="group" aria-label="Project view"><button aria-pressed={projectLayout==='grid'} className={projectLayout==='grid'?'active':''} onClick={()=>setProjectLayout('grid')} title="Grid view"><ToolbarIcon name="tools"/></button><button aria-pressed={projectLayout==='list'} className={projectLayout==='list'?'active':''} onClick={()=>setProjectLayout('list')} title="List view">List</button></div><input type="search" aria-label="Search recent projects" placeholder="Search projects…" value={query} onChange={e => setQuery(e.target.value)} /></div></div>
        {projects.length === 0 && <p className="muted">No projects yet. Create a project or open an existing file.</p>}
        {projects.length > 0 && visibleProjects.length === 0 && <p className="muted">No matching projects.</p>}
        <ul className={`project-list ui2-project-${projectLayout}`}>
          {visibleProjects.map((p) => (
            <li key={p.id}>
              <button className="link" onClick={async () => { const pr = await loadProject(p.id); if (pr) open(pr); }}>
                <span className="ui2-project-art" aria-hidden="true"><WorkspaceIcon tab="screenplay"/></span><b>{p.title || 'Untitled'}</b>
                <span className="muted small">Edited {new Date(p.updatedAt).toLocaleString()}</span>
              </button>
              <button className="icon-btn" title="Delete project" onClick={async () => {
                if (await askConfirm(`Delete “${p.title}”?`, { message: "This removes it from this browser and can't be undone. Save a project file first if you want a copy." })) {
                  await deleteProject(p.id);
                  refresh();
                }
              }}>🗑</button>
            </li>
          ))}
        </ul>
        <details className="credits muted small"><summary>About and open-source credits</summary>
          <p>Free and open source (GPL-3.0). Built on the work of:</p>
          <ul>
            <li>
              <b>CineSched</b> — scheduling, stripboard and call sheet features, by{' '}
              <a href="https://github.com/ChrisTempel" target="_blank" rel="noreferrer noopener">Christopher Tempel</a>{' '}
              (<a href="https://github.com/ChrisTempel/CineSched" target="_blank" rel="noreferrer noopener">ChrisTempel/CineSched</a>) and{' '}
              <a href="https://github.com/alucardGonza" target="_blank" rel="noreferrer noopener">alucardGonza</a>{' '}
              (<a href="https://github.com/alucardGonza/CineSched_D.G.D" target="_blank" rel="noreferrer noopener">alucardGonza/CineSched_D.G.D</a>)
            </li>
            <li>
              <b>Inwood Park Productions</b> —{' '}
              <a href="https://github.com/InwoodParkProductions" target="_blank" rel="noreferrer noopener">github.com/InwoodParkProductions</a>:{' '}
              <a href="https://github.com/InwoodParkProductions/Don-t-Pay-for-Screenwriting-Software" target="_blank" rel="noreferrer noopener">Don't Pay for Screenwriting Software</a>,{' '}
              <a href="https://github.com/InwoodParkProductions/DontPayforStoryboardingSoftware" target="_blank" rel="noreferrer noopener">Don't Pay for Storyboarding Software</a>,{' '}
              <a href="https://github.com/InwoodParkProductions/Shot-List-For-Free" target="_blank" rel="noreferrer noopener">Shot List for Free</a>
            </li>
            <li>
              <b>Open Shot Designer</b> — the free production planning suite by{' '}
              <a href="https://github.com/koosoli" target="_blank" rel="noreferrer noopener">koosoli</a>{' '}
              (<a href="https://github.com/koosoli/OpenShotDesigner" target="_blank" rel="noreferrer noopener">koosoli/OpenShotDesigner</a>), which inspired our shot blocking and gear planning.
              If it helps you too, support its developer:{' '}
              <a href="https://github.com/sponsors/koosoli" target="_blank" rel="noreferrer noopener">GitHub Sponsors</a> ·{' '}
              <a href="https://buymeacoffee.com/koosoli" target="_blank" rel="noreferrer noopener">Buy me a coffee</a>
            </li>
          </ul>
        </details>
          </div>}
          {section === 'folders' && <>
            <h1>Project Folders</h1>
            <p className="tagline">Right-click a folder and your whole project layout appears, on Mac or Windows. Set it up in a few minutes, with nothing to download.</p>
            <div className="home-benefits">
              <Benefit title="Start every project organized">Footage, audio, graphics and documents each have a place from day one.</Benefit>
              <Benefit title="Use a layout or make your own">Pick one for video, Resolve teams, photography or podcasts, then change anything you like.</Benefit>
              <Benefit title="Safe to run anywhere">It only adds folders. It never deletes, moves or renames your files.</Benefit>
            </div>
            <div className="home-get">
              <a className="home-get-link" href={PROJECT_FOLDERS_URL} target="_blank" rel="noreferrer noopener">Get Project Folders ↗</a>
              <span className="muted">Opens in a new tab. Free, and works without Open Gate.</span>
            </div>
          </>}
          {section === 'resources' && <HomeReference />}
          <div className="home-help-below">{help}</div>
        </div>
      </main>
      {fromBudget && <StartFromBudget onClose={() => setFromBudget(false)} onCreate={(p) => {
        // Open on Write, where the Limits tab is.
        try { localStorage.setItem('slateline.tab', 'screenplay'); } catch { /* ignore */ }
        open(p, true);
      }} />}
      <HelpDialogs />
      {importing && <ImportDialog asNewProject onClose={() => setImporting(false)} />}
      <DialogHost />
    </div>
  );
}
