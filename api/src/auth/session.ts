import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Audience } from '../ingest/help-markdown.js';

export type Role = 'customer' | 'staff' | 'admin';

export interface Session {
  userId: string;
  email: string;
  name: string;
  role: Role;
  /** Epoch milliseconds. */
  expiresAt: number;
}

export const SESSION_COOKIE = 'session';
const SESSION_MS = 8 * 60 * 60 * 1000;

/** A signed, expiring token: base64url(JSON payload) + "." + HMAC-SHA256 of the payload. */
export function signSession(
  user: Omit<Session, 'expiresAt'>,
  secret: string,
  now = Date.now(),
): string {
  const session: Session = { ...user, expiresAt: now + SESSION_MS };
  const body = Buffer.from(JSON.stringify(session)).toString('base64url');
  return `${body}.${hmac(body, secret)}`;
}

/** The session in the token, or null when the signature is wrong, the token is malformed, or it expired. */
export function readSession(
  token: string | undefined,
  secret: string,
  now = Date.now(),
): Session | null {
  if (!token) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = Buffer.from(hmac(body, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const session = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Session;
    return session.expiresAt > now ? session : null;
  } catch {
    return null;
  }
}

/** Pulls the session cookie's value out of a Cookie header. */
export function sessionTokenFrom(cookieHeader: string | undefined): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === SESSION_COOKIE) return value.join('=');
  }
  return undefined;
}

/** HttpOnly so page scripts cannot read it; SameSite=Lax so other sites cannot send it on POST. */
export function sessionSetCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}`;
}

export function sessionClearCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/** Staff and admins may see staff sections; everyone else sees public sections only. */
export function audiencesFor(session: Session | null): Audience[] {
  return session && (session.role === 'staff' || session.role === 'admin')
    ? ['public', 'staff']
    : ['public'];
}

function hmac(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('base64url');
}
