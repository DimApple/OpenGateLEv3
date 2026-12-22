import { dispatchEditorUndo, isTextEntry, undoShortcut } from './ui/undo';
import type { PlanLayout } from './tabs/PlanWorkspace';
import { usePrefs } from './prefs';
import { Tour, TourOffer } from './tour/Tour';
import { PlanBudgetSummary } from './components/PlanBudget';
import { HelpDialogs } from './help/HelpMenu';
import { useTabLock } from './store/tabLock';
import { BudgetCapBar } from './components/BudgetHelp';
import { tabHidden, useSync } from './sync/state';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore, flushSave, setHistoryScope } from './store/project';
import { session } from './script/session';
import { HomeScreen } from './tabs/HomeScreen';
import { WriteTab } from './tabs/WriteTab';
import { BreakdownTab } from './tabs/BreakdownTab';
import { ShotsTab } from './tabs/ShotsTab';
import { ScheduleTab } from './tabs/ScheduleTab';
import { CalendarTab } from './tabs/CalendarTab';
import { SetupTab } from './tabs/SetupTab';
import { DoodView } from './tabs/reports/DoodView';
import { CallSheetsView } from './tabs/reports/CallSheetsView';
import { SidesView } from './tabs/reports/SidesView';
import { AVScriptTab } from './tabs/AVScriptTab';
import { TasksTab } from './tabs/TasksTab';
import { BoardsTab } from './tabs/boards/BoardsTab';
import { LocationsTab } from './tabs/LocationsTab';
import { CharactersTab } from './tabs/CharactersTab';
import { StoryBibleTab } from './tabs/StoryBibleTab';
import { ShotDesignerTab } from './tabs/designer/ShotDesignerTab';
import { GearTab } from './tabs/budget/GearTab';
import { FestivalsTab } from './tabs/release/FestivalsTab';
import { PressKitTab } from './tabs/release/PressKitTab';
import { DistributionTab } from './tabs/release/DistributionTab';
import { SocialTab } from './tabs/release/SocialTab';
import { ReferenceTab } from './tabs/ReferenceTab';
import { CategoryStyles } from './components/CategoryStyles';
import { ProjectMenu } from './components/ProjectMenu';
import { ProjectSidebar } from './components/ProjectSidebar';
import { ToolsMenu } from './ui/ToolsMenu';
import { SyncIssues } from './components/SyncIssues';
import { startSceneGuard } from './store/sceneGuard';
import { PinterestReceiver } from './tabs/boards/PinterestReceiver';
import { DialogHost } from './components/dialogs';
import { UndoRedo } from './components/EditMenu';
import { usePhone, useNarrow, useCompactDesktop, useTabletUp } from './ui/responsive';
import { usePhoneTabs, visibleSections, registerSections } from './ui/phoneTabs';
import { PhoneTopbar } from './ui/PhoneChrome';
import { isOfficeTab, officeTabs, workspaces, availableWorkspacesFor, needsShellBack, leviShellFor } from './ui/workspaces';
import { ToolbarIcon } from './ui/ToolbarIcon';
import { WorkspaceIcon } from './ui/WorkspaceIcon';
import { PhonePanels } from './ui/PhonePanels';
import { ActionSheetHost } from './components/ActionSheet';
import { TabBoundary } from './components/TabBoundary';
import { JoinHandler } from './sync/JoinHandler';
import { ShareBar } from './components/share/ShareBar';
import { AccessBanner } from './components/share/AccessBanner';
import { startSync, stopSync, currentSync } from './sync/engine';
import { saveToFile, loadFileState, useFile, flushFileSave, reconnectFile, fileAccessSupported } from './io/fileSave';

