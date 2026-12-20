// Card layouts with extra photos: thank-you with photos of the work, birthday with the person's own photo.
import { fontCss } from './letterhead.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
export const uri = (img) => (img ? `data:${img.mime};base64,${Buffer.from(img.data).toString('base64')}` : '');

const BASE_CSS = `
  * { box-sizing:border-box; margin:0; }
  html,body { width:1080px; height:1080px; overflow:hidden; font-family:'Mukta',sans-serif; }
  .bg { position:absolute; inset:0; }
  .stripe { position:absolute; left:-200px; top:300px; width:1600px; height:150px; background:rgba(255,255,255,.6); transform:rotate(-24deg); border-radius:40px; }
  .logo { position:absolute; right:34px; top:30px; width:130px; height:130px; border-radius:50%; z-index:5;
          background: linear-gradient(#f07a1a 0 58%, #1f8f2a 58% 100%); display:flex; align-items:center; justify-content:center; box-shadow:0 4px 12px rgba(0,0,0,.2); }
  .logo img { width:92px; filter: brightness(0) invert(1); }
  .foot { position:absolute; left:0; right:0; bottom:0; height:250px; background:#13802a; color:#fff; z-index:3;
          clip-path: ellipse(120% 100% at 50% 100%); padding:22px 50px 0; text-align:center; }
  .foot .tag { line-height:1.2; font-size:30px; font-weight:700; color:#ffe66b; letter-spacing:1px; }
  .foot .nm { font-size:64px; font-weight:800; line-height:1.05; text-shadow:0 3px 0 rgba(0,0,0,.25); }
  .foot .tt { font-size:28px; font-weight:600; margin-top:4px; line-height:1.3; }
  .foot .ph { display:inline-block; margin-top:6px; background:#d32f1a; border-radius:40px; padding:2px 26px; font-size:32px; font-weight:800; line-height:1.35; }
  .me { position:absolute; display:flex; align-items:flex-end; justify-content:center; z-index:2; }
  .me img { max-width:100%; max-height:100%; object-fit:contain; filter: drop-shadow(0 8px 14px rgba(0,0,0,.28)); }
  .me.round img { width:100%; height:100%; object-fit:cover; border-radius:50%; border:8px solid #fff; }
  .conf { position:absolute; border-radius:50%; opacity:.9; }
`;
const FIT = `<script>
  window.__fit = () => document.querySelectorAll('[data-fit]').forEach((el) => {
    const max = Number(el.dataset.fit); let size = parseFloat(getComputedStyle(el).fontSize);
    el.style.maxHeight = 'none';
    while (el.scrollHeight > max && size > 14) { size -= 2; el.style.fontSize = size + 'px'; }
  });</script>`;

function foot(s, tagline) {
  return `<div class="foot">
    ${tagline ? `<div class="tag">— ${esc(tagline)} —</div>` : ''}
    <div class="nm" data-fit="72">${esc(s.name)}</div>
    ${s.title || s.place ? `<div class="tt">${esc([s.title, s.place].filter(Boolean).join(' · '))}</div>` : ''}
    ${s.phone ? `<div class="ph">${esc(s.phone)}</div>` : ''}
  </div>`;
}

