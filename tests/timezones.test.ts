import { describe, expect, it } from 'vitest';
import { timezoneForCity } from '@/lib/timezones';

describe('timezoneForCity', () => {
  it('resolves Indian cities to Asia/Kolkata', () => {
    expect(timezoneForCity('Bengaluru')).toBe('Asia/Kolkata');
    expect(timezoneForCity('Mumbai')).toBe('Asia/Kolkata');
    expect(timezoneForCity('new delhi')).toBe('Asia/Kolkata');
    expect(timezoneForCity('  Chennai  ')).toBe('Asia/Kolkata');
  });

  it('resolves the demo US cities', () => {
    expect(timezoneForCity('Portland')).toBe('America/Los_Angeles');
    expect(timezoneForCity('New York')).toBe('America/New_York');
    expect(timezoneForCity('Chicago')).toBe('America/Chicago');
  });

  it('falls back to the app default for unknown or missing cities', () => {
    expect(timezoneForCity('Atlantis')).toBe('America/Los_Angeles');
    expect(timezoneForCity('')).toBe('America/Los_Angeles');
    expect(timezoneForCity(null)).toBe('America/Los_Angeles');
    expect(timezoneForCity(undefined)).toBe('America/Los_Angeles');
  });

  it('is case and whitespace insensitive', () => {
    expect(timezoneForCity('  BENGALURU ')).toBe('Asia/Kolkata');
  });
});
