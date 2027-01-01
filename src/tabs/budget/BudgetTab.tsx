import { Fragment, useEffect, useMemo, useState } from 'react';
import { openPaperwork } from './PaperworkTab';
import { dealSetting, lineSource, pipelineChecklist } from '../../budget/planLinks';
import { MoneyInput, NumberInput, type Per } from '../../components/NumberInput';
import type { Draft } from 'immer';
import { useDerived, useProject, useStore } from '../../store/project';
import type { Budget, BudgetAccount, BudgetGroup, BudgetLine, BudgetUnits, Project } from '../../model/types';
import { newId } from '../../model/ids';
import { GROUPS, TYPICAL_SPLIT, accountLabel } from '../../budget/accounts';
import { money, totals, lineTotal, lineBase, round2, billedQty } from '../../budget/calc';
import { budgetFacts, explainBreakdown, importFromBreakdown, LINK_LABEL, usesEstimate, zeroDayLines, type BreakdownExplain } from '../../budget/fromBreakdown';
import { missingMarketingLines } from '../../budget/templates';
import { RefLink } from '../ReferenceTab';
import { canWrite, useSync } from '../../sync/state';
import { askConfirm, askText } from '../../components/dialogs';
import { toast } from '../../components/common';
import { getDerived } from '../../store/project';
import { MoreMenu } from '../../components/More';
import { budgetView } from '../../budget/pipeline';
import { evaluate, isFormula, type Vars } from '../../budget/expr';
import { BUILT_IN_VARS } from '../../budget/pipeline';
import { costReport, lockBudget } from '../../budget/costReport';
import { SheetImport, TemplatePicker } from './BudgetImport';
import { BudgetGuide } from './BudgetGuide';
import { Explain, Term, WorkedExample } from '../../components/BudgetHelp';
import { download, safeName } from '../../io/files';
import { useLook } from '../../ui/look';

/** Downloads the budget (one version) as a PDF or an Excel workbook. */
export async function exportBudget(p: Project, kind: 'pdf' | 'xlsx', scenarioId?: string) {
  const sc = p.budget.scenarios.find((s) => s.id === scenarioId);
  const name = `${safeName(p.title)} - budget${sc ? ` (${safeName(sc.name)})` : ''}`;
  if (kind === 'pdf') {
    const { budgetPdf } = await import('../../pdf/budgetPdf');
    download(`${name}.pdf`, budgetPdf(p, getDerived(), scenarioId).output('blob'));
  } else {
    const { budgetXlsx } = await import('../../budget/exportXlsx');
    download(`${name}.xlsx`, await budgetXlsx(p, getDerived(), scenarioId));
  }
}

// Budget: an industry-style top sheet (groups → accounts) with editable detail lines.
// The mode dropdown changes what the top sheet compares: build-up, a top-down target,
// actual spending, or scenarios side by side. Linked lines take their quantities live from
// the breakdown and schedule; while a scenario is selected, line edits are saved to it.

export type BudgetMode = 'plan' | 'target' | 'scenarios' | 'cost';
const goto = (tab: string) => window.dispatchEvent(new CustomEvent('opengate:goto', { detail: tab }));
const MODES: { id: BudgetMode; label: string; hint: string }[] = [
  { id: 'plan', label: 'Budget', hint: 'Your categories and lines, planned against spent' },
  { id: 'target', label: 'Top-down targets', hint: 'Set a total and split it across categories' },
  { id: 'scenarios', label: 'Compare versions', hint: 'Every version of the budget side by side' },
  { id: 'cost', label: 'Cost report', hint: 'The locked budget vs. spent, committed and estimate to complete' },
];
/** Saved view from before the rebuild: the old build / actual views are the new main view. */
const savedMode = (): BudgetMode => { const m = localStorage.getItem('opengate.budgetMode'); return m === 'target' || m === 'scenarios' || m === 'cost' ? m : 'plan'; };
const UNITS: { id: BudgetUnits; label: string }[] = [
  { id: 'days', label: 'Days' }, { id: 'weeks', label: 'Weeks' }, { id: 'hours', label: 'Hours' },
  { id: 'each', label: 'Each' }, { id: 'flat', label: 'Flat' }, { id: 'allow', label: 'Allow' },
  { id: 'rentdays', label: 'Rental days' },
];

const num = (v: string) => (v.trim() === '' ? 0 : Number(v));

/** A number box with its unit locked inside; `money` shows the project currency ("$ [387] /day"). */
function NumIn({ value, onChange, disabled, className, title, money: isMoney, per, suffix }: { value: number; onChange: (n: number) => void; disabled?: boolean; className?: string; title?: string; money?: boolean; per?: Per; suffix?: string }) {
  const props = { value: Number.isFinite(value) ? value : 0, onChange: (n?: number) => onChange(n ?? 0), disabled, className, title };
  return isMoney ? <MoneyInput {...props} per={per} suffix={suffix} /> : <NumberInput {...props} suffix={suffix} />;
}

/** What a line's rate is per: "$ [387] /day". */
const PER: Partial<Record<BudgetUnits, Per>> = { days: 'day', weeks: 'week', hours: 'hour', each: 'each', flat: 'flat', rentdays: 'day' };

/** Asks for a name and adds a budget version (a copy of `fromId`, or empty = the base budget). */
async function createVersion(fromId: string | undefined, select: (id: string) => void) {
  const b = useStore.getState().project!.budget;
  const from = b.scenarios.find((s) => s.id === fromId);
  const name = await askText('Name this version', {
    initial: from ? `${from.name} copy` : '', placeholder: 'e.g. Lean, Target, Ideal, 12 days', confirmLabel: 'Create',
    message: from ? `Starts as a copy of ${from.name}.` : 'Starts from the base budget; change quantities, rates or shoot days without touching the base.',
  });
  if (!name) return;
  const id = newId();
  useStore.getState().update((dr) => {
    dr.budget.scenarios.push(from
      ? { ...JSON.parse(JSON.stringify(from)), id, name, added: from.added.map((l) => ({ ...l, id: newId() })) }
      : { id, name, overrides: {}, added: [] });
  }, 'Add budget version');
  select(id);
}

