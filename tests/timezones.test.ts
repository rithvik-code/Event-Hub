import { describe, expect, it } from 'vitest';
import { timezoneForCity } from '@/lib/timezones';
import { groupByLocalDay } from '@/lib/format';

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

describe('groupByLocalDay', () => {
  it('merges a day that appears again later in the list', () => {
    const groups = groupByLocalDay(
      [
        { id: 'a', at: '2026-12-09T00:00:00Z' },
        { id: 'b', at: '2026-12-10T00:00:00Z' },
        { id: 'c', at: '2026-12-09T12:00:00Z' },
      ],
      (item) => item.at,
      'UTC',
    );

    expect(groups).toHaveLength(2);
    expect(groups[0]?.key).toBe('2026-12-09');
    expect(groups[0]?.items.map((item) => item.id)).toEqual(['a', 'c']);
    expect(new Set(groups.map((group) => group.key)).size).toBe(groups.length);
  });

  it('uses one timezone for every key so interleaved cities cannot collide', () => {
    // These are the same instants that previously produced duplicate keys when
    // each event was grouped in its own timezone.
    const groups = groupByLocalDay(
      [
        { id: 'delhi', at: '2026-12-09T00:30:00Z' },
        { id: 'portland', at: '2026-12-09T03:30:00Z' },
        { id: 'hyderabad', at: '2026-12-10T00:15:00Z' },
        { id: 'portland-2', at: '2026-12-10T02:00:00Z' },
      ],
      (item) => item.at,
      'Asia/Kolkata',
    );

    expect(groups.map((group) => group.key)).toEqual(['2026-12-09', '2026-12-10']);
    expect(new Set(groups.map((group) => group.key)).size).toBe(groups.length);
  });
});
