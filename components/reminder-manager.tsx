'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Clock3, Loader2, Mail, Plus, Smartphone, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/empty-state';
import { formatEventDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

type EventOption = {
  id: string;
  slug: string;
  title: string;
  startAt: string;
  endAt: string;
  timezone: string;
};

type ReminderItem = {
  id: string;
  remindAt: string;
  channel: 'EMAIL' | 'PUSH';
  event: { id: string; slug: string; title: string; startAt: string; timezone: string };
};

function toLocalInput(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function ReminderManager({
  events,
  reminders,
  preselectedSlug,
}: {
  events: EventOption[];
  reminders: ReminderItem[];
  preselectedSlug?: string;
}) {
  const router = useRouter();
  const initialEvent =
    events.find((event) => event.slug === preselectedSlug) ?? events[0] ?? null;
  const [eventId, setEventId] = useState(initialEvent?.id ?? '');
  const [remindAt, setRemindAt] = useState(
    initialEvent ? toLocalInput(new Date(new Date(initialEvent.startAt).getTime() - 86_400_000)) : '',
  );
  const [channel, setChannel] = useState<'EMAIL' | 'PUSH'>('EMAIL');
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  function onEventChange(nextId: string) {
    setEventId(nextId);
    const event = events.find((item) => item.id === nextId);
    if (event) {
      setRemindAt(toLocalInput(new Date(new Date(event.startAt).getTime() - 86_400_000)));
    }
  }

  async function addReminder(formEvent: React.FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (!eventId || !remindAt) {
      toast.error('Choose an event and a reminder time.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          remindAt: new Date(remindAt).toISOString(),
          channel,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
      if (!response.ok) {
        if (response.status === 403) {
          router.push('/pricing?locked=reminders');
          return;
        }
        toast.error(data.error ?? 'Could not add the reminder.');
        return;
      }
      toast.success(
        channel === 'EMAIL'
          ? 'Reminder saved. We will email you.'
          : 'Push reminder saved for the installed app.',
      );
      router.refresh();
    } catch {
      toast.error('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function removeReminder(id: string) {
    setDeleting(id);
    try {
      const response = await fetch(`/api/reminders/${id}`, { method: 'DELETE' });
      if (!response.ok) {
        toast.error('Could not remove the reminder.');
        return;
      }
      toast.success('Reminder removed.');
      router.refresh();
    } catch {
      toast.error('Network error. Please try again.');
    } finally {
      setDeleting(null);
    }
  }

  if (!events.length) {
    return (
      <EmptyState
        icon={<Bell className="size-6" />}
        title="RSVP first, then remind yourself"
        description="Reminders live on events you are going to. Find something good and claim a spot."
        actionLabel="Browse events"
        actionHref="/events"
      />
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
      <form onSubmit={addReminder} className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <h2 className="text-lg">Add a reminder</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick one of your upcoming RSVPs. Times are in your device’s timezone.
        </p>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="reminder-event" className="text-sm font-medium">
              Event
            </label>
            <select
              id="reminder-event"
              value={eventId}
              onChange={(event) => onEventChange(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.title} · {formatEventDateTime(event.startAt, event.timezone)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="reminder-time" className="text-sm font-medium">
              Remind me at
            </label>
            <input
              id="reminder-time"
              type="datetime-local"
              value={remindAt}
              min={toLocalInput(new Date())}
              onChange={(event) => setRemindAt(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            />
          </div>

          <fieldset>
            <legend className="text-sm font-medium">Channel</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <label
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm transition-colors',
                  channel === 'EMAIL' ? 'border-primary bg-primary-soft/60' : 'hover:bg-secondary/50',
                )}
              >
                <input
                  type="radio"
                  name="channel"
                  value="EMAIL"
                  checked={channel === 'EMAIL'}
                  onChange={() => setChannel('EMAIL')}
                  className="sr-only"
                />
                <Mail className="size-4 text-primary" /> Email
              </label>
              <label
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm transition-colors',
                  channel === 'PUSH' ? 'border-primary bg-primary-soft/60' : 'hover:bg-secondary/50',
                )}
              >
                <input
                  type="radio"
                  name="channel"
                  value="PUSH"
                  checked={channel === 'PUSH'}
                  onChange={() => setChannel('PUSH')}
                  className="sr-only"
                />
                <Smartphone className="size-4 text-primary" /> Push
              </label>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Push reminders require the installed PWA and notification permission. Email is the
              reliable fallback.
            </p>
          </fieldset>

          <Button type="submit" className="w-full gap-2" disabled={loading}>
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Save reminder
          </Button>
        </div>
      </form>

      <section aria-labelledby="reminder-list">
        <h2 id="reminder-list" className="text-lg">
          Scheduled reminders
        </h2>
        <div className="mt-4 space-y-2">
          {reminders.length ? (
            reminders.map((reminder) => (
              <div
                key={reminder.id}
                className="flex items-start gap-3 rounded-xl border bg-card p-4 shadow-soft"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  {reminder.channel === 'EMAIL' ? <Mail className="size-4" /> : <Smartphone className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{reminder.event.title}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock3 className="size-3" />
                      {formatEventDateTime(reminder.remindAt)} (your time)
                    </span>
                    <Badge variant={reminder.channel === 'EMAIL' ? 'secondary' : 'default'} className="px-2 py-0 text-[10px]">
                      {reminder.channel === 'EMAIL' ? 'Email' : 'Push'}
                    </Badge>
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove reminder for ${reminder.event.title}`}
                  onClick={() => removeReminder(reminder.id)}
                  disabled={deleting === reminder.id}
                  className="text-muted-foreground hover:text-danger"
                >
                  {deleting === reminder.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                </Button>
              </div>
            ))
          ) : (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              No reminders yet. Add one on the left — we will only send what you asked for.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
