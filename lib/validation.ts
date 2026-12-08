import { z } from 'zod';

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(254)
  .email('Enter a valid email address');

const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(200, 'Password is too long')
  .regex(/[a-zA-Z]/, 'Include at least one letter')
  .regex(/[0-9]/, 'Include at least one number');

export const signupSchema = z.object({
  name: z.string().trim().min(2, 'Tell us your name').max(80),
  email,
  password,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(200),
  next: z.string().max(500).optional(),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password,
});

export const resendVerificationSchema = z.object({ email });

export const accountProfileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  emailReminders: z.boolean(),
  productUpdates: z.boolean(),
});

export const deleteAccountSchema = z.object({
  confirmEmail: email,
});

export const rsvpActionSchema = z.object({
  action: z.enum(['GOING', 'CANCEL']),
});

export const reminderSchema = z.object({
  eventId: z.string().cuid(),
  remindAt: z.coerce.date().refine((date) => date.getTime() > Date.now() + 60_000, {
    message: 'Choose a time at least a minute in the future',
  }),
  channel: z.enum(['EMAIL', 'PUSH']),
});

export const checkoutSchema = z.object({
  interval: z.enum(['monthly', 'annual']),
});

export const upiPaymentSchema = z.object({
  plan: z.enum(['monthly', 'yearly']),
  utr: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{8,30}$/, 'Enter the 12-digit UPI reference number (UTR).'),
  payerNote: z.string().trim().max(200).optional().or(z.literal('')),
});

export const manualPaymentRejectSchema = z.object({
  paymentId: z.string().cuid(),
  reason: z.string().trim().min(3, 'Add a short reason').max(300),
});

export const manualPaymentApproveSchema = z.object({
  paymentId: z.string().cuid(),
});

const optionalCoordinate = (min: number, max: number) =>
  z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : value),
    z.coerce
      .number()
      .min(min, 'Coordinate is out of range')
      .max(max, 'Coordinate is out of range')
      .optional(),
  );

export const eventQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional().default(''),
    category: z
      .string()
      .trim()
      .max(40)
      .regex(/^[a-z0-9-]*$/, 'Invalid category')
      .optional()
      .default(''),
    subcategory: z.string().trim().max(60).optional().default(''),
    organiser: z.string().trim().max(120).optional().default(''),
    venue: z.string().trim().max(120).optional().default(''),
    city: z
      .string()
      .trim()
      .max(80)
      .regex(/^[a-zA-Z .'-]*$/, 'Invalid city')
      .optional()
      .default(''),
    when: z.enum(['all', 'today', 'tomorrow', 'weekend', 'week', 'month']).optional().default('all'),
    lat: optionalCoordinate(-90, 90),
    lng: optionalCoordinate(-180, 180),
    radius: z.preprocess(
      (value) => (value === '' || value === null || value === undefined ? undefined : value),
      z.coerce.number().min(1).max(100).optional().default(25),
    ),
    priceMin: z.preprocess(
      (value) => (value === '' || value === null || value === undefined ? undefined : value),
      z.coerce.number().min(0).max(1_000_000).optional(),
    ),
    priceMax: z.preprocess(
      (value) => (value === '' || value === null || value === undefined ? undefined : value),
      z.coerce.number().min(0).max(1_000_000).optional(),
    ),
    free: z.preprocess(
      (value) => value === '1' || value === 'true' || value === true,
      z.boolean().optional().default(false),
    ),
    availability: z
      .enum(['AVAILABLE', 'SOLD_OUT', 'WAITLIST', 'POSTPONED', 'CANCELLED', 'UNKNOWN'])
      .optional(),
    sort: z.enum(['soonest', 'nearest', 'cheapest', 'popular', 'recommended']).optional().default('soonest'),
    page: z.coerce.number().int().min(1).max(500).optional().default(1),
    pageSize: z.coerce.number().int().min(1).max(24).optional().default(12),
  })
  .superRefine((value, ctx) => {
    if ((value.lat === undefined) !== (value.lng === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide both lat and lng, or neither',
        path: ['lat'],
      });
    }
  });

export const EVENT_SOURCE_KINDS = ['TICKETMASTER', 'SEATGEEK', 'EVENTBRITE', 'ICS', 'DEVFOLIO'] as const;

export const INGEST_CATEGORIES = [
  'concerts',
  'music',
  'comedy',
  'theatre',
  'film',
  'hackathons',
  'tech',
  'workshops',
  'sports',
  'food',
  'nightlife',
  'arts',
  'wellness',
  'community',
  'kids',
  'networking',
] as const;

export const eventSourceSchema = z
  .object({
    name: z.string().trim().min(2, 'Give the source a name').max(80),
    kind: z.enum(EVENT_SOURCE_KINDS),
    city: z.string().trim().max(80).optional().default(''),
    region: z.string().trim().max(40).optional().default(''),
    lat: optionalCoordinate(-90, 90),
    lng: optionalCoordinate(-180, 180),
    radius: z.preprocess(
      (value) => (value === '' || value === null || value === undefined ? undefined : value),
      z.coerce.number().int().min(1).max(100).optional().default(25),
    ),
    keyword: z.string().trim().max(80).optional().default(''),
    feedUrl: z.string().trim().max(500).optional().default(''),
    category: z.enum(INGEST_CATEGORIES).optional().default('community'),
    timezone: z.string().trim().max(64).optional().default('America/Los_Angeles'),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'ICS') {
      if (!value.feedUrl) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'An ICS source needs a feed URL',
          path: ['feedUrl'],
        });
      } else if (!/^https:\/\//i.test(value.feedUrl)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Feed URLs must use HTTPS',
          path: ['feedUrl'],
        });
      }
      if (!value.city) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'An ICS source needs a city for its venues',
          path: ['city'],
        });
      }
      if ((value.lat === undefined) !== (value.lng === undefined)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Provide both lat and lng, or neither',
          path: ['lat'],
        });
      }
      return;
    }

    if (value.lat === undefined || value.lng === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Add the latitude and longitude to search around',
        path: ['lat'],
      });
    }
  });

export const calendarQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  view: z.enum(['month', 'week', 'list']).optional().default('month'),
  day: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
    .optional(),
});

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens');

export const adminEventSchema = z
  .object({
    title: z.string().trim().min(3).max(140),
    slug: slug.optional().or(z.literal('')),
    summary: z.string().trim().min(10).max(300),
    description: z.string().trim().min(20).max(20_000),
    categoryId: z.string().cuid(),
    venueId: z.string().cuid(),
    startAt: z.string().min(10).max(40),
    endAt: z.string().min(10).max(40),
    timezone: z.string().trim().min(3).max(64).default('America/Los_Angeles'),
    capacity: z
      .union([z.coerce.number().int().min(1).max(100_000), z.literal('')])
      .optional()
      .transform((value) => (value === '' || value === undefined ? null : Number(value))),
    heroImageUrl: z.union([z.string().trim().url(), z.literal('')]).optional(),
    isVip: z.coerce.boolean().optional().default(false),
    isPublished: z.coerce.boolean().optional().default(false),
  })
  .refine((value) => new Date(value.endAt).getTime() > new Date(value.startAt).getTime(), {
    message: 'End time must be after the start time',
    path: ['endAt'],
  });

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(20),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type AdminEventInput = z.infer<typeof adminEventSchema>;
