import { HonoAuth, honoAuth } from '@awdlab/account/hono';
import { devUserId } from '@awdlab/account/server';
import { UserInfo } from '@shared/api/models';
import { HTTPException } from 'hono/http-exception';
import supertokens from 'supertokens-node';
import Session from 'supertokens-node/recipe/session';

import type { Context } from 'hono';

const DEV_COOKIE = 'doodle_dev_uid';

/**
 * The shared awdlab session (sign-in happens at account.<domain>). Env: SUPERTOKENS_CONNECTION_URI,
 * SUPERTOKENS_API_KEY, APP_URL, COOKIE_DOMAIN; without a connection URI (never in production) it runs in dev
 * mode and the user id comes from the `doodle_dev_uid` cookie.
 */
export function createAuth(env: NodeJS.ProcessEnv) {
  const auth = honoAuth(env, { product: 'doodle', devCookie: DEV_COOKIE });
  return Object.assign(auth, helpers(auth));
}

export type Auth = ReturnType<typeof createAuth>;

function helpers(auth: HonoAuth) {
  /** The user's email from the core. Undefined in dev mode (mails to the user are skipped then). */
  const emailOf = async (userId: string): Promise<string | undefined> =>
    auth.dev ? undefined : (await supertokens.getUser(userId))?.emails[0];

  /** The signed-in user, or null. An expired access token answers 401 (the browser SDK refreshes and retries). */
  const userOf = async (c: Context): Promise<UserInfo | null> => {
    const s = await auth.session(c);
    if (s instanceof Response) {
      throw new HTTPException(401, { res: s });
    }
    return s ? { id: s.userId, email: await emailOf(s.userId), admin: s.admin } : null;
  };

  const requireUser = async (c: Context): Promise<UserInfo> =>
    (await userOf(c)) ?? Promise.reject(new HTTPException(401));

  /** The account app's admins, from the access token's admin claim (dev mode: the dev user `dev-admin`). */
  const requireAdmin = async (c: Context): Promise<UserInfo> => {
    const user = await requireUser(c);
    if (!user.admin) {
      throw new HTTPException(403);
    }
    return user;
  };

  /**
   * The user id of a websocket handshake, from the session cookie (same origin, so the browser sends it).
   * Null when signed out; throws when the access token is invalid or expired.
   */
  const userIdFromCookies = async (cookieHeader: string | undefined): Promise<string | null> => {
    if (auth.dev) {
      return devUserId(cookie(cookieHeader, DEV_COOKIE));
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
  };

  return { emailOf, userOf, requireUser, requireAdmin, userIdFromCookies };
}

const cookie = (header: string | undefined, name: string) =>
  header
    ?.split(';')
    .map(c => c.trim().split('='))
    .find(([k]) => k === name)?.[1];
