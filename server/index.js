import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { bodyLimit } from 'hono/body-limit';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { q, one, tx, newId, migrate, pool } from './db.js';
import {
  login, logout, requireUser, requireAdmin, ensureAdmin, publicUser, hashPassword, verifyPassword,
} from './auth.js';
import {
  getSettings, letterPdf, renderLetterPdf, invalidateLetterPdf, putFile, getFile, deleteFiles,
  pdfFilename, shareText, isPersonalized, MERGEABLE,
} from './letters.js';
import { mergeLetterhead, DEFAULT_LETTERHEAD, DEFAULT_MESSAGE, DEFAULT_EMAIL_SUBJECT } from './letterhead.js';
import { emailEnabled, sendEmail } from './email.js';
import { closeBrowser } from './pdf.js';
import { registerThanks } from './thanks.js';

const MAX_FILE = 25 * 1024 * 1024;
const app = new Hono();

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: err.expose ? err.message : 'Something went wrong. Please try again.' }, err.status || 500);
});

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status, expose: true });
const str = (v, max = 5000) => String(v ?? '').trim().slice(0, max);
const cleanPhone = (p) => {
  let d = String(p ?? '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return '+' + d.slice(1).replace(/\+/g, '');
  d = d.replace(/\+/g, '');
  if (d.length === 10) return '+91' + d;
  if (d.length === 11 && d.startsWith('0')) return '+91' + d.slice(1);
  if (d.length === 12 && d.startsWith('91')) return '+' + d;
  return d;
};
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const origin = (c) => {
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/$/, '');
  const proto = c.req.header('x-forwarded-proto') || new URL(c.req.url).protocol.replace(':', '');
  const host = c.req.header('x-forwarded-host') || c.req.header('host');
  return `${proto}://${host}`;
};
const linkFor = (c, token) => `${origin(c)}/p/${token}`;
const contentDisposition = (kind, filename) =>
  `${kind}; filename="${filename.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(filename)}`;

app.get('/healthz', async (c) => {
  await one('SELECT 1');
  return c.text('ok');
});

// ---------- auth ----------
app.post('/api/auth/login', async (c) => {
  const { username, password } = await c.req.json().catch(() => ({}));
  const r = await login(c, username, password);
  return r.ok ? c.json({ user: r.user }) : c.json({ error: r.error }, 401);
});
app.post('/api/auth/logout', async (c) => {
  await logout(c);
  return c.json({ ok: true });
});

// ---------- public recipient link ----------
async function deliveryByToken(token) {
  const d = await one(
    `SELECT d.*, l.subject, l.letter_date, l.deleted_at AS letter_deleted
     FROM deliveries d JOIN letters l ON l.id=d.letter_id WHERE d.token=$1`,
    [str(token, 100)],
  );
  if (!d || d.revoked_at || d.letter_deleted) throw bad('हा दुवा उपलब्ध नाही. (This link is not available.)', 404);
  return d;
}

app.get('/api/public/:token', async (c) => {
  const d = await deliveryByToken(c.req.param('token'));
  await q(
    `UPDATE deliveries SET open_count=open_count+1, last_opened_at=now(),
     first_opened_at=COALESCE(first_opened_at, now()) WHERE id=$1`,
    [d.id],
  );
  const letter = await one('SELECT * FROM letters WHERE id=$1', [d.letter_id]);
  const s = await getSettings();
  const atts = await q(
    'SELECT id, filename, mime, size_bytes FROM attachments WHERE letter_id=$1 ORDER BY position, created_at',
    [d.letter_id],
  );
  return c.json({
    recipientName: d.name,
    subject: isPersonalized(letter) ? letter.subject.replace(/\{(name|नाव)\}/g, d.name) : letter.subject,
    date: letter.letter_date,
    sender: s.letterhead.signerName || s.letterhead.name,
    senderTitle: s.letterhead.designation,
    title: s.letterhead.title,
    pdfName: pdfFilename(letter, isPersonalized(letter) ? d.name : ''),
    attachments: atts.map((a) => ({ id: a.id, filename: a.filename, mime: a.mime, size: a.size_bytes })),
    mergedAttachments: letter.merge_attachments,
  });
});

app.get('/api/public/:token/pdf', async (c) => {
  const d = await deliveryByToken(c.req.param('token'));
  const letter = await one('SELECT * FROM letters WHERE id=$1', [d.letter_id]);
  const bytes = await letterPdf(letter, d);
  const name = pdfFilename(letter, isPersonalized(letter) ? d.name : '');
  return c.body(bytes, 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition(c.req.query('download') ? 'attachment' : 'inline', name),
    'Cache-Control': 'private, no-store',
  });
});

app.get('/api/public/:token/files/:attId', async (c) => {
  const d = await deliveryByToken(c.req.param('token'));
  const a = await one('SELECT * FROM attachments WHERE id=$1 AND letter_id=$2', [c.req.param('attId'), d.letter_id]);
  if (!a) throw bad('File not found', 404);
  const f = await getFile(a.file_key);
  return c.body(f.data, 200, {
    'Content-Type': a.mime,
    'Content-Disposition': contentDisposition('attachment', a.filename),
    'Cache-Control': 'private, no-store',
  });
});

// ---------- everything below needs sign-in ----------
const api = new Hono();
api.use('*', requireUser);

api.get('/auth/me', async (c) => c.json({ user: publicUser(c.get('user')), emailEnabled: emailEnabled() }));

