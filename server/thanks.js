// "धन्यवाद" — thank-you cards for people whose work was done, sent on WhatsApp, with a feedback page.
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { bodyLimit } from 'hono/body-limit';
import { q, one, newId } from './db.js';
import { putFile, getFile, deleteFiles } from './letters.js';
import { fontCss, fillTemplate, defaultAsset } from './letterhead.js';
import { htmlToImage } from './pdf.js';
import { thanksPhotosHtml, birthdayPersonHtml } from './cards.js';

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
  salutation: 'प्रिय',
  cardLine: 'हे काम करण्यासाठी आपण मला जी संधी दिली, जो विश्वास दाखवला त्याबद्दल आपले मनःपूर्वक आभार.',
  tagline: 'आपला माणूस',
  name: 'केशव बाळू दवंगे',
  title: 'तालुका उपाध्यक्ष, भारतीय जनता पार्टी',
  place: 'ग्रामपंचायत हिवरगाव पावसा',
  phone: 'मो. 9561331050',
  showLogo: true,
  defaultPhoto: 'builtin:namaste',
  photos: [], // uploaded: [{ key, cutout }]
  bdayHeading: 'वाढदिवसाच्या हार्दिक शुभेच्छा!',
  bdayLine: 'आपणास उदंड आयुष्य, उत्तम आरोग्य आणि यश लाभो, हीच सदिच्छा!',
  bdayTagline: 'शुभेच्छुक',
  bdayPhoto: 'builtin:scarf-front',
  bdayMessage:
    'प्रिय {name},\nवाढदिवसाच्या हार्दिक शुभेच्छा! 🎂🎉\nआपणास उदंड आयुष्य, उत्तम आरोग्य आणि भरभराट लाभो.\n\nआपले शुभेच्छा कार्ड: {link}\n\n- {sender}',
  message:
    'नमस्कार {name} 🙏\nआपले काम "{work}" पूर्ण झाले आहे. हे काम करण्यासाठी आपण मला जी संधी दिली, जो विश्वास दाखवला त्याबद्दल आपले मनःपूर्वक आभार!\n\nआमचे काम कसे वाटले? आपला अभिप्राय इथे कळवा:\n{link}\n\n- {sender}',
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

const BDAY_CSS = `
  .bg { background: linear-gradient(140deg, #c2185b 0%, #f0521f 32%, #ff9f1c 62%, #ffd23f 100%) !important; }
  .stripe { background: rgba(255,255,255,.35) !important; }
  .circle { background: #ffcf33 !important; box-shadow: 0 0 0 18px rgba(255,255,255,.35); }
  .heading { font-size: 78px !important; line-height: 1.08 !important; color: #fff !important; text-shadow: 0 4px 0 #8e1442, 0 8px 18px rgba(0,0,0,.3) !important; }
  .bname { background:#fff; color:#b3164f; border-radius:22px; padding:14px 22px; font-weight:800; font-size:54px; line-height:1.12;
           box-shadow:0 6px 16px rgba(0,0,0,.18); }
  .line { color:#fff !important; text-shadow: 0 2px 6px rgba(0,0,0,.25); }
  .conf { position:absolute; border-radius:50%; opacity:.9; }
  .balloon { position:absolute; width:78px; height:96px; border-radius:50% 50% 48% 48%; box-shadow: inset -10px -12px 0 rgba(0,0,0,.12); }
  .balloon::after { content:''; position:absolute; left:50%; top:96px; width:2px; height:120px; background:rgba(255,255,255,.8); }
  .balloon::before { content:''; position:absolute; left:calc(50% - 7px); top:92px; border:7px solid transparent; border-bottom-color:inherit; }
`;
const CONFETTI = Array.from({ length: 26 }, (_, i) => {
  const x = (i * 397) % 1040, y = (i * 211) % 560, sz = 10 + ((i * 7) % 14);
  const col = ['#fff', '#ffe066', '#7cf29a', '#7fd3ff', '#ff8fb1'][i % 5];
  return `<i class="conf" style="left:${x}px;top:${y}px;width:${sz}px;height:${sz}px;background:${col}"></i>`;
}).join('');
const BALLOONS = `<div class="balloon" style="left:90px;top:610px;background:#ff4f81;border-bottom-color:#ff4f81"></div>
  <div class="balloon" style="left:200px;top:640px;background:#3ec7ff;border-bottom-color:#3ec7ff;transform:scale(.8)"></div>
  <div class="balloon" style="left:300px;top:600px;background:#7cf29a;border-bottom-color:#7cf29a;transform:scale(.9)"></div>`;

