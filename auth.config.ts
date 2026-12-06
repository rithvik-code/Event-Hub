import type { NextAuthConfig } from 'next-auth';

/**
 * Edge-safe Auth.js configuration, shared by middleware.
 * No Prisma or Node-only modules may be imported here.
 */
export const authConfig = {
  trustHost: true,
  pages: {
    signIn: '/login',
    error: '/login',
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
    updateAge: 24 * 60 * 60,
  },
  providers: [],
  callbacks: {
    // Edge-safe projections so middleware can read id/role from the JWT without
    // importing Prisma. The Node runtime config adds the database re-checks.
    jwt({ token, user }) {
      if (user) {
        if (user.id) token.id = user.id;
        token.role = user.role ?? token.role ?? 'USER';
      }
      return token;
    },
    session({ session, token }) {
      if (!session.user) return session;
      session.user.id = token.invalid
        ? ''
        : typeof token.id === 'string'
          ? token.id
          : (token.sub ?? '');
      session.user.role = token.role === 'ADMIN' ? 'ADMIN' : 'USER';
      session.user.sessionVersion =
        typeof token.sessionVersion === 'number' ? token.sessionVersion : 0;
      session.user.emailVerifiedAt =
        typeof token.emailVerifiedAt === 'string' ? new Date(token.emailVerifiedAt) : null;
      return session;
    },
  },
  cookies: {
    sessionToken: {
      name: process.env.NODE_ENV === 'production' ? '__Secure-authjs.session-token' : 'authjs.session-token',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
  },
} satisfies NextAuthConfig;
