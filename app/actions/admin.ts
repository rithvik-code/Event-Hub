'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { fromZonedTime } from 'date-fns-tz';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireAdminPage } from '@/lib/guards';
import { adminEventSchema } from '@/lib/validation';
import { audit } from '@/lib/audit';
import { clientIpFromHeaders } from '@/lib/rate-limit';

async function context() {
  const headerList = await headers();
  return { ip: clientIpFromHeaders(headerList), userAgent: headerList.get('user-agent') };
}

function slugify(input: string) {
  return input
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 100);
}

async function uniqueSlug(preferred: string, eventId?: string) {
  const base = slugify(preferred) || `event-${Date.now().toString(36)}`;
  let candidate = base;
  let suffix = 2;
  for (;;) {
    const existing = await prisma.event.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing || existing.id === eventId) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

function parseForm(formData: FormData) {
  return adminEventSchema.safeParse({
    title: formData.get('title'),
    slug: formData.get('slug') ?? '',
    summary: formData.get('summary'),
    description: formData.get('description'),
    categoryId: formData.get('categoryId'),
    venueId: formData.get('venueId'),
    startAt: formData.get('startAt'),
    endAt: formData.get('endAt'),
    timezone: formData.get('timezone') ?? 'America/Los_Angeles',
    capacity: formData.get('capacity') ?? '',
    heroImageUrl: formData.get('heroImageUrl') ?? '',
    isVip: formData.get('isVip') === 'on',
    isPublished: formData.get('isPublished') === 'on',
  });
}

export async function createEventAction(formData: FormData) {
  const admin = await requireAdminPage();
  const parsed = parseForm(formData);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Check the event fields.';
    redirect(`/admin/events/new?error=${encodeURIComponent(message)}`);
  }

  const data = parsed.data;
  const slug = await uniqueSlug(data.slug || data.title);
  const startAt = fromZonedTime(data.startAt, data.timezone);
  const endAt = fromZonedTime(data.endAt, data.timezone);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    redirect('/admin/events/new?error=Choose+valid+start+and+end+times.');
  }

  const event = await prisma.event.create({
    data: {
      title: data.title,
      slug,
      summary: data.summary,
      description: data.description,
      categoryId: data.categoryId,
      venueId: data.venueId,
      startAt,
      endAt,
      timezone: data.timezone,
      capacity: data.capacity,
      heroImageUrl: data.heroImageUrl || null,
      isVip: data.isVip,
      isPublished: data.isPublished,
    },
    select: { id: true, slug: true, title: true },
  });

  const ctx = await context();
  await audit({
    actorUserId: admin.id,
    action: 'admin.event_created',
    targetType: 'event',
    targetId: event.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { slug: event.slug, isVip: data.isVip, isPublished: data.isPublished },
  });

  revalidatePath('/');
  revalidatePath('/events');
  revalidatePath('/calendar');
  revalidatePath(`/events/${event.slug}`);
  revalidatePath('/admin');
  redirect('/admin?created=1');
}

export async function updateEventAction(formData: FormData) {
  const admin = await requireAdminPage();
  const eventId = formData.get('eventId')?.toString() ?? '';
  if (!eventId) redirect('/admin?error=missing');

  const existing = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true, slug: true },
  });
  if (!existing) redirect('/admin?error=missing');

  const parsed = parseForm(formData);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Check the event fields.';
    redirect(`/admin/events/${eventId}/edit?error=${encodeURIComponent(message)}`);
  }

  const data = parsed.data;
  const slug = await uniqueSlug(data.slug || data.title, eventId);
  const startAt = fromZonedTime(data.startAt, data.timezone);
  const endAt = fromZonedTime(data.endAt, data.timezone);

  await prisma.event.update({
    where: { id: eventId },
    data: {
      title: data.title,
      slug,
      summary: data.summary,
      description: data.description,
      categoryId: data.categoryId,
      venueId: data.venueId,
      startAt,
      endAt,
      timezone: data.timezone,
      capacity: data.capacity,
      heroImageUrl: data.heroImageUrl || null,
      isVip: data.isVip,
      isPublished: data.isPublished,
    },
  });

  const ctx = await context();
  await audit({
    actorUserId: admin.id,
    action: 'admin.event_updated',
    targetType: 'event',
    targetId: eventId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { slug, isVip: data.isVip, isPublished: data.isPublished },
  });

  revalidatePath('/');
  revalidatePath('/events');
  revalidatePath('/calendar');
  revalidatePath(`/events/${existing.slug}`);
  revalidatePath(`/events/${slug}`);
  revalidatePath('/admin');
  redirect('/admin?saved=1');
}

export async function togglePublishAction(formData: FormData) {
  const admin = await requireAdminPage();
  const eventId = formData.get('eventId')?.toString() ?? '';
  const publish = formData.get('publish') === 'true';
  if (!eventId) redirect('/admin?error=missing');

  const event = await prisma.event.update({
    where: { id: eventId },
    data: { isPublished: publish },
    select: { id: true, slug: true, title: true },
  });

  const ctx = await context();
  await audit({
    actorUserId: admin.id,
    action: publish ? 'admin.event_published' : 'admin.event_unpublished',
    targetType: 'event',
    targetId: event.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { slug: event.slug },
  });

  revalidatePath('/');
  revalidatePath('/events');
  revalidatePath('/calendar');
  revalidatePath(`/events/${event.slug}`);
  revalidatePath('/admin');
  redirect('/admin?saved=1');
}

export async function deleteEventAction(formData: FormData) {
  const admin = await requireAdminPage();
  const eventId = formData.get('eventId')?.toString() ?? '';
  if (!eventId) redirect('/admin?error=missing');

  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true, slug: true, title: true },
  });
  if (!event) redirect('/admin?error=missing');

  try {
    await prisma.event.delete({ where: { id: eventId } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      redirect('/admin?error=delete');
    }
    throw error;
  }

  const ctx = await context();
  await audit({
    actorUserId: admin.id,
    action: 'admin.event_deleted',
    targetType: 'event',
    targetId: event.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { slug: event.slug, title: event.title },
  });

  revalidatePath('/');
  revalidatePath('/events');
  revalidatePath('/calendar');
  revalidatePath('/admin');
  redirect('/admin?deleted=1');
}
