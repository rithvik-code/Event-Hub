import type { Metadata } from 'next';
import { CloudDownload, Lock, Smartphone, WifiOff } from 'lucide-react';
import { OfflineManager } from '@/components/offline-manager';
import { getOfflineEvents } from '@/lib/events';
import { requirePremiumPage } from '@/lib/guards';

export const metadata: Metadata = {
  title: 'Offline sync',
  robots: { index: false, follow: false },
};

export default async function OfflinePage() {
  const { user } = await requirePremiumPage('offline', '/offline');
  const events = await getOfflineEvents(user.id);

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Offline</p>
          <h1 className="mt-2 text-3xl sm:text-4xl">Your week works without a signal.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Premium members can cache their upcoming RSVPs and saved events. The app shell, offline
            page, and your schedule stay available on the train, in the park, or in a basement venue.
          </p>
        </div>
      </div>

      <div className="mt-6">
        <OfflineManager initialEvents={events} />
      </div>

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {[
          {
            icon: <CloudDownload className="size-5" />,
            title: '1. Sync while online',
            body: 'We snapshot your RSVPs and saved events. Nothing else is stored.',
          },
          {
            icon: <WifiOff className="size-5" />,
            title: '2. Open it anywhere',
            body: 'The installed PWA opens the cached shell and schedule without a network.',
          },
          {
            icon: <Lock className="size-5" />,
            title: '3. Device-only and clearable',
            body: 'Offline data never goes to another user. Clear it in one tap on this page.',
          },
        ].map((item) => (
          <div key={item.title} className="rounded-2xl border bg-card p-5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
              {item.icon}
            </span>
            <h2 className="mt-3 text-sm font-semibold">{item.title}</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.body}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 flex items-start gap-2 rounded-xl border border-primary/15 bg-primary-soft/40 p-4 text-xs leading-5 text-muted-foreground">
        <Smartphone className="mt-0.5 size-4 shrink-0 text-primary" />
        Service workers and install prompts require HTTPS (or localhost) and a production build.
        In development, the page still shows sync status so you can verify the flow.
      </div>
    </div>
  );
}
