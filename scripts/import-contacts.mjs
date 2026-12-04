// Import contacts from a JSON file: [{ name, phone, email, designation, groups, notes }]
// Usage: DATABASE_URL=... node scripts/import-contacts.mjs contacts.json
// Skips anyone whose phone number is already saved. Never import ID numbers (Aadhaar etc.).
import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';

const list = JSON.parse(await readFile(process.argv[2], 'utf8'));
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const clean = (p) => {
  const d = String(p ?? '').replace(/\D/g, '');
  if (d.length === 10) return '+91' + d;
  if (d.length === 12 && d.startsWith('91')) return '+' + d;
  return d;
};
let added = 0, skipped = 0;
for (const c of list) {
  const phone = clean(c.phone);
  if (phone) {
    const { rows } = await pool.query('SELECT 1 FROM contacts WHERE phone=$1 AND deleted_at IS NULL', [phone]);
    if (rows.length) { skipped++; continue; }
  }
  await pool.query(
    'INSERT INTO contacts (id,name,phone,email,designation,groups,notes) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    ['c_' + randomBytes(10).toString('base64url'), c.name, phone, c.email || '', c.designation || '', c.groups || '', c.notes || ''],
  );
  added++;
}
console.log({ added, skipped });
await pool.end();
