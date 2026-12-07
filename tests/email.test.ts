import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  env: {
    RESEND_API_KEY: undefined as string | undefined,
    NODE_ENV: 'development' as string,
    EMAIL_FROM: 'Local-Event Hub <hello@example.com>',
  },
  send: vi.fn(),
  log: vi.fn(),
}));

vi.mock('@/lib/env', () => ({ getEnv: () => mocks.env }));
vi.mock('@/lib/logger', () => ({ log: mocks.log }));
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: mocks.send };
  },
}));

import { isEmailConfigured, sendEmail, sendVerificationEmail, verificationUrl } from '@/lib/email';

const input = {
  to: 'member@example.com',
  subject: 'Verify your email',
  html: '<p>Hello</p>',
  text: 'Hello',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.RESEND_API_KEY = undefined;
  mocks.env.NODE_ENV = 'development';
});

describe('sendEmail', () => {
  it('logs instead of sending when no key is configured in development', async () => {
    await expect(sendEmail(input)).resolves.toBe(true);

    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.log).toHaveBeenCalledWith(
      'info',
      'email.dev_console',
      expect.objectContaining({ to: 'member@example.com', subject: 'Verify your email' }),
    );
  });

  it('returns false in production when no key is configured', async () => {
    mocks.env.NODE_ENV = 'production';

    await expect(sendEmail(input)).resolves.toBe(false);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.log).toHaveBeenCalledWith(
      'warn',
      'email.not_configured',
      expect.objectContaining({ subject: 'Verify your email' }),
    );
  });

  it('sends through Resend when a key is configured', async () => {
    mocks.env.RESEND_API_KEY = 're_test_key';
    mocks.send.mockResolvedValue({ error: null });

    await expect(sendEmail(input)).resolves.toBe(true);

    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Local-Event Hub <hello@example.com>',
        to: 'member@example.com',
        subject: 'Verify your email',
      }),
    );
  });

  it('returns false and logs the provider error when delivery is rejected', async () => {
    mocks.env.RESEND_API_KEY = 're_test_key';
    mocks.send.mockResolvedValue({ error: { message: 'The domain is not verified.' } });

    await expect(sendEmail(input)).resolves.toBe(false);

    expect(mocks.log).toHaveBeenCalledWith(
      'error',
      'email.send_failed',
      expect.objectContaining({ providerError: 'The domain is not verified.' }),
    );
  });

  it('reports whether email delivery is configured', () => {
    expect(isEmailConfigured()).toBe(false);

    mocks.env.RESEND_API_KEY = 're_test_key';
    expect(isEmailConfigured()).toBe(true);
  });
});

describe('verification links', () => {
  it('builds the link from an explicit origin when one is supplied', () => {
    expect(verificationUrl('tok_123', 'http://192.168.1.20:3100')).toBe(
      'http://192.168.1.20:3100/verify-email?token=tok_123',
    );
  });

  it('includes a pasteable code and a 24 hour expiry in the message', async () => {
    await sendVerificationEmail('member@example.com', 'Ada Lovelace', 'tok_12345678901234567890');

    const call = mocks.log.mock.calls.find((entry) => entry[1] === 'email.dev_console');
    expect(call?.[2].text).toContain('tok_12345678901234567890');
    expect(call?.[2].text).toContain('24 hours');
  });
});
