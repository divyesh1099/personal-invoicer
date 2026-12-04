import { scrypt, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { q, one, newId } from './db.js';

const scryptAsync = promisify(scrypt);
const COOKIE = 'kp_session';
const SESSION_DAYS = 60;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [kind, saltB64, keyB64] = String(stored).split('$');
  if (kind !== 'scrypt') return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: 16384, r: 8, p: 1,
  });
  return timingSafeEqual(key, expected);
}

const sha = (s) => createHash('sha256').update(s).digest('hex');

export async function ensureAdmin() {
  const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const existing = await one('SELECT id FROM users LIMIT 1');
  if (!existing) {
    if (!password) {
      console.warn('No users yet and ADMIN_PASSWORD is not set. Set it to create the first login.');
      return;
    }
    await q(
      `INSERT INTO users (id, username, display_name, password_hash, role) VALUES ($1,$2,$3,$4,'admin')`,
      [newId('u_'), username, process.env.ADMIN_DISPLAY_NAME || 'Admin', await hashPassword(password)],
    );
    console.log(`Created first user "${username}".`);
  }
  // Emergency reset: set RESET_ADMIN_PASSWORD, deploy once, sign in, then remove the variable.
  if (process.env.RESET_ADMIN_PASSWORD) {
    await q(`UPDATE users SET password_hash=$1, disabled_at=NULL WHERE username=$2`, [
      await hashPassword(process.env.RESET_ADMIN_PASSWORD), username,
    ]);
    await q(`DELETE FROM login_attempts WHERE username=$1`, [username]);
    console.warn(`Password for "${username}" was reset from RESET_ADMIN_PASSWORD. Remove that variable now.`);
  }
}

export async function login(c, username, password) {
  username = String(username || '').trim().toLowerCase();
  const att = await one('SELECT fail_count, locked_until FROM login_attempts WHERE username=$1', [username]);
  if (att?.locked_until && new Date(att.locked_until) > new Date()) {
    return { ok: false, error: 'खूप चुकीचे प्रयत्न. थोड्या वेळाने पुन्हा प्रयत्न करा. (Too many tries, wait a few minutes.)' };
  }
  const user = await one('SELECT * FROM users WHERE username=$1 AND disabled_at IS NULL', [username]);
  const good = user ? await verifyPassword(String(password || ''), user.password_hash) : false;
  if (!good) {
    const fails = (att?.fail_count ?? 0) + 1;
    const lockMin = fails >= 5 ? Math.min(60, 2 ** (fails - 5) * 5) : 0;
    await q(
      `INSERT INTO login_attempts (username, fail_count, locked_until) VALUES ($1,$2,$3)
       ON CONFLICT (username) DO UPDATE SET fail_count=$2, locked_until=$3`,
      [username, fails, lockMin ? new Date(Date.now() + lockMin * 60000) : null],
    );
    return { ok: false, error: 'चुकीचे नाव किंवा पासवर्ड (Wrong username or password)' };
  }
  await q('DELETE FROM login_attempts WHERE username=$1', [username]);
  const token = randomBytes(32).toString('base64url');
  await q(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2,$3)`, [
    sha(token), user.id, new Date(Date.now() + SESSION_DAYS * 86400000),
  ]);
  setCookie(c, COOKIE, token, {
    httpOnly: true, sameSite: 'Lax', path: '/',
    secure: c.req.url.startsWith('https') || c.req.header('x-forwarded-proto') === 'https',
    maxAge: SESSION_DAYS * 86400,
  });
  return { ok: true, user: publicUser(user) };
}

export async function logout(c) {
  const token = getCookie(c, COOKIE);
  if (token) await q('DELETE FROM sessions WHERE token_hash=$1', [sha(token)]);
  deleteCookie(c, COOKIE, { path: '/' });
}

export function publicUser(u) {
  return { id: u.id, username: u.username, displayName: u.display_name, role: u.role };
}

export async function requireUser(c, next) {
  const token = getCookie(c, COOKIE);
  if (token) {
    const user = await one(
      `SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
       WHERE s.token_hash=$1 AND s.expires_at > now() AND u.disabled_at IS NULL`,
      [sha(token)],
    );
    if (user) {
      c.set('user', user);
      return next();
    }
  }
  return c.json({ error: 'Please sign in' }, 401);
}

export async function requireAdmin(c, next) {
  if (c.get('user')?.role !== 'admin') return c.json({ error: 'Only the admin can do this' }, 403);
  return next();
}
