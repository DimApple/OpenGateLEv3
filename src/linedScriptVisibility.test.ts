import { afterEach, describe, expect, it } from 'vitest';
import { linedScriptVisible } from './ui/linedScriptVisibility';
afterEach(() => {
  localStorage.removeItem('slateline.planLinedScriptVisible');
  localStorage.removeItem('slateline.planShowScript');
});
describe('shot list lined screenplay visibility', () => {
  it('ignores both older saved hidden preferences in normal Shot List', () => {
    localStorage.setItem('slateline.planShowScript', 'false');
    localStorage.setItem('slateline.planLinedScriptVisible', 'false');
    expect(linedScriptVisible()).toBe(true);
    expect(linedScriptVisible(false)).toBe(true);
  });
  it('preserves the dedicated storyboard split and restores the script on return', () => {
    expect(linedScriptVisible(true)).toBe(false);
    expect(linedScriptVisible(false)).toBe(true);
  });
});