/** A quantity box that also takes formulas with named numbers ("SHOOT_WEEKS * 5"). */
function ExprIn({ value, expr, vars, onNumber, onExpr, allowFormula = true, disabled, className, title }: {
  value: number; expr?: string; vars: Vars; onNumber: (n: number) => void; onExpr: (s: string) => void; allowFormula?: boolean; disabled?: boolean; className?: string; title?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? expr ?? (Number.isFinite(value) ? String(round2(value)) : '');
  const res = expr ? evaluate(expr, vars) : null;
  return (
    <input className={`${className ?? ''} ${expr ? 'is-formula' : ''} ${res?.error ? 'bad' : ''}`} disabled={disabled} inputMode="decimal"
      value={shown}
      title={res ? (res.error ? res.error : `= ${round2(res.value)}`) : title}
      onChange={(e) => {
        const v = e.target.value;
        if (allowFormula && isFormula(v)) { setDraft(null); onExpr(v); }
        else {
          setDraft(v);
          const trimmed = v.trim();
          if (trimmed !== '' && trimmed !== '.' && !/\.0*$/.test(trimmed)) {
            const n = num(trimmed);
            if (Number.isFinite(n)) onNumber(n);
          }
        }
      }}
      onBlur={() => {
        if (draft !== null) {
          const n = num(draft);
          if (Number.isFinite(n)) onNumber(n);
          setDraft(null);
        }
      }} />
  );
}

/** Everything the screen needs, worked out once per render. */
function useBudgetView(p: Project, scenarioId?: string) {
  const d = useDerived();
  return useMemo(() => {
    const v = budgetView(p, d, scenarioId);
    return { ...v, t: totals(p.budget, v.lines) };
  }, [p, d, scenarioId]);
}

/** Shown instead of the budget to collaborators the owner didn't share it with. */
export function BudgetHidden() {
  return (
    <div className="budget-hidden">
      <h3>The budget isn’t shared with you</h3>
      <p className="muted">The project owner keeps the budget private. If you need it, ask them for a link that includes the budget.</p>
    </div>
  );
}

export function BudgetTab() {
  const visible = useSync((s) => s.write === null || s.admin || s.budget);
  return visible ? <BudgetScreen /> : <BudgetHidden />;
}

function BudgetScreen() {
  const p = useProject();
  const { film } = useLook();
  const update = useStore((s) => s.update);
  useSync((s) => s.write);
  const ro = !canWrite('budget');
  const b = p.budget;
  const [mode, setMode] = useState<BudgetMode>(savedMode);
  const [scenarioId, setScenarioId] = useState<string | undefined>(undefined);
  const scenario = b.scenarios.find((s) => s.id === scenarioId);
  const view = useBudgetView(p, scenario?.id);
  const [accountId, setAccountId] = useState<string>(() => b.accounts.find((a) => a.code === '1400')?.id ?? b.accounts[0]?.id);
  const [showEmpty, setShowEmpty] = useState(false);
  const [openCats, setOpenCats] = useState<Set<string>>(new Set());
  const [settings, setSettings] = useState(false);
  const [dialog, setDialog] = useState<'templates' | 'import' | 'guide' | 'example' | null>(null);
  // Plan → "Budget → 2200 Camera →" opens that account here.
  useEffect(() => {
    const show = (e: Event) => {
      const id = (e as CustomEvent).detail as string;
      setAccountId(id); setOpenCats((o) => new Set(o).add(id));
      if (mode !== 'target') pickMode('plan');
      setTimeout(() => document.querySelector(`[data-account="${id}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
    };
    window.addEventListener('opengate:budget-account', show);
    return () => window.removeEventListener('opengate:budget-account', show);
  });
  // "Try it as a version" elsewhere shows the new version here.
  useEffect(() => {
    const show = (e: Event) => { setScenarioId((e as CustomEvent).detail as string); if (mode === 'scenarios' || mode === 'cost') pickMode('plan'); };
    window.addEventListener('opengate:budget-version', show);
    return () => window.removeEventListener('opengate:budget-version', show);
  });
  const [result, setResult] = useState<BreakdownExplain | null>(null);
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const flash = (ids: string[], accId?: string) => {
    if (accId) { setAccountId(accId); setOpenCats((o) => new Set(o).add(accId)); }
    setHighlight(new Set(ids));
    setTimeout(() => setHighlight(new Set()), 4000);
  };
  const cur = b.currency;
  const $ = (n: number) => money(n, cur);
  const pages = useDerived().pageCount;
  const pickMode = (m: BudgetMode) => { setMode(m); try { localStorage.setItem('opengate.budgetMode', m); } catch { /* ignore */ } };

  const ub = (fn: (bd: Draft<Budget>) => void, label: string | null = 'Edit budget') => update((dr) => fn(dr.budget), label);

  /** "Update from breakdown": adds what's missing and says what it did, and what was already there. */
  const importLines = () => {
    const added = importFromBreakdown(p, view.facts);
    if (added.length) ub((bd) => { bd.lines.push(...added); }, 'Import from breakdown');
    setResult(explainBreakdown(p, view.facts, added));
    if (added.length) flash(added.map((l) => l.id), added[0].accountId);
  };
  const setDays = async () => {
    const v = await askText('How many shoot days for now?', { initial: String(b.funding?.plannedDays ?? view.facts.shootDays ?? ''), placeholder: 'e.g. 3', confirmLabel: 'Plan for these days' });
    if (v == null) return;
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < 1) { toast('Type a number of days, like 3'); return; }
    ub((bd) => { bd.funding = { ...bd.funding, plannedDays: n }; }, 'Plan shoot days');
  };
  const zero = zeroDayLines(p, view.facts);
  const goto = (tab: string) => window.dispatchEvent(new CustomEvent('opengate:goto', { detail: tab }));
  const addMarketing = () => {
    const add = missingMarketingLines(b.accounts, b.lines);
    if (!add.length) { toast('The budget already has every marketing & festival line'); return; }
    ub((bd) => { bd.lines.push(...add); }, 'Add marketing & festival lines');
    toast(`Added ${add.length} marketing & festival line${add.length === 1 ? '' : 's'} to Festivals & Marketing (5100): ${add.map((l) => l.description).join(', ')}. Fill in the rates.`);
  };

  const accountsIn = (g: BudgetGroup) => b.accounts.filter((a) => a.group === g);
  const visible = (a: BudgetAccount) => showEmpty || a.id === accountId || view.t.byAccount.has(a.id) || a.target != null || view.t.actualByAccount.has(a.id);
  const account = b.accounts.find((a) => a.id === accountId) ?? b.accounts[0];

  return (
    <div className={`budget bg2 bg2-${mode}`}>
      <div className="bg2-head">
        <h2 className="bg2-title">{mode === 'plan' ? 'Budget' : MODES.find((m) => m.id === mode)?.label}</h2>
        {mode !== 'plan' && <button className="link small" onClick={() => pickMode('plan')}>‹ Back to the budget</button>}
        {(b.scenarios.length > 0 || scenario) && mode !== 'scenarios' && (
          <select className="bg2-version" aria-label="Version" value={scenarioId ?? ''} onChange={(e) => setScenarioId(e.target.value || undefined)}>
            <option value="">Base budget</option>
            {b.scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <span className="spacer" />
        {mode !== 'plan' && <span className="muted small">Total{scenario ? ` · ${scenario.name}` : ''} <b>{$(view.t.total)}</b></span>}
        <MoreMenu label="Budget actions" className="bg2-more">
          {!ro && <button onClick={() => setDialog('guide')} title="One question at a time: your money, shoot days, cast, crew, gear and the rest">Guided setup…</button>}
          <button onClick={() => setDialog('example')} title="A $10,000, 3-day short, every line explained">See an example…</button>
          {!ro && <button onClick={() => setDialog('templates')} title="Typical lines for a short, a feature, a music video or a commercial">Templates…</button>}
          {!ro && <button onClick={() => setDialog('import')} title="Bring in an existing budget from CSV or Excel">Import spreadsheet…</button>}
          {!ro && <button onClick={importLines} title="Adds cast, crew, locations, tagged elements and per-day catering that aren't in the budget yet, and tells you what it did">⛓ Update from breakdown</button>}
          {!ro && <button onClick={addMarketing} title="Unit stills, BTS/EPK, key art, trailer, website, ads, press kit, festival fees, DCP, travel, publicist">＋ Marketing & festival lines</button>}
          <hr />
          {!ro && <button onClick={() => void createVersion(scenarioId, (id) => { setScenarioId(id); if (mode === 'scenarios') pickMode('plan'); })} title="A copy to try other numbers in, without touching the base budget">＋ New version{scenario ? ` (copy of ${scenario.name})` : ''}…</button>}
          {MODES.filter((m) => m.id !== mode).map((m) => <button key={m.id} onClick={() => pickMode(m.id)} title={m.hint}>{m.id === 'plan' ? '‹ Back to the budget' : `${m.label}…`}</button>)}
          <hr />
          <button onClick={() => exportBudget(p, 'pdf', scenario?.id).catch((e) => toast((e as Error).message))} title="Top sheet and detail of the version shown">Download PDF</button>
          <button onClick={() => exportBudget(p, 'xlsx', scenario?.id).catch((e) => toast((e as Error).message))} title="Top sheet, detail with formulas, and expenses">Download Excel</button>
          <button className={settings ? 'active' : ''} onClick={() => setSettings((x) => !x)}>{settings ? 'Hide budget settings' : 'Budget settings…'}</button>
        </MoreMenu>
      </div>

      {settings && <BudgetSettings ro={ro} vars={view.vars} />}
      {dialog === 'templates' && <TemplatePicker onClose={() => setDialog(null)} />}
      {dialog === 'import' && <SheetImport onClose={() => setDialog(null)} />}
      {dialog === 'guide' && <BudgetGuide onClose={() => setDialog(null)} />}
      {dialog === 'example' && <WorkedExample onClose={() => setDialog(null)} />}
      {!ro && !b.lines.length && mode === 'plan' && (
        <div className="budget-start">
          <b>Starting a budget?</b>
          <span className="muted small">New to budgets? The guided setup asks one question at a time. Or begin from a template, pull in your breakdown, or import a spreadsheet you already have.</span>
          <button className="primary" onClick={() => setDialog('guide')}>Set up my budget</button>
          <button onClick={() => setDialog('example')}>See an example</button>
          <button onClick={() => setDialog('templates')}>Templates…</button>
          <button onClick={importLines}>⛓ From the breakdown</button>
          <button onClick={() => setDialog('import')}>Import spreadsheet…</button>
        </div>
      )}
      {usesEstimate(p) && (
        <p className="budget-note">
          {b.funding?.plannedDays
            ? <>Planning for <b>{b.funding.plannedDays} shoot day{b.funding.plannedDays === 1 ? '' : 's'}</b> until the stripboard is done. </>
            : <>Shoot days are <b>estimated</b> from page count ({b.funding?.pagesPerDay} pages a day) because nothing is on the stripboard yet. </>}
          Schedule the film and the budget switches to the real days.
          {!ro && <> <button className="link small" onClick={() => void setDays()}>Change</button></>} <RefLink page="budget-how" />
        </p>
      )}
      {mode !== 'scenarios' && !(film && mode === 'plan') && <PipelineChecklist />}
      {zero.length > 0 && (
        <div className="budget-warn">
          <b>0 shoot days scheduled, so lines tied to the schedule are $0.</b>
          <span className="muted small">{zero.length === 1 ? '1 line multiplies its rate' : `${zero.length} lines (crew, cast, locations, meals…) multiply their rate`} by the shoot days on the Stripboard, and there aren’t any yet.</span>
          <span className="row wrap">
            <button className="small" onClick={() => goto('stripboard')}>Go to Stripboard</button>
            {!ro && <button className="small primary" onClick={() => void setDays()}>Set days by hand</button>}
          </span>
        </div>
      )}
      {result && (
        <div className="budget-result" role="status">
          <div className="row"><b>Update from breakdown</b><span className="spacer" /><button className="icon-btn" aria-label="Close" onClick={() => setResult(null)}>×</button></div>
          {result.added.length > 0 ? (
            <>
              <span className="small">Added {result.added.length} line{result.added.length === 1 ? '' : 's'}. Fill in the rates:</span>
              <ul>{result.added.map(({ line, account: where }) => (
                <li key={line.id}><button className="link" onClick={() => flash([line.id], line.accountId)}>{line.description || 'Line'} → {where}</button>{view.facts.shootDays === 0 && line.link?.auto ? <span className="muted small"> (0 days until scheduled)</span> : null}</li>
              ))}</ul>
            </>
          ) : <span className="small">Nothing new to add: everything in the breakdown is already in the budget.</span>}
          {result.existing.length > 0 && (
            <details open={!result.added.length}>
              <summary className="small">Already in the budget ({result.existing.length})</summary>
              <ul className="small">{result.existing.map((x) => (
                <li key={x.line.id}><button className="link small" onClick={() => flash([x.line.id], x.line.accountId)}>{x.label} → {x.account}</button> <span className="muted">{x.why}</span></li>
              ))}</ul>
            </details>
          )}
        </div>
      )}
      {scenario && mode !== 'scenarios' && <p className="budget-note">Showing <b>{scenario.name}</b>. Changes to quantities and rates are saved to this version only; the base budget stays as it is.</p>}

      {mode === 'plan' ? (
        <PlanView view={view} scenarioId={scenario?.id} ro={ro} open={openCats} setOpen={setOpenCats} showEmpty={showEmpty} setShowEmpty={setShowEmpty} highlight={highlight} />
      ) : mode === 'cost' ? (
        <CostReportView view={view} ro={ro} />
      ) : mode === 'scenarios' ? (
        <ScenariosView scenarioId={scenarioId} setScenarioId={(id) => { setScenarioId(id); pickMode('plan'); }} ro={ro} />
      ) : (
        <div className="budget-split">
          <section className="budget-topsheet">
            {mode === 'target' && <TargetHeader ro={ro} subtotal={view.t.subtotal} estimates={view.t.byAccount} />}
            {mode === 'target' && !ro && <p className="muted small">Estimates come from your lines. <button className="link small" onClick={importLines}>⛓ Update from breakdown</button> adds cast, crew, locations and props from the script.</p>}
            <table className="table topsheet">
              <thead>
                <tr>
                  <th>Account</th>
                  {mode === 'target' && <><th className="num">Target</th><th className="num">Estimate</th><th className="num">Room</th></>}
                </tr>
              </thead>
              <tbody>
                {GROUPS.map((g) => {
                  const accs = accountsIn(g.id).filter(visible);
                  const gTarget = accountsIn(g.id).reduce((s, a) => s + (a.target ?? 0), 0);
                  const gEst = view.t.byGroup[g.id];
                  return (
                    <GroupRows key={g.id} label={g.label} term={g.id} mode={mode}
                      est={gEst} target={gTarget} $={$}
                      onAdd={ro ? undefined : async () => {
                        const name = await askText(`New account in ${g.label}`, { placeholder: 'e.g. Drone unit', confirmLabel: 'Add account' });
                        if (!name) return;
                        const codes = accountsIn(g.id).map((a) => Number(a.code)).filter(Number.isFinite);
                        const id = newId();
                        ub((bd) => { bd.accounts.push({ id, code: String((codes.length ? Math.max(...codes) : 900) + 10), name, group: g.id }); }, 'Add account');
                        setAccountId(id);
                      }}>
                      {accs.map((a) => {
                        const est = view.t.byAccount.get(a.id)?.total ?? 0;
                        return (
                          <tr key={a.id} className={`acct ${a.id === account?.id ? 'sel' : ''}`}
                            onClick={() => { setAccountId(a.id); setOpenCats((o) => new Set(o).add(a.id)); pickMode('plan'); setTimeout(() => document.querySelector(`[data-account="${a.id}"]`)?.scrollIntoView({ block: 'start' }), 60); }}
                            onDoubleClick={ro ? undefined : async () => {
                              const name = await askText('Rename account', { initial: a.name, confirmLabel: 'Rename' });
                              if (name) ub((bd) => { bd.accounts.find((x) => x.id === a.id)!.name = name; }, 'Rename account');
                            }}
                            onContextMenu={ro ? undefined : async (e) => {
                              e.preventDefault();
                              if (b.lines.some((l) => l.accountId === a.id) || b.expenses.some((x) => x.accountId === a.id)) { toast('Move or delete this account’s lines and expenses first'); return; }
                              if (await askConfirm(`Delete account ${accountLabel(a)}?`, { confirmLabel: 'Delete', danger: true })) ub((bd) => { bd.accounts = bd.accounts.filter((x) => x.id !== a.id); }, 'Delete account');
                            }}
                            onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-budget-line')) e.preventDefault(); }}
                            onDrop={(e) => {
                              const id = e.dataTransfer.getData('application/x-budget-line');
                              if (!id || ro) return;
                              e.preventDefault();
                              ub((bd) => {
                                const l = bd.lines.find((x) => x.id === id) ?? bd.scenarios.flatMap((s) => s.added).find((x) => x.id === id);
                                if (l) l.accountId = a.id;
                              }, 'Move line');
                            }}
                            title="Click to open its lines · double-click to rename · right-click to delete">
                            <td><span className="code">{a.code}</span> {a.name}</td>
                            {mode === 'target' && <>
                              <td className="num" onClick={(e) => e.stopPropagation()}>
                                <NumIn money className="cell-num" disabled={ro} value={a.target ?? 0} onChange={(n) => ub((bd) => { const x = bd.accounts.find((y) => y.id === a.id)!; if (n) x.target = n; else delete x.target; }, null)} />
                              </td>
                              <td className="num">{est ? $(est) : '—'}</td>
                              <td className="num"><Room target={a.target} est={est} $={$} /></td>
                            </>}
                          </tr>
                        );
                      })}
                    </GroupRows>
                  );
                })}
              </tbody>
              <tfoot>
                <tr><td>Fringes (included above)</td><td className="num" colSpan={3}>{$(view.t.fringes)}</td></tr>
                <tr><td>Subtotal</td><td className="num" colSpan={3}>{$(view.t.subtotal)}</td></tr>
                <tr><td>Contingency<Term k="contingency" /> ({b.contingencyPct}%{b.contingencyAppliesTo && b.contingencyAppliesTo.length < GROUPS.length ? ` of ${b.contingencyAppliesTo.map((g) => GROUPS.find((x) => x.id === g)?.short).join(' + ')}` : ''})</td><td className="num" colSpan={3}>{$(view.t.contingency)}</td></tr>
                {view.t.applied.map((a) => (
                  <tr key={a.id} className={a.credit ? 'credit' : ''}><td>{a.name} ({a.credit ? '−' : ''}{a.pct}%)</td><td className="num" colSpan={3}>{$(a.amount)}</td></tr>
                ))}
                <tr className="grand"><td>Total</td><td className="num" colSpan={3}>{$(view.t.total)}</td></tr>
                {view.t.total > 0 && (
                  <tr className="stats"><td colSpan={4}>
                    {view.facts.shootDays > 0 && <span>{$(view.t.total / (scenario?.shootDays ?? view.facts.shootDays))} per shoot day</span>}
                    {pages > 0 && <span>{$(view.t.total / pages)} per script page</span>}
                    <span>Above the line {Math.round((view.t.byGroup.atl / (view.t.subtotal || 1)) * 100)}%</span>
                  </td></tr>
                )}
              </tfoot>
            </table>
            <label className="check small"><input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> Show empty accounts</label>
          </section>

        </div>
      )}
    </div>
  );
}

function GroupRows({ label, term, mode, est, target, $, onAdd, children }: {
  label: string; term?: BudgetGroup; mode: BudgetMode; est: number; target: number; $: (n: number) => string; onAdd?: () => void; children: React.ReactNode;
}) {
  return (
    <>
      <tr className="group">
        <td>{label}{term && <Term k={term} />}{onAdd && <button className="icon-btn" title="Add an account" onClick={(e) => { e.stopPropagation(); onAdd(); }}>＋</button>}</td>
        {mode === 'target' && <><td className="num">{target ? $(target) : '—'}</td><td className="num">{$(est)}</td><td className="num"><Room target={target || undefined} est={est} $={$} /></td></>}
      </tr>
      {children}
    </>
  );
}

function Room({ target, est, $ }: { target?: number; est: number; $: (n: number) => string }) {
  if (target == null) return est ? <span className="muted small">no target</span> : <span className="muted">—</span>;
  const room = target - est;
  const pct = target > 0 ? Math.min(1, est / target) : 1;
  return (
    <span className={`budget-meter ${room < 0 ? 'over' : ''}`} title={`${$(est)} of ${$(target)}`}>
      <i style={{ width: `${pct * 100}%` }} />
      <span>{room < 0 ? `${$(-room)} over` : `${$(room)} left`}</span>
    </span>
  );
}

function TargetHeader({ ro, subtotal, estimates }: { ro: boolean; subtotal: number; estimates: Map<string, { total: number }> }) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const b = p.budget;
  const $ = (n: number) => money(n, b.currency);
  const reserve = b.targetTotal ? b.targetTotal - b.targetTotal / (1 + b.contingencyPct / 100) : 0;
  const allocatable = (b.targetTotal ?? 0) - reserve;
  const allocated = b.accounts.reduce((s, a) => s + (a.target ?? 0), 0);
  const split = (how: 'typical' | 'estimates') => update((dr) => {
    for (const g of GROUPS) {
      const accs = dr.budget.accounts.filter((a) => a.group === g.id);
      const groupAmount = how === 'typical' ? allocatable * TYPICAL_SPLIT[g.id] : 0;
      const est = accs.map((a) => estimates.get(a.id)?.total ?? 0);
      const estSum = est.reduce((s, v) => s + v, 0);
      accs.forEach((a, i) => {
        let v: number;
        if (how === 'estimates') v = subtotal > 0 ? (allocatable * est[i]) / subtotal : 0;
        // Within a group, follow the estimates where there are any, else split evenly.
        else v = estSum > 0 ? (groupAmount * est[i]) / estSum : groupAmount / accs.length;
        v = Math.round(v);
        if (v > 0) a.target = v; else delete a.target;
      });
    }
  }, 'Split target');
  return (
    <div className="target-head">
      <label className="field"><span>Target total (all-in)</span>
        <NumIn money disabled={ro} value={b.targetTotal ?? 0} onChange={(n) => update((dr) => { if (n > 0) dr.budget.targetTotal = n; else delete dr.budget.targetTotal; }, null)} />
      </label>
      {!!b.targetTotal && (
        <div className="target-facts small">
          <span>Contingency reserve ({b.contingencyPct}%): <b>{$(reserve)}</b></span>
          <span>To allocate: <b>{$(allocatable)}</b></span>
          <span className={allocated > allocatable + 0.5 ? 'over' : ''}>Allocated: <b>{$(allocated)}</b> · {allocated > allocatable ? `${$(allocated - allocatable)} too much` : `${$(allocatable - allocated)} unallocated`}</span>
        </div>
      )}
      {!ro && !!b.targetTotal && (
        <div className="row">
          <button onClick={() => split('typical')} title="Above the line 20%, production 55%, post 15%, other 10% — then by your estimates within each group">Use a typical split</button>
          <button disabled={!subtotal} onClick={() => split('estimates')}>Split by current estimates</button>
          <button disabled={!allocated} onClick={() => update((dr) => { dr.budget.accounts.forEach((a) => { delete a.target; }); }, 'Clear targets')}>Clear</button>
        </div>
      )}
    </div>
  );
}

type View = ReturnType<typeof useBudgetView>;

/** What a line's numbers say, in words: "4 days × $257/day", "2 × 3 weeks × $900/week". */
function lineMath(l: BudgetLine, b: Budget, $: (n: number) => string): string {
  const q = round2(l.qty);
  const n = (one: string, many: string) => `${q} ${q === 1 ? one : many}`;
  const many = l.x !== 1 ? `${round2(l.x)} × ` : '';
  const per = PER[l.units];
  const rate = `${$(l.rate)}${per && per !== 'flat' && per !== 'each' ? `/${per}` : ''}`;
  switch (l.units) {
    case 'flat': return q === 1 ? `${many}${$(l.rate)}` : `${many}${q} × ${$(l.rate)}`;
    case 'allow': return `${many}${$(l.rate)} allowance`;
    case 'each': return `${many}${q} × ${$(l.rate)} each`;
    case 'rentdays': return `${many}${n('rental day', 'rental days')} (billed ${billedQty(l, b)}) × ${rate}`;
    case 'weeks': return `${many}${n('week', 'weeks')} × ${rate}`;
    case 'hours': return `${many}${n('hour', 'hours')} × ${rate}`;
    default: return `${many}${n('day', 'days')} × ${rate}`;
  }
}

/** A line typed as one amount (not worked out as rate × time). */
const isAmount = (l: BudgetLine) => l.units === 'flat' && l.qty === 1 && l.x === 1 && !l.items?.length;

/** Editing lines: in a version, quantity / how many / rate are saved to that version; the rest to the line. */
function useLineOps(scenarioId?: string) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const b = p.budget;
  const sc = b.scenarios.find((s) => s.id === scenarioId);
  const isAdded = (id: string) => !!sc?.added.some((l) => l.id === id);
  const set = (l: BudgetLine, patch: Partial<BudgetLine>, label: string | null = null) => update((dr) => {
    const bd = dr.budget;
    const inAdded = bd.scenarios.find((s) => s.id === scenarioId)?.added.find((x) => x.id === l.id);
    const target = inAdded ?? bd.lines.find((x) => x.id === l.id);
    if (!target) return;
    const s = bd.scenarios.find((x) => x.id === scenarioId);
    if (s && !inAdded) {
      const numeric = (['qty', 'x', 'rate'] as const).filter((k) => k in patch);
      if (numeric.length) {
        const o = (s.overrides[l.id] ??= {});
        for (const k of numeric) o[k] = patch[k] as number;
      }
      const rest = { ...patch };
      for (const k of [...numeric, 'qtyExpr', 'xExpr'] as const) delete rest[k];
      if (Object.keys(rest).length) Object.assign(target, rest);
      return;
    }
    // Typing a quantity (or formula) on a linked line unlinks it (the typed value is kept).
    if (('qty' in patch || 'qtyExpr' in patch) && target.link?.auto) target.link.auto = false;
    for (const k of ['qtyExpr', 'xExpr'] as const) if (k in patch && patch[k] === undefined) { delete target[k]; delete patch[k]; }
    Object.assign(target, patch);
  }, label);
  const addLine = (accountId: string, init: Partial<BudgetLine> = {}): string => {
    const l: BudgetLine = { id: newId(), accountId, description: '', qty: 1, units: 'flat', x: 1, rate: 0, fringeIds: [], ...init };
    update((dr) => {
      const s = dr.budget.scenarios.find((x) => x.id === scenarioId);
      (s ? s.added : dr.budget.lines).push(l);
    }, 'Add budget line');
    return l.id;
  };
  const removeLine = (l: BudgetLine) => update((dr) => {
    const s = dr.budget.scenarios.find((x) => x.id === scenarioId);
    if (s && !isAdded(l.id)) { (s.overrides[l.id] ??= {}).removed = true; return; }
    if (s) { s.added = s.added.filter((x) => x.id !== l.id); return; }
    dr.budget.lines = dr.budget.lines.filter((x) => x.id !== l.id);
    for (const sc2 of dr.budget.scenarios) delete sc2.overrides[l.id];
    for (const e of dr.budget.expenses) if (e.lineId === l.id) delete e.lineId;
  }, 'Delete budget line');
  const relink = (l: BudgetLine) => update((dr) => {
    const x = dr.budget.lines.find((y) => y.id === l.id);
    if (x?.link) x.link.auto = true;
    const s = dr.budget.scenarios.find((y) => y.id === scenarioId);
    if (s?.overrides[l.id]) delete s.overrides[l.id].qty;
  }, 'Re-link line');
  /** Amount ⇄ rate × time. Keeps what the line comes to (before fringes). Only on the line itself, not inside a version. */
  const setMode = (l: BudgetLine, amount: boolean) => update((dr) => {
    const t = dr.budget.lines.find((y) => y.id === l.id) ?? dr.budget.scenarios.flatMap((s2) => s2.added).find((y) => y.id === l.id);
    if (!t) return;
    if (amount) {
      const total = Math.round(lineBase(l, b) * 100) / 100;
      Object.assign(t, { units: 'flat', qty: 1, x: 1, rate: total });
      for (const k of ['qtyExpr', 'xExpr', 'items', 'prepDays', 'wrapDays', 'otHours', 'sixthDays', 'seventhDays'] as const) delete t[k];
      if (t.link?.auto) t.link.auto = false;
    } else {
      t.units = 'days';
    }
  }, amount ? 'Enter as an amount' : 'Enter as rate × time');
  const moveLine = (l: BudgetLine, accountId: string) => update((dr) => {
    const x = dr.budget.lines.find((y) => y.id === l.id) ?? dr.budget.scenarios.flatMap((s2) => s2.added).find((y) => y.id === l.id);
    if (x) x.accountId = accountId;
  }, 'Move line');
  /** Changes a sub-item of a line (stored on the line itself, also in a version). */
  const editItems = (l: BudgetLine, fn: (items: NonNullable<BudgetLine['items']>, line: BudgetLine) => void, label: string | null = null) => update((dr) => {
    const t = dr.budget.lines.find((y) => y.id === l.id) ?? dr.budget.scenarios.flatMap((s2) => s2.added).find((y) => y.id === l.id);
    if (!t) return;
    t.items ??= [];
    fn(t.items, t as BudgetLine);
    if (!t.items.length) delete t.items;
  }, label);
  /** The stored line (formulas live there; view lines have them worked out). */
  const base = (l: BudgetLine): BudgetLine => b.lines.find((x) => x.id === l.id) ?? b.scenarios.flatMap((x) => x.added).find((x) => x.id === l.id) ?? l;
  return { sc, isAdded, set, addLine, removeLine, relink, setMode, moveLine, editItems, base };
}

/** One plain-English sentence summarizing planned, spent, and how the plan sits against the limit. */
export function budgetSummarySentence(planned: number, spent: number, limit: number | undefined, fmt: (n: number) => string): string {
  const base = `You planned ${fmt(planned)} and have spent ${fmt(spent)}.`;
  if (!limit || limit <= 0) return base;
  if (planned > limit) return `${base} The plan is ${fmt(planned - limit)} over your ${fmt(limit)} limit.`;
  if (planned < limit) return `${base} The plan is ${fmt(limit - planned)} under your ${fmt(limit)} limit.`;
  return `${base} The plan matches your ${fmt(limit)} limit.`;
}

/** The main budget: what it comes to, what's spent, then each category and its lines, then what's added on top. */
function PlanView({ view, scenarioId, ro, open, setOpen, showEmpty, setShowEmpty, highlight }: {
  view: View; scenarioId?: string; ro: boolean; open: Set<string>; setOpen: (fn: (o: Set<string>) => Set<string>) => void;
  showEmpty: boolean; setShowEmpty: (v: boolean) => void; highlight: Set<string>;
}) {
  const p = useProject();
  const d = useDerived();
  const { film } = useLook();
  const update = useStore((s) => s.update);
  const b = p.budget;
  const $ = (n: number) => money(n, b.currency);
  const pages = d.pageCount;
  const t = view.t;
  const sc = b.scenarios.find((s) => s.id === scenarioId);
  const left = t.total - t.actual;
  const spentPct = t.total > 0 ? Math.min(1, t.actual / t.total) : t.actual > 0 ? 1 : 0;
  const secured = (b.fundingSources ?? []).filter((x) => x.kind !== 'incentive' && (x.status === 'pledged' || x.status === 'received')).reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const linesIn = (id: string) => view.lines.filter((l) => l.accountId === id).length;
  const shown = (a: BudgetAccount) => showEmpty || open.has(a.id) || t.byAccount.has(a.id) || t.actualByAccount.has(a.id) || linesIn(a.id) > 0;
  const hidden = b.accounts.filter((a) => !shown(a)).length;
  const [showAll, setShowAll] = useState(false);
  const missing = useMemo(() => pipelineChecklist(p, d).filter((x) => !x.ok), [p, d]);
  const addCategory = async (g: BudgetGroup, label: string) => {
    const name = await askText(`New category in ${label}`, { placeholder: 'e.g. Drone unit', confirmLabel: 'Add category' });
    if (!name) return;
    const codes = b.accounts.filter((a) => a.group === g).map((a) => Number(a.code)).filter(Number.isFinite);
    const id = newId();
    update((dr) => { dr.budget.accounts.push({ id, code: String((codes.length ? Math.max(...codes) : 900) + 10), name, group: g }); }, 'Add category');
    setOpen((o) => new Set(o).add(id));
  };
  const appliesNote = (groups?: BudgetGroup[]) => groups && groups.length < GROUPS.length ? ` of ${groups.map((g) => GROUPS.find((x) => x.id === g)?.short).join(' + ')}` : '';
  if (film) {
    const sorted = [...b.accounts.filter(shown)].sort((a, c) =>
      ((t.byAccount.get(c.id)?.total ?? 0) - (t.byAccount.get(a.id)?.total ?? 0))
      || ((t.actualByAccount.get(c.id) ?? 0) - (t.actualByAccount.get(a.id) ?? 0))
      || a.name.localeCompare(c.name)
    );
    const topIds = new Set(sorted.slice(0, 8).map((a) => a.id));
    const displayed = showAll ? sorted : sorted.filter((a) => topIds.has(a.id) || open.has(a.id));
    const hasMore = sorted.length > 8 || hidden > 0;
    return (
      <div className="film-budget">
        <div className="film-budget-left">
          <div className="film-budget-label">{left < 0 ? 'Over budget' : 'Left to spend'}{sc ? ` · ${sc.name}` : ''}</div>
          <div className={`film-budget-hero${left < 0 ? ' over' : ''}`}>{left < 0 ? $(-left) : $(left)}</div>
          <p className="film-budget-sentence">{budgetSummarySentence(t.total, t.actual, b.targetTotal, $)}</p>
          <button type="button" className="primary film-budget-cta" onClick={() => goto('expenses')}>Log an expense</button>
          {missing.length > 0 && (
            <div className="film-budget-notes" aria-label="What the budget needs upstream">
              {missing.map((x) => (
                <button key={x.id} type="button" className="film-budget-note" onClick={() => goto(x.tab)}>{x.label}</button>
              ))}
            </div>
          )}
        </div>
        <div className="film-budget-right">
          {displayed.length > 0 ? (
            <ul className="film-budget-list">
              {displayed.map((a) => {
                const est = t.byAccount.get(a.id)?.total ?? 0;
                const act = t.actualByAccount.get(a.id) ?? 0;
                const isOpen = open.has(a.id);
                return (
                  <li key={a.id} data-account={a.id} className={isOpen ? 'open' : ''}
                    onDragOver={(e) => { if (!ro && e.dataTransfer.types.includes('application/x-budget-line')) e.preventDefault(); }}
                    onDrop={(e) => {
                      const id = e.dataTransfer.getData('application/x-budget-line');
                      if (!id || ro) return;
                      e.preventDefault();
                      const l = view.lines.find((x) => x.id === id);
                      if (l) update((dr) => { const x = dr.budget.lines.find((y) => y.id === id) ?? dr.budget.scenarios.flatMap((s2) => s2.added).find((y) => y.id === id); if (x) x.accountId = a.id; }, 'Move line');
                    }}>
                    <button type="button" className="film-budget-cat" aria-expanded={isOpen} onClick={() => toggle(a.id)}>
                      <span className="film-budget-cat-name">{a.name}</span>
                      {act > 0 && <span className={`film-budget-cat-spent${act > est ? ' over' : ''}`}>{act > est ? `${$(act - est)} over` : `${$(act)} spent`}</span>}
                      <span className="film-budget-cat-total">{est ? $(est) : '—'}</span>
                    </button>
                    {isOpen && <CategoryLines account={a} view={view} scenarioId={scenarioId} ro={ro} highlight={highlight} onDeleted={() => toggle(a.id)} />}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">No categories with lines yet.</p>
          )}
          {!showAll && hasMore && (
            <button type="button" className="film-text-btn film-budget-more" onClick={() => setShowAll(true)}>Show the other categories</button>
          )}
          {showAll && (
            <div className="film-budget-extra">
              <div className="film-budget-extra-row">
                <button type="button" className="film-text-btn film-budget-more" onClick={() => setShowAll(false)}>Show fewer categories</button>
                {!ro && <button type="button" className="film-text-btn film-budget-more" onClick={() => void addCategory('btl', 'Below the line — production')}>+ Category</button>}
              </div>
              {(hidden > 0 || showEmpty) && (
                <label className="check small film-budget-empty"><input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> Show empty categories{hidden ? ` (${hidden})` : ''}</label>
              )}
              <details className="film-budget-totals">
                <summary>Totals &amp; contingency</summary>
                <div className="bg2-totals">
                  <div><span>Categories</span><span>{$(t.subtotal)}</span></div>
                  {t.fringes > 0 && <div className="sub"><span>of which fringes (payroll taxes, pension…)<Term k="fringe" /></span><span>{$(t.fringes)}</span></div>}
                  <div><span>Contingency<Term k="contingency" />
                    {ro ? ` (${b.contingencyPct}%)` : <NumIn suffix="%" className="cell-num small bg2-pct" value={b.contingencyPct} title="Money set aside for surprises; about 10% is usual" onChange={(n) => update((dr) => { dr.budget.contingencyPct = Math.max(0, n); }, null)} />}
                    <span className="muted small">{appliesNote(b.contingencyAppliesTo)}</span></span><span>{$(t.contingency)}</span></div>
                  {t.applied.map((a) => (
                    <div key={a.id} className={a.credit ? 'credit' : ''}><span>{a.name} ({a.credit ? '−' : ''}{a.pct}%)</span><span>{a.credit ? '−' : ''}{$(Math.abs(a.amount))}</span></div>
                  ))}
                  <div className="grand"><span>Total</span><span>{$(t.total)}</span></div>
                  {t.total > 0 && (
                    <p className="muted small bg2-stats">
                      {view.facts.shootDays > 0 && <span>{$(t.total / (sc?.shootDays ?? view.facts.shootDays))} per shoot day</span>}
                      {pages > 0 && <span>{$(t.total / pages)} per script page</span>}
                      <span>Above the line {Math.round((t.byGroup.atl / (t.subtotal || 1)) * 100)}%</span>
                      {(b.fundingSources ?? []).length > 0 && <span>Still to raise: {$(Math.max(0, t.total - secured))}</span>}
                      {!ro && <span>Insurance, fees and tax credits: ⋯ → Budget settings</span>}
                    </p>
                  )}
                </div>
              </details>
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="bg2-body">
      <div className="bg2-summary">
        <div className="bg2-stat"><span>Budget{sc ? ` · ${sc.name}` : ''}</span><b>{$(t.total)}</b>
          {b.targetTotal ? <small className={t.total > b.targetTotal ? 'over' : 'under'}>{t.total > b.targetTotal ? `${$(t.total - b.targetTotal)} over your ${$(b.targetTotal)} target` : `${$(b.targetTotal - t.total)} under your ${$(b.targetTotal)} target`}</small> : null}
        </div>
        <div className="bg2-stat"><span>Spent</span><b>{$(t.actual)}</b>
          <button type="button" className="link small" onClick={() => window.dispatchEvent(new CustomEvent('opengate:goto', { detail: 'expenses' }))}>{b.expenses.length ? `${b.expenses.length} expense${b.expenses.length === 1 ? '' : 's'} →` : 'Log an expense →'}</button>
        </div>
        <div className="bg2-stat"><span>Left</span><b className={left < 0 ? 'over' : ''}>{left < 0 ? `${$(-left)} over` : $(left)}</b>
          {(b.fundingSources ?? []).length > 0 && <small className="muted">Still to raise: {$(Math.max(0, t.total - secured))}</small>}
        </div>
        <div className={`bg2-meter ${left < 0 ? 'over' : ''}`} title={`${Math.round(spentPct * 100)}% spent`}><i style={{ width: `${spentPct * 100}%` }} /></div>
      </div>

      {GROUPS.map((g) => {
        const accs = b.accounts.filter((a) => a.group === g.id).filter(shown);
        if (!accs.length && ro) return null;
        return (
          <section key={g.id} className="bg2-group">
            <h3><span>{g.label}<Term k={g.id} /></span><span className="bg2-group-total">{$(t.byGroup[g.id])}</span></h3>
            <ul className="bg2-cats">
              {accs.map((a) => {
                const est = t.byAccount.get(a.id)?.total ?? 0;
                const act = t.actualByAccount.get(a.id) ?? 0;
                const n = linesIn(a.id);
                const isOpen = open.has(a.id);
                return (
                  <li key={a.id} data-account={a.id} className={isOpen ? 'open' : ''}
                    onDragOver={(e) => { if (!ro && e.dataTransfer.types.includes('application/x-budget-line')) e.preventDefault(); }}
                    onDrop={(e) => {
                      const id = e.dataTransfer.getData('application/x-budget-line');
                      if (!id || ro) return;
                      e.preventDefault();
                      const l = view.lines.find((x) => x.id === id);
                      if (l) update((dr) => { const x = dr.budget.lines.find((y) => y.id === id) ?? dr.budget.scenarios.flatMap((s2) => s2.added).find((y) => y.id === id); if (x) x.accountId = a.id; }, 'Move line');
                    }}>
                    <button className="bg2-cat" aria-expanded={isOpen} onClick={() => toggle(a.id)}>
                      <span className="bg2-chev" aria-hidden>{isOpen ? '▾' : '▸'}</span>
                      <span className="bg2-cat-name">{a.name}</span>
                      <span className="bg2-cat-count">{n ? `${n} line${n === 1 ? '' : 's'}` : ''}</span>
                      <span className={`bg2-cat-spent ${act > est ? 'over' : ''}`} title={act ? (est ? `${Math.round((act / est) * 100)}% of this category spent` : 'Spent with nothing budgeted') : undefined}>{act ? <><span className="bar"><i style={{ width: `${est > 0 ? Math.min(100, (act / est) * 100) : 100}%` }} /></span>{act > est ? `${$(act - est)} over` : `${$(act)} spent`}</> : null}</span>
                      <span className="bg2-cat-total">{est ? $(est) : <span className="muted">—</span>}</span>
                    </button>
                    {isOpen && <CategoryLines account={a} view={view} scenarioId={scenarioId} ro={ro} highlight={highlight} onDeleted={() => toggle(a.id)} />}
                  </li>
                );
              })}
            </ul>
            {!ro && <button className="link small bg2-add-cat" onClick={() => void addCategory(g.id, g.label)}>＋ Category</button>}
          </section>
        );
      })}
      {(hidden > 0 || showEmpty) && <label className="check small bg2-empty"><input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> Show empty categories{hidden ? ` (${hidden})` : ''}</label>}

      <section className="bg2-totals" aria-label="Total">
        <div><span>Categories</span><span>{$(t.subtotal)}</span></div>
        {t.fringes > 0 && <div className="sub"><span>of which fringes (payroll taxes, pension…)<Term k="fringe" /></span><span>{$(t.fringes)}</span></div>}
        <div><span>Contingency<Term k="contingency" />
          {ro ? ` (${b.contingencyPct}%)` : <NumIn suffix="%" className="cell-num small bg2-pct" value={b.contingencyPct} title="Money set aside for surprises; about 10% is usual" onChange={(n) => update((dr) => { dr.budget.contingencyPct = Math.max(0, n); }, null)} />}
          <span className="muted small">{appliesNote(b.contingencyAppliesTo)}</span></span><span>{$(t.contingency)}</span></div>
        {t.applied.map((a) => (
          <div key={a.id} className={a.credit ? 'credit' : ''}><span>{a.name} ({a.credit ? '−' : ''}{a.pct}%)</span><span>{a.credit ? '−' : ''}{$(Math.abs(a.amount))}</span></div>
        ))}
        <div className="grand"><span>Total</span><span>{$(t.total)}</span></div>
        {t.total > 0 && (
          <p className="muted small bg2-stats">
            {view.facts.shootDays > 0 && <span>{$(t.total / (sc?.shootDays ?? view.facts.shootDays))} per shoot day</span>}
            {pages > 0 && <span>{$(t.total / pages)} per script page</span>}
            <span>Above the line {Math.round((t.byGroup.atl / (t.subtotal || 1)) * 100)}%</span>
            {!ro && <span>Insurance, fees and tax credits: ⋯ → Budget settings</span>}
          </p>
        )}
      </section>
    </div>
  );
}

/** One category opened: its lines in words, one at a time to edit, and what's been spent in it. */
function CategoryLines({ account, view, scenarioId, ro, highlight, onDeleted }: { account: BudgetAccount; view: View; scenarioId?: string; ro: boolean; highlight: Set<string>; onDeleted: () => void }) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const b = p.budget;
  const ops = useLineOps(scenarioId);
  const lines = view.lines.filter((l) => l.accountId === account.id);
  const expenses = b.expenses.filter((e) => e.accountId === account.id);
  const [editing, setEditing] = useState<string | null>(null);
  const [showExp, setShowExp] = useState(false);
  const rename = async () => {
    const name = await askText('Rename category', { initial: account.name, confirmLabel: 'Rename' });
    if (name) update((dr) => { dr.budget.accounts.find((x) => x.id === account.id)!.name = name; }, 'Rename category');
  };
  const remove = async () => {
    if (b.lines.some((l) => l.accountId === account.id) || b.scenarios.some((s) => s.added.some((l) => l.accountId === account.id)) || expenses.length) { toast('Move or delete this category’s lines and expenses first'); return; }
    if (await askConfirm(`Delete the category “${account.name}”?`, { confirmLabel: 'Delete', danger: true })) { update((dr) => { dr.budget.accounts = dr.budget.accounts.filter((x) => x.id !== account.id); }, 'Delete category'); onDeleted(); }
  };
  return (
    <div className="bg2-lines">
      {lines.map((l) => (
        <LineRow key={l.id} l={l} view={view} ops={ops} ro={ro} editing={editing === l.id} flash={highlight.has(l.id)}
          onToggle={() => setEditing(editing === l.id ? null : l.id)} />
      ))}
      {!lines.length && ro && <p className="muted small bg2-none">No lines yet.</p>}
      {!ro && <QuickAdd onAdd={(description, rate) => ops.addLine(account.id, { description, rate })} currency={b.currency} />}
      <div className="bg2-lines-foot">
        {expenses.length > 0 && <button className="link small" aria-expanded={showExp} onClick={() => setShowExp((x) => !x)}>{showExp ? '▾' : '▸'} {expenses.length} expense{expenses.length === 1 ? '' : 's'} in {account.name}</button>}
        <span className="spacer" />
        {!ro && <MoreMenu label={`${account.name}: more`}>
          <button onClick={() => void rename()}>Rename category…</button>
          <button className="danger" onClick={() => void remove()}>Delete category…</button>
        </MoreMenu>}
      </div>
      {showExp && (
        <ul className="bg2-exp">
          {[...expenses].sort((a, c) => a.date.localeCompare(c.date)).map((e) => (
            <li key={e.id}><span className="muted">{e.date}</span><span>{[e.vendor, e.description].filter(Boolean).join(' · ') || 'Expense'}</span><span className="num">{money(e.amount, b.currency, true)}</span><span className="muted small">{e.paid ? 'Paid' : 'Not paid yet'}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The bottom row of a category: type what it is and what it costs, press Enter. */
function QuickAdd({ onAdd, currency }: { onAdd: (description: string, amount: number) => void; currency: string }) {
  const [what, setWhat] = useState('');
  const [amount, setAmount] = useState('');
  const value = Number(amount.replace(/[^0-9.\-]/g, ''));
  const ok = what.trim() !== '' || (amount.trim() !== '' && Number.isFinite(value));
  const add = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!ok) return;
    onAdd(what.trim(), Number.isFinite(value) ? value : 0);
    setWhat(''); setAmount('');
    (document.activeElement as HTMLElement | null)?.closest('form')?.querySelector<HTMLInputElement>('input')?.focus();
  };
  return (
    <form className="bg2-quick" onSubmit={add}>
      <input value={what} placeholder="Add: what is it?" aria-label="What it is" onChange={(e) => setWhat(e.target.value)} />
      <span className="bg2-quick-amt"><span className="muted">{money(0, currency).replace(/[\d.,\s]/g, '') || '$'}</span>
        <input value={amount} inputMode="decimal" placeholder="Amount" aria-label="Amount" onChange={(e) => setAmount(e.target.value)} /></span>
      <button type="submit" className="small" disabled={!ok}>Add</button>
    </form>
  );
}

function LineRow({ l, view, ops, ro, editing, flash, onToggle }: { l: BudgetLine; view: View; ops: ReturnType<typeof useLineOps>; ro: boolean; editing: boolean; flash: boolean; onToggle: () => void }) {
  const p = useProject();
  const b = p.budget;
  const $ = (n: number) => money(n, b.currency);
  const [more, setMore] = useState(false);
  const linked = l.link;
  const orphan = view.orphaned.has(l.id);
  const overridden = ops.sc?.overrides[l.id];
  const total = view.t.lineTotal.get(l.id) ?? lineTotal(b, l);
  const src = lineSource(p, l);
  const deal = dealSetting(p, l);
  const zeroDays = linked?.auto && view.facts.shootDays === 0 && ['cast', 'crew', 'location', 'element', 'shootDays', 'headcount'].includes(linked.kind);
  const extras = [
    l.prepDays ? `+${l.prepDays} prep` : '', l.wrapDays ? `+${l.wrapDays} wrap` : '',
    l.otHours ? `${l.otHours}h overtime` : '', l.sixthDays ? `${l.sixthDays}× 6th day` : '', l.seventhDays ? `${l.seventhDays}× 7th day` : '',
    l.items?.length ? `${l.items.length} parts` : '', l.notes ? 'note' : '', zeroDays ? '0 days scheduled' : '',
  ].filter(Boolean);
  const { set, base } = ops;
  return (
    <div className={`bg2-line ${editing ? 'editing' : ''} ${flash ? 'flash' : ''} ${overridden ? 'overridden' : ops.isAdded(l.id) ? 'added' : ''}`}>
      <button className="bg2-line-row" aria-expanded={editing} onClick={onToggle}
        draggable={!ro} onDragStart={(e) => { e.dataTransfer.setData('application/x-budget-line', l.id); e.dataTransfer.effectAllowed = 'move'; }}>
        <span className="bg2-line-name">
          {linked && <span className={`bg2-link ${linked.auto ? 'on' : ''}`} title={orphan ? 'What this line came from was deleted from the breakdown' : linked.auto ? `${LINK_LABEL[linked.kind]}: the amount follows the schedule` : 'You typed a number, so it no longer follows the schedule'}>{orphan ? '⚠' : linked.auto ? '⛓' : '⛓̸'}</span>}
          {l.description || <span className="muted">New line</span>}
          {extras.length > 0 && <span className="bg2-extras">{extras.join(' · ')}</span>}
        </span>
        <span className="bg2-line-math">{isAmount(l) && !((view.t.lineFringe.get(l.id) ?? 0) > 0.5) ? '' : lineMath(l, b, $)}{(view.t.lineFringe.get(l.id) ?? 0) > 0.5 ? ` + ${$(view.t.lineFringe.get(l.id)!)} fringes` : ''}{(() => { const plain = (l.units === 'allow' ? 1 : billedQty(l, b)) * l.x * l.rate; const rest = lineBase(l, b) - plain; return rest > 0.5 ? ` + ${$(rest)} prep, wrap & overtime` : ''; })()}</span>
        <b className="bg2-line-total">{$(total)}</b>
      </button>
      {src && !editing && <button className="link small bg2-src" onClick={() => (src.docId ? openPaperwork('docs', src.docId) : goto(src.tab))}>{src.text} →</button>}
      {editing && (
        <div className="bg2-edit">
          <label className="field wide"><span>What</span>
            <input autoFocus={!l.description} disabled={ro} value={l.description} placeholder="e.g. Camera package, Gaffer, Lunch" onChange={(e) => set(l, { description: e.target.value })} /></label>
          {deal && <p className="small bg2-deal wide">The amount on this line comes from the signed deal memo, so anything typed here would be put back. <button className="link small" onClick={() => openPaperwork('docs', deal.id)}>Change it in the deal memo →</button></p>}
          {!ro && !deal && (
            <div className="field wide"><span>Enter it as</span>
              <span className="seg bg2-mode" title={!!ops.sc && !ops.isAdded(l.id) ? 'Switch this in the base budget; a version only changes the numbers' : undefined}>
                <button className={isAmount(l) ? 'active' : ''} disabled={!!ops.sc && !ops.isAdded(l.id)} onClick={() => { if (!isAmount(l)) ops.setMode(l, true); }}>An amount</button>
                <button className={!isAmount(l) ? 'active' : ''} disabled={!!ops.sc && !ops.isAdded(l.id)} onClick={() => { if (isAmount(l)) ops.setMode(l, false); }}>Rate × time</button>
              </span>
            </div>
          )}
          {isAmount(l) ? (
            <label className="field"><span>Amount</span>
              <NumIn money className="cell-num" disabled={ro} value={l.rate} onChange={(n) => set(l, { rate: n })} /></label>
          ) : <>
          <label className="field"><span>How long<Explain tip="How many days, weeks or hours (or how many items). Lines with ⛓ take this from the schedule; typing a number here stops that." /></span>
              <span className="row">
                <ExprIn className="cell-num" disabled={ro} allowFormula={!(ops.sc && !ops.isAdded(l.id))} value={l.qty} expr={linked?.auto ? undefined : l.qtyExpr} vars={view.vars}
                  onNumber={(n) => set(l, { qty: n, qtyExpr: undefined })} onExpr={(x) => set(l, { qtyExpr: x })} title={linked?.auto ? LINK_LABEL[linked.kind] : 'A number, or a formula like SHOOT_WEEKS * 5'} />
                <select disabled={ro} value={l.units} onChange={(e) => set(l, { units: e.target.value as BudgetUnits }, 'Edit budget')}>
                  {UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
                </select>
              </span></label>
            <label className="field"><span>How many<Explain tip="How many people or things at that cost: 2 PAs, 3 lights. A word like CREW means however many crew are in Cast & crew." /></span>
              <ExprIn className="cell-num" disabled={ro} allowFormula={!(ops.sc && !ops.isAdded(l.id))} value={l.x} expr={l.xExpr} vars={view.vars}
                onNumber={(n) => set(l, { x: n, xExpr: undefined })} onExpr={(x) => set(l, { xExpr: x })} title="How many people or things" /></label>
            <label className="field"><span>Cost of one<Explain tip="What one of them costs for one day (or week, hour…): $150 a day for one PA. So 2 PAs × 3 days × $150 = $900." /></span>
              <NumIn money per={PER[l.units]} className="cell-num" disabled={ro || !!l.items?.length || !!deal} value={l.rate} onChange={(n) => set(l, { rate: n })} title={deal ? 'Set by the deal memo' : l.items?.length ? 'Adds up the parts below' : undefined} /></label>
          </>}
          <div className="field bg2-edit-total"><span>Total</span><b>{$(total)}</b></div>
          {linked && !linked.auto && !orphan && !ro && !isAmount(l) && <p className="small bg2-relink">You typed this amount, so it no longer follows the {LINK_LABEL[linked.kind].toLowerCase()}. <button className="link small" onClick={() => ops.relink(l)}>Follow it again</button></p>}
          {b.fringes.length > 0 && (
            <div className="field wide"><span>Fringes on top<Explain tip="Costs on top of wages: payroll taxes, union pension & health. Tick the ones that apply to this person." /></span>
              <span className="row wrap">{b.fringes.map((f) => (
                <label key={f.id} className={`fringe-chip ${l.fringeIds.includes(f.id) ? 'on' : ''}`} title={`${f.name} ${f.pct}%`}>
                  <input type="checkbox" disabled={ro} checked={l.fringeIds.includes(f.id)} onChange={(e) => set(l, { fringeIds: e.target.checked ? [...l.fringeIds, f.id] : l.fringeIds.filter((x) => x !== f.id) }, 'Edit budget')} />
                  {f.name} {f.pct}%
                </label>
              ))}</span>
            </div>
          )}
          <div className="bg2-edit-actions wide">
            <button className="link small" aria-expanded={more} onClick={() => setMore((x) => !x)}>{more ? '▾' : '▸'} Prep, overtime, parts and notes</button>
            <span className="spacer" />
            {!ro && <select className="small" aria-label="Move to category" value="" onChange={(e) => { if (e.target.value) ops.moveLine(l, e.target.value); }}>
              <option value="">Move to…</option>
              {GROUPS.map((g) => <optgroup key={g.id} label={g.label}>{b.accounts.filter((a) => a.group === g.id && a.id !== l.accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>)}
            </select>}
            {!ro && <button className="link small danger-text" onClick={() => ops.removeLine(l)}>{ops.sc && !ops.isAdded(l.id) ? `Remove from ${ops.sc.name}` : 'Delete line'}</button>}
          </div>
          {more && (
            <div className="line-details-grid wide">
              {linked?.auto && (linked.kind === 'crew' || linked.kind === 'location' || linked.kind === 'cast' || linked.kind === 'shootDays') && <>
                <label className="field"><span>Prep days</span><NumIn suffix="days" disabled={ro} value={l.prepDays ?? 0} title="Paid days before the shoot (added to the scheduled days)" onChange={(n) => set(l, { prepDays: n > 0 ? n : undefined })} /></label>
                <label className="field"><span>Wrap days</span><NumIn suffix="days" disabled={ro} value={l.wrapDays ?? 0} title="Paid days after the shoot (strike, returns)" onChange={(n) => set(l, { wrapDays: n > 0 ? n : undefined })} /></label>
              </>}
              {l.units === 'days' && <>
                <label className="field"><span>Overtime hours (total)</span><NumIn suffix="h" disabled={ro} value={l.otHours ?? 0} title={`Paid at ${b.otMult ?? 1.5}× the hourly rate (day rate ÷ ${b.dayHours ?? 10} h)`} onChange={(n) => set(l, { otHours: n > 0 ? n : undefined })} /></label>
                <label className="field"><span>6th days</span><NumIn suffix="days" disabled={ro} value={l.sixthDays ?? 0} title={`Days paid at ${b.sixthMult ?? 1.5}×`} onChange={(n) => set(l, { sixthDays: n > 0 ? n : undefined })} /></label>
                <label className="field"><span>7th days</span><NumIn suffix="days" disabled={ro} value={l.seventhDays ?? 0} title={`Days paid at ${b.seventhMult ?? 2}×`} onChange={(n) => set(l, { seventhDays: n > 0 ? n : undefined })} /></label>
              </>}
              {l.units === 'rentdays' && <p className="muted small">Rental week: every 7 days are billed as {b.rentalWeekDays ?? 3} days ({l.qty} days → {billedQty(l, b)} billed). Change it in Budget settings.</p>}
              <div className="sub-items">
                <span className="muted small">Parts {l.items?.length ? `: they add up to the cost of one (${$(l.rate)})` : ': break the cost into parts (camera body, lenses, support…)'}</span>
                {(base(l).items ?? []).map((it) => (
                  <div key={it.id} className="row">
                    <input disabled={ro} value={it.description} placeholder="Part" onChange={(e) => ops.editItems(l, (items) => { const x = items.find((y) => y.id === it.id); if (x) x.description = e.target.value; })} />
                    <NumIn className="cell-num small" disabled={ro} value={it.qty} title="How many" onChange={(n) => ops.editItems(l, (items) => { const x = items.find((y) => y.id === it.id); if (x) x.qty = n; })} /> ×
                    <NumIn money per="each" className="cell-num" disabled={ro} value={it.rate} title="Cost each" onChange={(n) => ops.editItems(l, (items) => { const x = items.find((y) => y.id === it.id); if (x) x.rate = n; })} />
                    {!ro && <button className="icon-btn" title="Remove" onClick={() => ops.editItems(l, (items) => { items.splice(items.findIndex((y) => y.id === it.id), 1); }, 'Remove part')}>×</button>}
                  </div>
                ))}
                {!ro && <button className="link small" onClick={() => ops.editItems(l, (items, t) => { if (!items.length && t.rate) items.push({ id: newId(), description: t.description || 'Part', qty: 1, rate: t.rate }); items.push({ id: newId(), description: '', qty: 1, rate: 0 }); }, 'Add part')}>＋ Part</button>}
              </div>
              <label className="field wide"><span>Notes</span><textarea disabled={ro} rows={2} value={l.notes ?? ''} placeholder="Quote reference, what's included, assumptions…" onChange={(e) => set(l, { notes: e.target.value || undefined })} /></label>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const FRINGE_PRESETS: { name: string; pct: number; flat?: number; flatPer?: 'day' | 'week' | 'line' }[] = [
  { name: 'Employer payroll taxes', pct: 10 },
  { name: "Workers' comp", pct: 3 },
  { name: 'Payroll service fee', pct: 1 },
  { name: 'Union pension & health', pct: 20 },
];

const APPLIED_PRESETS: { name: string; pct: number; appliesTo: BudgetGroup[]; credit?: boolean }[] = [
  { name: 'Insurance', pct: 3, appliesTo: ['atl', 'btl', 'post', 'other'] },
  { name: 'Completion bond', pct: 2, appliesTo: ['atl', 'btl', 'post', 'other'] },
  { name: 'Production fee', pct: 5, appliesTo: ['btl', 'post'] },
  { name: 'Tax credit', pct: 25, appliesTo: ['btl', 'post'], credit: true },
];

/** Which top-sheet groups a percentage applies to (undefined = all). */
function GroupPicks({ value, onChange, ro }: { value?: BudgetGroup[]; onChange: (v: BudgetGroup[] | undefined) => void; ro: boolean }) {
  const on = value ?? GROUPS.map((g) => g.id);
  return (
    <span className="group-picks">
      {GROUPS.map((g) => (
        <label key={g.id} className={`fringe-chip ${on.includes(g.id) ? 'on' : ''}`} title={g.label}>
          <input type="checkbox" disabled={ro} checked={on.includes(g.id)} onChange={(e) => {
            const next = e.target.checked ? [...on, g.id] : on.filter((x) => x !== g.id);
            onChange(next.length === GROUPS.length ? undefined : next);
          }} />
          {g.short}
        </label>
      ))}
    </span>
  );
}

function BudgetSettings({ ro, vars }: { ro: boolean; vars: Vars }) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const b = p.budget;
  const builtIn = new Set(BUILT_IN_VARS.map((v) => v.name));
  return (
    <div className="budget-settings">
      <div className="field"><span>Named numbers</span>
        <div className="fringes">
          <p className="muted small">Use these in any quantity or × box, e.g. <code>SHOOT_WEEKS * 5</code> or <code>CREW + 2</code>. Change one here and every line using it updates.</p>
          <div className="var-list">
            {BUILT_IN_VARS.map((v) => <span key={v.name} className="var-chip" title={v.hint}><code>{v.name}</code> {round2(vars[v.name] ?? 0)}</span>)}
          </div>
          {(b.globals ?? []).map((g) => (
            <div key={g.id} className="row">
              <input disabled={ro} className="var-name" value={g.name} placeholder="PREP_WEEKS" onChange={(e) => update((dr) => { dr.budget.globals!.find((x) => x.id === g.id)!.name = e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'); }, null)} />
              =
              <NumIn disabled={ro} className="cell-num" value={g.value} onChange={(n) => update((dr) => { dr.budget.globals!.find((x) => x.id === g.id)!.value = n; }, null)} />
              <input disabled={ro} value={g.note ?? ''} placeholder="What it's for" onChange={(e) => update((dr) => { dr.budget.globals!.find((x) => x.id === g.id)!.note = e.target.value || undefined; }, null)} />
              {builtIn.has(g.name) && <span className="over small">replaces the built-in {g.name}</span>}
              {!ro && <button className="icon-btn" title="Remove" onClick={() => update((dr) => { dr.budget.globals = dr.budget.globals!.filter((x) => x.id !== g.id); }, 'Remove named number')}>×</button>}
            </div>
          ))}
          {!ro && <button onClick={() => update((dr) => { dr.budget.globals = [...(dr.budget.globals ?? []), { id: newId(), name: `NUMBER_${(dr.budget.globals?.length ?? 0) + 1}`, value: 0 }]; }, 'Add named number')}>＋ Named number</button>}
        </div>
      </div>
      <label className="field budget-notes"><span>Notes &amp; assumptions</span>
        <textarea disabled={ro} rows={4} value={b.notes ?? ''} placeholder="Union / non-union, rates as of…, what's excluded — printed after the top sheet" onChange={(e) => update((dr) => { dr.budget.notes = e.target.value || undefined; }, null)} />
      </label>
      <div className="field"><span>Currency</span>
        <span className="small">{b.currency} · set for the whole project in <button className="link small" onClick={() => window.dispatchEvent(new CustomEvent('opengate:goto', { detail: 'setup' }))}>Settings → Units & currency</button></span>
      </div>
      <div className="field"><span>Contingency</span>
        <div className="row">
          <NumIn suffix="%" className="cell-num" disabled={ro} value={b.contingencyPct} onChange={(n) => update((dr) => { dr.budget.contingencyPct = Math.max(0, n); }, null)} /> of
          <GroupPicks ro={ro} value={b.contingencyAppliesTo} onChange={(v) => update((dr) => { dr.budget.contingencyAppliesTo = v; }, 'Contingency applies to')} />
        </div>
        <p className="muted small">Usually charged on below-the-line and post only.</p>
      </div>
      <div className="field"><span>Added percentages &amp; credits</span>
        <div className="fringes">
          {(b.applied ?? []).map((a) => (
            <div key={a.id} className="row applied-row">
              <input disabled={ro} value={a.name} onChange={(e) => update((dr) => { const x = dr.budget.applied!.find((y) => y.id === a.id)!; x.name = e.target.value; }, null)} />
              <NumIn suffix="%" disabled={ro} className="cell-num small" value={a.pct} onChange={(n) => update((dr) => { dr.budget.applied!.find((y) => y.id === a.id)!.pct = n; }, null)} />
              <label className="check small" title="Comes off the total (a rebate or tax credit)"><input type="checkbox" disabled={ro} checked={!!a.credit} onChange={(e) => update((dr) => { dr.budget.applied!.find((y) => y.id === a.id)!.credit = e.target.checked; }, 'Edit budget')} /> Credit</label>
              <span className="muted small">of</span>
              <GroupPicks ro={ro} value={a.appliesTo} onChange={(v) => update((dr) => { dr.budget.applied!.find((y) => y.id === a.id)!.appliesTo = v ?? GROUPS.map((g) => g.id); }, 'Edit budget')} />
              {!ro && <button className="icon-btn" title="Remove" onClick={() => update((dr) => { dr.budget.applied = dr.budget.applied!.filter((y) => y.id !== a.id); }, 'Remove percentage')}>×</button>}
            </div>
          ))}
          {!ro && (
            <div className="row">
              {APPLIED_PRESETS.map((pr) => (
                <button key={pr.name} className="small" disabled={(b.applied ?? []).some((a) => a.name === pr.name)} onClick={() => update((dr) => { dr.budget.applied = [...(dr.budget.applied ?? []), { id: newId(), ...pr, appliesTo: [...pr.appliesTo] }]; }, `Add ${pr.name}`)}>＋ {pr.name}</button>
              ))}
            </div>
          )}
          <p className="muted small">Insurance, completion bond and fees are added on top; a tax credit or rebate comes off. Check your incentive's real rate and what spend qualifies.</p>
        </div>
      </div>
      <div className="field"><span>Rental week</span>
        <div className="row">a 7-day rental is billed as <NumIn suffix="days" className="cell-num small" disabled={ro} value={b.rentalWeekDays ?? 3} onChange={(n) => update((dr) => { dr.budget.rentalWeekDays = Math.min(7, Math.max(1, n)); }, null)} /> (for lines in Rental days)</div>
      </div>
      <div className="field"><span>Overtime</span>
        <div className="row">
          Day <NumIn suffix="h" className="cell-num small" disabled={ro} value={b.dayHours ?? 10} onChange={(n) => update((dr) => { dr.budget.dayHours = Math.max(1, n); }, null)} /> ·
          OT <NumIn suffix="×" className="cell-num small" disabled={ro} value={b.otMult ?? 1.5} onChange={(n) => update((dr) => { dr.budget.otMult = n; }, null)} /> ·
          6th <NumIn suffix="×" className="cell-num small" disabled={ro} value={b.sixthMult ?? 1.5} onChange={(n) => update((dr) => { dr.budget.sixthMult = n; }, null)} /> ·
          7th <NumIn suffix="×" className="cell-num small" disabled={ro} value={b.seventhMult ?? 2} onChange={(n) => update((dr) => { dr.budget.seventhMult = n; }, null)} />
        </div>
      </div>
      <div className="field"><span>Fringes</span>
        <div className="fringes">
          {b.fringes.map((f) => (
            <div key={f.id} className="row">
              <input disabled={ro} value={f.name} onChange={(e) => update((dr) => { dr.budget.fringes.find((x) => x.id === f.id)!.name = e.target.value; }, null)} />
              <NumIn suffix="%" disabled={ro} className="cell-num" value={f.pct} onChange={(n) => update((dr) => { dr.budget.fringes.find((x) => x.id === f.id)!.pct = n; }, null)} />
              <span className="muted small">up to</span>
              <NumIn money disabled={ro} className="cell-num" value={f.cap ?? 0} title="Most of the wages it applies to (0 = no cap)" onChange={(n) => update((dr) => { const x = dr.budget.fringes.find((y) => y.id === f.id)!; if (n > 0) x.cap = n; else delete x.cap; }, null)} />
              {!!f.cap && <label className="check small" title="The cap counts all lines for the same cast or crew member, across the whole show"><input type="checkbox" disabled={ro} checked={!!f.capPerPerson} onChange={(e) => update((dr) => { dr.budget.fringes.find((y) => y.id === f.id)!.capPerPerson = e.target.checked || undefined; }, 'Edit fringe')} /> per person</label>}
              <span className="muted small">+</span>
              <NumIn money disabled={ro} className="cell-num small" value={f.flat ?? 0} title="A flat amount on top (e.g. a union contribution per day)" onChange={(n) => update((dr) => { const x = dr.budget.fringes.find((y) => y.id === f.id)!; if (n > 0) x.flat = n; else delete x.flat; }, null)} />
              <select disabled={ro} value={f.flatPer ?? 'day'} onChange={(e) => update((dr) => { dr.budget.fringes.find((y) => y.id === f.id)!.flatPer = e.target.value as 'day' | 'week' | 'line'; }, 'Edit fringe')}>
                <option value="day">per day</option><option value="week">per week</option><option value="line">per line</option>
              </select>
              {!ro && <button className="icon-btn" title="Delete fringe" onClick={() => update((dr) => { dr.budget.fringes = dr.budget.fringes.filter((x) => x.id !== f.id); dr.budget.lines.forEach((l) => { l.fringeIds = l.fringeIds.filter((x) => x !== f.id); }); }, 'Delete fringe')}>×</button>}
            </div>
          ))}
          {!ro && (
            <div className="row">
              <button onClick={() => update((dr) => { dr.budget.fringes.push({ id: newId(), name: 'New fringe', pct: 0 }); }, 'Add fringe')}>＋ Fringe</button>
              {FRINGE_PRESETS.map((fp) => (
                <button key={fp.name} className="small" disabled={b.fringes.some((x) => x.name === fp.name)} onClick={() => update((dr) => { dr.budget.fringes.push({ id: newId(), ...fp }); }, `Add ${fp.name}`)}>＋ {fp.name}</button>
              ))}
            </div>
          )}
          <p className="muted small">Fringes are added to the lines you tick them on: a percentage of wages (payroll taxes, pension &amp; health, workers’ comp), optionally capped, plus an optional flat amount per day or week. The presets are <b>examples</b> — use the rates from your payroll company or union agreement.</p>
        </div>
      </div>
    </div>
  );
}

function ScenariosView({ scenarioId, setScenarioId, ro }: { scenarioId?: string; setScenarioId: (id?: string) => void; ro: boolean }) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const d = useDerived();
  const b = p.budget;
  const $ = (n: number) => money(n, b.currency);
  const { facts, base, cols } = useMemo(() => {
    const f = budgetFacts(p, d);
    const baseView = budgetView(p, d, undefined, f);
    const c = [{ id: undefined as string | undefined, name: 'Base budget', t: totals(b, baseView.lines), shootDays: f.shootDays },
      ...b.scenarios.map((s) => ({ id: s.id as string | undefined, name: s.name, t: totals(b, budgetView(p, d, s.id, f).lines), shootDays: s.shootDays ?? f.shootDays }))];
    return { facts: f, base: baseView.base, cols: c };
  }, [p, d, b]);
  void base;

  const duplicate = (fromId?: string) => createVersion(fromId, setScenarioId);

  return (
    <div className="scenarios">
      <p className="muted small">Each version starts from the base budget. Click a version’s name to open it, then change quantities, rates or shoot days; the base stays as it is.</p>
      <div className="scenario-scroll">
        <table className="table scenario-table">
          <thead>
            <tr>
              <th />
              {cols.map((c) => (
                <th key={c.id ?? 'base'} className={`num ${c.id === scenarioId ? 'sel' : ''}`}>
                  <button className="link" onClick={() => setScenarioId(c.id)}>{c.name}</button>
                  {c.id && !ro && (
                    <span className="scenario-actions">
                      <button className="icon-btn" title="Rename" onClick={async () => { const n = await askText('Rename version', { initial: c.name, confirmLabel: 'Rename' }); if (n) update((dr) => { dr.budget.scenarios.find((s) => s.id === c.id)!.name = n; }, 'Rename version'); }}>✎</button>
                      <button className="icon-btn" title="Duplicate" onClick={() => duplicate(c.id)}>⧉</button>
                      <button className="icon-btn" title="Delete" onClick={async () => { if (await askConfirm(`Delete the version "${c.name}"?`, { confirmLabel: 'Delete', danger: true })) { update((dr) => { dr.budget.scenarios = dr.budget.scenarios.filter((s) => s.id !== c.id); }, 'Delete version'); if (scenarioId === c.id) setScenarioId(undefined); } }}>×</button>
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Shoot days</td>
              {cols.map((c) => (
                <td key={c.id ?? 'base'} className="num">
                  {c.id && !ro
                    ? <NumIn suffix="days" className="cell-num" value={c.shootDays} title="Per-day lines (crew, catering…) follow this" onChange={(n) => update((dr) => { const s = dr.budget.scenarios.find((x) => x.id === c.id)!; if (n > 0 && n !== facts.shootDays) s.shootDays = n; else delete s.shootDays; }, null)} />
                    : c.shootDays}
                </td>
              ))}
            </tr>
            {GROUPS.map((g) => (
              <tr key={g.id}><td>{g.label}</td>{cols.map((c) => <td key={c.id ?? 'base'} className="num">{$(c.t.byGroup[g.id])}</td>)}</tr>
            ))}
            <tr><td>Contingency ({b.contingencyPct}%)</td>{cols.map((c) => <td key={c.id ?? 'base'} className="num">{$(c.t.contingency)}</td>)}</tr>
            {(b.applied ?? []).map((a) => (
              <tr key={a.id} className={a.credit ? 'credit' : ''}><td>{a.name} ({a.credit ? '−' : ''}{a.pct}%)</td>{cols.map((c) => <td key={c.id ?? 'base'} className="num">{$(c.t.applied.find((x) => x.id === a.id)?.amount ?? 0)}</td>)}</tr>
            ))}
            <tr className="grand"><td>Total</td>{cols.map((c) => <td key={c.id ?? 'base'} className="num">{$(c.t.total)}</td>)}</tr>
            <tr>
              <td>vs. base</td>
              {cols.map((c) => {
                const diff = c.t.total - cols[0].t.total;
                return <td key={c.id ?? 'base'} className={`num ${diff > 0 ? 'over' : diff < 0 ? 'under' : ''}`}>{c.id ? `${diff > 0 ? '+' : ''}${$(diff)}` : '—'}</td>;
              })}
            </tr>
            {b.targetTotal ? (
              <tr><td>vs. target {$(b.targetTotal)}</td>{cols.map((c) => { const diff = c.t.total - b.targetTotal!; return <td key={c.id ?? 'base'} className={`num ${diff > 0 ? 'over' : 'under'}`}>{diff > 0 ? `${$(diff)} over` : `${$(-diff)} under`}</td>; })}</tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {!ro && <div className="row"><button className="primary" onClick={() => duplicate(scenarioId)}>＋ New version{scenarioId ? ' from the selected one' : ''}</button></div>}
    </div>
  );
}

function CostReportView({ view, ro }: { view: ReturnType<typeof useBudgetView>; ro: boolean }) {
  const p = useProject();
  const update = useStore((s) => s.update);
  const b = p.budget;
  const $ = (n: number) => money(n, b.currency);
  const r = costReport(b, view.t);
  const lock = async () => {
    const label = await askText(b.locked ? 'Lock the budget again' : 'Lock the approved budget', {
      initial: `Approved ${new Date().toLocaleDateString()}`, confirmLabel: 'Lock',
      message: 'The cost report compares spending with the budget as it is now. You can keep editing the budget; lock again to update the comparison.',
    });
    if (label === null) return;
    update((dr) => { dr.budget.locked = lockBudget(view.t, label || undefined); }, 'Lock budget');
  };
  if (!r) {
    return (
      <div className="scenarios">
        <p className="muted">Once the budget is approved, lock it. The cost report then tracks each account against the locked budget: what's been spent, what's committed (expenses logged but not paid yet), the estimate to complete, and whether it will finish over or under.</p>
        {!ro && <button className="primary" onClick={lock}>Lock the current budget ({$(view.t.total)})</button>}
      </div>
    );
  }
  const name = (id: string) => { const a = b.accounts.find((x) => x.id === id); return a ? `${a.code} ${a.name}` : id; };
  const cell = (n: number, cls = '') => <td className={`num ${cls}`}>{n ? $(n) : '—'}</td>;
  const varCell = (n: number) => <td className={`num ${n < -0.5 ? 'over' : n > 0.5 ? 'under' : ''}`}>{Math.abs(n) < 0.5 ? '—' : n < 0 ? `${$(-n)} over` : `${$(n)} under`}</td>;
  const projected = r.lock.subtotal - r.totals.efc;
  return (
    <div className="scenarios cost-report">
      <div className="row">
        <span className="muted small">vs. {r.lock.label || 'locked budget'} · {new Date(r.lock.at).toLocaleDateString()} · {$(r.lock.total)}</span>
        <span className="spacer" />
        {!ro && <button onClick={lock}>Lock again</button>}
        {!ro && <button onClick={async () => { if (await askConfirm('Unlock the budget?', { message: 'The cost report goes away until you lock again. Expenses and the budget are kept.', confirmLabel: 'Unlock' })) update((dr) => { delete dr.budget.locked; }, 'Unlock budget'); }}>Unlock</button>}
      </div>
      <div className="scenario-scroll">
        <table className="table cost-table">
          <thead><tr><th>Account</th><th className="num">Budget</th><th className="num">Spent</th><th className="num">Committed</th><th className="num">To date</th><th className="num" title="Estimate to complete — type one to override">To complete</th><th className="num" title="Estimated final cost">Final (est.)</th><th className="num">Over / under</th></tr></thead>
          <tbody>
            {GROUPS.map((g) => {
              const rows = r.rows.filter((x) => b.accounts.find((a) => a.id === x.accountId)?.group === g.id);
              if (!rows.length) return null;
              const gt = r.groups[g.id];
              return (
                <Fragment key={g.id}>
                  <tr className="group"><td>{g.label}</td>{cell(gt.budget)}{cell(gt.spent)}{cell(gt.committed)}{cell(gt.toDate)}{cell(gt.etc)}{cell(gt.efc)}{varCell(gt.variance)}</tr>
                  {rows.map((x) => (
                    <tr key={x.accountId}>
                      <td>{name(x.accountId)}</td>{cell(x.budget)}{cell(x.spent)}{cell(x.committed)}{cell(x.toDate)}
                      <td className="num">
                        <input className={`cell-num ${x.etcTyped ? 'typed' : ''}`} disabled={ro} inputMode="decimal" value={x.etcTyped ? String(x.etc) : ''} placeholder={String(Math.round(x.etc))}
                          title={x.etcTyped ? 'Typed estimate — clear it to go back to the automatic one' : 'Automatic: the current estimate minus what is spent and committed'}
                          onChange={(e) => update((dr) => { const v = e.target.value.trim(); dr.budget.etc = { ...dr.budget.etc }; if (v === '') delete dr.budget.etc[x.accountId]; else if (Number.isFinite(Number(v))) dr.budget.etc[x.accountId] = Number(v); }, null)} />
                      </td>
                      {cell(x.efc)}{varCell(x.variance)}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
            <tr className="grand"><td>Accounts</td>{cell(r.totals.budget)}{cell(r.totals.spent)}{cell(r.totals.committed)}{cell(r.totals.toDate)}{cell(r.totals.etc)}{cell(r.totals.efc)}{varCell(r.totals.variance)}</tr>
          </tbody>
        </table>
      </div>
      <div className="cost-summary">
        <span>Contingency &amp; added % in the locked budget: <b>{$(r.reserve)}</b></span>
        <span className={projected < 0 ? 'over' : 'under'}>Accounts are projected to finish <b>{$(Math.abs(projected))} {projected < 0 ? 'over' : 'under'}</b>{projected < 0 && r.reserve > 0 ? ` — ${-projected <= r.reserve ? 'covered by' : 'more than'} the contingency` : ''}.</span>
      </div>
      <p className="muted small">Committed = expenses logged but not marked paid (purchase orders, deposits due). Untick “Paid” on an expense in the Expenses tab to count it as committed.</p>
    </div>
  );
}

/** What the budget needs upstream (script, breakdown, stripboard, crew, deal memos, location fees); hidden once it's all there. */
function PipelineChecklist() {
  const p = useProject();
  const d = useDerived();
  const items = useMemo(() => pipelineChecklist(p, d), [p, d]);
  if (items.every((x) => x.ok)) return null;
  return (
    <div className="pipeline-check" aria-label="What the budget needs upstream">
      <span className="muted small">The budget still needs:</span>
      {items.filter((x) => !x.ok).map((x) => <button key={x.id} className="pipe-item todo" onClick={() => goto(x.tab)} title="Go there">{x.label} →</button>)}
    </div>
  );
}
