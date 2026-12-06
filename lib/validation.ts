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

export const eventQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
  category: z
    .string()
    .trim()
    .max(40)
    .regex(/^[a-z0-9-]*$/, 'Invalid category')
    .optional()
    .default(''),
  city: z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-zA-Z .'-]*$/, 'Invalid city')
    .optional()
    .default(''),
  when: z.enum(['all', 'today', 'weekend', 'week', 'month']).optional().default('all'),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(24).optional().default(12),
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
