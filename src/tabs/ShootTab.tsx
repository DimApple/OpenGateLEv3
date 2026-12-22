import { useState } from 'react';
import { useProject, getDerived, useStore } from '../store/project';
import { download, safeName, dated } from '../io/files';
import { breakdownCsv, shotListCsv } from '../io/reports';
import { buildICS } from '../schedule/ics';
import { shootDays } from '../schedule/dood';
import { formatDate } from '../model/dates';
import { toast } from '../components/common';
import { CallSheetsView } from './reports/CallSheetsView';
import { DoodView } from './reports/DoodView';
import { CreditsView } from './reports/CreditsView';
import { ExportEverything } from './reports/ExportEverything';
import { exportStoryboardPdf } from './storyboard/render';
import { exportBudget } from './budget/BudgetTab';
import { budgetVisible } from '../sync/state';
import { downloadShotListPdf } from './ShotPdfDialog';

/** Reports hub: schedules, call sheets, Day Out of Days, sides, breakdown sheets, storyboards. */
export function ShootTab() {
  const p = useProject();
  const [view, setView] = useState<'hub' | 'callsheets' | 'dood' | 'credits'>('hub');
  const [sidesDay, setSidesDay] = useState('all');
  const [crossOut, setCrossOut] = useState(true);
  const name = safeName(p.title);
  const days = shootDays(p);
  const latest = () => useStore.getState().project!;

  if (view === 'callsheets') return <CallSheetsView onBack={() => setView('hub')} />;
  if (view === 'dood') return <DoodView onBack={() => setView('hub')} />;
  if (view === 'credits') return <CreditsView onBack={() => setView('hub')} />;

  const run = (fn: () => Promise<void> | void) => async () => {
    try { await fn(); } catch (e) { console.error(e); toast((e as Error).message); }
  };
  const pdf = async (kind: 'script' | 'strip' | 'shooting') => {
    const d = getDerived();
    if (kind === 'script') (await (await import('../pdf/screenplayPdf')).screenplayPdfAsync(p, d)).save(`${name}.pdf`);
    else {
      const m = await import('../pdf/schedulePdf');
      (kind === 'strip' ? m.stripboardPdf(p, d) : m.shootingSchedulePdf(p, d)).save(dated(`${name} - ${kind === 'strip' ? 'stripboard' : 'shooting schedule'}.pdf`));
    }
  };
  const sides = async () => {
    const { sidesPdf } = await import('../pdf/sidesPdf');
    const list = sidesDay === 'all' ? days : days.filter((x) => x.day.id === sidesDay);
    const label = sidesDay === 'all' ? 'all days' : `day ${list[0]?.number}`;
    download(`${name} - sides ${label}.pdf`, sidesPdf(latest(), getDerived(), list.map((x) => x.day), { crossOut }).output('blob'));
  };
  const breakdownSheets = async () => {
    const { breakdownSheetsPdf } = await import('../pdf/breakdownPdf');
    download(`${name} - breakdown sheets.pdf`, breakdownSheetsPdf(latest(), getDerived()).output('blob'));
  };

  /** One export format on a row: "PDF", "CSV", "Open →"… */
  type Fmt = { label: string; run: () => void; title?: string };
  type Row = { title: string; desc: string; formats: Fmt[]; extra?: JSX.Element; empty?: string | false };
  const noDays = !days.length && 'Put scenes on shoot days in the Stripboard first';
  const openScripty = () => window.dispatchEvent(new CustomEvent('opengate:goto', { detail: 'scripty' }));
  const scriptyLog = async (kind: 'pdf' | 'csv' | 'circled') => {
    const d = getDerived();
    const proj = latest();
    if (kind === 'pdf') {
      const { scriptyLogPdf } = await import('../pdf/scriptyPdf');
      download(`${name} - editors take log.pdf`, scriptyLogPdf(proj, d, { includeContinuity: true }).output('blob'));
    } else {
      const { takeLogCsv } = await import('../schedule/scripty');
      download(`${name} - ${kind === 'circled' ? 'circled takes' : 'take log'}.csv`, takeLogCsv(proj, d, { circledOnly: kind === 'circled' }), 'text/csv');
    }
  };
  const dprPdf = async () => {
    const targetDay = sidesDay === 'all' ? days[0] : days.find((x) => x.day.id === sidesDay);
    if (!targetDay) return;
    const { dailyProgressPdf } = await import('../pdf/scriptyPdf');
    download(`${name} - DPR day ${targetDay.number}.pdf`, dailyProgressPdf(latest(), getDerived(), targetDay.day.id).output('blob'));
  };
  const hasTakes = !!(p.takes?.length);
  const groups: { name: string; rows: Row[] }[] = [
    { name: 'On set', rows: [
      { title: 'Take Logger & Scripty', desc: 'On-set slate/take log, continuity notes, and Editor’s Daily Continuity & Take Log.',
        formats: [
          { label: 'Open →', run: openScripty },
          ...(hasTakes ? [
            { label: 'PDF', run: run(() => scriptyLog('pdf')) },
            { label: 'CSV', run: run(() => scriptyLog('csv')) },
            { label: 'Circled CSV', run: run(() => scriptyLog('circled')) },
          ] : []),
        ] },
      { title: 'Daily Progress Report (DPR)', desc: 'Actual call/wrap times, pages & setups progress grid, digital media roll backup status, and delays.',
        empty: noDays,
        formats: [
          { label: 'Open →', run: openScripty },
          { label: 'PDF', run: run(dprPdf) },
        ] },
      { title: 'Call sheets', desc: 'One per shoot day, filled from the day’s strips, cast, crew and locations. Edit, then download or send.', formats: [{ label: 'Open →', run: () => setView('callsheets') }], empty: noDays },
      {
        title: 'Script sides', desc: 'The pages with each day’s scenes, other scenes crossed out.', empty: noDays,
        formats: [{ label: 'PDF', run: run(sides) }],
        extra: (
          <div className="dl2-options">
            <select value={sidesDay} onChange={(e) => setSidesDay(e.target.value)} aria-label="Which shoot day">
              <option value="all">All shoot days</option>
              {days.map(({ day, number }) => <option key={day.id} value={day.id}>Day {number} — {formatDate(day.date)}</option>)}
            </select>
            <label className="check"><input type="checkbox" checked={crossOut} onChange={(e) => setCrossOut(e.target.checked)} /> Cross out other scenes</label>
          </div>
        ),
      },
      { title: 'Shooting schedule', desc: 'Day by day, with times, synopses and cast numbers.', formats: [{ label: 'PDF', run: run(() => pdf('shooting')) }] },
      { title: 'Stripboard', desc: 'Colour-coded strips by day, with end-of-day totals.', formats: [{ label: 'PDF', run: run(() => pdf('strip')) }] },
      { title: 'Day Out of Days', desc: 'Who works which day (SW, W, WF, H…), with totals per actor.', formats: [{ label: 'Open →', run: () => setView('dood') }] },
      { title: 'Calendar', desc: 'Shoot days and events for Google, Apple or Outlook Calendar.', formats: [{ label: '.ics', run: () => download(`${name} schedule.ics`, buildICS(p, getDerived()), 'text/calendar') }] },
    ] },
    { name: 'Script', rows: [
      { title: 'Screenplay', desc: 'Industry format, with scene numbers and the title page.', formats: [{ label: 'PDF', run: run(() => pdf('script')) }] },
      { title: 'Character profiles', desc: 'Every character sheet: traits, alignment, profile and continuity photos.', empty: !p.characters.length && 'No character profiles yet',
        formats: [{ label: 'PDF', run: run(async () => { const { characterPdfAsync } = await import('../pdf/characterPdf'); download(`${name} - characters.pdf`, (await characterPdfAsync(latest(), getDerived())).output('blob')); }) }] },
    ] },
    { name: 'Planning', rows: [
      { title: 'Breakdown sheets', desc: 'One sheet per scene in the classic layout, a box for each category.', formats: [{ label: 'PDF', run: run(breakdownSheets) }] },
      { title: 'Breakdown report', desc: 'Every scene with its elements by category, for a spreadsheet.', formats: [{ label: 'CSV', run: () => download(`${name} - breakdown.csv`, breakdownCsv(p, getDerived()), 'text/csv') }] },
      { title: 'Shot list', desc: 'All shots in script order. The PDF is landscape, grouped by scene, in the columns you last chose.', empty: !p.shots.length && 'No shots yet',
        formats: [
          { label: 'PDF', run: run(() => downloadShotListPdf()) },
          { label: 'CSV', run: () => download(`${name} - shot list.csv`, shotListCsv(p, getDerived()), 'text/csv') },
        ] },
      { title: 'Storyboard', desc: 'Every frame in shot order, six to a page, with shot details and captions.', empty: !p.storyboard.length && 'No storyboard frames yet', formats: [{ label: 'PDF', run: run(() => exportStoryboardPdf(latest())) }] },
    ] },
    ...(budgetVisible() ? [{ name: 'Money', rows: [
      { title: 'Budget', desc: 'Top sheet and every line by category. The spreadsheet keeps live formulas and includes expenses.', empty: !p.budget.lines.length && 'No budget lines yet',
        formats: [
          { label: 'PDF', run: run(() => exportBudget(latest(), 'pdf')) },
          { label: 'Excel', run: run(() => exportBudget(latest(), 'xlsx')) },
        ] },
    ] }] : []),
    { name: 'Post', rows: [
      { title: 'End credits', desc: 'Cast, crew by department, music, footage, locations and thanks, ready for any editor, After Effects or Final Cut.', formats: [{ label: 'Open →', run: () => setView('credits') }] },
    ] },
  ];
  return (
    <div className="shoot-tab dl2 pad scroll">
      <header className="dl2-head">
        <h1>Deliver</h1>
        <p className="muted">Everything you hand to someone else: paperwork for the crew, files for the edit, or the whole project as one ZIP.</p>
      </header>
      <ExportEverything />
      {groups.map((g) => (
        <section key={g.name} className="dl2-group" aria-label={g.name}>
          <h2 className="dl2-group-title">{g.name}</h2>
          {g.rows.map((r) => (
            <div key={r.title} className={`dl2-row${r.empty ? ' is-empty' : ''}`}>
              <div className="dl2-text">
                <b>{r.title}</b>
                <span className="muted small">{r.desc}</span>
              </div>
              <div className="dl2-actions">
                {r.empty ? <span className="muted small dl2-why">{r.empty}</span> : <>
                  {r.extra}
                  {r.formats.map((f) => <button key={f.label} type="button" className="dl2-fmt" onClick={f.run} title={f.title ?? `${r.title}: ${f.label.replace(' →', '')}`}>{f.label}</button>)}
                </>}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
