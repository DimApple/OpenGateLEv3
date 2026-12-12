// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import { PDFDocument, degrees } from 'pdf-lib';
import { evaluate } from './budget/expr';
import { finalizeLines, scenarioLines } from './budget/calc';
import { parseAmount, normDate } from './budget/expenses';
import { planGear } from './budget/gear';
import { BUDGET_TEMPLATES, templateLines } from './budget/templates';
import { newProject } from './model/defaults';
import { migrate } from './store/migrate';
import { autofillCallSheet, sunriseSunset, zoneOffsetHours } from './schedule/callsheet';
import { buildICS } from './schedule/ics';
import { moveBanner, swapDays } from './schedule/engine';
import { gearCsv, locationsCsv } from './io/exports';
import { toFDX } from './io/fdx';
import { parseFountain, toFountain } from './io/fountain';
import { buildPlugins, setElementType } from './script/commands';
import { schema } from './script/schema';
import { derive } from './script/derive';
import { planSvg } from './visualize/planImage';
import { annotatedPdf } from './office/pdfAnnotations';
import { TAB_FOLLOWS } from './sync/channels';
import type { BudgetLine, ScenePlan } from './model/types';

describe('Bug hunt regressions (1.1.0-alpha.21)', () => {
  it('C1: budget formula tokenizer handles trailing/lone decimal points without crashing', () => {
    expect(evaluate('SHOOT_DAYS * 1.', { SHOOT_DAYS: 4 })).toEqual({ value: 4 });
    expect(evaluate('SHOOT_DAYS * 1.5', { SHOOT_DAYS: 4 })).toEqual({ value: 6 });
    const lone = evaluate('SHOOT_DAYS * .', { SHOOT_DAYS: 4 });
    expect(lone.error).toBeTruthy();
  });

  it('H1: explicit element-type changes on a scene heading do not snap back or alter other forced-action lines', () => {
    const doc = schema.node('doc', null, [
      schema.node('sceneHeading', { sceneId: 'sc-1', number: '1' }, schema.text('INT. KITCHEN - DAY')),
      schema.node('action', null, schema.text('INT. FORCED ACTION LINE')),
      schema.node('action', null, schema.text('Normal line')),
    ]);
    let s = EditorState.create({ doc, plugins: buildPlugins({ onKey: () => false }) });
    // Put cursor on scene heading and convert explicitly to action
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc, 2)));
    setElementType('action')(s, (tr) => { s = s.apply(tr); });
    expect(s.doc.child(0).type.name).toBe('action');
    // Editing block 2 leaves block 1 (forced action starting with INT.) untouched
    const pos2 = s.doc.child(0).nodeSize + s.doc.child(1).nodeSize + 2;
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc, pos2)));
    s = s.apply(s.tr.insertText('!'));
    expect(s.doc.child(1).type.name).toBe('action');
  });

  it('H4: FDX DualDialogue export does not swallow preceding scene headings/action when no adjacent character precedes it', () => {
    const xml = toFDX([
      { type: 'sceneHeading', text: 'INT. ROOM - DAY' },
      { type: 'action', text: 'A quiet room.' },
      { type: 'character', text: 'ALICE', dual: true },
      { type: 'dialogue', text: 'Hello.' },
    ]);
    expect(xml).not.toContain('<DualDialogue>');
    expect(xml).toContain('Type="Scene Heading"');
    expect(xml).toContain('INT. ROOM - DAY');
  });

  it('H5: call sheet autofill copies and backfills daily crew emails', () => {
    const p = newProject('Film');
    p.crew = [{ id: 'c1', name: 'Jane Doe', role: 'Gaffer', phone: '555-0100', email: 'jane@film.test', dailyDefault: true }];
    const day = { id: 'd1', date: '2026-06-01', items: [], times: {} };
    p.schedule.days = [day];
    const cs = autofillCallSheet(p, derive(p.scriptDoc, false), day);
    expect(cs.crew.find((c) => c.crewId === 'c1')?.email).toBe('jane@film.test');
    // Backfill when an existing call sheet row had a blank email
    cs.crew[0].email = '';
    const updated = autofillCallSheet(p, derive(p.scriptDoc, false), day, cs);
    expect(updated.crew[0].email).toBe('jane@film.test');
  });

  it('H6: sunrise/sunset are accurate on DST transition days and zoneOffsetHours handles UTC+12..+14', () => {
    const near = (got: number | null, h: number, m: number) => {
      expect(got).not.toBeNull();
      expect(Math.abs(got! - (h * 60 + m))).toBeLessThanOrEqual(4);
    };
    // LA Spring Forward 2026-03-08 sunset ~ 6:55 PM PDT (was 5:55 PM before fix)
    near(sunriseSunset('2026-03-08', 34.05, -118.24, 'America/Los_Angeles').sunset, 18, 55);
    // LA Fall Back 2026-11-01 sunset ~ 5:00 PM PST (was 6:00 PM before fix)
    near(sunriseSunset('2026-11-01', 34.05, -118.24, 'America/Los_Angeles').sunset, 17, 0);
    // Sydney day before DST 2026-10-03 sunrise ~ 5:30 AM AEST (was 6:30 AM before fix)
    near(sunriseSunset('2026-10-03', -33.87, 151.21, 'Australia/Sydney').sunrise, 5, 30);
    expect(zoneOffsetHours('2026-01-15', 'Pacific/Auckland')).toBe(13);
    expect(zoneOffsetHours('2026-01-15', 'Pacific/Kiritimati')).toBe(14);
  });

  it('H10: planGear ignores orphaned shot diagrams whose shots were deleted', () => {
    const p = newProject('Film');
    p.shots = [{
      id: 'sh-keep', sceneId: 'sc1', order: 0, shotNumber: '1A', setup: '', name: '',
      subject: '', shotType: '', angle: '', lens: '', move: '', equipment: '',
      focus: '', lighting: '', sound: '', vfx: '', action: '', duration: '',
      priority: '', notes: '', quote: '', color: '',
    }];
    p.plans = [{
      id: 'pl1', sceneId: 'sc1', elements: [],
      shots: {
        'sh-keep': { elements: [{ id: 'e1', kind: 'light', label: 'Key', lightType: 'LED panel', x: 0, y: 0, rot: 0 }] },
        'sh-deleted': { elements: [{ id: 'e2', kind: 'light', label: 'Ghost', lightType: 'HMI 18K', x: 0, y: 0, rot: 0 }] },
      },
    } as ScenePlan];
    const items = planGear(p);
    expect(items.map((x) => x.name)).toEqual(['LED panel']);
  });

  it('H13: scenario numeric overrides take precedence over base formulas and sub-items', () => {
    const p = newProject('Film');
    const baseLine: BudgetLine = {
      id: 'l1', accountId: p.budget.accounts[0].id, description: 'UPM',
      qty: 1, qtyExpr: 'SHOOT_WEEKS + 4', units: 'weeks', x: 1, rate: 1000, fringeIds: [],
      items: [{ id: 'it1', description: 'Kit', qty: 1, rate: 500 }],
    };
    p.budget.lines = [baseLine];
    p.budget.scenarios = [{ id: 'sc1', name: 'Lean', overrides: { l1: { qty: 2, rate: 800 } }, added: [] }];
    const resolved = finalizeLines(scenarioLines(p.budget, p.budget.lines, 'sc1'), { SHOOT_WEEKS: 3 });
    expect(resolved[0].qty).toBe(2);
    expect(resolved[0].rate).toBe(800);
  });

  it('H15: AICP custom accounts are preserved through migrate without injecting 4600', () => {
    const p = newProject('Spot');
    const aicp = BUDGET_TEMPLATES.find((t) => t.accounts)!;
    p.budget.accounts = structuredClone(aicp.accounts!);
    p.budget.lines = templateLines(aicp, p.budget.accounts);
    const migrated = migrate(p);
    expect(migrated.budget.accounts.some((a) => a.code === '4600')).toBe(false);
    expect(migrated.budget.accounts[0].code).toBe('A');
  });

  it('H16: Gear CSV and Locations CSV hide financial columns when budget is hidden', () => {
    const p = newProject('Film');
    p.gear = [{ id: 'g1', name: 'Alexa', category: 'camera', qty: 1, source: 'rent', rate: 950, rateUnit: 'day', sceneIds: [] }];
    p.locations = [{ id: 'loc1', realName: 'Studio', setName: 'STAGE', address: '', feeAmount: 2500, feePer: 'day' }];
    const gHidden = gearCsv(p, false);
    expect(gHidden).not.toContain('950');
    expect(gHidden).not.toContain('Rate');
    expect(locationsCsv(p, false)).not.toContain('2500');
  });

  it('H17 & H18: PDF annotations handle non-WinAnsi characters and rotated pages cleanly', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 300]);
    page.setRotation(degrees(90));
    const src = new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' });
    const out = await annotatedPdf(src, [
      { kind: 'FreeText', page: 1, point: [100, 150], text: 'Approved ✓\n日本語', fontSize: 12, color: '#112233' },
      { kind: 'Signature', page: 1, point: [120, 100], text: 'Lévi ✓' },
      { kind: 'Text', page: 1, point: [50, 200], text: 'Note ✓', size: [150, 80] },
    ], []);
    expect(out.size).toBeGreaterThan(0);
    const reloaded = await PDFDocument.load(await out.arrayBuffer());
    expect(reloaded.getPageCount()).toBe(1);
  });

  it('Fountain BOM + two-space blank line inside dialogue round-trips cleanly', () => {
    const src = '\uFEFFTitle: Test\n\nINT. ROOM - DAY\n\nALICE\nFirst line\n  \nSecond line\n';
    const parsed = parseFountain(src);
    expect(parsed.titlePage?.title).toBe('Test');
    expect(parsed.lines.map((l) => [l.type, l.text])).toEqual([
      ['sceneHeading', 'INT. ROOM - DAY'],
      ['character', 'ALICE'],
      ['dialogue', 'First line'],
      ['dialogue', ''],
      ['dialogue', 'Second line'],
    ]);
    const exported = toFountain([{ type: 'character', text: 'alice' }, { type: 'dialogue', text: 'Hi' }, { type: 'lyric', text: 'La la' }]);
    expect(exported).toContain('ALICE\nHi\n~La la');
  });

  it('Expense parser handles comma decimals, dashes, and local dates', () => {
    expect(parseAmount('45,00')).toBe(45);
    expect(parseAmount('1.234,50')).toBe(1234.5);
    expect(parseAmount('$1,234.50')).toBe(1234.5);
    expect(Number.isNaN(parseAmount('-'))).toBe(true);
    expect(Number.isNaN(parseAmount('N/A'))).toBe(true);
    expect(normDate('Jan 15, 2026')).toBe('2026-01-15');
  });

  it('Overnight .ics events wrap past midnight, swapDays swaps call sheets, moveBanner appends cleanly', () => {
    const p = newProject('Night Film');
    const derived = derive(p.scriptDoc, false);
    const firstSceneId = derived.scenes[0]?.id ?? 'sc-1';
    p.schedule.days = [
      {
        id: 'd1', date: '2026-06-01',
        items: [
          { kind: 'scene', sceneId: firstSceneId },
          { kind: 'banner', id: 'b1', bannerKind: 'meal', title: 'Lunch', color: '#888', minutes: 60 },
          { kind: 'banner', id: 'b2', bannerKind: 'companyMove', title: 'Move', color: '#888', minutes: 30 },
        ],
        times: { generalCall: '18:00', wrap: '02:00' },
      },
      { id: 'd2', date: '2026-06-02', items: [], times: {} },
    ];
    p.events = [{ id: 'ev1', date: '2026-06-01', title: 'Night Shoot', start: '22:00', end: '02:00', color: '#000', kind: 'other' }];
    const ics = buildICS(p, derived);
    expect(ics).toContain('DTSTART:20260601T220000');
    expect(ics).toContain('DTEND:20260602T020000');
    expect(ics).toContain('DTSTART:20260601T180000');
    expect(ics).toContain('DTEND:20260602T020000');

    p.callSheets = { d1: autofillCallSheet(p, derived, p.schedule.days[0]) };
    p.callSheets.d1.quote = 'Day 1 special';
    swapDays(p.schedule, 'd1', 'd2', p);
    expect(p.callSheets.d2?.quote).toBe('Day 1 special');
    expect(p.callSheets.d1).toBeUndefined();

    moveBanner(p.schedule, 'b1', 'd2');
    expect(p.schedule.days[1].items.filter((x) => x.kind === 'banner').map((x) => x.id)).toEqual(['b2', 'b1']);
  });

  it('OpenPlot planSvg renders text labels and setup tab maps to settings access', () => {
    const { svg } = planSvg({
      id: 'p1', sceneId: 'sc1',
      elements: [{ id: 't1', kind: 'text', label: 'Kitchen entrance', x: 5, y: 5, rot: 0 }],
    });
    expect(svg).toContain('Kitchen entrance');
    expect(TAB_FOLLOWS.setup).toBe('settings');
  });
});
