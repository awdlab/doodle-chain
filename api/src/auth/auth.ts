import { devUserId } from '@awdlab/account/server';
import { expressAuth } from '@awdlab/account/express';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import supertokens from 'supertokens-node';
import Session from 'supertokens-node/recipe/session';

import { UserInfo } from './user-info.dto.js';

/**
 * The shared awdlab session (sign-in happens at account.<domain>). Env: SUPERTOKENS_CONNECTION_URI,
 * SUPERTOKENS_API_KEY, APP_URL, COOKIE_DOMAIN; without a connection URI (never in production) it runs in dev
 * mode and the user id comes from the `doodle_dev_uid` cookie.
 */
export const auth = expressAuth(process.env, { product: 'doodle' });

/** The user's email from the core. Undefined in dev mode (mails to the user are skipped then). */
export async function emailOf(userId: string): Promise<string | undefined> {
  if (auth.dev) {
    return undefined;
  }
  return (await supertokens.getUser(userId))?.emails[0];
}

/** The signed-in user, or null. An expired access token throws; the exception filter turns that into a 401. */
export async function userOf(req: Request, res: Response): Promise<UserInfo | null> {
  const id = await auth.userId(req, res);
  return id ? { id, email: await emailOf(id) } : null;
}

export async function requireUser(req: Request, res: Response): Promise<UserInfo> {
  const user = await userOf(req, res);
  if (!user) {
    throw new UnauthorizedException();
  }
  return user;
}

/** The same `ADMIN_IDS` (comma separated user ids) as the account app's /admin. */
const admins = new Set(
  (process.env.ADMIN_IDS ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
);
export const isAdmin = (userId: string) => admins.has(userId);

export async function requireAdmin(req: Request, res: Response): Promise<UserInfo> {
  const user = await requireUser(req, res);
  if (!isAdmin(user.id)) {
    throw new ForbiddenException();
  }
  return user;
}

const cookie = (header: string | undefined, name: string) =>
  header
    ?.split(';')
    .map(c => c.trim().split('='))
    .find(([k]) => k === name)?.[1];

/**
 * The user id of a websocket handshake, from the session cookie (same origin, so the browser sends it).
 * Null when signed out; throws when the access token is invalid or expired.
 */
export async function userIdFromCookies(cookieHeader: string | undefined): Promise<string | null> {
  if (auth.dev) {
    return devUserId(cookie(cookieHeader, 'doodle_dev_uid'));
  }
  const token = cookie(cookieHeader, 'sAccessToken');
  if (!token) {
    return null;
  }
  const session = await Session.getSessionWithoutRequestResponse(
    decodeURIComponent(token),
    undefined,
    {
      antiCsrfCheck: false,
    }
  );
  return session.getUserId();
}
