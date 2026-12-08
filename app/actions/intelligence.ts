'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { requireAdminPage, assertSameOriginAction } from '@/lib/guards';
import { audit } from '@/lib/audit';
import { mergeDuplicateEvents } from '@/lib/ingest/run';
import { verifyEvents } from '@/lib/ingest/verify';
import { checkRateLimit, clientIpFromHeaders, hashIdentity, RATE_LIMITS } from '@/lib/rate-limit';

async function context() {
  const headerList = await headers();
  return { ip: clientIpFromHeaders(headerList), userAgent: headerList.get('user-agent') };
}

function errorRedirect(message: string): never {
  redirect(`/admin/intelligence?error=${encodeURIComponent(message)}`);
}

async function enforceLimits(adminId: string) {
  const ctx = await context();
  const result = await checkRateLimit({
    key: `admin:intelligence:${adminId}:${hashIdentity(`ip:${ctx.ip}`)}`,
    ...RATE_LIMITS.adminMutation,
  });
  if (!result.allowed) errorRedirect('Too many requests. Wait a moment and try again.');
  return ctx;
}

function revalidateSurfaces() {
  revalidatePath('/');
  revalidatePath('/events');
  revalidatePath('/calendar');
  revalidatePath('/admin');
  revalidatePath('/admin/intelligence');
}

export async function mergeDuplicateAction(formData: FormData) {
  const admin = await requireAdminPage();
  await assertSameOriginAction();
  const ctx = await enforceLimits(admin.id);

  const candidateId = formData.get('duplicateId')?.toString() ?? '';
  if (!candidateId) errorRedirect('Choose a duplicate pair first.');

  const candidate = await prisma.duplicateCandidate.findUnique({
    where: { id: candidateId },
    select: { id: true, eventId: true, candidateId: true, confidence: true, reasons: true },
  });
  if (!candidate) errorRedirect('That duplicate pair no longer exists.');

  const merged = await mergeDuplicateEvents(
    candidate.eventId,
    candidate.candidateId,
    candidate.confidence,
    candidate.reasons,
    'Merged by admin review',
  );
  if (!merged) errorRedirect('Those events could not be merged.');

  await audit({
    actorUserId: admin.id,
    action: 'admin.duplicate_merged',
    targetType: 'event',
    targetId: candidate.eventId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { duplicateId: candidate.candidateId, confidence: candidate.confidence },
  });

  revalidateSurfaces();
  redirect('/admin/intelligence?saved=merged');
}

export async function rejectDuplicateAction(formData: FormData) {
  const admin = await requireAdminPage();
  await assertSameOriginAction();
  const ctx = await enforceLimits(admin.id);

  const candidateId = formData.get('duplicateId')?.toString() ?? '';
  if (!candidateId) errorRedirect('Choose a duplicate pair first.');

  const candidate = await prisma.duplicateCandidate
    .update({
      where: { id: candidateId },
      data: { status: 'REJECTED', reviewedAt: new Date() },
      select: { id: true, eventId: true, candidateId: true },
    })
    .catch(() => null);
  if (!candidate) errorRedirect('That duplicate pair no longer exists.');

  await audit({
    actorUserId: admin.id,
    action: 'admin.duplicate_rejected',
    targetType: 'event',
    targetId: candidate.eventId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { duplicateId: candidate.candidateId },
  });

  revalidateSurfaces();
  redirect('/admin/intelligence?saved=rejected');
}

export async function verifyEventsNowAction() {
  const admin = await requireAdminPage();
  await assertSameOriginAction();
  const ctx = await enforceLimits(admin.id);

  const result = await verifyEvents();

  await audit({
    actorUserId: admin.id,
    action: 'admin.events_verified',
    targetType: 'event',
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: {
      expired: result.expired,
      sources: result.synced.length,
      failed: result.synced.filter((run) => !run.ok).length,
    },
  });

  revalidateSurfaces();
  redirect(
    `/admin/intelligence?saved=verified&expired=${result.expired}&sources=${result.synced.length}`,
  );
}