const DocsTab = lazy(() => import('./tabs/DocsTab').then((m) => ({ default: m.DocsTab })));
const BudgetTab = lazy(() => import('./tabs/budget/BudgetTab').then((m) => ({ default: m.BudgetTab })));
const ExpensesTab = lazy(() => import('./tabs/budget/ExpensesTab').then((m) => ({ default: m.ExpensesTab })));
const FundingTab = lazy(() => import('./tabs/budget/FundingTab').then((m) => ({ default: m.FundingTab })));
const LicensesTab = lazy(() => import('./tabs/budget/LicensesTab').then((m) => ({ default: m.LicensesTab })));
const PaperworkTab = lazy(() => import('./tabs/budget/PaperworkTab').then((m) => ({ default: m.PaperworkTab })));
const ContactsTab = lazy(() => import('./tabs/ContactsTab').then((m) => ({ default: m.ContactsTab })));
const OfficeNavigation = lazy(() => import('./office/OfficeNavigation'));
const PlanWorkspace = lazy(() => import('./tabs/PlanWorkspace').then(({ PlanWorkspace }) => ({ default: PlanWorkspace })));
const StoryboardTab = lazy(() => import('./tabs/StoryboardTab').then(({ StoryboardTab }) => ({ default: StoryboardTab })));
const ShootTab = lazy(() => import('./tabs/ShootTab').then(({ ShootTab }) => ({ default: ShootTab })));
const ScriptyTab = lazy(() => import('./tabs/ScriptyTab').then(({ ScriptyTab }) => ({ default: ScriptyTab })));

export type SectionId = 'office' | 'write' | 'breakdown' | 'budget' | 'plan' | 'visualize' | 'shoot' | 'release' | 'reference' | 'exports' | 'settings';
export type TabId =
  | 'screenplay' | 'av' | 'docs' | 'characters' | 'bible'
  | 'breakdown' | 'stripboard' | 'dood' | 'sides'
  | 'budget' | 'funding' | 'festivals' | 'expenses' | 'gear' | 'licenses' | 'paperwork'
  | 'contacts' | 'calendar' | 'tasks'
  | 'storyboard' | 'boards' | 'shots' | 'designer'
  | 'callsheets' | 'locations' | 'reports' | 'scripty'
  | 'presskit' | 'social' | 'distribution'
  | 'reference'
  | 'setup';

export const SECTIONS: { id: SectionId; label: string; tabs: { id: TabId; label: string; hint: string }[] }[] = [
  // In production order: write it, see it, break it down, plan the people and places, cost it, shoot it, release it.
  { id: 'write', label: 'Write', tabs: [
    { id: 'screenplay', label: 'Screenplay', hint: 'Write or import a screenplay' },
    { id: 'characters', label: 'Characters', hint: 'Character builder: traits, alignment, profile and continuity photos' },
    { id: 'bible', label: 'Story Bible', hint: 'The world of the story: overview, story days, places, groups, glossary, rules' },
    { id: 'av', label: 'A/V Scripts', hint: 'Two-column video / audio scripts' },
  ] },
  { id: 'visualize', label: 'Visualize', tabs: [
    { id: 'boards', label: 'Mood Boards', hint: 'Mood boards and whiteboards' },
    { id: 'designer', label: 'Shot Designer', hint: 'Top-down plan per scene: actors, cameras with lens-accurate angles, lights, moves' },
    { id: 'storyboard', label: 'Storyboards', hint: 'Frames for each shot' },
  ] },
  { id: 'breakdown', label: 'Breakdown', tabs: [
    { id: 'breakdown', label: 'Script Breakdown', hint: 'Tag elements in the script' },
    { id: 'shots', label: 'Shot Lists', hint: 'Plan coverage per scene: the setups that drive how long each day takes' },
    { id: 'stripboard', label: 'Stripboard', hint: 'Order scenes into shoot days' },
    { id: 'dood', label: 'Day Out of Days', hint: 'Cast work days across the shoot' },
  ] },
  { id: 'plan', label: 'Plan', tabs: [
    { id: 'locations', label: 'Locations', hint: 'Locations, contacts, permits and photos' },
    { id: 'calendar', label: 'Calendar', hint: 'Shoot days, prep, events and tasks' },
    { id: 'tasks', label: 'Tasks', hint: 'Prep to-dos with due dates' },
    { id: 'paperwork', label: 'Cast & crew', hint: 'Everyone on the shoot: add and edit cast and crew, and keep their signed documents' },
  ] },
  { id: 'budget', label: 'Budget', tabs: [
    { id: 'gear', label: 'Gear', hint: 'Gear manifest: own, rent, borrow or buy — rentals become budget lines' },
  ] },
  { id: 'office', label: 'Office', tabs: [
    { id: 'docs', label: 'Docs', hint: 'Treatments, notes and other documents' },
    { id: 'contacts', label: 'Contacts', hint: 'Cast, crew, vendors and other contacts' },
    { id: 'budget', label: 'Budget', hint: 'Top sheet, accounts, targets, actuals and versions' },
    { id: 'funding', label: 'Funding', hint: 'How much to raise: from your breakdown to a funding goal, crowdfunding with rewards' },
    { id: 'expenses', label: 'Expenses', hint: 'Receipts and spending, imported from your bank or card' },
    { id: 'licenses', label: 'Licenses', hint: 'Music, stock footage and other clearances — fees, terms, credit lines, cue sheet' },
  ] },
  { id: 'shoot', label: 'Shoot', tabs: [
    { id: 'scripty', label: 'Take Logger', hint: 'Log takes by scene, shot, take, sync/MOS audio, notes, and Good/Bad/Circle — plus continuity & Daily Report' },
    { id: 'callsheets', label: 'Call Sheets', hint: 'Daily call sheets' },
    { id: 'sides', label: 'Script Sides', hint: 'Each day’s pages for cast and crew' },
  ] },
  // Marketing and distribution: it starts in prep, but it's where the film goes last.
  { id: 'release', label: 'Release', tabs: [
    { id: 'festivals', label: 'Festivals', hint: 'Festivals you’re aiming at: deadlines, dates and status, laurels; fees for people with the budget' },
    { id: 'presskit', label: 'Press Kit', hint: 'EPK: logline, synopsis, stills, cast & crew, laurels, tech specs — as a PDF and a one-page website' },
    { id: 'social', label: 'Social & BTS', hint: 'Content calendar tied to milestones, photos and clips, and a releases check for everyone shown' },
    { id: 'distribution', label: 'Distribution', hint: 'Deliverables checklist, sales agents / distributors / platforms, and whether your licences cover them' },
  ] },
  { id: 'reference', label: 'Reference', tabs: [{ id: 'reference', label: 'Reference', hint: 'Story, camera, lenses, lighting, sound, data, production, guilds and unions — explainers, calculators and a library' }] },
  // Shown as buttons next to the sections (⤓ and ⚙), not as sections.
  { id: 'exports', label: 'Exports', tabs: [{ id: 'reports', label: 'Exports', hint: 'Every export in one place: PDFs, spreadsheets, calendars, end credits' }] },
  { id: 'settings', label: 'Settings', tabs: [{ id: 'setup', label: 'Settings', hint: 'This project (shared) and this device (yours)' }] },
];

