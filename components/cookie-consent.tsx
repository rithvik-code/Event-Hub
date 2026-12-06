'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Cookie, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

const STORAGE_KEY = 'localhub:cookie-consent';

export function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(STORAGE_KEY)) setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);

  function choose(value: 'all' | 'essential') {
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* storage may be unavailable */
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie preferences"
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-2xl border bg-card p-4 shadow-lift sm:inset-x-4"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Cookie className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Cookies, but the useful kind</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            We use essential cookies to keep you signed in and optional analytics to improve the
            calendar. Read our{' '}
            <Link href="/cookies" className="font-medium text-primary underline underline-offset-2">
              cookie policy
            </Link>
            .
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => choose('all')}>
              Accept all
            </Button>
            <Button size="sm" variant="outline" onClick={() => choose('essential')}>
              Essential only
            </Button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => choose('essential')}
          className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label="Dismiss cookie banner"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
