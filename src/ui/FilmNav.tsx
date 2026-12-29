import type { TabId } from '../App';

// Navigation for the new look: five words in the top bar, and a second row for the screens inside each.
// Every tab in the app belongs to exactly one group (Settings keeps its own button), so there is no "More" menu.

export interface FilmGroup { label: string; tabs: { id: TabId; label: string }[] }

export const FILM_GROUPS: FilmGroup[] = [
  { label: 'Script', tabs: [{ id: 'screenplay', label: 'Write' }, { id: 'breakdown', label: 'Tag' }] },
  { label: 'Shots', tabs: [{ id: 'storyboard', label: 'Picture' }, { id: 'designer', label: 'Floor plan' }, { id: 'shots', label: 'All shots' }] },
  { label: 'Shoot', tabs: [{ id: 'stripboard', label: 'Schedule' }, { id: 'callsheets', label: 'Call sheet' }, { id: 'sides', label: 'Sides' }, { id: 'scripty', label: 'Take log' }] },
  { label: 'Office', tabs: [{ id: 'docs', label: 'Documents' }, { id: 'paperwork', label: 'Cast and crew' }, { id: 'locations', label: 'Locations' }, { id: 'gear', label: 'Gear' }, { id: 'budget', label: 'Budget' }, { id: 'expenses', label: 'Expenses' }] },
  { label: 'Deliver', tabs: [{ id: 'reports', label: 'Deliver' }] },
];

type Hidden = (tab: string) => boolean;
/** Groups with only the tabs this person's share link allows. */
export function filmGroups(hidden: Hidden): FilmGroup[] {
  return FILM_GROUPS.map((g) => ({ ...g, tabs: g.tabs.filter((t) => !hidden(t.id)) })).filter((g) => g.tabs.length);
}
export const groupOf = (tab: string) => FILM_GROUPS.find((g) => g.tabs.some((t) => t.id === tab));

/** Where a group opens: the tab you last used in it, else its first one. */
export function groupTarget(g: FilmGroup, last: TabId[]): TabId {
  return [...last].reverse().find((t) => g.tabs.some((x) => x.id === t)) ?? g.tabs[0].id;
}

export function FilmNav({ tab, hidden, recent, onPick }: { tab: TabId; hidden: Hidden; recent: TabId[]; onPick: (tab: TabId) => void }) {
  const here = groupOf(tab)?.label;
  return (
    <nav className="film-nav" aria-label="Main">
      {filmGroups(hidden).map((g) => (
        <button key={g.label} type="button" aria-current={g.label === here ? 'page' : undefined}
          onClick={() => { if (g.label !== here) onPick(groupTarget(g, recent)); }}>{g.label}</button>
      ))}
    </nav>
  );
}

/** The screens inside the current group. Office keeps its own sidebar (it also holds Production templates). */
export function FilmSubnav({ tab, hidden, onPick }: { tab: TabId; hidden: Hidden; onPick: (tab: TabId) => void }) {
  const group = filmGroups(hidden).find((g) => g.tabs.some((t) => t.id === tab));
  if (!group || group.label === 'Office' || group.tabs.length < 2) return null;
  return (
    <nav className="film-subnav" aria-label={group.label}>
      {group.tabs.map((t) => <button key={t.id} type="button" aria-current={t.id === tab ? 'page' : undefined} onClick={() => onPick(t.id)}>{t.label}</button>)}
    </nav>
  );
}
