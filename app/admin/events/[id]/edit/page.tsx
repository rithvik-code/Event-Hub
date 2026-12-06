import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { AdminEventForm } from '@/components/admin-event-form';
import { prisma } from '@/lib/db';
import { getCategoriesAndVenues } from '@/lib/events';
import { requireAdminPage } from '@/lib/guards';

export const metadata: Metadata = {
  title: 'Edit event',
  robots: { index: false, follow: false },
};

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function EditEventPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  await requireAdminPage();
  const { id } = await params;
  const query = await searchParams;
  const error = first(query.error);

  const event = await prisma.event.findUnique({ where: { id } });
  if (!event) notFound();

  const { categories, venues } = await getCategoriesAndVenues();

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Admin
        </Link>
        <Link
          href={`/events/${event.slug}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          View public page <ExternalLink className="size-3.5" />
        </Link>
      </div>
      <h1 className="mt-4 text-3xl">Edit event</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Changes are revalidated for browse, calendar, and detail pages immediately.
      </p>
      {error ? (
        <div className="mt-4 rounded-xl border border-danger/20 bg-danger-soft/60 p-3 text-sm text-danger">
          {error}
        </div>
      ) : null}
      <div className="mt-6 rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
        <AdminEventForm
          categories={categories}
          venues={venues}
          event={{
            id: event.id,
            title: event.title,
            slug: event.slug,
            summary: event.summary,
            description: event.description,
            categoryId: event.categoryId,
            venueId: event.venueId,
            startAt: event.startAt,
            endAt: event.endAt,
            timezone: event.timezone,
            capacity: event.capacity,
            heroImageUrl: event.heroImageUrl,
            isVip: event.isVip,
            isPublished: event.isPublished,
          }}
        />
      </div>
    </div>
  );
}
