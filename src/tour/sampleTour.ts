// The guided tour of the sample production: the sections in pipeline order, stopping at each
// deliberate problem the sample has, to say why the warning appears and how to fix it. Offered when
// the sample opens (and in Help); never automatic.

export interface TourStep {
  id: string;
  /** The tab it opens. */
  tab: string;
  title: string;
  body: string;
  /** What to highlight once the tab is open (CSS selector); the step still works without it. */
  anchor?: string;
  /** Opens a view inside the tab (Cast & crew's list). */
  view?: { paperwork?: 'people' | 'docs' };
  /** Marks a deliberate problem in the sample. */
  problem?: boolean;
}

export const SAMPLE_TOUR: TourStep[] = [
  { id: 'welcome', tab: 'screenplay', title: 'The Last Reel', body: 'An 11-page short, filled in across every section, with a few problems left in on purpose. This tour walks the sections in production order and stops at each problem: why the warning appears, and how you’d fix it.', anchor: '.script-editor, .ProseMirror' },
  { id: 'breakdown', tab: 'breakdown', title: 'Breakdown', body: 'Every scene is tagged: props, vehicles, the dog, extras, stunts. Tags feed the shot list, the schedule and the budget, so you only enter things once.' },
  { id: 'openplot', tab: 'designer', title: 'OpenPlot', body: 'Scene 17 has a lighting, camera and blocking floor plan. Drag lights, walls and cameras to plan coverage before shoot day.' },
  { id: 'stripboard', tab: 'stripboard', title: 'Stripboard', body: 'Three shoot days plus a pickup day for the diner. Drag strips to reorder; the cast’s work days, call sheets and the budget follow the schedule.' },
  { id: 'taft', tab: 'paperwork', view: { paperwork: 'people' }, problem: true, title: 'Problem: Taft-Hartley', anchor: '.license-warnings', body: 'This is a SAG-AFTRA show, and one actor isn’t marked as union. Either they join or you file a Taft-Hartley report for them. Fix: open their name in Cast & crew and set their union, or file the report.' },
  { id: 'release', tab: 'callsheets', problem: true, title: 'Problem: a missing release', anchor: '.cs-note.warn, p.warn.cs-note', body: 'Someone on this call sheet hasn’t signed their release. Fix: get it signed before the day, and upload the signed copy under their name in Cast & crew.' },
  { id: 'location', tab: 'locations', problem: true, title: 'Problem: a fourth location', body: 'Rosie’s Diner was added in a later draft: a fourth location and a pickup day, each costing money. On a project started from a budget, Write → Limits warns when a scene adds a location you didn’t plan for.' },
  { id: 'scripty', tab: 'scripty', title: 'Take Logger', body: 'Log takes on set by scene, shot, take, sync/MOS audio, notes and Good/Bad/Circle — then export a clean Take Log PDF or CSV.' },
  { id: 'budget', tab: 'budget', title: 'Budget', anchor: '.cap-bar', body: 'Lines follow the breakdown and the schedule; deal memos set the rates. The bar on top compares the total with the cap. Try the versions: Micro-Budget has no stunts allowed.' },
  { id: 'end', tab: 'budget', title: 'That’s the tour', body: 'Everything here is made up, so change or delete anything. To start your own: Home → New screenplay, Import a screenplay, or Start from a budget. Help (?) has the FAQ and this tour.' },
];
