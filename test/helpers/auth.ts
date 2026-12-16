import type { Role } from '@prisma/client';
import { ACCESS_COOKIE } from '../../src/lib/cookies';
import { signAccessToken } from '../../src/lib/token';

type AuthUser = { id: string; role: Role };

/** `requireAuth`가 읽는 access 쿠키 헤더 값. `.set('Cookie', authCookie(user))` */
const authCookie = (user: AuthUser): string =>
  `${ACCESS_COOKIE}=${signAccessToken(user.id, user.role)}`;

export { authCookie };
