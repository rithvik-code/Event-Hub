'use client';

import { useEffect, useState } from 'react';
import { Check, CloudDownload, Download, Loader2, RefreshCw, Smartphone, Trash2, Wifi, WifiOff, BellRing } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatEventDateTime } from '@/lib/format';
import type { EventCardData } from '@/lib/events';

const STORAGE_KEY = 'localhub:offline-schedule';
const CACHE_NAME = 'localhub-offline-v1';

type CachedSchedule = {
  syncedAt: string;
  events: EventCardData[];
};

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export function OfflineManager({ initialEvents }: { initialEvents: EventCardData[] }) {
  const [online, setOnline] = useState(true);
  const [cached, setCached] = useState<CachedSchedule | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [swReady, setSwReady] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [notificationState, setNotificationState] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('default');

  useEffect(() => {
    setOnline(navigator.onLine);
    setInstalled(window.matchMedia('(display-mode: standalone)').matches);
    if ('Notification' in window) setNotificationState(Notification.permission);

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setCached(JSON.parse(raw) as CachedSchedule);
    } catch {
      /* ignore corrupt cache */
    }

    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker
        .register('/sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(() => setSwReady(true))
        .catch(() => setSwReady(false));
    }

    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    const beforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener('beforeinstallprompt', beforeInstall as EventListener);

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('beforeinstallprompt', beforeInstall as EventListener);
    };
  }, []);

  async function syncNow() {
    if (!navigator.onLine) {
      toast.error('You are offline. Reconnect to sync.');
      return;
    }
    setSyncing(true);
    try {
      const response = await fetch('/api/offline/sync', { cache: 'no-store' });
      const data = (await response.json().catch(() => ({}))) as { events?: EventCardData[]; error?: string };
      if (!response.ok || !data.events) {
        toast.error(data.error ?? 'Could not sync your schedule.');
        return;
      }
      const payload: CachedSchedule = { syncedAt: new Date().toISOString(), events: data.events };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      setCached(payload);

      if ('caches' in window) {
        const cache = await caches.open(CACHE_NAME);
        await cache.addAll(['/', '/offline', '/offline-fallback.html']).catch(() => undefined);
      }
      toast.success(`Synced ${data.events.length} events for offline use.`);
    } catch {
      toast.error('Could not sync. Check your connection.');
    } finally {
      setSyncing(false);
    }
  }

  async function clearCache() {
    window.localStorage.removeItem(STORAGE_KEY);
    setCached(null);
    if ('caches' in window) {
      await caches.delete(CACHE_NAME).catch(() => undefined);
    }
    toast.success('Offline data cleared from this device.');
  }

  async function enableNotifications() {
    if (!('Notification' in window)) {
      toast.error('Notifications are not supported in this browser.');
      return;
    }
    const result = await Notification.requestPermission();
    setNotificationState(result);
    if (result === 'granted') toast.success('Notifications enabled for reminders.');
    else toast.error('Notifications were not enabled.');
  }

  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstalled(true);
      toast.success('Local-Event Hub installed.');
    }
    setInstallPrompt(null);
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatusCard
          icon={online ? <Wifi className="size-4" /> : <WifiOff className="size-4" />}
          label="Connection"
          value={online ? 'Online' : 'Offline'}
          tone={online ? 'success' : 'warning'}
        />
        <StatusCard
          icon={<CloudDownload className="size-4" />}
          label="Last sync"
          value={cached ? new Date(cached.syncedAt).toLocaleString() : 'Not yet'}
          tone={cached ? 'default' : 'muted'}
        />
        <StatusCard
          icon={<Check className="size-4" />}
          label="Cached events"
          value={String(cached?.events.length ?? 0)}
          tone="default"
        />
        <StatusCard
          icon={<Smartphone className="size-4" />}
          label="App install"
          value={installed ? 'Installed' : installPrompt ? 'Available' : swReady ? 'PWA ready' : 'Browser'}
          tone={installed ? 'success' : 'muted'}
        />
      </div>

      <div className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg">Your offline week</h2>
            <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">
              Sync your RSVPs and saved events. The data is stored on this device only and can be
              cleared at any time. Premium content is not available to free accounts, online or off.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={syncNow} disabled={syncing} className="gap-2">
              {syncing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Sync now
            </Button>
            <Button variant="outline" onClick={clearCache} disabled={!cached} className="gap-2">
              <Trash2 className="size-4" /> Clear
            </Button>
          </div>
        </div>

        {cached?.events.length ? (
          <div className="mt-5 space-y-2">
            {cached.events.slice(0, 8).map((event) => (
              <div key={event.id} className="flex items-center gap-3 rounded-xl border p-3">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: event.isVip ? 'hsl(var(--vip))' : event.category.color }}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{event.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatEventDateTime(event.startAt, event.timezone)} · {event.venue.name}
                  </p>
                </div>
                <Badge variant="secondary" className="shrink-0">
                  Cached
                </Badge>
              </div>
            ))}
            {cached.events.length > 8 ? (
              <p className="text-center text-xs text-muted-foreground">
                +{cached.events.length - 8} more events cached
              </p>
            ) : null}
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-dashed p-6 text-center">
            <CloudDownload className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">Nothing cached yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              You have {initialEvents.length} upcoming events ready to sync.
            </p>
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border bg-card p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <BellRing className="size-4 text-primary" /> Push notifications
          </h3>
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
            Get a notification before events you are going to. Requires the installed app and
            browser permission.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={enableNotifications}
            className="mt-3"
            disabled={notificationState === 'granted' || notificationState === 'denied'}
          >
            {notificationState === 'granted'
              ? 'Notifications enabled'
              : notificationState === 'denied'
                ? 'Blocked in browser settings'
                : 'Enable notifications'}
          </Button>
        </div>
        <div className="rounded-2xl border bg-card p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Download className="size-4 text-primary" /> Install the app
          </h3>
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
            Add Local-Event Hub to your home screen for faster access and offline support.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={installApp}
            className="mt-3"
            disabled={!installPrompt || installed}
          >
            {installed ? 'Already installed' : installPrompt ? 'Install app' : 'Use browser install menu'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function StatusCard({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone: 'success' | 'warning' | 'default' | 'muted';
}) {
  const tones = {
    success: 'bg-success-soft text-success',
    warning: 'bg-warning-soft text-warning',
    default: 'bg-primary-soft text-primary',
    muted: 'bg-secondary text-muted-foreground',
  };
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-soft">
      <span className={`flex size-8 items-center justify-center rounded-lg ${tones[tone]}`}>{icon}</span>
      <p className="mt-3 text-sm font-semibold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
