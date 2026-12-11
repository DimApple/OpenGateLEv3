import { describe, expect, it } from 'vitest';
import { isValidTimeZone, sunriseSunset, zoneMismatchHours, zoneOffsetHours } from './schedule/callsheet';

// Sun times must be on the shoot location's clock, whatever time zone the computer is in
// (tests run with TZ=America/Toronto, see vite.config.ts). Reference values: NOAA solar calculator,
// rounded; the algorithm is good to about ±2 min.
const near = (got: number | null, h: number, m: number) => {
  expect(got).not.toBeNull();
  expect(Math.abs(got! - (h * 60 + m))).toBeLessThanOrEqual(3);
};

describe('sunrise/sunset use the location time zone', () => {
  it('Los Angeles in summer (PDT)', () => {
    const t = sunriseSunset('2026-06-21', 34.05, -118.24, 'America/Los_Angeles');
    near(t.sunrise, 5, 42); near(t.sunset, 20, 8);
  });
  it('London in winter (GMT)', () => {
    const t = sunriseSunset('2026-12-21', 51.51, -0.13, 'Europe/London');
    near(t.sunrise, 8, 4); near(t.sunset, 15, 54);
  });
  it('Sydney in January (AEDT, a day ahead of UTC)', () => {
    const t = sunriseSunset('2026-01-15', -33.87, 151.21, 'Australia/Sydney');
    near(t.sunrise, 5, 59); near(t.sunset, 20, 8);
  });
  it('Phoenix ignores daylight saving (MST all year)', () => {
    const t = sunriseSunset('2026-07-01', 33.45, -112.07, 'America/Phoenix');
    near(t.sunrise, 5, 21); near(t.sunset, 19, 42);
  });
  it('without a valid time zone, falls back to this computer (Toronto in tests), as before', () => {
    const blank = sunriseSunset('2026-06-21', 34.05, -118.24);
    near(blank.sunrise, 8, 42); // LA sunrise read on a Toronto clock: 3 hours later
    expect(sunriseSunset('2026-06-21', 34.05, -118.24, 'Not/AZone')).toEqual(blank);
    expect(sunriseSunset('2026-06-21', 34.05, -118.24, '')).toEqual(blank);
  });
  it('knows a time zone from a typo', () => {
    expect(isValidTimeZone('America/Los_Angeles')).toBe(true);
    expect(isValidTimeZone(' Europe/London ')).toBe(true);
    expect(isValidTimeZone('Los Angeles')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});

describe('spotting a time zone that does not fit the coordinates', () => {
  it('reads a zone\'s offset, with daylight saving', () => {
    expect(zoneOffsetHours('2026-06-21', 'America/Los_Angeles')).toBe(-7);
    expect(zoneOffsetHours('2026-12-21', 'America/Los_Angeles')).toBe(-8);
    expect(zoneOffsetHours('2026-01-15', 'Australia/Sydney')).toBe(11);
    expect(zoneOffsetHours('2026-06-21', 'Asia/Kolkata')).toBe(5.5);
  });
  it('flags LA coordinates with a New York zone, and the computer zone (Toronto in tests) when blank', () => {
    expect(zoneMismatchHours('2026-06-21', -118.24, 'America/New_York')).toBe(4);
    expect(zoneMismatchHours('2026-06-21', -118.24)).toBe(4);
  });
  it('accepts real zones, including ones that stray from their longitude', () => {
    expect(zoneMismatchHours('2026-06-21', -118.24, 'America/Los_Angeles')).toBeNull();
    expect(zoneMismatchHours('2026-06-21', -0.13, 'Europe/London')).toBeNull();
    expect(zoneMismatchHours('2026-07-01', -3.7, 'Europe/Madrid')).toBeNull();
    // Known false alarm: far-western China (Beijing time, ~3 h off the sun) gets the soft "check" note.
    expect(zoneMismatchHours('2026-01-15', 179, 'Pacific/Auckland')).toBeNull();
    expect(zoneMismatchHours('2026-06-21', 151.21, 'Australia/Sydney')).toBeNull();
  });
});
