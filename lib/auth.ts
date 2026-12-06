import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import Google from 'next-auth/providers/google';
import { PrismaAdapter } from '@auth/prisma-adapter';
import { verify } from '@node-rs/argon2';
import { prisma } from '@/lib/db';
import { authConfig } from '@/auth.config';
import { getEnv, isGoogleConfigured } from '@/lib/env';
import { loginSchema } from '@/lib/validation';
import { checkRateLimit, clientIpFromHeaders, hashIdentity, RATE_LIMITS } from '@/lib/rate-limit';
import { audit } from '@/lib/audit';
import { log } from '@/lib/logger';

/**
 * A syntactically valid Argon2id hash used only to equalize timing when the
 * account does not exist. It does not correspond to any usable password.
 */
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$Pz4tzYrqT2oUqB2MuS9n5Q$pSXXQfg8ERbZZZMKjxLi8D/yJ/ieTQIdFaZasYIn2oY';

const providers = [
  Credentials({
    name: 'Email and password',
    credentials: {
      email: { label: 'Email', type: 'email' },
      password: { label: 'Password', type: 'password' },
    },
    async authorize(credentials, request) {
      const parsed = loginSchema.safeParse(credentials);
      if (!parsed.success) return null;

      const { email, password } = parsed.data;
      const headers = request?.headers ?? new Headers();
      const ip = clientIpFromHeaders(headers);
      const ipKey = hashIdentity(`ip:${ip}`);
      const accountKey = hashIdentity(`account:${email}`);

      const [ipLimit, accountLimit] = await Promise.all([
        checkRateLimit({ key: `login:ip:${ipKey}`, ...RATE_LIMITS.loginIp }),
        checkRateLimit({ key: `login:acct:${accountKey}`, ...RATE_LIMITS.loginAccount }),
      ]);

      if (!ipLimit.allowed || !accountLimit.allowed) {
        log('warn', 'auth.rate_limited', { account: accountKey });
        audit({
          action: 'auth.login_rate_limited',
          targetType: 'user',
          ip,
          userAgent: headers.get('user-agent'),
          metadata: { account: accountKey },
        });
        return null;
      }

      const user = await prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          name: true,
          image: true,
          role: true,
          passwordHash: true,
          emailVerifiedAt: true,
          sessionVersion: true,
        },
      });

      if (!user) {
        // Burn comparable time so a missing account is not distinguishable.
        await verify(DUMMY_HASH, password).catch(() => false);
        audit({
          action: 'auth.login_failed',
          targetType: 'user',
          ip,
          userAgent: headers.get('user-agent'),
          metadata: { account: accountKey, reason: 'no_account' },
        });
        return null;
      }

      if (!user.passwordHash) {
        await verify(DUMMY_HASH, password).catch(() => false);
        audit({
          actorUserId: user.id,
          action: 'auth.login_failed',
          targetType: 'user',
          targetId: user.id,
          ip,
          userAgent: headers.get('user-agent'),
          metadata: { account: accountKey, reason: 'passwordless_account' },
        });
        return null;
      }

      // Argon2id is the library default; hashes encode their own parameters.
      const valid = await verify(user.passwordHash, password).catch(() => false);

      if (!valid) {
        audit({
          actorUserId: user.id,
          action: 'auth.login_failed',
          targetType: 'user',
          targetId: user.id,
          ip,
          userAgent: headers.get('user-agent'),
          metadata: { account: accountKey, reason: 'bad_password' },
        });
        return null;
      }

      audit({
        actorUserId: user.id,
        action: 'auth.login_succeeded',
        targetType: 'user',
        targetId: user.id,
        ip,
        userAgent: headers.get('user-agent'),
      });

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        image: user.image,
        role: user.role,
        emailVerifiedAt: user.emailVerifiedAt,
        sessionVersion: user.sessionVersion,
      };
    },
  }),
];

if (isGoogleConfigured()) {
  const env = getEnv();
  providers.push(
    Google({
      clientId: env.GOOGLE_CLIENT_ID!,
      clientSecret: env.GOOGLE_CLIENT_SECRET!,
      allowDangerousEmailAccountLinking: false,
    }) as never,
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  providers,
  callbacks: {
    async signIn({ user, account }) {
      // OAuth providers (Google) verify ownership of the email address.
      if (account?.provider === 'google' && user.id) {
        await prisma.user
          .updateMany({
            where: { id: user.id, emailVerifiedAt: null },
            data: { emailVerifiedAt: new Date() },
          })
          .catch(() => undefined);
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role ?? 'USER';
        token.sessionVersion = user.sessionVersion ?? 0;
        token.emailVerifiedAt = user.emailVerifiedAt ? new Date(user.emailVerifiedAt).toISOString() : null;
      }

      const id = typeof token.id === 'string' ? token.id : token.sub;
      if (!id) return token;

      const current = await prisma.user
        .findUnique({
          where: { id },
          select: {
            id: true,
            email: true,
            name: true,
            image: true,
            role: true,
            emailVerifiedAt: true,
            sessionVersion: true,
          },
        })
        .catch(() => null);

      if (!current) {
        token.invalid = true;
        return token;
      }

      if (typeof token.sessionVersion === 'number' && token.sessionVersion !== current.sessionVersion) {
        token.invalid = true;
        return token;
      }

      token.id = current.id;
      token.role = current.role;
      token.emailVerifiedAt = current.emailVerifiedAt ? current.emailVerifiedAt.toISOString() : null;
      token.sessionVersion = current.sessionVersion;
      token.name = current.name;
      token.email = current.email;
      token.picture = current.image;
      token.invalid = false;
      return token;
    },
    async session({ session, token }) {
      if (!session.user) return session;
      if (token.invalid) {
        session.user.id = '';
        return session;
      }
      session.user.id = typeof token.id === 'string' ? token.id : (token.sub ?? '');
      session.user.role = token.role === 'ADMIN' ? 'ADMIN' : 'USER';
      session.user.emailVerifiedAt =
        typeof token.emailVerifiedAt === 'string' ? new Date(token.emailVerifiedAt) : null;
      session.user.sessionVersion = typeof token.sessionVersion === 'number' ? token.sessionVersion : 0;
      if (token.name) session.user.name = token.name;
      if (token.email) session.user.email = token.email;
      if (typeof token.picture === 'string') session.user.image = token.picture;
      return session;
    },
  },
});