api.put('/auth/password', async (c) => {
  const { current, next } = await c.req.json();
  const u = c.get('user');
  if (!(await verifyPassword(String(current || ''), u.password_hash))) throw bad('सध्याचा पासवर्ड चुकीचा आहे (Current password is wrong)');
  if (String(next || '').length < 8) throw bad('नवीन पासवर्ड किमान ८ अक्षरांचा हवा (New password needs at least 8 characters)');
  await q('UPDATE users SET password_hash=$1 WHERE id=$2', [await hashPassword(next), u.id]);
  return c.json({ ok: true });
});

// ----- users (admin) -----
api.get('/users', requireAdmin, async (c) =>
  c.json({ users: (await q('SELECT * FROM users ORDER BY created_at')).map((u) => ({ ...publicUser(u), disabled: !!u.disabled_at })) }),
);
api.post('/users', requireAdmin, async (c) => {
  const b = await c.req.json();
  const username = str(b.username, 40).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw bad('Username: 3-40 letters, numbers, . _ -');
  if (String(b.password || '').length < 8) throw bad('Password needs at least 8 characters');
  if (await one('SELECT 1 FROM users WHERE username=$1', [username])) throw bad('That username is taken');
  await q('INSERT INTO users (id, username, display_name, password_hash, role) VALUES ($1,$2,$3,$4,$5)', [
    newId('u_'), username, str(b.displayName, 80) || username, await hashPassword(b.password), b.role === 'admin' ? 'admin' : 'staff',
  ]);
  return c.json({ ok: true });
});
api.put('/users/:id', requireAdmin, async (c) => {
  const b = await c.req.json();
  const id = c.req.param('id');
  if (id === c.get('user').id && b.disabled) throw bad('You cannot turn off your own login');
  if (typeof b.disabled === 'boolean') {
    await q('UPDATE users SET disabled_at=$1 WHERE id=$2', [b.disabled ? new Date() : null, id]);
    if (b.disabled) await q('DELETE FROM sessions WHERE user_id=$1', [id]);
  }
  if (b.password) {
    if (String(b.password).length < 8) throw bad('Password needs at least 8 characters');
    await q('UPDATE users SET password_hash=$1 WHERE id=$2', [await hashPassword(b.password), id]);
  }
  return c.json({ ok: true });
});

// ----- dashboard -----
api.get('/stats', async (c) => {
  const r = await one(`SELECT
    (SELECT count(*) FROM letters WHERE deleted_at IS NULL)::int AS letters,
    (SELECT count(*) FROM contacts WHERE deleted_at IS NULL)::int AS contacts,
    (SELECT count(*) FROM send_events)::int AS sends,
    (SELECT count(*) FROM deliveries WHERE first_opened_at IS NOT NULL)::int AS opened`);
  return c.json(r);
});

// ----- contacts -----
function contactRow(r) {
  return {
    id: r.id, name: r.name, phone: r.phone, email: r.email, designation: r.designation,
    groups: r.groups, notes: r.notes, createdAt: r.created_at, updatedAt: r.updated_at,
    letterCount: r.letter_count ?? undefined, lastSentAt: r.last_sent_at ?? undefined,
    birthday: r.birth_month ? { day: r.birth_day, month: r.birth_month, year: r.birth_year || null } : null,
    photoUrl: r.photo_key ? `/api/contacts/${r.id}/photo?v=${r.photo_key}` : null,
  };
}

