import { describe, expect, it } from 'vitest';
import { datedFileName, safeName } from './io/files';

describe('call sheet file names', () => {
  it('turns typographic dashes into hyphens (an en dash made Chrome save as "download")', () => {
    expect(safeName('Call sheet – Day 1')).toBe('Call sheet - Day 1');
    expect(safeName('A — B')).toBe('A - B');
  });
  it('puts the ISO date first', () => {
    expect(datedFileName('Call sheet – Day 1', '2027-01-04', 'pdf')).toBe('2027-01-04 Call sheet - Day 1.pdf');
  });
  it("doesn't add the date twice", () => {
    expect(datedFileName('2027-01-04 Call sheet', '2027-01-04', 'pdf')).toBe('2027-01-04 Call sheet.pdf');
  });
});

describe('every export gets the ISO date in front', () => {
  it('adds today in front of a plain name', async () => {
    const { dated } = await import('./io/files');
    const { todayISO } = await import('./model/dates');
    expect(dated('The Last Reel - stripboard.pdf')).toBe(`${todayISO()} The Last Reel - stripboard.pdf`);
  });
  it('leaves a name that already starts with a date (call sheets carry their shoot date)', async () => {
    const { dated } = await import('./io/files');
    expect(dated('2027-01-04 Call sheet - Day 1.pdf')).toBe('2027-01-04 Call sheet - Day 1.pdf');
  });
});
