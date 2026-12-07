// "धन्यवाद" — thank-you cards for people whose work was done, sent on WhatsApp, with a feedback page.
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { bodyLimit } from 'hono/body-limit';
import { q, one, newId } from './db.js';
import { putFile, getFile, deleteFiles } from './letters.js';
import { fontCss, fillTemplate, defaultAsset } from './letterhead.js';
import { htmlToImage } from './pdf.js';

const PHOTO_DIR = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'assets', 'photos');
export const BUILTIN_PHOTOS = [
  { id: 'builtin:namaste', file: 'namaste.png', label: 'नमस्कार' },
  { id: 'builtin:scarf-front', file: 'scarf-front.png', label: 'भाजपा उपरणे' },
  { id: 'builtin:scarf-side', file: 'scarf-side.png', label: 'भाजपा उपरणे २' },
  { id: 'builtin:white-shirt', file: 'white-shirt.png', label: 'पांढरा शर्ट' },
  { id: 'builtin:kurta', file: 'kurta.png', label: 'हिरवा कुर्ता' },
];

export const DEFAULT_THANKS = {
  heading: 'धन्यवाद!',
  cardLine: 'आपण दाखवलेल्या विश्वासाबद्दल मनःपूर्वक आभार. सेवेसाठी सदैव तत्पर.',
  tagline: 'आपला माणूस',
  name: 'केशव बाळू दवंगे',
  title: 'तालुका उपाध्यक्ष, भारतीय जनता पार्टी',
  place: 'ग्रामपंचायत हिवरगाव पावसा',
  phone: 'मो. 9561331050',
  showLogo: true,
  defaultPhoto: 'builtin:namaste',
  photos: [], // uploaded: [{ key, cutout }]
  message:
    'नमस्कार {name} 🙏\nआपले काम ({work}) पूर्ण झाले आहे. आपण दाखवलेल्या विश्वासाबद्दल मनःपूर्वक धन्यवाद!\n\nआमचे काम कसे वाटले? आपला अभिप्राय इथे कळवा:\n{link}\n\n- {sender}',
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

export async function getThanksSettings() {
  const s = await one('SELECT thanks FROM settings WHERE id=1');
  return { ...DEFAULT_THANKS, ...(s?.thanks || {}) };
}

/** PNG with an alpha channel = a cut-out photo that can stand in front of the circle. */
function pngHasAlpha(buf) {
  return buf.length > 26 && buf.readUInt32BE(0) === 0x89504e47 && [4, 6].includes(buf[25]);
}

async function photoData(id, settings) {
  const b = BUILTIN_PHOTOS.find((p) => p.id === id);
  if (b) return { data: await readFile(path.join(PHOTO_DIR, b.file)), mime: 'image/png', cutout: true };
  const up = (settings.photos || []).find((p) => p.key === id);
  if (up) {
    const f = await getFile(up.key);
    if (f) return { data: f.data, mime: f.mime, cutout: up.cutout };
  }
  if (id !== DEFAULT_THANKS.defaultPhoto) return photoData(DEFAULT_THANKS.defaultPhoto, settings);
  return null;
}

export function photoList(settings) {
  return [
    ...BUILTIN_PHOTOS.map((p) => ({ id: p.id, label: p.label, url: `/api/thank-photo/${encodeURIComponent(p.id)}`, builtin: true })),
    ...(settings.photos || []).map((p, i) => ({ id: p.key, label: `फोटो ${i + 1}`, url: `/api/thank-photo/${encodeURIComponent(p.key)}`, builtin: false })),
  ];
}

export function cardHtml(t, s, photo, logo) {
  const uri = photo ? `data:${photo.mime};base64,${Buffer.from(photo.data).toString('base64')}` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${fontCss()}
  * { box-sizing:border-box; margin:0; }
  html,body { width:1080px; height:1080px; overflow:hidden; font-family:'Mukta',sans-serif; }
  .bg { position:absolute; inset:0; background: linear-gradient(135deg, #e5391b 0%, #f7871c 30%, #ffc61e 62%, #b9e85c 88%, #6fe07a 100%); }
  .stripe { position:absolute; left:-200px; top:300px; width:1600px; height:150px; background:rgba(255,255,255,.75);
            transform:rotate(-24deg); filter: blur(1px); border-radius:40px; }
  .stripe.s2 { top:420px; height:40px; background:rgba(255,255,255,.45); }
  .circle { position:absolute; right:40px; top:170px; width:560px; height:560px; border-radius:50%; background:#ea7317; }
  .photo { position:absolute; right:40px; bottom:250px; width:560px; height:720px; display:flex; align-items:flex-end; justify-content:center; }
  .photo img { max-width:600px; max-height:700px; object-fit:contain; filter: drop-shadow(0 10px 18px rgba(0,0,0,.25)); }
  .photo.round { right:60px; top:190px; bottom:auto; width:520px; height:520px; border-radius:50%; overflow:hidden; border:10px solid #fff; }
  .photo.round img { width:100%; height:100%; max-width:none; max-height:none; object-fit:cover; }
  .logo { position:absolute; right:34px; top:30px; width:140px; height:140px; border-radius:50%;
          background: linear-gradient(#f07a1a 0 58%, #1f8f2a 58% 100%); display:flex; align-items:center; justify-content:center;
          box-shadow:0 4px 12px rgba(0,0,0,.2); }
  .logo img { width:100px; filter: brightness(0) invert(1); }
  .left { position:absolute; left:56px; top:70px; width:470px; display:flex; flex-direction:column; gap:22px; }
  .heading { font-weight:800; font-size:128px; line-height:1; color:#fff8c4;
             text-shadow: 0 4px 0 #b4320f, 0 8px 18px rgba(0,0,0,.25); letter-spacing:-1px; }
  .dear { font-weight:700; font-size:46px; line-height:1.15; color:#7a1d06; }
  .work { background:#fff; color:#145c1d; border-radius:22px; padding:18px 24px; font-weight:700; font-size:36px; line-height:1.25;
          box-shadow:0 6px 16px rgba(0,0,0,.15); max-height:250px; overflow:hidden; }
  .work small { display:block; font-size:24px; font-weight:600; color:#6b6b6b; margin-bottom:4px; }
  .line { font-weight:600; font-size:30px; line-height:1.3; color:#4a1503; max-height:160px; overflow:hidden; }
  .foot { position:absolute; left:0; right:0; bottom:0; height:250px; background:#13802a; color:#fff;
          clip-path: ellipse(120% 100% at 50% 100%); padding:22px 50px 0; text-align:center; }
  .foot .tag { line-height:1.2; font-size:30px; font-weight:700; color:#ffe66b; letter-spacing:1px; }
  .foot .nm { font-size:64px; font-weight:800; line-height:1.05; color:#fff; text-shadow:0 3px 0 rgba(0,0,0,.25); }
  .foot .tt { font-size:28px; font-weight:600; margin-top:4px; line-height:1.3; }
  .foot .ph { display:inline-block; margin-top:6px; background:#d32f1a; line-height:1.35; color:#fff; border-radius:40px; padding:2px 26px; font-size:32px; font-weight:800; }
  </style></head><body>
  <div class="bg"></div><div class="stripe"></div><div class="stripe s2"></div>
  ${photo?.cutout ? '<div class="circle"></div>' : ''}
  ${uri ? `<div class="photo${photo.cutout ? '' : ' round'}"><img src="${uri}"></div>` : ''}
  ${s.showLogo && logo ? `<div class="logo"><img src="${logo}"></div>` : ''}
  <div class="left">
    <div class="heading" data-fit="140">${esc(s.heading)}</div>
    <div class="dear" data-fit="120">प्रिय ${esc(t.name)},</div>
    ${t.work ? `<div class="work" data-fit="250"><small>आपले काम</small>${esc(t.work)}</div>` : ''}
    ${s.cardLine ? `<div class="line" data-fit="160">${esc(s.cardLine)}</div>` : ''}
  </div>
  <div class="foot">
    ${s.tagline ? `<div class="tag">— ${esc(s.tagline)} —</div>` : ''}
    <div class="nm" data-fit="72">${esc(s.name)}</div>
    ${s.title || s.place ? `<div class="tt">${esc([s.title, s.place].filter(Boolean).join(' · '))}</div>` : ''}
    ${s.phone ? `<div class="ph">${esc(s.phone)}</div>` : ''}
  </div>
  <script>
  // Shrink any text that is too long for its box.
  window.__fit = () => document.querySelectorAll('[data-fit]').forEach((el) => {
    const max = Number(el.dataset.fit);
    let size = parseFloat(getComputedStyle(el).fontSize);
    el.style.maxHeight = 'none';
    while (el.scrollHeight > max && size > 16) { size -= 2; el.style.fontSize = size + 'px'; }
  });
  </script>
  </body></html>`;
}

export async function renderCard(t, settings) {
  const s = settings || (await getThanksSettings());
  const photo = await photoData(t.photo || s.defaultPhoto, s);
  return htmlToImage(cardHtml(t, s, photo, await defaultAsset('lotus.png')));
}

async function cardFor(t) {
  const f = await getFile(t.card_key);
  if (f) return f.data;
  const bytes = await renderCard(t);
  const key = await putFile('image/jpeg', bytes);
  await q('UPDATE thanks SET card_key=$1 WHERE id=$2', [key, t.id]);
  return bytes;
}

const BOT = /facebookexternalhit|facebot|whatsapp|telegrambot|twitterbot|slackbot|discordbot|linkedinbot|googlebot|bingbot|bot\b|crawler|spider|preview/i;

function thankRow(t, linkFor, s) {
  const link = linkFor(t.token);
  return {
    id: t.id, contactId: t.contact_id, name: t.name, phone: t.phone, email: t.email, work: t.work, note: t.note,
    photo: t.photo || s.defaultPhoto, link, createdAt: t.created_at, updatedAt: t.updated_at,
    firstOpenedAt: t.first_opened_at, openCount: t.open_count, rating: t.rating, feedback: t.feedback, feedbackAt: t.feedback_at,
    message: fillTemplate(s.message, { name: t.name, नाव: t.name, work: t.work || 'आपले काम', link, sender: s.name }).trim(),
    sends: t.sends || [], lastSentAt: t.last_sent_at,
  };
}

export function registerThanks({ app, api, bad, str, contactInput, origin, requireAdmin }) {
  const linkFor = (c) => (token) => `${origin(c)}/t/${token}`;

  // ----- photos -----
  api.get('/thank-photo/:id', async (c) => {
    const id = c.req.param('id');
    const b = BUILTIN_PHOTOS.find((p) => p.id === id);
    if (b) return c.body(await readFile(path.join(PHOTO_DIR, b.file)), 200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' });
    const f = await getFile(id);
    if (!f) throw bad('Not found', 404);
    return c.body(f.data, 200, { 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=86400' });
  });

  api.post('/settings/thank-photo', requireAdmin, bodyLimit({ maxSize: 15 * 1024 * 1024 }), async (c) => {
    const body = await c.req.parseBody();
    const f = body.file;
    if (!f || typeof f === 'string') throw bad('No file');
    const mime = f.type === 'image/jpg' ? 'image/jpeg' : f.type;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw bad('PNG किंवा JPG फोटो द्या');
    const data = Buffer.from(await f.arrayBuffer());
    const key = await putFile(mime, data);
    const s = await getThanksSettings();
    const photos = [...(s.photos || []), { key, cutout: mime === 'image/png' && pngHasAlpha(data) }];
    await q(`UPDATE settings SET thanks = thanks || $1::jsonb WHERE id=1`, [JSON.stringify({ photos })]);
    return c.json({ ok: true, id: key });
  });

  api.delete('/settings/thank-photo/:key', requireAdmin, async (c) => {
    const key = c.req.param('key');
    const s = await getThanksSettings();
    const photos = (s.photos || []).filter((p) => p.key !== key);
    const patch = { photos, ...(s.defaultPhoto === key ? { defaultPhoto: DEFAULT_THANKS.defaultPhoto } : {}) };
    await q(`UPDATE settings SET thanks = thanks || $1::jsonb WHERE id=1`, [JSON.stringify(patch)]);
    await deleteFiles([key]);
    return c.json({ ok: true });
  });

  api.get('/thanks-settings', async (c) => {
    const s = await getThanksSettings();
    return c.json({ settings: s, photos: photoList(s), defaults: DEFAULT_THANKS });
  });

  api.put('/thanks-settings', requireAdmin, async (c) => {
    const b = await c.req.json();
    const cur = await getThanksSettings();
    const next = {};
    for (const k of ['heading', 'cardLine', 'tagline', 'name', 'title', 'place', 'phone', 'message']) if (k in b) next[k] = str(b[k], k === 'message' ? 2000 : 300);
    if ('showLogo' in b) next.showLogo = Boolean(b.showLogo);
    if (b.defaultPhoto && photoList(cur).some((p) => p.id === b.defaultPhoto)) next.defaultPhoto = b.defaultPhoto;
    await q(`UPDATE settings SET thanks = thanks || $1::jsonb WHERE id=1`, [JSON.stringify(next)]);
    // Cards not sent yet should pick up the new design.
    const unsent = await q(`SELECT id, card_key FROM thanks t WHERE card_key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM thank_events e WHERE e.thank_id=t.id)`);
    if (unsent.length) {
      await q('UPDATE thanks SET card_key=NULL WHERE id = ANY($1)', [unsent.map((u) => u.id)]);
      await deleteFiles(unsent.map((u) => u.card_key));
    }
    const s = await getThanksSettings();
    return c.json({ settings: s, photos: photoList(s), defaults: DEFAULT_THANKS });
  });

  // Live preview while typing (not saved).
  api.post('/thanks/preview', async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const s = { ...(await getThanksSettings()), ...(b.settings || {}) };
    const bytes = await renderCard({ name: str(b.name, 120) || 'नाव', work: str(b.work, 300), photo: b.photo }, s);
    return c.body(bytes, 200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
  });

  // ----- thanks records -----
  api.get('/thanks', async (c) => {
    const s = await getThanksSettings();
    const search = `%${str(c.req.query('q'), 100).toLowerCase()}%`;
    const rows = await q(
      `SELECT t.*, (SELECT max(created_at) FROM thank_events e WHERE e.thank_id=t.id) AS last_sent_at,
         (SELECT json_agg(json_build_object('channel', e.channel, 'at', e.created_at) ORDER BY e.created_at DESC) FROM thank_events e WHERE e.thank_id=t.id) AS sends
       FROM thanks t WHERE t.deleted_at IS NULL AND (lower(t.name) LIKE $1 OR t.phone LIKE $1 OR lower(t.work) LIKE $1 OR lower(t.feedback) LIKE $1)
       ORDER BY t.created_at DESC LIMIT 500`,
      [search],
    );
    const stats = await one(`SELECT count(*)::int AS total, count(rating)::int AS rated, round(avg(rating)::numeric, 1)::float AS avg
      FROM thanks WHERE deleted_at IS NULL`);
    return c.json({ thanks: rows.map((t) => thankRow(t, linkFor(c), s)), stats });
  });

  async function resolveContact(b) {
    if (b.contactId) {
      const ct = await one('SELECT * FROM contacts WHERE id=$1 AND deleted_at IS NULL', [b.contactId]);
      if (ct) return ct;
    }
    const v = contactInput(b.newContact || {});
    let ct = v.phone ? await one('SELECT * FROM contacts WHERE phone=$1 AND lower(name)=lower($2) AND deleted_at IS NULL', [v.phone, v.name]) : null;
    if (!ct) {
      ct = await one(`INSERT INTO contacts (id,name,phone,email,designation,groups,notes) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [newId('c_'), v.name, v.phone, v.email, v.designation, v.groups, v.notes]);
    }
    return ct;
  }

  api.post('/thanks', async (c) => {
    const b = await c.req.json();
    const ct = await resolveContact(b);
    const id = newId('t_');
    await q(
      `INSERT INTO thanks (id, contact_id, name, phone, email, work, note, photo, token, author_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, ct.id, ct.name, ct.phone, ct.email, str(b.work, 300), str(b.note, 2000), str(b.photo, 100), randomBytes(16).toString('base64url'), c.get('user').id],
    );
    return c.json({ id });
  });

  async function loadThank(id) {
    const t = await one(
      `SELECT t.*, (SELECT json_agg(json_build_object('channel', e.channel, 'at', e.created_at) ORDER BY e.created_at DESC) FROM thank_events e WHERE e.thank_id=t.id) AS sends
       FROM thanks t WHERE t.id=$1 AND t.deleted_at IS NULL`,
      [id],
    );
    if (!t) throw bad('सापडले नाही (Not found)', 404);
    return t;
  }

  api.get('/thanks/:id', async (c) => {
    const s = await getThanksSettings();
    return c.json({ thank: thankRow(await loadThank(c.req.param('id')), linkFor(c), s) });
  });

  api.put('/thanks/:id', async (c) => {
    const t = await loadThank(c.req.param('id'));
    const b = await c.req.json();
    await q(`UPDATE thanks SET work=$2, note=$3, photo=$4, card_key=NULL, updated_at=now() WHERE id=$1`,
      [t.id, str(b.work, 300), str(b.note, 2000), str(b.photo, 100)]);
    await deleteFiles([t.card_key]);
    return c.json({ ok: true });
  });

  api.delete('/thanks/:id', async (c) => {
    await q('UPDATE thanks SET deleted_at=now() WHERE id=$1', [c.req.param('id')]);
    return c.json({ ok: true });
  });

  api.get('/thanks/:id/card.jpg', async (c) => {
    const t = await loadThank(c.req.param('id'));
    const name = `dhanyavad-${t.name.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 30)}.jpg`;
    return c.body(await cardFor(t), 200, {
      'Content-Type': 'image/jpeg',
      'Content-Disposition': `inline; filename="card.jpg"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'private, no-store',
    });
  });

  api.post('/thanks/:id/send', async (c) => {
    const { channel } = await c.req.json();
    if (!['whatsapp', 'share', 'sms', 'copy'].includes(channel)) throw bad('Unknown channel');
    const t = await loadThank(c.req.param('id'));
    await q('INSERT INTO thank_events (id, thank_id, channel, actor_id) VALUES ($1,$2,$3,$4)', [newId('e_'), t.id, channel, c.get('user').id]);
    return c.json({ ok: true });
  });

  // ----- public page (server-rendered so WhatsApp shows the card as the link preview) -----
  async function byToken(token) {
    return one('SELECT * FROM thanks WHERE token=$1 AND deleted_at IS NULL', [String(token).slice(0, 60)]);
  }

  app.get('/t/:token/card.jpg', async (c) => {
    const t = await byToken(c.req.param('token'));
    if (!t) return c.text('Not found', 404);
    return c.body(await cardFor(t), 200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' });
  });

  app.get('/t/:token', async (c) => {
    const t = await byToken(c.req.param('token'));
    const s = await getThanksSettings();
    if (!t) return c.html(page('दुवा उपलब्ध नाही', '<p>हा दुवा उपलब्ध नाही.</p>', s), 404);
    if (!BOT.test(c.req.header('user-agent') || '')) {
      await q(`UPDATE thanks SET open_count=open_count+1, last_opened_at=now(), first_opened_at=COALESCE(first_opened_at, now()) WHERE id=$1`, [t.id]);
    }
    const base = origin(c);
    const img = `${base}/t/${t.token}/card.jpg?v=${t.card_key || t.updated_at?.getTime?.() || ''}`;
    const done = c.req.query('done');
    // Reversed in the page with row-reverse so CSS can light up every star up to the chosen one.
    const stars = [5, 4, 3, 2, 1]
      .map((n) => `<label class="star"><input type="radio" name="rating" value="${n}" ${t.rating === n ? 'checked' : ''} required><span>${'★'}</span><em>${['', 'खूप वाईट', 'ठीक नाही', 'ठीक', 'चांगले', 'खूप छान'][n]}</em></label>`)
      .join('');
    const body = `
      <img class="card" src="${img}" alt="धन्यवाद">
      <a class="btn" href="${img}" download="dhanyavad.jpg">⬇️ फोटो डाउनलोड करा</a>
      <section class="box">
        ${done ? '<h2>🙏 आपला अभिप्राय मिळाला. धन्यवाद!</h2><p>पुन्हा बदलायचा असल्यास खाली बदला.</p>' : `<h2>आमचे काम कसे वाटले?</h2><p>आपला अभिप्राय ${esc(s.name)} यांना थेट मिळेल.</p>`}
        <form method="post" action="/t/${t.token}/feedback">
          <div class="stars">${stars}</div>
          <textarea name="comment" rows="3" maxlength="1000" placeholder="काही सांगायचे असल्यास इथे लिहा (ऐच्छिक)">${esc(t.feedback)}</textarea>
          <button type="submit">अभिप्राय पाठवा</button>
        </form>
      </section>
      ${s.phone ? `<p class="call"><a href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">📞 ${esc(s.phone)}</a></p>` : ''}`;
    return c.html(page(`${s.heading} ${t.name}`, body, s, {
      'og:title': `${s.heading} ${t.name} — ${s.name}`,
      'og:description': t.work ? `आपले काम: ${t.work}` : s.cardLine,
      'og:image': img, 'og:image:width': '1080', 'og:image:height': '1080', 'og:image:type': 'image/jpeg', 'og:type': 'website',
    }));
  });

  app.post('/t/:token/feedback', async (c) => {
    const t = await byToken(c.req.param('token'));
    if (!t) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    const rating = Math.min(5, Math.max(1, Number(form.rating) || 0));
    if (rating) {
      await q('UPDATE thanks SET rating=$2, feedback=$3, feedback_at=now() WHERE id=$1', [t.id, rating, String(form.comment || '').trim().slice(0, 1000)]);
    }
    return c.redirect(`/t/${t.token}?done=1`, 303);
  });
}

function page(title, body, s, og = {}) {
  return `<!doctype html><html lang="mr"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${esc(title)}</title>
  ${Object.entries(og).map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join('\n  ')}
  <link rel="icon" href="/icon-192.png">
  <style>
    body { margin:0; font-family: Mukta, 'Noto Sans Devanagari', system-ui, sans-serif; background:#fff8f3; color:#1d1b19; }
    main { max-width:560px; margin:0 auto; padding:14px 14px 40px; text-align:center; }
    .card { width:100%; border-radius:16px; box-shadow:0 6px 24px rgba(0,0,0,.15); display:block; }
    .btn { display:inline-block; margin:12px 0; padding:10px 18px; border-radius:12px; border:1px solid #ddcfc4; background:#fff; color:#1d1b19; text-decoration:none; font-weight:600; }
    .box { background:#fff; border:1px solid #eadfd6; border-radius:16px; padding:16px; margin-top:8px; }
    h2 { margin:4px 0; font-size:1.3rem; }
    p { color:#6b625b; margin:6px 0; }
    .stars { display:flex; justify-content:center; gap:4px; margin:12px 0 6px; flex-direction:row-reverse; }
    .star { cursor:pointer; display:flex; flex-direction:column; align-items:center; width:62px; }
    .star input { position:absolute; opacity:0; }
    .star span { font-size:44px; line-height:1; color:#d9cfc6; transition:transform .1s; }
    .star em { font-style:normal; font-size:.72rem; color:#8a817a; }
    .star:hover span, .star:hover ~ .star span, .star input:checked + span, .star:has(input:checked) ~ .star span { color:#f5a300; }
    .star input:checked + span { transform:scale(1.15); }
    textarea { width:100%; box-sizing:border-box; font:inherit; padding:10px; border:1px solid #d8cbc0; border-radius:10px; margin-top:8px; }
    button { margin-top:10px; width:100%; padding:13px; border:0; border-radius:12px; background:#e8531a; color:#fff; font:inherit; font-weight:700; font-size:1.05rem; }
    .call a { color:#c94310; font-weight:700; text-decoration:none; font-size:1.1rem; }
  </style></head><body><main>${body}</main></body></html>`;
}
