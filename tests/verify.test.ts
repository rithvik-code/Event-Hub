import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: {} }));
vi.mock('@/lib/ingest/run', () => ({ syncSource: vi.fn() }));

import { needsVerification, nextVerificationDue } from '@/lib/ingest/verify';

const NOW = new Date('2026-06-01T12:00:00.000Z');
const hours = (value: number) => value * 3_600_000;
const days = (value: number) => value * 86_400_000;

describe('adaptive verification cadence', () => {
  it('checks an event happening today again within six hours', () => {
    const due = nextVerificationDue(new Date(NOW.getTime() + hours(10)), NOW);
    expect(due.getTime() - NOW.getTime()).toBe(hours(6));
  });

  it('checks this week\u2019s events daily', () => {
    const due = nextVerificationDue(new Date(NOW.getTime() + days(3)), NOW);
    expect(due.getTime() - NOW.getTime()).toBe(days(1));
  });

  it('checks this month\u2019s events every three days', () => {
    const due = nextVerificationDue(new Date(NOW.getTime() + days(20)), NOW);
    expect(due.getTime() - NOW.getTime()).toBe(days(3));
  });

  it('checks distant events weekly', () => {
    const due = nextVerificationDue(new Date(NOW.getTime() + days(90)), NOW);
    expect(due.getTime() - NOW.getTime()).toBe(days(7));
  });

  it('verifies anything never checked, and re-checks once the interval elapses', () => {
    expect(needsVerification({ startAt: new Date(NOW.getTime() + days(2)), lastVerifiedAt: null }, NOW)).toBe(
      true,
    );
    expect(
      needsVerification(
        { startAt: new Date(NOW.getTime() + days(2)), lastVerifiedAt: new Date(NOW.getTime() - hours(2)) },
        NOW,
      ),
    ).toBe(false);
    expect(
      needsVerification(
        { startAt: new Date(NOW.getTime() + days(2)), lastVerifiedAt: new Date(NOW.getTime() - days(2)) },
        NOW,
      ),
    ).toBe(true);
  });
});
