'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UpgradeModal } from '@/components/upgrade-modal';

const DISMISS_KEY = 'localhub:upgrade-cta-dismissed';

export function UpgradeStickyCta({
  isAuthenticated,
  isPremium,
  devBilling,
}: {
  isAuthenticated: boolean;
  isPremium: boolean;
  devBilling: boolean;
}) {
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(true);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setDismissed(window.localStorage.getItem(DISMISS_KEY) === '1');
  }, []);

  if (!isAuthenticated || isPremium || dismissed) return null;
  if (['/pricing', '/login', '/signup', '/account', '/admin'].some((path) => pathname.startsWith(path))) {
    return null;
  }

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, '1');
    setDismissed(true);
  }

  return (
    <>
      <div className="fixed bottom-4 right-4 z-30 hidden max-w-xs items-start gap-3 rounded-2xl border bg-card/95 p-4 shadow-lift backdrop-blur sm:flex">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-vip-soft text-vip">
          <Sparkles className="size-4" />
        </span>
        <div className="pr-1">
          <p className="text-sm font-semibold">Get more out of your calendar</p>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
            RSVP, reminders, VIP events, and offline sync.
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <Button size="sm" onClick={() => setOpen(true)}>
              Try Premium free
            </Button>
            <Link href="/pricing" className="text-xs font-medium text-muted-foreground hover:text-foreground">
              Compare
            </Link>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss upgrade prompt"
          className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <UpgradeModal
        open={open}
        onOpenChange={setOpen}
        feature="default"
        isAuthenticated={isAuthenticated}
        devBilling={devBilling}
      />
    </>
  );
}
