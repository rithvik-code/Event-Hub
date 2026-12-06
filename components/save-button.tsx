'use client';

import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const STORAGE_KEY = 'localhub:saved-events';

function readLocal(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function writeLocal(ids: string[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    /* storage may be blocked */
  }
}

export function SaveButton({
  eventId,
  isPremium,
  className,
}: {
  eventId: string;
  isPremium: boolean;
  className?: string;
}) {
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setSaved(readLocal().includes(eventId));
  }, [eventId]);

  async function toggle() {
    const next = !saved;
    setSaved(next);
    setLoading(true);

    const ids = readLocal();
    writeLocal(next ? [...ids, eventId] : ids.filter((id) => id !== eventId));

    if (isPremium) {
      try {
        const response = await fetch('/api/saved', {
          method: next ? 'POST' : 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId }),
        });
        if (!response.ok) throw new Error('sync failed');
        toast.success(next ? 'Saved to your list' : 'Removed from saved');
      } catch {
        setSaved(!next);
        writeLocal(next ? ids.filter((id) => id !== eventId) : [...ids, eventId]);
        toast.error('Could not sync your saved event. Try again.');
      } finally {
        setLoading(false);
      }
    } else {
      toast.success(next ? 'Saved on this device' : 'Removed from saved');
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from saved events' : 'Save event'}
      className={cn(
        'flex size-9 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white shadow-sm backdrop-blur-md transition hover:bg-black/55 focus-visible:ring-2 focus-visible:ring-white',
        className,
      )}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" />
      ) : saved ? (
        <BookmarkCheck className="size-4 fill-current" />
      ) : (
        <Bookmark className="size-4" />
      )}
    </button>
  );
}