/** Accepts "15/08", "15-08-1985", "1985-08-15", Marathi digits, or {birthDay, birthMonth, birthYear}. */
function parseBirthday(b) {
  let d = Number(b.birthDay) || null, m = Number(b.birthMonth) || null, y = Number(b.birthYear) || null;
  const raw = String(b.birthday ?? '').trim().replace(/[०-९]/g, (x) => '०१२३४५६७८९'.indexOf(x));
  if (raw) {
    let parts;
    if ((parts = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [y, m, d] = [+parts[1], +parts[2], +parts[3]];
    else if ((parts = raw.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/))) {
      [d, m] = [+parts[1], +parts[2]];
      y = parts[3] ? +parts[3] : null;
      if (y && y < 100) y += y > (new Date().getFullYear() % 100) ? 1900 : 2000;
    }
  }
  if (!d || !m) return { birth_day: null, birth_month: null, birth_year: null };
  const ok = m >= 1 && m <= 12 && d >= 1 && d <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (!ok) throw bad(`वाढदिवसाची तारीख चुकीची आहे: ${d}/${m}`);
  const thisYear = new Date().getFullYear();
  return { birth_day: d, birth_month: m, birth_year: y && y > 1900 && y <= thisYear ? y : null };
}
function contactInput(b) {
  const name = str(b.name, 120);
  if (!name) throw bad('नाव आवश्यक आहे (Name is required)');
  const email = str(b.email, 200).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad(`ईमेल चुकीचा आहे: ${email}`);
  return {
    name, email, phone: cleanPhone(b.phone), designation: str(b.designation, 200),
    groups: str(b.groups, 300).split(',').map((g) => g.trim()).filter(Boolean).join(', '),
    notes: str(b.notes, 2000),
    ...parseBirthday(b),
  };
}

api.get('/contacts', async (c) => {
  const search = `%${str(c.req.query('q'), 100).toLowerCase()}%`;
  const group = str(c.req.query('group'), 100).toLowerCase();
  const rows = await q(
    `SELECT ct.*, (SELECT count(*) FROM deliveries d JOIN letters l ON l.id=d.letter_id WHERE d.contact_id=ct.id AND l.deleted_at IS NULL)::int AS letter_count,
       (SELECT max(e.created_at) FROM send_events e JOIN deliveries d ON d.id=e.delivery_id WHERE d.contact_id=ct.id) AS last_sent_at
     FROM contacts ct WHERE ct.deleted_at IS NULL
       AND (lower(ct.name) LIKE $1 OR ct.phone LIKE $1 OR lower(ct.email) LIKE $1 OR lower(ct.designation) LIKE $1 OR lower(ct.groups) LIKE $1)
       AND ($2 = '' OR (', ' || lower(ct.groups) || ',') LIKE '%, ' || $2 || ',%')
     ORDER BY lower(ct.name) LIMIT 1000`,
    [search, group],
  );
  const groups = await q(
    `SELECT DISTINCT trim(g) AS g FROM contacts, unnest(string_to_array(groups, ',')) g WHERE deleted_at IS NULL AND trim(g) <> '' ORDER BY 1`,
  );
  return c.json({ contacts: rows.map(contactRow), groups: groups.map((g) => g.g) });
});

api.post('/contacts', async (c) => {
  const v = contactInput(await c.req.json());
  if (v.phone) {
    const dup = await one('SELECT * FROM contacts WHERE phone=$1 AND deleted_at IS NULL', [v.phone]);
    if (dup) return c.json({ contact: contactRow(dup), existed: true });
  }
  const r = await one(
    `INSERT INTO contacts (id,name,phone,email,designation,groups,notes,birth_day,birth_month,birth_year) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [newId('c_'), v.name, v.phone, v.email, v.designation, v.groups, v.notes, v.birth_day, v.birth_month, v.birth_year],
  );
  return c.json({ contact: contactRow(r) });
});

api.post('/contacts/import', async (c) => {
  const { contacts = [] } = await c.req.json();
  let added = 0, skipped = 0, updated = 0;
  for (const raw of contacts.slice(0, 5000)) {
    let v;
    try { v = contactInput(raw); } catch { skipped++; continue; }
    const existing = v.phone && (await one('SELECT id, birth_month FROM contacts WHERE phone=$1 AND deleted_at IS NULL ORDER BY (lower(name)=lower($2)) DESC LIMIT 1', [v.phone, v.name]));
    if (existing) {
      // A birthday list for people already saved fills in their birthdays.
      if (v.birth_month && !existing.birth_month) {
        await q('UPDATE contacts SET birth_day=$2, birth_month=$3, birth_year=$4, updated_at=now() WHERE id=$1', [existing.id, v.birth_day, v.birth_month, v.birth_year]);
        updated++;
      } else skipped++;
      continue;
    }
    await q(`INSERT INTO contacts (id,name,phone,email,designation,groups,notes,birth_day,birth_month,birth_year) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [newId('c_'), v.name, v.phone, v.email, v.designation, v.groups, v.notes, v.birth_day, v.birth_month, v.birth_year]);
    added++;
  }
  return c.json({ added, skipped, updated });
});

api.get('/contacts/:id', async (c) => {
  const r = await one('SELECT * FROM contacts WHERE id=$1', [c.req.param('id')]);
  if (!r) throw bad('Not found', 404);
  const letters = await q(
    `SELECT l.id, l.subject, l.letter_date, d.id AS delivery_id, d.first_opened_at, d.open_count,
       (SELECT json_agg(json_build_object('channel', e.channel, 'at', e.created_at, 'status', e.status) ORDER BY e.created_at DESC)
        FROM send_events e WHERE e.delivery_id=d.id) AS sends
     FROM deliveries d JOIN letters l ON l.id=d.letter_id
     WHERE d.contact_id=$1 AND l.deleted_at IS NULL ORDER BY l.created_at DESC`,
    [r.id],
  );
  const greetings = await q(
    `SELECT id, kind, work, rating, created_at FROM thanks WHERE contact_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC`, [r.id]);
  return c.json({ contact: contactRow(r), letters, greetings });
});

api.put('/contacts/:id', async (c) => {
  const v = contactInput(await c.req.json());
  const r = await one(
    `UPDATE contacts SET name=$2, phone=$3, email=$4, designation=$5, groups=$6, notes=$7,
       birth_day=$8, birth_month=$9, birth_year=$10, updated_at=now()
     WHERE id=$1 RETURNING *`,
    [c.req.param('id'), v.name, v.phone, v.email, v.designation, v.groups, v.notes, v.birth_day, v.birth_month, v.birth_year],
  );
  if (!r) throw bad('Not found', 404);
  // Keep unsent-to copies in step with the contact card.
  await q(`UPDATE deliveries SET name=$2, phone=$3, email=$4 WHERE contact_id=$1`, [r.id, r.name, r.phone, r.email]);
  return c.json({ contact: contactRow(r) });
});

api.put('/contacts/:id/birthday', async (c) => {
  const v = parseBirthday(await c.req.json());
  const r = await one('UPDATE contacts SET birth_day=$2, birth_month=$3, birth_year=$4, updated_at=now() WHERE id=$1 RETURNING *',
    [c.req.param('id'), v.birth_day, v.birth_month, v.birth_year]);
  if (!r) throw bad('Not found', 404);
  return c.json({ contact: contactRow(r) });
});

