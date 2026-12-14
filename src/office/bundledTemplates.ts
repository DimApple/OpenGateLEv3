import type { Template } from './templates';
import { readClearanceTemplates } from './clearanceTemplates';
import { readProductionFormPack } from './productionFormPack';
import packUrl from './lacc-personal.zip?url';
import wanderingRoseUrl from './wandering-rose-forms.zip?url';

// Personal development build only. Remove the LACC asset before public redistribution without permission.
let pending: Promise<Template[]> | undefined;
export function loadBundledTemplates(): Promise<Template[]> {
  if (!pending) pending = Promise.all([
    fetch(packUrl).then(async (response) => {
      if (!response.ok) throw new Error('Could not load bundled clearance templates.');
      return (await readClearanceTemplates(await response.blob())).map((t) => ({
        ...t,
        badge: 'LACC / Clearance',
        source: 'LACC Cinema & Television — Producer’s Toolkit (personal build; redistribution permission not established). https://lacccinematv.com/toolkits/producer',
      }));
    }),
    fetch(wanderingRoseUrl).then(async (response) => {
      if (!response.ok) throw new Error('Could not load Wandering Rose production forms.');
      return readProductionFormPack(await response.blob());
    }),
  ]).then(([lacc, wanderingRose]) => [...wanderingRose, ...lacc]).catch((error) => { pending = undefined; throw error; });
  return pending;
}
const replaced: Record<string,string> = {'deal-memo':'lacc-crew-deal-memo','location-agreement':'lacc-location-agreement','talent':'lacc-talent-release','appearance':'lacc-appearance-release','clearance':'lacc-clearance-log'};
export function combineTemplates(starters: Template[], bundled: Template[], custom: Template[]): Template[] {
  const byId = new Map([...custom, ...bundled].map(t => [t.id,t]));
  return [...starters.filter(t => !byId.has(replaced[t.id])), ...byId.values()];
}
