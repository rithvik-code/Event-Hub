import type { DefaultSession } from 'next-auth';
import type { Role } from '@prisma/client';

// `@auth/core` re-exports `Session`, so the augmentation is declared against
// both entry points to make sure the callback and consumer types agree.
declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      role: Role;
      sessionVersion: number;
    } & DefaultSession['user'];
  }

  interface User {
    role?: Role;
    sessionVersion?: number;
    emailVerifiedAt?: Date | null;
  }
}

declare module '@auth/core/types' {
  interface Session {
    user: {
      id: string;
      role: Role;
      sessionVersion: number;
      emailVerifiedAt: Date | null;
    } & DefaultSession['user'];
  }

  interface User {
    role?: Role;
    sessionVersion?: number;
    emailVerifiedAt?: Date | null;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string;
    role?: Role;
    emailVerifiedAt?: string | null;
    sessionVersion?: number;
    invalid?: boolean;
  }
}
