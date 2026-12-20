import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';

// Return DATE columns as plain 'YYYY-MM-DD' strings, not JS Dates shifted by timezone.
pg.types.setTypeParser(1082, (v) => v);

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

export const pool = new pg.Pool({
  connectionString: url,
  max: 8,
  idleTimeoutMillis: 30000,
  ssl: /sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined,
});

export async function q(text, params = []) {
  const r = await pool.query(text, params);
  return r.rows;
}

export async function one(text, params = []) {
  const r = await pool.query(text, params);
  return r.rows[0] ?? null;
}

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn({
      q: async (t, p = []) => (await client.query(t, p)).rows,
      one: async (t, p = []) => (await client.query(t, p)).rows[0] ?? null,
    });
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export function newId(prefix = '') {
  return prefix + randomBytes(10).toString('base64url');
}

export async function migrate() {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(sql);
  await pool.query(
    `INSERT INTO settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`,
  );
}
