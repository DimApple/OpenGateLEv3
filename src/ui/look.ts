import { useLayoutEffect } from 'react';
import { usePrefs } from '../prefs';
import { useNarrow, useTabletUp } from './responsive';
import { leviShellFor } from './workspaces';

/** Which look to show. The new look is the normal one; Settings → Appearance can go back to the old look.
 *  Phones have their own layout and no choice. */
export function useLook(): { film: boolean; canChoose: boolean } {
  const oldLook = usePrefs((s) => s.oldLook);
  const canChoose = leviShellFor(useNarrow(), useTabletUp());
  const film = canChoose && !oldLook;
  // Menus, windows and messages sit outside .film-look, so film.css also needs this on the page itself.
  useLayoutEffect(() => { document.documentElement.dataset.filmLook = String(film); }, [film]);
  return { film, canChoose };
}
