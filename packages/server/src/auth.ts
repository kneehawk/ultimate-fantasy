import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { eq, lt } from 'drizzle-orm';
import { sessions, users, type Db } from '@uf/db';
import { UserError, assert } from './errors';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const SESSION_DAYS = 60;

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

const normalizeEmail = (e: string) => e.trim().toLowerCase();

export async function signUp(
  db: Db,
  input: { email: string; password: string; displayName: string },
): Promise<SessionUser> {
  const email = normalizeEmail(input.email);
  const displayName = input.displayName.trim();
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email address.');
  assert(displayName.length >= 1 && displayName.length <= 40, 'Enter a name up to 40 characters.');
  assert(input.password.length >= 8, 'Use a password of at least 8 characters.');
  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) throw new UserError('An account with that email already exists. Sign in instead.');
  const [user] = await db
    .insert(users)
    .values({ email, displayName, passwordHash: await hashPassword(input.password) })
    .returning({ id: users.id, email: users.email, displayName: users.displayName });
  return user!;
}

export async function signIn(db: Db, input: { email: string; password: string }): Promise<SessionUser> {
  const user = await db.query.users.findFirst({ where: eq(users.email, normalizeEmail(input.email)) });
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    throw new UserError('That email and password don’t match.');
  }
  return { id: user.id, email: user.email, displayName: user.displayName };
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Creates a session and returns the raw token for the cookie. */
export async function createSession(db: Db, userId: string, now = new Date()) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  // Opportunistic cleanup keeps the table small without a cron job.
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  return { token, expiresAt };
}

export async function userForSession(db: Db, token: string | undefined, now = new Date()): Promise<SessionUser | null> {
  if (!token) return null;
  const rows = await db
    .select({ id: users.id, email: users.email, displayName: users.displayName, expiresAt: sessions.expiresAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, sha256(token)))
    .limit(1);
  const row = rows[0];
  if (!row || row.expiresAt < now) return null;
  return { id: row.id, email: row.email, displayName: row.displayName };
}

export async function endSession(db: Db, token: string) {
  await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
}
