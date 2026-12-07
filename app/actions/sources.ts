'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireAdminPage, assertSameOriginAction } from '@/lib/guards';
import { eventSourceSchema } from '@/lib/validation';
import { audit } from '@/lib/audit';
import { checkRateLimit, clientIpFromHeaders, hashIdentity, RATE_LIMITS } from '@/lib/rate-limit';
import { syncAllSources, syncSource } from '@/lib/ingest/run';

async function context() {
  const headerList = await headers();
  return { ip: clientIpFromHeaders(headerList), userAgent: headerList.get('user-agent') };
}

function errorRedirect(message: string): never {
  redirect(`/admin/sources?error=${encodeURIComponent(message)}`);
}

async function enforceLimits(adminId: string, action: 'mutation' | 'sync') {
  const ctx = await context();
  const userLimit = action === 'sync' ? RATE_LIMITS.sourceSyncUser : RATE_LIMITS.adminMutation;
  const ipLimit = action === 'sync' ? RATE_LIMITS.sourceSyncIp : RATE_LIMITS.adminMutation;

  const [userLimitResult, ipLimitResult] = await Promise.all([
    checkRateLimit({ key: `admin:source:${action}:user:${adminId}`, ...userLimit }),
    checkRateLimit({
      key: `admin:source:${action}:ip:${hashIdentity(`ip:${ctx.ip}`)}`,
      ...ipLimit,
    }),
  ]);

  if (!userLimitResult.allowed || !ipLimitResult.allowed) {
    errorRedirect('Too many requests. Wait a moment and try again.');
  }
  return ctx;
}

function revalidateEventSurfaces() {
  revalidatePath('/');
  revalidatePath('/events');
  revalidatePath('/calendar');
  revalidatePath('/admin');
  revalidatePath('/admin/sources');
}

export async function createEventSourceAction(formData: FormData) {
  const admin = await requireAdminPage();
  await assertSameOriginAction();
  const ctx = await enforceLimits(admin.id, 'mutation');

  const parsed = eventSourceSchema.safeParse({
    name: formData.get('name'),
    kind: formData.get('kind'),
    city: formData.get('city') ?? '',
    region: formData.get('region') ?? '',
    lat: formData.get('lat') ?? '',
    lng: formData.get('lng') ?? '',
    radius: formData.get('radius') ?? '',
    keyword: formData.get('keyword') ?? '',
    feedUrl: formData.get('feedUrl') ?? '',
    category: formData.get('category') ?? 'community',
    timezone: formData.get('timezone') ?? 'America/Los_Angeles',
  });

  if (!parsed.success) {
    errorRedirect(parsed.error.issues[0]?.message ?? 'Check the source fields.');
  }

  const data = parsed.data;
  const config: Prisma.InputJsonValue =
    data.kind === 'ICS'
      ? {
          feedUrl: data.feedUrl,
          city: data.city,
          region: data.region,
          ...(data.lat !== undefined && data.lng !== undefined
            ? { lat: data.lat, lng: data.lng }
            : {}),
          category: data.category,
          timezone: data.timezone,
        }
      : data.kind === 'DEVFOLIO'
        ? { pages: 6, includeOnline: false }
        : {
            lat: data.lat as number,
            lng: data.lng as number,
            radiusMiles: data.radius,
            ...(data.keyword ? { keyword: data.keyword } : {}),
            ...(data.city ? { city: data.city } : {}),
            ...(data.region ? { region: data.region } : {}),
          };

  const source = await prisma.eventSource.create({
    data: {
      name: data.name,
      kind: data.kind,
      config,
    },
    select: { id: true, name: true, kind: true },
  });

  await audit({
    actorUserId: admin.id,
    action: 'admin.event_source_created',
    targetType: 'event_source',
    targetId: source.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { kind: source.kind, name: source.name },
  });

  revalidateEventSurfaces();
  redirect('/admin/sources?created=1');
}

