import { z } from 'zod';
import type { IngestCategorySlug, SourceKind } from '@/lib/ingest/types';

export const ingestCategorySchema = z.enum([
  'music',
  'tech',
  'wellness',
  'food',
  'arts',
  'community',
]);

export const apiSourceConfigSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMiles: z.number().int().min(1).max(100).default(25),
  keyword: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  region: z.string().trim().max(40).optional(),
});

export const icsSourceConfigSchema = z.object({
  feedUrl: z.string().url().max(500),
  city: z.string().trim().min(1).max(80),
  region: z.string().trim().max(40).default(''),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  category: ingestCategorySchema.optional(),
  timezone: z.string().trim().max(64).optional(),
});

export type ApiSourceConfig = z.infer<typeof apiSourceConfigSchema>;
export type IcsSourceConfig = z.infer<typeof icsSourceConfigSchema>;
export type SourceConfig = ApiSourceConfig | IcsSourceConfig;

export function parseSourceConfig(
  kind: SourceKind,
  config: unknown,
): { kind: 'ICS'; config: IcsSourceConfig } | { kind: 'API'; config: ApiSourceConfig } {
  if (kind === 'ICS') {
    return { kind: 'ICS', config: icsSourceConfigSchema.parse(config) };
  }
  return { kind: 'API', config: apiSourceConfigSchema.parse(config) };
}

export function sourceConfigSummary(kind: SourceKind, config: unknown): string {
  try {
    if (kind === 'ICS') {
      const parsed = icsSourceConfigSchema.parse(config);
      return `${parsed.feedUrl} · ${parsed.city}`;
    }
    const parsed = apiSourceConfigSchema.parse(config);
    return `${parsed.lat.toFixed(3)}, ${parsed.lng.toFixed(3)} · ${parsed.radiusMiles} mi${
      parsed.keyword ? ` · “${parsed.keyword}”` : ''
    }`;
  } catch {
    return 'Invalid configuration';
  }
}

export function isIcsCategory(value: string | null | undefined): value is IngestCategorySlug {
  return Boolean(value && ingestCategorySchema.safeParse(value).success);
}