api.delete('/contacts/:id', async (c) => {
  await q('UPDATE contacts SET deleted_at=now() WHERE id=$1', [c.req.param('id')]);
  return c.json({ ok: true });
});

// ----- letters -----
function letterInput(b) {
  const date = str(b.letterDate, 10) || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('Date is not valid');
  return {
    ref_no: str(b.refNo, 60), letter_date: date, to_text: str(b.toText, 2000),
    subject: str(b.subject, 500), body: str(b.body, 50000),
    include_signature: b.includeSignature !== false, merge_attachments: b.mergeAttachments !== false,
  };
}
function letterRow(l) {
  return {
    id: l.id, refNo: l.ref_no, letterDate: l.letter_date, toText: l.to_text, subject: l.subject, body: l.body,
    includeSignature: l.include_signature, mergeAttachments: l.merge_attachments, createdAt: l.created_at,
    updatedAt: l.updated_at, personalized: isPersonalized(l),
    recipientCount: l.recipient_count, sendCount: l.send_count, openedCount: l.opened_count, lastSentAt: l.last_sent_at,
    attachmentCount: l.attachment_count,
  };
}

api.get('/letters', async (c) => {
  const search = `%${str(c.req.query('q'), 100).toLowerCase()}%`;
  const rows = await q(
    `SELECT l.*,
       (SELECT count(*) FROM deliveries d WHERE d.letter_id=l.id)::int AS recipient_count,
       (SELECT count(*) FROM deliveries d WHERE d.letter_id=l.id AND d.first_opened_at IS NOT NULL)::int AS opened_count,
       (SELECT count(*) FROM send_events e WHERE e.letter_id=l.id)::int AS send_count,
       (SELECT count(*) FROM attachments a WHERE a.letter_id=l.id)::int AS attachment_count,
       (SELECT max(created_at) FROM send_events e WHERE e.letter_id=l.id) AS last_sent_at
     FROM letters l WHERE l.deleted_at IS NULL
       AND (lower(l.subject) LIKE $1 OR lower(l.body) LIKE $1 OR lower(l.to_text) LIKE $1 OR lower(l.ref_no) LIKE $1
            OR EXISTS (SELECT 1 FROM deliveries d WHERE d.letter_id=l.id AND (lower(d.name) LIKE $1 OR d.phone LIKE $1)))
     ORDER BY l.created_at DESC LIMIT 500`,
    [search],
  );
  return c.json({ letters: rows.map(letterRow) });
});

api.get('/letters/next-ref', async (c) => {
  const s = await getSettings();
  return c.json({ refNo: `${s.letterhead.refPrefix || ''}${s.nextRefNo}/${today().slice(0, 4)}`, date: today() });
});

api.post('/letters', async (c) => {
  const v = letterInput(await c.req.json());
  const id = newId('l_');
  await tx(async (t) => {
    await t.q(
      `INSERT INTO letters (id, ref_no, letter_date, to_text, subject, body, include_signature, merge_attachments, author_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, v.ref_no, v.letter_date, v.to_text, v.subject, v.body, v.include_signature, v.merge_attachments, c.get('user').id],
    );
    if (v.ref_no) await t.q('UPDATE settings SET next_ref_no=next_ref_no+1 WHERE id=1');
  });
  return c.json({ id });
});

async function loadLetter(id) {
  const l = await one('SELECT * FROM letters WHERE id=$1 AND deleted_at IS NULL', [id]);
  if (!l) throw bad('पत्र सापडले नाही (Letter not found)', 404);
  return l;
}

api.get('/letters/:id', async (c) => {
  const l = await loadLetter(c.req.param('id'));
  const s = await getSettings();
  const atts = await q('SELECT id, filename, mime, size_bytes FROM attachments WHERE letter_id=$1 ORDER BY position, created_at', [l.id]);
  const ds = await q(
    `SELECT d.*, (SELECT json_agg(json_build_object('channel', e.channel, 'at', e.created_at, 'status', e.status, 'detail', e.detail) ORDER BY e.created_at DESC)
       FROM send_events e WHERE e.delivery_id=d.id) AS sends
     FROM deliveries d WHERE d.letter_id=$1 ORDER BY d.created_at`,
    [l.id],
  );
  return c.json({
    letter: letterRow(l),
    attachments: atts.map((a) => ({ id: a.id, filename: a.filename, mime: a.mime, size: a.size_bytes, merged: l.merge_attachments && MERGEABLE.has(a.mime) })),
    deliveries: ds.map((d) => {
      const link = linkFor(c, d.token);
      const t = shareText(s, l, d, link);
      return {
        id: d.id, contactId: d.contact_id, name: d.name, phone: d.phone, email: d.email, link,
        message: t.message, emailSubject: t.emailSubject, revoked: !!d.revoked_at,
        firstOpenedAt: d.first_opened_at, lastOpenedAt: d.last_opened_at, openCount: d.open_count,
        sends: d.sends || [],
      };
    }),
  });
});

api.put('/letters/:id', async (c) => {
  const l = await loadLetter(c.req.param('id'));
  const v = letterInput(await c.req.json());
  await q(
    `UPDATE letters SET ref_no=$2, letter_date=$3, to_text=$4, subject=$5, body=$6, include_signature=$7, merge_attachments=$8, updated_at=now() WHERE id=$1`,
    [l.id, v.ref_no, v.letter_date, v.to_text, v.subject, v.body, v.include_signature, v.merge_attachments],
  );
  await invalidateLetterPdf(l.id);
  return c.json({ ok: true });
});

api.delete('/letters/:id', async (c) => {
  await q('UPDATE letters SET deleted_at=now() WHERE id=$1', [c.req.param('id')]);
  return c.json({ ok: true });
});

api.post('/letters/:id/duplicate', async (c) => {
  const l = await loadLetter(c.req.param('id'));
  const s = await getSettings();
  const id = newId('l_');
  const ref = l.ref_no ? `${s.letterhead.refPrefix || ''}${s.nextRefNo}/${today().slice(0, 4)}` : '';
  await tx(async (t) => {
    await t.q(
      `INSERT INTO letters (id, ref_no, letter_date, to_text, subject, body, include_signature, merge_attachments, author_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, ref, today(), l.to_text, l.subject, l.body, l.include_signature, l.merge_attachments, c.get('user').id],
    );
    if (ref) await t.q('UPDATE settings SET next_ref_no=next_ref_no+1 WHERE id=1');
    const atts = await t.q('SELECT * FROM attachments WHERE letter_id=$1', [l.id]);
    for (const a of atts) {
      const key = newId('f_');
      await t.q('INSERT INTO files (key, mime, data) SELECT $1, mime, data FROM files WHERE key=$2', [key, a.file_key]);
      await t.q('INSERT INTO attachments (id, letter_id, filename, mime, size_bytes, file_key, position) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [newId('a_'), id, a.filename, a.mime, a.size_bytes, key, a.position]);
    }
  });
  return c.json({ id });
});

api.get('/letters/:id/pdf', async (c) => {
  const l = await loadLetter(c.req.param('id'));
  let d = null;
  if (c.req.query('delivery')) d = await one('SELECT * FROM deliveries WHERE id=$1 AND letter_id=$2', [c.req.query('delivery'), l.id]);
  const bytes = await letterPdf(l, d);
  return c.body(bytes, 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition(c.req.query('download') ? 'attachment' : 'inline', pdfFilename(l, d && isPersonalized(l) ? d.name : '')),
    'Cache-Control': 'private, no-store',
  });
});

