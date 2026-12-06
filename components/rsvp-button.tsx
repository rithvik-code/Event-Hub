'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarCheck, Check, Loader2, Lock, Mail, Ticket, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { UpgradeModal } from '@/components/upgrade-modal';

type RsvpStatus = 'GOING' | 'WAITLIST' | 'CANCELED' | null;

export function RsvpButton({
  eventSlug,
  capacity,
  goingCount,
  initialStatus,
  isAuthenticated,
  isPremium,
  isVerified,
  nextPath,
  devBilling,
  size = 'default',
  className,
}: {
  eventSlug: string;
  capacity: number | null;
  goingCount: number;
  initialStatus: RsvpStatus;
  isAuthenticated: boolean;
  isPremium: boolean;
  isVerified: boolean;
  nextPath: string;
  devBilling: boolean;
  size?: 'default' | 'lg' | 'sm';
  className?: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<RsvpStatus>(initialStatus);
  const [loading, setLoading] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  if (!isAuthenticated) {
    return (
      <Button
        size={size}
        className={className}
        onClick={() => router.push(`/login?next=${encodeURIComponent(nextPath)}`)}
      >
        <CalendarCheck className="size-4" /> Sign in to RSVP
      </Button>
    );
  }

  if (!isVerified) {
    return (
      <Button
        size={size}
        variant="outline"
        className={className}
        onClick={() => router.push('/account?verify=required')}
      >
        <Mail className="size-4" /> Verify email to RSVP
      </Button>
    );
  }

  if (!isPremium) {
    return (
      <>
        <Button size={size} className={className} onClick={() => setUpgradeOpen(true)}>
          <Lock className="size-4" /> RSVP with Premium
        </Button>
        <UpgradeModal
          open={upgradeOpen}
          onOpenChange={setUpgradeOpen}
          feature="rsvp"
          isAuthenticated
          devBilling={devBilling}
        />
      </>
    );
  }

  const isGoing = status === 'GOING';
  const isWaitlist = status === 'WAITLIST';
  const isFull = capacity !== null && goingCount >= capacity && !isGoing && !isWaitlist;

  async function toggle() {
    const nextAction = status ? 'CANCEL' : 'GOING';
    const optimistic: RsvpStatus = status ? null : isFull ? 'WAITLIST' : 'GOING';
    const previous = status;
    setStatus(optimistic);
    setLoading(true);

    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventSlug)}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: nextAction }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        status?: RsvpStatus;
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        setStatus(previous);
        if (response.status === 401) {
          router.push(`/login?next=${encodeURIComponent(nextPath)}`);
          return;
        }
        if (response.status === 403) {
          if (data.code === 'premium_required') setUpgradeOpen(true);
          else if (data.code === 'email_unverified') router.push('/account?verify=required');
          else toast.error(data.error ?? 'You cannot RSVP right now.');
          return;
        }
        toast.error(data.error ?? 'Could not update your RSVP.');
        return;
      }

      setStatus(data.status ?? null);
      if (optimistic === null) toast.success('RSVP canceled. Your spot is free for someone else.');
      else if (optimistic === 'WAITLIST') toast.success('You are on the waitlist. We will email you.');
      else toast.success('You are going! A reminder can be added from your dashboard.');
      router.refresh();
    } catch {
      setStatus(previous);
      toast.error('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button
        size={size}
        variant={isGoing || isWaitlist ? 'outline' : 'default'}
        className={className}
        onClick={toggle}
        disabled={loading}
        aria-pressed={Boolean(status)}
      >
        {loading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : isGoing ? (
          <Check className="size-4" />
        ) : isWaitlist ? (
          <Users className="size-4" />
        ) : isFull ? (
          <Ticket className="size-4" />
        ) : (
          <CalendarCheck className="size-4" />
        )}
        {isGoing
          ? 'Going · tap to cancel'
          : isWaitlist
            ? 'On the waitlist'
            : isFull
              ? 'Join waitlist'
              : 'RSVP'}
      </Button>
      <UpgradeModal
        open={upgradeOpen}
        onOpenChange={setUpgradeOpen}
        feature="rsvp"
        isAuthenticated
        devBilling={devBilling}
      />
    </>
  );
}