/** Tabs with a side panel that can be hidden. */
/** Tabs whose side list becomes a drawer on an upright iPad. */
const DRAWER_TABS = new Set<string>(['screenplay', 'breakdown']);
const SIDE_TABS = new Set<string>(['screenplay', 'av', 'docs', 'characters', 'bible', 'breakdown', 'stripboard', 'calendar', 'boards', 'designer', 'callsheets', 'locations', 'reference', 'setup']);

/** Section names when the top bar is tight. */

const ALL_TABS = SECTIONS.flatMap((s) => s.tabs.map((t) => t.id));
registerSections(SECTIONS);
const sectionOf = (t: TabId) => SECTIONS.find((s) => s.tabs.some((x) => x.id === t))!.id;
// Tab ids from before the sections layout.
const LEGACY: Record<string, TabId> = { write: 'screenplay', schedule: 'stripboard', shoot: 'callsheets', setup: 'setup' };

export function App() {
  const project = useStore((s) => s.project);
  usePrefs(); // date / clock / week-start preferences re-render everything
  const hiddenSync = useSync((s) => s.hidden);
  const saveState = useStore((s) => s.saveState);
  // Read-only while another tab edits this project: re-render so every screen picks it up.
  useTabLock((s) => s.readOnly);
  const phone = usePhone();
  const narrow = useNarrow();
  const tablet = useTabletUp();
  const leviShell = leviShellFor(narrow, tablet);
  const phoneTabs = usePhoneTabs();
  const [tab, setTabState] = useState<TabId>(() => {
    const saved = localStorageGet('tab') ?? '';
    const t = (LEGACY[saved] ?? saved) as TabId;
    return ALL_TABS.includes(t) ? t : 'screenplay';
  });
  const tabRef = useRef(tab);
  const [templateMode,setTemplateMode]=useState(false);
  useEffect(()=>{setTemplateMode(false);},[project?.id]);
  useLayoutEffect(() => { setHistoryScope(project ? tab : undefined); return () => setHistoryScope(); }, [tab, project?.id]);
  const [backStack, setBackStack] = useState<TabId[]>([]);
  const backRef = useRef<TabId[]>([]);
  useEffect(() => { backRef.current = []; setBackStack([]); }, [project?.id]);
  const [focus, setFocus] = useState(false);
  const layoutKey = (current: TabId) => 'workspace.width.' + current;
  const defaultWidth = tab === 'screenplay' ? 240 : 300;
  const [panelWidths, setPanelWidths] = useState<Partial<Record<TabId, number>>>({});
  const savedWidth = panelWidths[tab] ?? Number(localStorageGet(layoutKey(tab)));
  const panelWidth = savedWidth >= 180 && savedWidth <= 420 ? savedWidth : defaultWidth;
  function resizePanel(width: number) {
    setPanelWidths((current) => ({ ...current, [tab]: width }));
    localStorageSet(layoutKey(tab), String(width));
  }

  const availableWorkspaces = availableWorkspacesFor(tabHidden);
  function selectWorkspace(next: typeof workspaces[number]['tab']) {
    if (next === 'docs') {
      const remembered = lastInSection.office;
      const target = remembered && isOfficeTab(remembered) && !tabHidden(remembered) ? remembered : officeTabs.find((id) => !tabHidden(id));
      if (target) setTab(target, true);
    } else setTab(next, true);
  }
  // Each section remembers its last sub-tab.
  const [lastInSection, setLastInSection] = useState<Partial<Record<SectionId, TabId>>>(() => {
    try { return JSON.parse(localStorageGet('sections') ?? '{}') ?? {}; } catch { return {}; }
  });
  const [planLayout, setPlanLayout] = useState<PlanLayout>(() => {
    const saved = localStorageGet('planLayout');
    return saved === 'split' ? 'split' : 'shots';
  });
  function rememberPlan(layout: PlanLayout) {
    setPlanLayout(layout);
    localStorageSet('planLayout', layout);
  }
  const setTab = (t: TabId, keepPlanLayout = false, returning = false) => {
    if (tabHidden(t) || t === tabRef.current) return false;
    if (!window.dispatchEvent(new Event('opengate:before-navigate', { cancelable: true }))) return false;
    if (!keepPlanLayout && t === 'shots') rememberPlan('shots');
    session.flush();
    if (!returning) {
      backRef.current = [...backRef.current, tabRef.current].slice(-40);
      setBackStack(backRef.current);
    }
    setTemplateMode(false);
    tabRef.current = t;
    setTabState(t);
    setLastInSection((m) => ({ ...m, [sectionOf(t)]: t }));
    return true;
  };
  const fallbackTab = availableWorkspaces.find(w => w.tab !== tab && !tabHidden(w.tab))?.tab
    ?? (availableWorkspaces.some(w => w.tab === 'docs') ? officeTabs.find(id => !tabHidden(id) && id !== tab) : undefined);
  const backTarget = [...backStack].reverse().find(t => t !== tab && !tabHidden(t))
    ?? (!availableWorkspaces.some(w => w.tab === tab || (w.tab === 'docs' && isOfficeTab(tab))) ? fallbackTab : undefined);
  function goBack() {
    if (!backTarget || !setTab(backTarget, true, true)) return;
    const index = backRef.current.lastIndexOf(backTarget);
    backRef.current = index < 0 ? [] : backRef.current.slice(0, index);
    setBackStack(backRef.current);
  }
  const [planScene, setPlanScene] = useState('');
  const [planJump, setPlanJump] = useState<{ sceneId: string }>();
  const isPlan = tab === 'shots';
  const isWrite = tab === 'screenplay';
  const canPlan = !tabHidden('shots') || !tabHidden('storyboard');
  useEffect(() => { setPlanScene(''); setPlanJump(undefined); }, [project?.id]);
  function openPlan(sceneId?: string) {
    if (!canPlan) return;
    setPlanScene('');
    setPlanJump(sceneId ? { sceneId } : undefined);
    if (!tabHidden('shots')) setTab('shots', true);
    else setTab('storyboard', true);
  }
  // Shared scripts use the existing single-view binding. Local scripts keep Write mounted
  // across both workspaces so the page and its scroll position survive a switch.
  const persistentWrite = leviShell && !project?.share && !tabHidden('screenplay') && (isWrite || isPlan || tab === 'storyboard');
  const section = sectionOf(tab);
  // A section's last tab, unless that tab has since moved to another section (then its first tab).
  const lastTabIn = (x: { id: SectionId; tabs: { id: TabId }[] }) => { const t = lastInSection[x.id]; return t && x.tabs.some((y) => y.id === t) ? t : x.tabs[0].id; };
  const openBoards = useCallback(() => setTab('boards'), []); // eslint-disable-line react-hooks/exhaustive-deps
  // Hide the side panel to give the work more room (remembered per tab on this device).
  const [hiddenSides, setHiddenSides] = useState<string[]>(() => { try { const value: unknown = JSON.parse(localStorageGet('sideHidden') ?? '[]'); return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []; } catch { return []; } });
  // Upright iPad: the scene list on Screenplay and Breakdown is a drawer over the page, closed until you open it.
  const drawerMode = narrow && leviShell && !phone;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const hiddenFor = (t: string) => focus || (drawerMode && DRAWER_TABS.has(t) ? !drawerOpen : hiddenSides.includes(t));
  const sideHidden = hiddenFor(tab);
  useEffect(() => { setDrawerOpen(false); }, [tab, drawerMode]);
  useEffect(() => {
    if (!drawerOpen) return;
    // Picking a scene, or tapping outside the drawer, closes it.
    const close = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      const side = el.closest('.tab-body .with-side > .side');
      if (side ? el.closest('.scene-nav li, .scene-nav button') : !el.closest('.chrome-action, .side-toggle')) setTimeout(() => setDrawerOpen(false), 0);
    };
    document.addEventListener('pointerup', close);
    return () => document.removeEventListener('pointerup', close);
  }, [drawerOpen]);
  // The project sidebar: open or icons, remembered on this device; until you choose, smaller windows start with icons.
  const compact = useCompactDesktop();
  const [sidebarChoice, setSidebarChoice] = useState<string | null>(() => localStorageGet('sidebar'));
  const sidebarCollapsed = sidebarChoice ? sidebarChoice === 'icons' : compact;
  const toggleSidebar = () => { const next = sidebarCollapsed ? 'open' : 'icons'; localStorageSet('sidebar', next); setSidebarChoice(next); };
  const toggleSide = () => (drawerMode && DRAWER_TABS.has(tab)) ? setDrawerOpen((o) => !o) : setHiddenSides((h) => { const next = h.includes(tab) ? h.filter((x) => x !== tab) : [...h, tab]; localStorageSet('sideHidden', JSON.stringify(next)); return next; });
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === '\\' && SIDE_TABS.has(tab)) { e.preventDefault(); toggleSide(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // A tab hidden by this person's link: go to the first one they can see.
  useEffect(() => {
    if (!tabHidden(tab)) return;
    const first = SECTIONS.flatMap((x) => x.tabs).find((t) => !tabHidden(t.id));
    if (first) setTab(first.id);
  }, [hiddenSync, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  // Warn when a script edit removes a scene that shots, plans, notes… still point to.
  useEffect(() => startSceneGuard(), []);
  // Other tabs can jump somewhere (e.g. a cast row's "Profile →" opens Characters).
  useEffect(() => {
    const go = (e: Event) => { const t = (e as CustomEvent).detail as TabId; if (ALL_TABS.includes(t)) setTab(t); };
    window.addEventListener('opengate:goto', go);
    return () => window.removeEventListener('opengate:goto', go);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Shared projects: keep the open project connected to its room (works offline too).
  const shareKey = project?.share ? `${project.id}|${project.share.room}|${project.share.token}|${project.share.format ?? 1}` : '';
  useEffect(() => {
    const p = useStore.getState().project;
    if (shareKey && p?.share) void startSync(p);
    else stopSync();
  }, [shareKey]);
  useEffect(() => () => stopSync(), []);
  useEffect(() => { if (project?.id) void loadFileState(project.id); }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const file = useFile();
  useEffect(() => {
    const t = SECTIONS.flatMap((s) => s.tabs).find((x) => x.id === tab);
    currentSync()?.setTab(t?.label ?? tab);
  }, [tab, shareKey]);

  useEffect(() => { localStorageSet('tab', tab); }, [tab]);
  useEffect(() => { localStorageSet('sections', JSON.stringify(lastInSection)); }, [lastInSection]);

  // Always start on Home. Explicit project opens and invitation links are unchanged.
  useEffect(() => {
    if (project) localStorageSet('last', project.id);
  }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const leviShellRef = useRef(leviShell);
  leviShellRef.current = leviShell;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (leviShellRef.current && mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFocus((current) => !current);
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        // Let Office PDF editors handle their own Ctrl/Cmd+S without triggering the project file picker.
        if (e.defaultPrevented || document.querySelector('.office-pdf')) return;
        e.preventDefault();
        // ⌘S saves to the project's file (asking where the first time); ⇧⌘S is Save As.
        void saveToFile(e.shiftKey);
      }
      const action = undoShortcut(e);
      if (!action || e.defaultPrevented || e.isComposing) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('.ProseMirror')) { e.preventDefault(); dispatchEditorUndo(action, target); return; }
      if (isTextEntry(target)) return; // browser owns native text editing
      e.preventDefault();
      if (!dispatchEditorUndo(action, target)) useStore.getState()[action]();
    };
    // Save the moment the app leaves the screen, not only on close: iPad/iPhone (and Android) often
    // suspend or kill a page without ever sending "beforeunload", so switching apps or locking the
    // screen right after typing could lose the last edits.
    const saveNow = () => { session.flush(); void flushSave(); void flushFileSave(); };
    const onHidden = () => { if (document.visibilityState === 'hidden') saveNow(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', saveNow);
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', saveNow);
      window.removeEventListener('pagehide', saveNow); document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  if (!project) return <><JoinHandler /><HomeScreen /></>;

  // Per-tab access: tabs hidden by this person's link aren't shown at all.
  const allowed = hiddenSync?.length ? SECTIONS.map((x) => ({ ...x, tabs: x.tabs.filter((t) => !tabHidden(t.id)) })).filter((x) => x.tabs.length) : SECTIONS;
  const fullSec = allowed.find((x) => x.id === section) ?? allowed[0];
  // Open Gate Lite: on phones, only the chosen tabs (a hidden one opened from "Show all tabs" still shows its section).
  const shown = visibleSections(allowed, phoneTabs, phone);
  const sec = shown.find((x) => x.id === section && x.tabs.some((t) => t.id === tab)) ?? fullSec;
  return (
    <div className={`app ${leviShell ? 'levi-shell ui2-shell' : ''} ${focus ? 'levi-focus' : ''} ${phone ? 'is-phone' : ''}`}>
      <CategoryStyles />
      <DialogHost />
      <ActionSheetHost />
      <PinterestReceiver onOpen={openBoards} />
      <JoinHandler />
      {narrow && !leviShell ? (
        <PhoneTopbar sections={shown} allSections={allowed} tab={tab} setTab={setTab as never} saveState={saveState} />
      ) : (
        <header className="topbar">
          <ProjectMenu tab={tab} view={{ sidebarCollapsed: leviShell ? undefined : sidebarCollapsed, toggleSidebar: leviShell ? undefined : toggleSidebar, sidePanel: SIDE_TABS.has(tab) ? { hidden: sideHidden, toggle: toggleSide } : undefined }} />
          <div className="topbar-right">
            {leviShell && needsShellBack(tab) && backTarget && <button type="button" onClick={goBack} className="chrome-action chrome-labeled" title={`Back to ${SECTIONS.flatMap(s => s.tabs).find(t => t.id === backTarget)?.label ?? backTarget}`} aria-label="Back to previous tool"><ToolbarIcon name="back"/><span>Back</span></button>}
            {leviShell && SIDE_TABS.has(tab) && <button type="button" aria-pressed={!sideHidden} onClick={toggleSide} className="chrome-action" title={tab === 'screenplay' ? 'Scene navigator' : 'Side panel'} aria-label={tab === 'screenplay' ? 'Scene navigator' : 'Side panel'}><ToolbarIcon name="panel" /></button>}
            {leviShell && <>
              <button type="button" onClick={() => void saveToFile()} disabled={saveState === 'saving' || file.writing} className="chrome-action" title="Save project" aria-label="Save"><ToolbarIcon name="save" /></button>
              <button type="button" onClick={() => void saveToFile(true)} disabled={file.writing} className="chrome-action chrome-labeled" title="Export a portable .opengate file"><ToolbarIcon name="export" /><span>Export</span></button>
            </>}
            {leviShell && !tabHidden('setup') && <button type="button" onClick={() => setTab('setup')} className="chrome-action" title="Project settings" aria-label="Settings"><ToolbarIcon name="settings" /></button>}
            {leviShell && project && !file.name && fileAccessSupported() && <button type="button" className="chrome-action file-link" onClick={() => void saveToFile()} title="Choose where to keep this project as a file on this computer. From then on every change is saved into that file automatically.">Save to a file…</button>}
            {leviShell && file.name && file.autosave && file.needsPermission && <button type="button" className="chrome-action file-reconnect" onClick={() => void reconnectFile()} title={`The browser needs one click to keep saving changes to ${file.name}`}>Keep saving to {file.name}</button>}
            <UndoRedo />
            <ShareBar />
            <SyncIssues onGo={setTab} />
            <span className={`save-state ${saveState}`} title={file.name ? `Saved in this browser${file.savedAt ? ` · last written to ${file.name} at ${new Date(file.savedAt).toLocaleTimeString()}` : ''}${file.autosave ? ' · autosaving to the file' : ''}` : leviShell ? 'Autosaved in this app on this device. Export project creates a portable .opengate copy.' : `Saved in this browser. ${navigator.platform.includes('Mac') ? '⌘S' : 'Ctrl+S'} saves a file too.`}>
              {saveState === 'saved' ? (leviShell ? 'Saved locally' : 'Saved') : saveState === 'saving' ? 'Saving…' : saveState === 'failed' ? 'Save Failed' : 'Unsaved'}{file.name && file.autosave && !file.needsPermission ? ' · file' : ''}
            </span>
          </div>
        </header>
      )}
      <div className="app-body">
      {!leviShell && !narrow && <ProjectSidebar sections={allowed} tab={tab} setTab={setTab as (t: string) => void} firstTabIn={lastTabIn as never} collapsed={sidebarCollapsed} onToggle={toggleSidebar} />}
      {leviShell && isOfficeTab(tab) && <Suspense fallback={null}><OfficeNavigation tabs={allowed.find(x=>x.id==='office')?.tabs??[]} active={tab} templates={templateMode} onTemplates={()=>{if(tab==='docs'){if(window.dispatchEvent(new Event('opengate:before-navigate',{cancelable:true})))setTemplateMode(true);}else if(setTab('docs'))setTemplateMode(true);}} onSelect={id=>{if(id===tab){if(window.dispatchEvent(new Event('opengate:before-navigate',{cancelable:true})))setTemplateMode(false);}else setTab(id);}} /></Suspense>}
      <div className="app-main" style={leviShell ? { '--workspace-panel-width': panelWidth + 'px' } as React.CSSProperties : undefined}>
      {narrow && !(leviShell && (isPlan || isOfficeTab(tab))) && (sec.tabs.length > 1 || (!phone && SIDE_TABS.has(tab))) && (
        <nav className="subtabs" aria-label={`${sec.label} tabs`}>
          {!phone && SIDE_TABS.has(tab) && (
            <button className={`subtab side-toggle ${sideHidden ? 'on' : ''}`} title={`${sideHidden ? 'Show' : 'Hide'} the side panel (${navigator.platform.includes('Mac') ? '⌘' : 'Ctrl+'}\\)`} aria-pressed={sideHidden} onClick={toggleSide}>{sideHidden ? '⇥' : '⇤'}</button>
          )}
          {sec.tabs.length === 1 && <span className="subtab-title">{sec.tabs[0].label}</span>}
          {sec.tabs.length > 1 && sec.tabs.map((t) => (
            <button key={t.id} className={tab === t.id ? 'subtab active' : 'subtab'} title={t.hint} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </nav>
      )}
      
      <AccessBanner />
      <HelpDialogs />
      <Tour />
      <TourOffer />
      {phone && <PhonePanels tab={tab} />}
      {persistentWrite && <main data-undo-scope="screenplay" hidden={!isWrite} className={`tab-body ${hiddenFor('screenplay') && !phone ? 'side-hidden' : ''}${drawerMode ? ' side-drawer' : ''}`}>
        <TabBoundary tab="screenplay"><WriteTab key={project.id} navigatorWidth={panelWidths.screenplay ?? (Number(localStorageGet(layoutKey('screenplay'))) || 240)} onResizeNavigator={width => { setPanelWidths(current => ({ ...current, screenplay: width })); localStorageSet(layoutKey('screenplay'), String(width)); }} onOpenPlan={canPlan ? openPlan : undefined} /></TabBoundary>
      </main>}
      {(!persistentWrite || !isWrite) && <main data-undo-scope={tab} className={`tab-body ${sideHidden && !phone ? 'side-hidden' : ''}${drawerMode && DRAWER_TABS.has(tab) ? ' side-drawer' : ''}`}>
        <TabBoundary tab={tab}>
        <Suspense fallback={<p className="pad muted" role="status">Loading workspace…</p>}>
        {tab === 'screenplay' && <WriteTab navigatorWidth={leviShell ? panelWidth : undefined} onResizeNavigator={leviShell ? resizePanel : undefined} onOpenPlan={leviShell && canPlan ? openPlan : undefined} />}
        {tab === 'av' && <AVScriptTab />}
        {tab === 'docs' && <DocsTab key={project.id} templateMode={templateMode} onLibraryMode={setTemplateMode} />}
        {tab === 'breakdown' && <BreakdownTab />}
        {tab === 'stripboard' && <ScheduleTab />}
        {tab === 'dood' && <DoodView />}
        {tab === 'sides' && <SidesView />}
        {['budget', 'funding', 'festivals', 'gear', 'expenses', 'licenses'].includes(tab) && <BudgetCapBar />}
        {['contacts', 'locations', 'paperwork', 'calendar', 'tasks'].includes(tab) && <PlanBudgetSummary />}
        {tab === 'budget' && <BudgetTab />}
        {tab === 'expenses' && <ExpensesTab />}
        {tab === 'gear' && <GearTab />}
        {tab === 'funding' && <FundingTab />}
        {tab === 'festivals' && <FestivalsTab />}
        {tab === 'presskit' && <PressKitTab />}
        {tab === 'social' && <SocialTab />}
        {tab === 'distribution' && <DistributionTab />}
        {tab === 'licenses' && <LicensesTab />}
        {tab === 'paperwork' && <PaperworkTab />}
        {tab === 'contacts' && <ContactsTab />}
        {tab === 'calendar' && <CalendarTab />}
        {tab === 'tasks' && <TasksTab />}
        {leviShell && isPlan && <PlanWorkspace key={project.id} layout={planLayout} focus={focus} onLayout={(layout) => {
          rememberPlan(layout);
        }} scene={planScene} jump={planJump} onSceneChange={(id) => { setPlanJump(undefined); setPlanScene(id); }} />}
        {tab === 'storyboard' && <StoryboardTab jump={planJump} />}
        {tab === 'boards' && <BoardsTab />}
        {!leviShell && tab === 'shots' && <ShotsTab />}
        {tab === 'designer' && <ShotDesignerTab />}
        {tab === 'callsheets' && <CallSheetsView />}
        {tab === 'scripty' && <ScriptyTab />}
        {tab === 'locations' && <LocationsTab />}
        {tab === 'characters' && <CharactersTab />}
        {tab === 'bible' && <StoryBibleTab />}
        {tab === 'reports' && <ShootTab />}
        {tab === 'setup' && <SetupTab />}
        {tab === 'reference' && <ReferenceTab />}
        </Suspense>
        </TabBoundary>
      </main>}
      </div>
      </div>
      {leviShell && <nav className="levi-workspaces" aria-label="Workspaces">
        {availableWorkspaces.map((workspace) => <button key={workspace.tab} type="button"
          aria-current={tab === workspace.tab || (workspace.tab === 'docs' && isOfficeTab(tab)) ? 'page' : undefined}
          onClick={() => selectWorkspace(workspace.tab)}><WorkspaceIcon tab={workspace.tab} /><span>{workspace.label}</span></button>)}
        <ToolsMenu sections={allowed} tab={tab} active={!availableWorkspaces.some((w) => tab === w.tab || (w.tab === 'docs' && isOfficeTab(tab)))} onPick={(t) => { setTab(t as TabId); }} />
      </nav>}
    </div>
  );
}

function localStorageGet(k: string): string | null {
  try { return localStorage.getItem('slateline.' + k); } catch { return null; }
}
function localStorageSet(k: string, v: string) {
  try { localStorage.setItem('slateline.' + k, v); } catch { /* ignore */ }
}