export async function toggleEventSourceAction(formData: FormData) {
  const admin = await requireAdminPage();
  await assertSameOriginAction();
  const ctx = await enforceLimits(admin.id, 'mutation');

  const sourceId = formData.get('sourceId')?.toString() ?? '';
  const enabled = formData.get('enabled') === 'true';
  if (!sourceId) errorRedirect('Choose a source first.');

  const source = await prisma.eventSource
    .update({
      where: { id: sourceId },
      data: { enabled },
      select: { id: true, name: true },
    })
    .catch(() => null);
  if (!source) errorRedirect('That source could not be found.');

  await audit({
    actorUserId: admin.id,
    action: enabled ? 'admin.event_source_enabled' : 'admin.event_source_disabled',
    targetType: 'event_source',
    targetId: source.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { name: source.name },
  });

  revalidateEventSurfaces();
  redirect('/admin/sources?saved=1');
}

export async function deleteEventSourceAction(formData: FormData) {
  const admin = await requireAdminPage();
  await assertSameOriginAction();
  const ctx = await enforceLimits(admin.id, 'mutation');

  const sourceId = formData.get('sourceId')?.toString() ?? '';
  if (!sourceId) errorRedirect('Choose a source first.');

  const source = await prisma.eventSource.findUnique({
    where: { id: sourceId },
    select: { id: true, name: true, kind: true },
  });
  if (!source) errorRedirect('That source could not be found.');

  await prisma.$transaction([
    prisma.event.deleteMany({ where: { sourceId } }),
    prisma.eventSource.delete({ where: { id: sourceId } }),
  ]);

  await audit({
    actorUserId: admin.id,
    action: 'admin.event_source_deleted',
    targetType: 'event_source',
    targetId: source.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { name: source.name, kind: source.kind },
  });

  revalidateEventSurfaces();
  redirect('/admin/sources?deleted=1');
}

export async function syncEventSourceAction(formData: FormData) {
  const admin = await requireAdminPage();
  await assertSameOriginAction();
  const ctx = await enforceLimits(admin.id, 'sync');

  const sourceId = formData.get('sourceId')?.toString() ?? '';
  if (!sourceId) errorRedirect('Choose a source first.');

  const result = await syncSource(sourceId);

  await audit({
    actorUserId: admin.id,
    action: 'admin.event_source_synced',
    targetType: 'event_source',
    targetId: result.sourceId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: {
      ok: result.ok,
      fetched: result.fetched,
      created: result.created,
      updated: result.updated,
      skipped: result.skipped,
      error: result.error ? result.error.slice(0, 200) : null,
    },
  });

  revalidateEventSurfaces();

  if (!result.ok) {
    redirect(
      `/admin/sources?error=${encodeURIComponent(result.error ?? 'Sync failed.')}&source=${encodeURIComponent(
        result.sourceId,
      )}`,
    );
  }

  const query = new URLSearchParams({
    sync: 'ok',
    fetched: String(result.fetched),
    created: String(result.created),
    updated: String(result.updated),
    skipped: String(result.skipped),
  });
  redirect(`/admin/sources?${query.toString()}`);
}

export async function syncAllEventSourcesAction() {
  const admin = await requireAdminPage();
  await assertSameOriginAction();
  const ctx = await enforceLimits(admin.id, 'sync');

  const results = await syncAllSources();
  const totals = results.reduce(
    (acc, result) => ({
      fetched: acc.fetched + result.fetched,
      created: acc.created + result.created,
      updated: acc.updated + result.updated,
      skipped: acc.skipped + result.skipped,
      failed: acc.failed + (result.ok ? 0 : 1),
    }),
    { fetched: 0, created: 0, updated: 0, skipped: 0, failed: 0 },
  );

  await audit({
    actorUserId: admin.id,
    action: 'admin.event_sources_synced_all',
    targetType: 'event_source',
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { sources: results.length, ...totals },
  });

  revalidateEventSurfaces();

  const query = new URLSearchParams({
    sync: 'all',
    sources: String(results.length),
    fetched: String(totals.fetched),
    created: String(totals.created),
    updated: String(totals.updated),
    skipped: String(totals.skipped),
    failed: String(totals.failed),
  });
  redirect(`/admin/sources?${query.toString()}`);
}
