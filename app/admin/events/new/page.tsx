import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { AdminEventForm } from '@/components/admin-event-form';
import { getCategoriesAndVenues } from '@/lib/events';
import { requireAdminPage } from '@/lib/guards';

export const metadata: Metadata = {
  title: 'New event',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function NewEventPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdminPage();
  const params = await searchParams;
  const error = first(params.error);
  const { categories, venues } = await getCategoriesAndVenues();

  return (
    <div className="container-page py-10 sm:py-12">
      <Link
        href="/admin"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Admin
      </Link>
      <h1 className="mt-4 text-3xl">Create an event</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Drafts are never shown publicly. VIP events are filtered server-side for free accounts.
      </p>
      {error ? (
        <div className="mt-4 rounded-xl border border-danger/20 bg-danger-soft/60 p-3 text-sm text-danger">
          {error}
        </div>
      ) : null}
      <div className="mt-6 rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <AdminEventForm categories={categories} venues={venues} />
      </div>
    </div>
  );
}
