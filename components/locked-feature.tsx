'use client';

import { useState } from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UpgradeModal } from '@/components/upgrade-modal';
import { cn } from '@/lib/utils';

export function LockedFeature({
  title,
  description,
  feature,
  isAuthenticated,
  devBilling = false,
  children,
  className,
  height = 'min-h-[260px]',
}: {
  title: string;
  description: string;
  feature?: string;
  isAuthenticated: boolean;
  devBilling?: boolean;
  children?: React.ReactNode;
  className?: string;
  height?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className={cn('relative overflow-hidden rounded-2xl border bg-card', height, className)}>
        {children ? (
          <div className="pointer-events-none select-none blur-[6px]" aria-hidden="true">
            {children}
          </div>
        ) : (
          <div className="pointer-events-none select-none blur-[6px]" aria-hidden="true">
            <div className="space-y-4 p-7">
              <div className="h-5 w-28 rounded-full bg-primary/20" />
              <div className="h-8 w-3/4 rounded-lg bg-foreground/15" />
              <div className="h-4 w-full rounded bg-foreground/10" />
              <div className="h-4 w-5/6 rounded bg-foreground/10" />
              <div className="grid grid-cols-3 gap-3 pt-4">
                <div className="h-24 rounded-xl bg-foreground/10" />
                <div className="h-24 rounded-xl bg-foreground/10" />
                <div className="h-24 rounded-xl bg-foreground/10" />
              </div>
            </div>
          </div>
        )}
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-t from-background via-background/70 to-background/20 p-5">
          <div className="max-w-sm text-center">
            <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-vip-soft text-vip">
              <Lock className="size-5" />
            </span>
            <h3 className="mt-3 text-lg font-semibold">{title}</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
            <Button className="mt-4 gap-2" onClick={() => setOpen(true)}>
              <Sparkles className="size-4" /> Unlock with Premium
            </Button>
          </div>
        </div>
      </div>
      <UpgradeModal
        open={open}
        onOpenChange={setOpen}
        feature={feature}
        isAuthenticated={isAuthenticated}
        devBilling={devBilling}
      />
    </>
  );
}