api.post('/letters/:id/rebuild', async (c) => {
  const l = await loadLetter(c.req.param('id'));
  await invalidateLetterPdf(l.id);
  return c.json({ ok: true });
});

// attachments
api.post('/letters/:id/attachments', bodyLimit({ maxSize: 100 * 1024 * 1024 }), async (c) => {
  const l = await loadLetter(c.req.param('id'));
  const body = await c.req.parseBody({ all: true });
  let files = body.files ?? body['files[]'] ?? [];
  if (!Array.isArray(files)) files = [files];
  const pos = (await one('SELECT coalesce(max(position), 0) AS p FROM attachments WHERE letter_id=$1', [l.id])).p;
  let i = 0;
  for (const f of files) {
    if (typeof f === 'string') continue;
    if (f.size > MAX_FILE) throw bad(`${f.name} खूप मोठी आहे (max 25 MB)`);
    const data = Buffer.from(await f.arrayBuffer());
    let mime = f.type || 'application/octet-stream';
    if (mime === 'image/jpg') mime = 'image/jpeg';
    const key = await putFile(mime, data);
    await q('INSERT INTO attachments (id, letter_id, filename, mime, size_bytes, file_key, position) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [newId('a_'), l.id, str(f.name, 200) || 'file', mime, data.length, key, pos + ++i]);
  }
  await invalidateLetterPdf(l.id);
  return c.json({ ok: true, added: i });
});

api.get('/letters/:id/attachments/:attId', async (c) => {
  const a = await one('SELECT * FROM attachments WHERE id=$1 AND letter_id=$2', [c.req.param('attId'), c.req.param('id')]);
  if (!a) throw bad('Not found', 404);
  const f = await getFile(a.file_key);
  return c.body(f.data, 200, { 'Content-Type': a.mime, 'Content-Disposition': contentDisposition('inline', a.filename) });
});

api.delete('/letters/:id/attachments/:attId', async (c) => {
  const a = await one('DELETE FROM attachments WHERE id=$1 AND letter_id=$2 RETURNING file_key', [c.req.param('attId'), c.req.param('id')]);
  if (a) await deleteFiles([a.file_key]);
  await invalidateLetterPdf(c.req.param('id'));
  return c.json({ ok: true });
});

// recipients
api.post('/letters/:id/deliveries', async (c) => {
  const l = await loadLetter(c.req.param('id'));
  const b = await c.req.json();
  const ids = new Set((b.contactIds || []).map(String));
  for (const raw of b.newContacts || []) {
    const v = contactInput(raw);
    let ct = v.phone ? await one('SELECT * FROM contacts WHERE phone=$1 AND deleted_at IS NULL', [v.phone]) : null;
    if (!ct && v.email) ct = await one('SELECT * FROM contacts WHERE lower(email)=$1 AND deleted_at IS NULL', [v.email]);
    if (!ct) {
      ct = await one(`INSERT INTO contacts (id,name,phone,email,designation,groups,notes) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [newId('c_'), v.name, v.phone, v.email, v.designation, v.groups, v.notes]);
    }
    ids.add(ct.id);
  }
  if (b.group) {
    const g = str(b.group, 100).toLowerCase();
    const rows = await q(`SELECT id FROM contacts WHERE deleted_at IS NULL AND (', ' || lower(groups) || ',') LIKE '%, ' || $1 || ',%'`, [g]);
    rows.forEach((r) => ids.add(r.id));
  }
  let added = 0;
  for (const id of ids) {
    const ct = await one('SELECT * FROM contacts WHERE id=$1 AND deleted_at IS NULL', [id]);
    if (!ct) continue;
    const r = await q(
      `INSERT INTO deliveries (id, letter_id, contact_id, name, phone, email, token) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (letter_id, contact_id) DO NOTHING RETURNING id`,
      [newId('d_'), l.id, ct.id, ct.name, ct.phone, ct.email, randomBytes(18).toString('base64url')],
    );
    added += r.length;
  }
  return c.json({ added });
});

api.delete('/deliveries/:id', async (c) => {
  const d = await one('SELECT * FROM deliveries WHERE id=$1', [c.req.param('id')]);
  if (!d) return c.json({ ok: true });
  const sent = await one('SELECT 1 FROM send_events WHERE delivery_id=$1 LIMIT 1', [d.id]);
  if (sent) {
    // Keep the history; just turn off the link.
    await q('UPDATE deliveries SET revoked_at=now() WHERE id=$1', [d.id]);
    return c.json({ ok: true, revoked: true });
  }
  await q('DELETE FROM deliveries WHERE id=$1', [d.id]);
  await deleteFiles([d.pdf_key]);
  return c.json({ ok: true });
});

api.post('/deliveries/:id/link', async (c) => {
  const { enabled } = await c.req.json();
  await q('UPDATE deliveries SET revoked_at=$2 WHERE id=$1', [c.req.param('id'), enabled ? null : new Date()]);
  return c.json({ ok: true });
});

// Log a send. WhatsApp/SMS/share open on the phone itself; email is sent from here if set up.
api.post('/deliveries/:id/send', async (c) => {
  const { channel } = await c.req.json();
  if (!['whatsapp', 'sms', 'email', 'share', 'copy'].includes(channel)) throw bad('Unknown channel');
  const d = await one('SELECT * FROM deliveries WHERE id=$1', [c.req.param('id')]);
  if (!d) throw bad('Not found', 404);
  if (d.revoked_at) await q('UPDATE deliveries SET revoked_at=NULL WHERE id=$1', [d.id]);
  const l = await loadLetter(d.letter_id);
  let status = 'opened_app', detail = '';
  if (channel === 'email' && emailEnabled()) {
    if (!d.email) throw bad(`${d.name} यांचा ईमेल नाही (No email saved for ${d.name})`);
    const s = await getSettings();
    const t = shareText(s, l, d, linkFor(c, d.token));
    const pdf = await letterPdf(l, d);
    const extra = await q(
      `SELECT a.filename, a.mime, f.data FROM attachments a JOIN files f ON f.key=a.file_key WHERE a.letter_id=$1 ORDER BY a.position`,
      [l.id],
    );
    const attach = [{ filename: pdfFilename(l, isPersonalized(l) ? d.name : ''), data: pdf },
      ...extra.filter((a) => !(l.merge_attachments && MERGEABLE.has(a.mime)))];
    try {
      detail = await sendEmail({ to: d.email, subject: t.emailSubject, text: t.message, attachments: attach });
      status = 'sent';
    } catch (e) {
      await q('INSERT INTO send_events (id, delivery_id, letter_id, channel, status, detail, actor_id) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [newId('e_'), d.id, l.id, channel, 'failed', String(e.message).slice(0, 300), c.get('user').id]);
      throw bad(`ईमेल गेला नाही: ${e.message}`, 502);
    }
  }
  await q('INSERT INTO send_events (id, delivery_id, letter_id, channel, status, detail, actor_id) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [newId('e_'), d.id, l.id, channel, status, detail, c.get('user').id]);
  return c.json({ ok: true, status });
});

// ----- history -----
api.get('/history', async (c) => {
  const search = `%${str(c.req.query('q'), 100).toLowerCase()}%`;
  const channel = str(c.req.query('channel'), 20);
  const rows = await q(
    `SELECT e.id, e.channel, e.status, e.detail, e.created_at, d.id AS delivery_id, d.name, d.phone, d.email, d.contact_id,
       d.first_opened_at, d.open_count, l.id AS letter_id, l.subject, l.ref_no, u.display_name AS actor
     FROM send_events e JOIN deliveries d ON d.id=e.delivery_id JOIN letters l ON l.id=e.letter_id
     LEFT JOIN users u ON u.id=e.actor_id
     WHERE l.deleted_at IS NULL AND ($2='' OR e.channel=$2)
       AND (lower(d.name) LIKE $1 OR d.phone LIKE $1 OR lower(d.email) LIKE $1 OR lower(l.subject) LIKE $1)
     ORDER BY e.created_at DESC LIMIT 1000`,
    [search, channel],
  );
  for (const r of rows) r.subject = String(r.subject).replace(/\{(name|नाव)\}/g, r.name);
  return c.json({ events: rows });
});

const csv = (rows) =>
  '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');

api.get('/export/history.csv', async (c) => {
  const rows = await q(
    `SELECT e.created_at, e.channel, e.status, d.name, d.phone, d.email, l.ref_no, l.letter_date, l.subject, d.first_opened_at, d.open_count
     FROM send_events e JOIN deliveries d ON d.id=e.delivery_id JOIN letters l ON l.id=e.letter_id ORDER BY e.created_at DESC`,
  );
  const data = csv([
    ['Sent at', 'Channel', 'Status', 'Name', 'Phone', 'Email', 'Ref no', 'Letter date', 'Subject', 'First opened', 'Open count'],
    ...rows.map((r) => [new Date(r.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }), r.channel, r.status, r.name, r.phone, r.email, r.ref_no, r.letter_date, String(r.subject).replace(/\{(name|नाव)\}/g, r.name),
      r.first_opened_at ? new Date(r.first_opened_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '', r.open_count]),
  ]);
  return c.body(data, 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="send-history.csv"' });
});

api.get('/export/contacts.csv', async (c) => {
  const rows = await q('SELECT * FROM contacts WHERE deleted_at IS NULL ORDER BY lower(name)');
  const bday = (r) => (r.birth_month ? `${String(r.birth_day).padStart(2, '0')}/${String(r.birth_month).padStart(2, '0')}${r.birth_year ? '/' + r.birth_year : ''}` : '');
  const data = csv([['Name', 'Phone', 'Email', 'Designation', 'Groups', 'Birthday', 'Notes'],
    ...rows.map((r) => [r.name, r.phone, r.email, r.designation, r.groups, bday(r), r.notes])]);
  return c.body(data, 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="contacts.csv"' });
});

// ----- settings / letterhead -----
const IMAGE_KINDS = { logo: 'logoKey', signature: 'signatureKey', background: 'backgroundKey' };
const LH_KEYS = Object.keys(DEFAULT_LETTERHEAD).filter((k) => !Object.values(IMAGE_KINDS).includes(k));

function cleanLetterhead(input, current) {
  const out = { ...current };
  for (const k of LH_KEYS) {
    if (!(k in (input || {}))) continue;
    const def = DEFAULT_LETTERHEAD[k];
    const v = input[k];
    if (typeof def === 'boolean') out[k] = Boolean(v);
    else if (typeof def === 'number') { const n = Number(v); if (Number.isFinite(n)) out[k] = n; }
    else if (k === 'mode') out[k] = v === 'image' ? 'image' : 'design';
    else if (/Color$/.test(k)) { if (/^#[0-9a-fA-F]{6}$/.test(String(v))) out[k] = String(v); }
    else out[k] = str(v, 400);
  }
  out.bodySize = Math.min(18, Math.max(9, out.bodySize));
  out.titleSize = Math.min(44, Math.max(14, out.titleSize));
  out.watermarkOpacity = Math.min(0.5, Math.max(0, out.watermarkOpacity));
  for (const k of ['imageTopMm', 'imageBottomMm', 'imageSideMm']) out[k] = Math.min(150, Math.max(5, out[k]));
  return out;
}

async function settingsPayload() {
  const s = await getSettings();
  const lh = s.letterhead;
  return {
    letterhead: lh,
    images: Object.fromEntries(Object.entries(IMAGE_KINDS).map(([k, key]) => [k, lh[key] ? `/api/settings/image/${k}?v=${lh[key]}` : null])),
    messageTemplate: s.messageTemplate,
    emailSubjectTemplate: s.emailSubjectTemplate,
    nextRefNo: s.nextRefNo,
    defaults: { letterhead: DEFAULT_LETTERHEAD, messageTemplate: DEFAULT_MESSAGE, emailSubjectTemplate: DEFAULT_EMAIL_SUBJECT },
    emailEnabled: emailEnabled(),
  };
}

api.get('/settings', async (c) => c.json(await settingsPayload()));

api.put('/settings', requireAdmin, async (c) => {
  const b = await c.req.json();
  const s = await getSettings();
  const lh = cleanLetterhead(b.letterhead, s.letterhead);
  const next = Number.isInteger(Number(b.nextRefNo)) && Number(b.nextRefNo) > 0 ? Number(b.nextRefNo) : s.nextRefNo;
  await q(
    `UPDATE settings SET letterhead=$1, message_template=$2, email_subject_template=$3, next_ref_no=$4, updated_at=now() WHERE id=1`,
    [JSON.stringify(lh), str(b.messageTemplate ?? s.messageTemplate, 2000), str(b.emailSubjectTemplate ?? s.emailSubjectTemplate, 300), next],
  );
  return c.json(await settingsPayload());
});

api.post('/settings/image/:kind', requireAdmin, bodyLimit({ maxSize: 12 * 1024 * 1024 }), async (c) => {
  const field = IMAGE_KINDS[c.req.param('kind')];
  if (!field) throw bad('Unknown image');
  const body = await c.req.parseBody();
  const f = body.file;
  if (!f || typeof f === 'string') throw bad('No file');
  const mime = f.type === 'image/jpg' ? 'image/jpeg' : f.type;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw bad('PNG किंवा JPG फोटो द्या (Use a PNG or JPG image)');
  const key = await putFile(mime, Buffer.from(await f.arrayBuffer()));
  const s = await getSettings();
  const old = s.letterhead[field];
  const lh = { ...s.letterhead, [field]: key };
  if (field === 'backgroundKey') lh.mode = 'image';
  await q('UPDATE settings SET letterhead=$1, updated_at=now() WHERE id=1', [JSON.stringify(lh)]);
  await deleteFiles([old]);
  return c.json(await settingsPayload());
});

api.delete('/settings/image/:kind', requireAdmin, async (c) => {
  const field = IMAGE_KINDS[c.req.param('kind')];
  if (!field) throw bad('Unknown image');
  const s = await getSettings();
  const lh = { ...s.letterhead, [field]: null };
  if (field === 'backgroundKey') lh.mode = 'design';
  await q('UPDATE settings SET letterhead=$1, updated_at=now() WHERE id=1', [JSON.stringify(lh)]);
  await deleteFiles([s.letterhead[field]]);
  return c.json(await settingsPayload());
});

api.get('/settings/image/:kind', async (c) => {
  const field = IMAGE_KINDS[c.req.param('kind')];
  const s = await getSettings();
  const f = field && (await getFile(s.letterhead[field]));
  if (!f) {
    if (c.req.param('kind') === 'logo' || c.req.param('kind') === 'signature') {
      const buf = await readFile(new URL(`../assets/${c.req.param('kind') === 'logo' ? 'lotus' : 'signature'}.png`, import.meta.url));
      return c.body(buf, 200, { 'Content-Type': 'image/png' });
    }
    throw bad('Not found', 404);
  }
  return c.body(f.data, 200, { 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=86400' });
});

// Sample letter with unsaved letterhead values, so the editor can preview before saving.
api.post('/settings/preview', async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const s = await getSettings();
  const lh = cleanLetterhead(b.letterhead || {}, s.letterhead);
  const sample = {
    id: 'preview', ref_no: `${lh.refPrefix || ''}${s.nextRefNo}/${today().slice(0, 4)}`, letter_date: today(),
    to_text: 'मा. जिल्हाधिकारी साहेब,\nजिल्हाधिकारी कार्यालय, अहिल्यानगर',
    subject: 'नमुना पत्र (Sample letter)',
    body: 'महोदय,\nहे लेटरहेडचे नमुना पत्र आहे. येथे आपल्या पत्राचा मजकूर येईल. मजकूर मोठा असल्यास पुढील पानावर आपोआप जाईल आणि प्रत्येक पानावर लेटरहेड दिसेल.\n\nधन्यवाद.',
    include_signature: true, merge_attachments: false,
  };
  const bytes = await renderLetterPdf(sample, { letterhead: mergeLetterhead(lh) });
  return c.body(bytes, 200, { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' });
});

registerThanks({ app, api, bad, str, contactInput, origin, requireAdmin });
app.route('/api', api);
app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

// ---------- web app ----------
app.use('/assets/*', serveStatic({ root: './dist', onFound: (_p, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable') }));
app.use('*', serveStatic({ root: './dist' }));
app.get('*', async (c) => {
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8').catch(() => null);
  if (!html) return c.text('Web app not built. Run npm run build.', 500);
  return c.html(html, 200, { 'Cache-Control': 'no-cache' });
});

// One-time contact import: SEED_CONTACTS_GZ = base64(gzip(JSON array)). Skips phones already saved,
// so redeploying with it still set does nothing new. Remove the variable after it has run.
async function seedContactsFromEnv() {
  // Either SEED_CONTACTS_GZ, or SEED_KEY to decrypt seed/contacts.enc (AES-256-GCM: iv12|tag16|data).
  const raw = process.env.SEED_CONTACTS_GZ;
  const key = process.env.SEED_KEY;
  if (!raw && !key) return;
  try {
    const { gunzipSync } = await import('node:zlib');
    let gz;
    if (raw) gz = Buffer.from(raw, 'base64');
    else {
      const { createDecipheriv } = await import('node:crypto');
      const enc = await readFile(new URL('../seed/contacts.enc', import.meta.url));
      const d = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64url'), enc.subarray(0, 12));
      d.setAuthTag(enc.subarray(12, 28));
      gz = Buffer.concat([d.update(enc.subarray(28)), d.final()]);
    }
    const list = JSON.parse(gunzipSync(gz).toString('utf8'));
    let added = 0, skipped = 0;
    for (const c0 of list) {
      let v;
      try { v = contactInput(c0); } catch { skipped++; continue; }
      // Family members often share one mobile, so match on name + phone, not phone alone.
      if (await one('SELECT 1 FROM contacts WHERE lower(name)=lower($1) AND phone=$2 AND deleted_at IS NULL', [v.name, v.phone])) { skipped++; continue; }
      await q('INSERT INTO contacts (id,name,phone,email,designation,groups,notes) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [newId('c_'), v.name, v.phone, v.email, v.designation, v.groups, v.notes]);
      added++;
    }
    console.log(`Contact seed: ${added} added, ${skipped} skipped (already there or invalid). Remove SEED_KEY / SEED_CONTACTS_GZ now.`);
  } catch (e) {
    console.error('Contact seed failed:', e.message);
  }
}

// ---------- start ----------
await migrate();
await ensureAdmin();
await seedContactsFromEnv();
const port = Number(process.env.PORT || 8080);
// Warm up Chromium so the first letter is quick, and say clearly in the logs if PDFs can't be made.
setTimeout(async () => {
  try {
    const t = Date.now();
    const s = await getSettings();
    const bytes = await renderLetterPdf(
      { id: 'selftest', ref_no: '1', letter_date: today(), to_text: '', subject: 'चाचणी', body: 'चाचणी', include_signature: true, merge_attachments: false },
      { letterhead: s.letterhead },
    );
    console.log(`PDF engine ready (${bytes.length} bytes in ${Date.now() - t} ms)`);
  } catch (e) {
    console.error('PDF engine FAILED:', e.message);
  }
}, 1000);
const server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => console.log(`Listening on :${port}`));
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    server.close();
    await closeBrowser();
    await pool.end().catch(() => {});
    process.exit(0);
  });
}