function me(photo, box) {
  if (!photo) return '';
  const st = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px`;
  return `<div class="me${photo.cutout ? '' : ' round'}" style="${st}"><img src="${uri(photo)}"></div>`;
}

/** 1–3 photos laid out inside a box. */
function photoGrid(photos, x, y, W, H) {
  const g = 14, p = photos.slice(0, 3);
  let boxes;
  if (p.length === 1) boxes = [[0, 0, W, H]];
  else if (p.length === 2) boxes = [[0, 0, (W - g) / 2, H], [(W + g) / 2, 0, (W - g) / 2, H]];
  else {
    const lw = Math.round(W * 0.58), rw = W - lw - g, rh = (H - g) / 2;
    boxes = [[0, 0, lw, H], [lw + g, 0, rw, rh], [lw + g, rh + g, rw, rh]];
  }
  return p.map((img, i) => {
    const [bx, by, bw, bh] = boxes[i];
    return `<div class="wp" style="left:${x + bx}px;top:${y + by}px;width:${bw}px;height:${bh}px;transform:rotate(${[-1.5, 1.2, -0.8][i]}deg)"><img src="${uri(img)}"></div>`;
  }).join('');
}

export function thanksPhotosHtml(t, s, photo, logo, workPhotos) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss()}${BASE_CSS}
  .bg { background: linear-gradient(135deg, #e5391b 0%, #f7871c 30%, #ffc61e 62%, #b9e85c 88%, #6fe07a 100%); }
  .top { position:absolute; left:48px; top:30px; width:850px; display:flex; flex-direction:column; gap:10px; z-index:4; }
  .heading { font-weight:800; font-size:100px; line-height:1; color:#fff8c4; text-shadow:0 4px 0 #b4320f, 0 8px 18px rgba(0,0,0,.25); }
  .dear { font-weight:700; font-size:40px; line-height:1.15; color:#7a1d06; }
  .work { align-self:flex-start; background:#fff; color:#145c1d; border-radius:18px; padding:8px 20px; font-weight:800; font-size:34px; line-height:1.25;
          box-shadow:0 6px 16px rgba(0,0,0,.15); max-width:850px; }
  .work small { font-size:24px; font-weight:600; color:#6b6b6b; margin-right:8px; }
  .line { font-weight:600; font-size:27px; line-height:1.3; color:#4a1503; max-width:850px; }
  .wp { position:absolute; border:7px solid #fff; border-radius:16px; overflow:hidden; box-shadow:0 8px 20px rgba(0,0,0,.25); z-index:2; background:#eee; }
  .wp img { width:100%; height:100%; object-fit:cover; display:block; }
  .circ { position:absolute; left:760px; top:470px; width:300px; height:300px; border-radius:50%; background:#ea7317; z-index:1; }
  </style></head><body>
  <div class="bg"></div><div class="stripe"></div><div class="circ"></div>
  ${s.showLogo && logo ? `<div class="logo"><img src="${logo}"></div>` : ''}
  <div class="top">
    <div class="heading" data-fit="110">${esc(s.heading)}</div>
    <div class="dear" data-fit="50">${esc(`${(t.salutation ?? s.salutation ?? '').trim() ? (t.salutation ?? s.salutation).trim() + ' ' : ''}${t.name},`)}</div>
    ${t.work ? `<div class="work" data-fit="100"><small>आपले काम:</small>${esc(t.work)}</div>` : ''}
    ${s.cardLine ? `<div class="line" data-fit="72">${esc(s.cardLine)}</div>` : ''}
  </div>
  ${photoGrid(workPhotos, 44, 425, 680, 390)}
  ${me(photo, photo?.cutout ? { x: 720, y: 380, w: 360, h: 450 } : { x: 760, y: 470, w: 300, h: 300 })}
  ${foot(s, s.tagline)}
  ${FIT}</body></html>`;
}

export function birthdayPersonHtml(t, s, photo, logo, person) {
  const conf = Array.from({ length: 30 }, (_, i) => {
    const x = (i * 397) % 1040, y = (i * 211) % 800, sz = 10 + ((i * 7) % 14);
    return `<i class="conf" style="left:${x}px;top:${y}px;width:${sz}px;height:${sz}px;background:${['#fff', '#ffe066', '#7cf29a', '#7fd3ff', '#ff8fb1'][i % 5]}"></i>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss()}${BASE_CSS}
  .bg { background: linear-gradient(140deg, #c2185b 0%, #f0521f 32%, #ff9f1c 62%, #ffd23f 100%); }
  .stripe { background: rgba(255,255,255,.3); }
  .left { position:absolute; left:48px; top:40px; width:470px; display:flex; flex-direction:column; gap:16px; z-index:4; }
  .heading { font-weight:800; font-size:76px; line-height:1.08; color:#fff; text-shadow:0 4px 0 #8e1442, 0 8px 18px rgba(0,0,0,.3); }
  .bname { background:#fff; color:#b3164f; border-radius:22px; padding:12px 22px; font-weight:800; font-size:52px; line-height:1.12; box-shadow:0 6px 16px rgba(0,0,0,.18); }
  .line { font-weight:600; font-size:28px; line-height:1.3; color:#fff; text-shadow:0 2px 6px rgba(0,0,0,.25); }
  .ring { position:absolute; left:520px; top:150px; width:520px; height:520px; border-radius:50%; z-index:2;
          background: conic-gradient(#ffd23f, #ff4f81, #7fd3ff, #7cf29a, #ffd23f); padding:14px; box-shadow:0 12px 30px rgba(0,0,0,.3); }
  .ring img { width:100%; height:100%; border-radius:50%; object-fit:cover; object-position:center 25%; border:10px solid #fff; display:block; }
  .cake { position:absolute; left:560px; top:620px; z-index:3; background:#fff; color:#b3164f; font-weight:800; font-size:30px;
          border-radius:30px; padding:4px 22px; box-shadow:0 4px 12px rgba(0,0,0,.2); }
  </style></head><body>
  <div class="bg"></div><div class="stripe"></div>${conf}
  ${s.showLogo && logo ? `<div class="logo"><img src="${logo}"></div>` : ''}
  <div class="left">
    <div class="heading" data-fit="180">${esc(s.bdayHeading)}</div>
    <div class="bname" data-fit="190">${esc(t.name)}</div>
    ${s.bdayLine ? `<div class="line" data-fit="120">${esc(s.bdayLine)}</div>` : ''}
  </div>
  <div class="ring"><img src="${uri(person)}"></div>
  ${me(photo, photo?.cutout ? { x: 150, y: 520, w: 320, h: 320 } : { x: 230, y: 560, w: 230, h: 230 })}
  ${foot(s, s.bdayTagline)}
  ${FIT}</body></html>`;
}
