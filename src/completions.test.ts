import { describe, expect, it } from 'vitest';
import { completions } from './components/ScriptEditor';

describe('script autocomplete', () => {
  const names = ['LEWIS', "LEWIS'S VOICE", 'MAYA'];
  it('puts an exact name first so Enter keeps it (LEWIS vs LEWIS\'S VOICE)', () => {
    expect(completions(names, 'LEWIS')).toEqual(['LEWIS', "LEWIS'S VOICE"]);
  });
  it('offers longer names for a partial name', () => {
    expect(completions(names, 'LEW')).toEqual(['LEWIS', "LEWIS'S VOICE"]);
  });
  it('shows nothing when the typed name is complete and nothing longer exists', () => {
    expect(completions(names, 'MAYA')).toEqual([]);
    expect(completions(names, "LEWIS'S VOICE")).toEqual([]);
  });
});
