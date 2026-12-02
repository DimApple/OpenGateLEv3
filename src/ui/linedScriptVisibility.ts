// The normal Shot List always shows its lined screenplay. The dedicated
// Shot List + Storyboard split remains a separate two-pane layout. Old saved
// visibility preferences no longer hide the screenplay.
export function linedScriptVisible(split = false): boolean {
  return !split;
}