// Bump when the card design or its default wording changes, so stored cards are re-drawn.
const CARD_VER = 2;

export function dearLine(t, s) {
  const sal = (t.salutation ?? s.salutation ?? '').trim();
  return `${sal ? sal + ' ' : ''}${t.name},`;
}

export function cardHtml(t, s, photo, logo) {
  if (t.kind === 'birthday') return birthdayHtml(t, s, photo, logo);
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
    <div class="dear" data-fit="120">${esc(dearLine(t, s))}</div>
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

function birthdayHtml(t, s, photo, logo) {
  const base = cardHtml({ ...t, kind: 'thanks-shell', work: '' }, { ...s, heading: s.bdayHeading, cardLine: s.bdayLine, tagline: s.bdayTagline }, photo, logo);
  return base
    .replace('</style>', `${BDAY_CSS}</style>`)
    .replace('<div class="stripe"></div>', `<div class="stripe"></div>${CONFETTI}${BALLOONS}`)
    .replace(/<div class="dear"[^]*?<\/div>/, `<div class="bname" data-fit="200">${esc(t.name)}</div>`);
}

/** imgs: { workPhotos: [{mime,data}], person: {mime,data} } — photos of the work, or the birthday person's photo. */
export async function renderCard(t, settings, imgs = {}) {
  const s = settings || (await getThanksSettings());
  const photo = await photoData(t.photo || (t.kind === 'birthday' ? s.bdayPhoto : s.defaultPhoto), s);
  const logo = await defaultAsset('lotus.png');
  let html;
  if (t.kind === 'birthday' && imgs.person) html = birthdayPersonHtml(t, s, photo, logo, imgs.person);
  else if (t.kind !== 'birthday' && imgs.workPhotos?.length) html = thanksPhotosHtml(t, s, photo, logo, imgs.workPhotos);
  else html = cardHtml(t, s, photo, logo);
  return htmlToImage(html);
}

async function storedImages(t) {
  const workPhotos = [];
  for (const key of t.work_photos || []) {
    const f = await getFile(key);
    if (f) workPhotos.push({ mime: f.mime, data: f.data });
  }
  let person = null;
  if (t.kind === 'birthday' && t.contact_id) {
    const ct = await one('SELECT photo_key FROM contacts WHERE id=$1', [t.contact_id]);
    const f = ct?.photo_key && (await getFile(ct.photo_key));
    if (f) person = { mime: f.mime, data: f.data };
  }
  return { workPhotos, person };
}

async function cardFor(t) {
  if (t.card_ver === CARD_VER) {
    const f = await getFile(t.card_key);
    if (f) return f.data;
  }
  const bytes = await renderCard(t, null, await storedImages(t));
  const key = await putFile('image/jpeg', bytes);
  await q('UPDATE thanks SET card_key=$1, card_ver=$3 WHERE id=$2', [key, t.id, CARD_VER]);
  if (t.card_key) await deleteFiles([t.card_key]);
  t.card_key = key;
  t.card_ver = CARD_VER;
  return bytes;
}

const BOT = /facebookexternalhit|facebot|whatsapp|telegrambot|twitterbot|slackbot|discordbot|linkedinbot|googlebot|bingbot|bot\b|crawler|spider|preview/i;

function thankRow(t, linkFor, s) {
  const link = linkFor(t.token);
  return {
    id: t.id, contactId: t.contact_id, name: t.name, phone: t.phone, email: t.email, work: t.work, note: t.note,
    personPhotoUrl: t.contact_photo_key ? `/api/contacts/${t.contact_id}/photo?v=${t.contact_photo_key}` : null,
    workPhotos: (t.work_photos || []).map((k) => ({ key: k, url: `/api/thanks/${t.id}/photos/${k}` })),
    salutation: t.salutation, salutationShown: (t.salutation ?? s.salutation ?? '').trim(),
    kind: t.kind || 'thanks', photo: t.photo || (t.kind === 'birthday' ? s.bdayPhoto : s.defaultPhoto), link, createdAt: t.created_at, updatedAt: t.updated_at,
    firstOpenedAt: t.first_opened_at, openCount: t.open_count, rating: t.rating, feedback: t.feedback, feedbackAt: t.feedback_at,
    message: fillTemplate(t.kind === 'birthday' ? s.bdayMessage : s.message, { name: t.name, नाव: t.name, work: t.work || 'आपले काम', link, sender: s.name }).trim(),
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
    for (const k of ['heading', 'salutation', 'cardLine', 'tagline', 'name', 'title', 'place', 'phone', 'message', 'bdayHeading', 'bdayLine', 'bdayTagline', 'bdayMessage'])
      if (k in b) next[k] = str(b[k], /essage$/.test(k) ? 2000 : 300);
    if (b.bdayPhoto && photoList(cur).some((p) => p.id === b.bdayPhoto)) next.bdayPhoto = b.bdayPhoto;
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
    const toImg = async (x) => {
      if (!x) return null;
      if (x.key) {
        const f = await getFile(String(x.key).slice(0, 60));
        return f && /^image\//.test(f.mime) ? { mime: f.mime, data: f.data } : null;
      }
      const m = String(x.data || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
      return m && m[2].length < 4_000_000 ? { mime: m[1], data: Buffer.from(m[2], 'base64') } : null;
    };
    const workPhotos = (await Promise.all((b.workPhotos || []).slice(0, 3).map(toImg))).filter(Boolean);
    let person = await toImg(b.personPhoto);
    if (!person && b.contactId) {
      const ct = await one('SELECT photo_key FROM contacts WHERE id=$1', [String(b.contactId)]);
      person = await toImg(ct?.photo_key ? { key: ct.photo_key } : null);
    }
    const bytes = await renderCard({ kind: b.kind === 'birthday' ? 'birthday' : 'thanks', name: str(b.name, 120) || 'नाव', work: str(b.work, 300), photo: b.photo,
      salutation: typeof b.salutation === 'string' ? str(b.salutation, 40) : undefined }, s, { workPhotos, person });
    return c.body(bytes, 200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
  });

  // ----- photos of the work (up to 3 per thank-you) -----
  const IMG = ['image/jpeg', 'image/png', 'image/webp'];
  async function readImages(c, max) {
    const body = await c.req.parseBody({ all: true });
    let files = body.files ?? body.file ?? [];
    if (!Array.isArray(files)) files = [files];
    const out = [];
    for (const f of files.slice(0, max)) {
      if (typeof f === 'string') continue;
      const mime = f.type === 'image/jpg' ? 'image/jpeg' : f.type;
      if (!IMG.includes(mime)) throw bad('फक्त फोटो (JPG/PNG) चालतील');
      if (f.size > 12 * 1024 * 1024) throw bad('फोटो खूप मोठा आहे (१२ MB पर्यंत)');
      out.push({ mime, data: Buffer.from(await f.arrayBuffer()) });
    }
    return out;
  }

  api.post('/thanks/:id/photos', bodyLimit({ maxSize: 40 * 1024 * 1024 }), async (c) => {
    const t = await loadThank(c.req.param('id'));
    const room = 3 - (t.work_photos || []).length;
    if (room <= 0) throw bad('जास्तीत जास्त ३ फोटो');
    const keys = [];
    for (const img of await readImages(c, room)) keys.push(await putFile(img.mime, img.data));
    await q(`UPDATE thanks SET work_photos = work_photos || $2::jsonb, card_key=NULL, updated_at=now() WHERE id=$1`, [t.id, JSON.stringify(keys)]);
    await deleteFiles([t.card_key]);
    return c.json({ ok: true, added: keys.length });
  });

  api.delete('/thanks/:id/photos/:key', async (c) => {
    const t = await loadThank(c.req.param('id'));
    const key = c.req.param('key');
    if (!(t.work_photos || []).includes(key)) return c.json({ ok: true });
    await q(`UPDATE thanks SET work_photos = work_photos - $2, card_key=NULL, updated_at=now() WHERE id=$1`, [t.id, key]);
    await deleteFiles([key, t.card_key]);
    return c.json({ ok: true });
  });

  api.get('/thanks/:id/photos/:key', async (c) => {
    const t = await loadThank(c.req.param('id'));
    if (!(t.work_photos || []).includes(c.req.param('key'))) throw bad('Not found', 404);
    const f = await getFile(c.req.param('key'));
    return c.body(f.data, 200, { 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=86400' });
  });

  // ----- a contact's own photo (shown on their birthday card) -----
  async function dropContactCards(contactId) {
    const rows = await q(`SELECT id, card_key FROM thanks WHERE contact_id=$1 AND kind='birthday' AND card_key IS NOT NULL`, [contactId]);
    if (!rows.length) return;
    await q('UPDATE thanks SET card_key=NULL, updated_at=now() WHERE id = ANY($1)', [rows.map((r) => r.id)]);
    await deleteFiles(rows.map((r) => r.card_key));
  }

  api.post('/contacts/:id/photo', bodyLimit({ maxSize: 15 * 1024 * 1024 }), async (c) => {
    const ct = await one('SELECT * FROM contacts WHERE id=$1 AND deleted_at IS NULL', [c.req.param('id')]);
    if (!ct) throw bad('Not found', 404);
    const [img] = await readImages(c, 1);
    if (!img) throw bad('फोटो निवडा');
    const key = await putFile(img.mime, img.data);
    await q('UPDATE contacts SET photo_key=$2, updated_at=now() WHERE id=$1', [ct.id, key]);
    await deleteFiles([ct.photo_key]);
    await dropContactCards(ct.id);
    return c.json({ ok: true, photoUrl: `/api/contacts/${ct.id}/photo?v=${key}` });
  });

  api.delete('/contacts/:id/photo', async (c) => {
    const ct = await one('SELECT * FROM contacts WHERE id=$1', [c.req.param('id')]);
    if (ct?.photo_key) {
      await q('UPDATE contacts SET photo_key=NULL, updated_at=now() WHERE id=$1', [ct.id]);
      await deleteFiles([ct.photo_key]);
      await dropContactCards(ct.id);
    }
    return c.json({ ok: true });
  });

  api.get('/contacts/:id/photo', async (c) => {
    const ct = await one('SELECT photo_key FROM contacts WHERE id=$1', [c.req.param('id')]);
    const f = ct?.photo_key && (await getFile(ct.photo_key));
    if (!f) throw bad('Not found', 404);
    return c.body(f.data, 200, { 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=86400' });
  });

  // ----- thanks records -----
  api.get('/thanks', async (c) => {
    const s = await getThanksSettings();
    const search = `%${str(c.req.query('q'), 100).toLowerCase()}%`;
    const kind = c.req.query('kind') === 'birthday' ? 'birthday' : 'thanks';
    const rows = await q(
      `SELECT t.*, (SELECT max(created_at) FROM thank_events e WHERE e.thank_id=t.id) AS last_sent_at,
         (SELECT json_agg(json_build_object('channel', e.channel, 'at', e.created_at) ORDER BY e.created_at DESC) FROM thank_events e WHERE e.thank_id=t.id) AS sends
       FROM thanks t WHERE t.deleted_at IS NULL AND t.kind = $2 AND (lower(t.name) LIKE $1 OR t.phone LIKE $1 OR lower(t.work) LIKE $1 OR lower(t.feedback) LIKE $1)
       ORDER BY t.created_at DESC LIMIT 500`,
      [search, kind],
    );
    const stats = await one(`SELECT count(*)::int AS total, count(rating)::int AS rated, round(avg(rating)::numeric, 1)::float AS avg
      FROM thanks WHERE deleted_at IS NULL AND kind='thanks'`);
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
      `INSERT INTO thanks (id, contact_id, name, phone, email, work, note, photo, token, author_id, kind, salutation) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, ct.id, ct.name, ct.phone, ct.email, str(b.work, 300), str(b.note, 2000), str(b.photo, 100), randomBytes(16).toString('base64url'), c.get('user').id,
        b.kind === 'birthday' ? 'birthday' : 'thanks', typeof b.salutation === 'string' ? str(b.salutation, 40) : null],
    );
    return c.json({ id });
  });

  async function loadThank(id) {
    const t = await one(
      `SELECT t.*, (SELECT json_agg(json_build_object('channel', e.channel, 'at', e.created_at) ORDER BY e.created_at DESC) FROM thank_events e WHERE e.thank_id=t.id) AS sends,
         (SELECT photo_key FROM contacts WHERE id=t.contact_id) AS contact_photo_key
       FROM thanks t WHERE t.id=$1 AND t.deleted_at IS NULL`,
      [id],
    );
    if (!t) throw bad('सापडले नाही (Not found)', 404);
    return t;
  }

  api.get('/thanks/:id', async (c) => {
    const s = await getThanksSettings();
    const t = await loadThank(c.req.param('id'));
    if (!t.card_key || t.card_ver !== CARD_VER) cardFor(t).catch(() => {});
    return c.json({ thank: thankRow(t, linkFor(c), s) });
  });

  api.put('/thanks/:id', async (c) => {
    const t = await loadThank(c.req.param('id'));
    const b = await c.req.json();
    await q(`UPDATE thanks SET work=$2, note=$3, photo=$4, salutation=$5, card_key=NULL, updated_at=now() WHERE id=$1`,
      [t.id, str(b.work, 300), str(b.note, 2000), str(b.photo, 100), typeof b.salutation === 'string' ? str(b.salutation, 40) : null]);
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

  // ----- birthdays -----
  const istToday = () => {
    const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()).split('-').map(Number);
    return { y, m, d };
  };
  function daysUntil(day, month, t) {
    const today = Date.UTC(t.y, t.m - 1, t.d);
    let next = Date.UTC(t.y, month - 1, day);
    // 29 Feb birthdays are greeted on 28 Feb in other years.
    if (month === 2 && day === 29 && new Date(next).getUTCMonth() !== 1) next = Date.UTC(t.y, 1, 28);
    if (next < today) next = Date.UTC(t.y + 1, month - 1, day);
    return Math.round((next - today) / 86400000);
  }

  api.get('/birthdays', async (c) => {
    const t = istToday();
    const rows = await q(`SELECT ct.id, ct.name, ct.phone, ct.designation, ct.groups, ct.birth_day, ct.birth_month, ct.birth_year, ct.photo_key,
        (SELECT json_build_object('id', g.id, 'sent', EXISTS (SELECT 1 FROM thank_events e WHERE e.thank_id=g.id))
         FROM thanks g WHERE g.contact_id=ct.id AND g.kind='birthday' AND g.deleted_at IS NULL
           AND extract(year FROM g.created_at AT TIME ZONE 'Asia/Kolkata') = $1 ORDER BY g.created_at DESC LIMIT 1) AS greeting
      FROM contacts ct WHERE ct.deleted_at IS NULL AND ct.birth_month IS NOT NULL`, [t.y]);
    const list = rows
      .map((r) => ({
        id: r.id, name: r.name, phone: r.phone, designation: r.designation, groups: r.groups,
        photoUrl: r.photo_key ? `/api/contacts/${r.id}/photo?v=${r.photo_key}` : null,
        day: r.birth_day, month: r.birth_month, year: r.birth_year,
        // Age they turn on the coming (or today's) birthday.
        age: r.birth_year ? (r.birth_month < t.m || (r.birth_month === t.m && r.birth_day < t.d) ? t.y + 1 : t.y) - r.birth_year : null,
        daysUntil: daysUntil(r.birth_day, r.birth_month, t), greeting: r.greeting,
      }))
      .sort((a, b) => a.daysUntil - b.daysUntil || a.name.localeCompare(b.name));
    const missing = (await one('SELECT count(*)::int AS n FROM contacts WHERE deleted_at IS NULL AND birth_month IS NULL')).n;
    return c.json({ birthdays: list, missing, today: t });
  });

  // Today's (or any) birthday greeting for a contact: reuse this year's card if it exists.
  api.post('/birthdays/:contactId/greet', async (c) => {
    const ct = await one('SELECT * FROM contacts WHERE id=$1 AND deleted_at IS NULL', [c.req.param('contactId')]);
    if (!ct) throw bad('Not found', 404);
    const t = istToday();
    const existing = await one(`SELECT id FROM thanks WHERE contact_id=$1 AND kind='birthday' AND deleted_at IS NULL
      AND extract(year FROM created_at AT TIME ZONE 'Asia/Kolkata') = $2 ORDER BY created_at DESC LIMIT 1`, [ct.id, t.y]);
    if (existing) return c.json({ id: existing.id });
    const id = newId('t_');
    await q(`INSERT INTO thanks (id, contact_id, name, phone, email, work, note, photo, token, author_id, kind) VALUES ($1,$2,$3,$4,$5,'','','',$6,$7,'birthday')`,
      [id, ct.id, ct.name, ct.phone, ct.email, randomBytes(16).toString('base64url'), c.get('user').id]);
    return c.json({ id });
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
    if (t.kind === 'birthday') {
      const bbody = `
        <img class="card" src="${img}" alt="शुभेच्छा">
        <a class="btn" href="${img}" download="vadhdivas-shubhechha.jpg">⬇️ फोटो डाउनलोड करा</a>
        <section class="box">
          ${done ? `<h2>🙏 आपला संदेश ${esc(s.name)} यांना मिळाला.</h2>` : `<h2>🎂 वाढदिवसाच्या हार्दिक शुभेच्छा!</h2><p>${esc(s.name)} यांना उत्तर पाठवायचे असल्यास इथे लिहा.</p>`}
          <form method="post" action="/t/${t.token}/feedback">
            <textarea name="comment" rows="3" maxlength="1000" required placeholder="आपला संदेश…">${esc(t.feedback)}</textarea>
            <button type="submit">संदेश पाठवा</button>
          </form>
        </section>`;
      return c.html(page(`${s.bdayHeading} ${t.name}`, bbody, s, {
        'og:title': `${t.name} — ${s.bdayHeading}`, 'og:description': `${s.bdayTagline}: ${s.name}`,
        'og:image': img, 'og:image:secure_url': img, 'og:url': `${base}/t/${t.token}`, 'og:image:width': '1080', 'og:image:height': '1080', 'og:image:type': 'image/jpeg', 'og:type': 'website',
      }));
    }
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
      'og:image': img, 'og:image:secure_url': img, 'og:url': `${base}/t/${t.token}`, 'og:image:width': '1080', 'og:image:height': '1080', 'og:image:type': 'image/jpeg', 'og:type': 'website',
    }));
  });

  app.post('/t/:token/feedback', async (c) => {
    const t = await byToken(c.req.param('token'));
    if (!t) return c.text('Not found', 404);
    const form = await c.req.parseBody();
    const rating = Number(form.rating) ? Math.min(5, Math.max(1, Number(form.rating))) : 0;
    const comment = String(form.comment || '').trim().slice(0, 1000);
    if (rating || (t.kind === 'birthday' && comment)) {
      await q('UPDATE thanks SET rating=$2, feedback=$3, feedback_at=now() WHERE id=$1', [t.id, t.kind === 'birthday' ? null : rating, comment]);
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
  ${og['og:image'] ? `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(og['og:image'])}">` : ''}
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
