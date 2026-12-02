import { describe, expect, it } from 'vitest';
import { FILM_LESSONS, LESSON_CATEGORIES, filterFilmLessons } from './reference/filmLessons';
describe('Home filmmaking references', () => {
  it('has unique HTTPS links to the original providers', () => {
    expect(new Set(FILM_LESSONS.map(l => l.url)).size).toBe(FILM_LESSONS.length);
    expect(FILM_LESSONS.every(l => { const u = new URL(l.url); return u.protocol === 'https:' && ['www.youtube.com','www.studiobinder.com'].includes(u.hostname); })).toBe(true);
  });
  it('searches and filters every category', () => {
    expect(filterFilmLessons('  CAMERA ', 'Cinematography').length).toBeGreaterThan(2);
    expect(filterFilmLessons('camera', 'Lighting')).toEqual([]);
    expect(filterFilmLessons('', 'All')).toEqual(FILM_LESSONS);
    expect(LESSON_CATEGORIES.every(c => filterFilmLessons('', c).length > 0)).toBe(true);
  });
});
