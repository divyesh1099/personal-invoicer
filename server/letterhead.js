import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

export const DEFAULT_LETTERHEAD = {
  mode: 'design', // 'design' = drawn from the fields below, 'image' = uploaded full-page image
  title: 'भारतीय जनता पार्टी संगमनेर',
  titleColor: '#111111',
  titleSize: 31,
  name: 'श्री. केशव बाळु दवंगे',
  designation: 'तालुका उपाध्यक्ष',
  phone: 'मो.९५६१३३१०५०',
  extraLine: '',
  greenColor: '#2F9E1F',
  orangeColor: '#E8531A',
  showLogo: true,
  showWatermark: true,
  watermarkOpacity: 0.12,
  footer: 'भारतीय जनता पार्टी संपर्क कार्यालय कॅनरा बँकेसमोर, हिवरगाव पावसा, ता.संगमनेर जि.अहिल्यानगर',
  dateLabel: 'दि.',
  showRef: true,
  refLabel: 'जा.क्र.',
  refPrefix: 'भाजपा/संग/',
  toLabel: 'प्रति,',
  subjectLabel: 'विषय :',
  closing: 'आपला स्नेहांकित',
  signerName: 'श्री. केशव बाळु दवंगे',
  signerTitle: '',
  bodySize: 13,
  marathiDigits: true,
  logoKey: null,
  signatureKey: null,
  backgroundKey: null,
  imageTopMm: 62,
  imageBottomMm: 28,
  imageSideMm: 18,
};

export const DEFAULT_MESSAGE =
  'नमस्कार {name},\n{subject}\nपत्र पाहण्यासाठी: {link}\n\n- {sender}';
export const DEFAULT_EMAIL_SUBJECT = '{subject}';

const ASSET_DIR = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'assets');
const dataUri = (buf, mime) => `data:${mime};base64,${Buffer.from(buf).toString('base64')}`;

let fontCssCache = null;
export function fontCss() {
  if (fontCssCache) return fontCssCache;
  const dir = path.dirname(require.resolve('@fontsource/mukta/400.css'));
  let css = '';
  for (const w of [400, 600, 700, 800]) {
    css += readFileSync(path.join(dir, `${w}.css`), 'utf8').replace(
      /url\(\.\/files\/([^)]+?)\.woff2\) format\('woff2'\), url\([^)]+\) format\('woff'\)/g,
      (_, f) => `url(${dataUri(readFileSync(path.join(dir, 'files', f + '.woff2')), 'font/woff2')}) format('woff2')`,
    );
  }
  fontCssCache = css;
  return css;
}

export async function defaultAsset(name) {
  return dataUri(await readFile(path.join(ASSET_DIR, name)), 'image/png');
}

export function mergeLetterhead(saved) {
  return { ...DEFAULT_LETTERHEAD, ...(saved || {}) };
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const DEV_DIGITS = '०१२३४५६७८९';
export const toMarathiDigits = (s) => String(s).replace(/[0-9]/g, (d) => DEV_DIGITS[d]);

export function formatDate(iso, marathi) {
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  const s = `${d}/${m}/${y}`;
  return marathi ? toMarathiDigits(s) : s;
}

/** The fixed letterhead page (no letter text). images: { logo, signature, background } as data URIs. */
export function letterheadHtml(lh, images) {
  if (lh.mode === 'image' && images.background) {
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 0 }
      html,body { margin:0; width:210mm; height:297mm; }
      img { width:210mm; height:297mm; display:block; object-fit: fill; }
    </style></head><body><img src="${images.background}"></body></html>`;
  }
  const g = esc(lh.greenColor), o = esc(lh.orangeColor);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${fontCss()}
  @page { size: A4; margin: 0 }
  * { box-sizing: border-box; }
  html,body { margin:0; width:210mm; height:297mm; font-family: 'Mukta', sans-serif; color:#111; }
  .page { position:relative; width:210mm; height:297mm; overflow:hidden; background:#fff; }
  .title { position:absolute; top:3.5mm; left:38mm; right:6mm; text-align:center; font-weight:800;
           font-size:${Number(lh.titleSize) || 31}pt; line-height:1.15; color:${esc(lh.titleColor)}; white-space:nowrap; }
  .band { position:absolute; top:23.8mm; height:10.6mm; }
  .band.g { left:0; width:14mm; background:${g}; }
  .band.o1 { left:14mm; width:119mm; background:${o}; }
  .band.o2 { left:181mm; right:0; background:${o}; }
  .who { position:absolute; top:23.4mm; left:128mm; width:58mm; text-align:center; }
  .who .n { font-weight:700; font-size:16.5pt; line-height:11.4mm; white-space:nowrap; }
  .who .d, .who .p { font-weight:600; font-size:12.5pt; line-height:1.15; white-space:nowrap; }
  .logo { position:absolute; left:11mm; top:14.3mm; width:27.4mm; height:27.4mm; border-radius:50%;
          background:#fff; border:2.2mm solid; border-color:${g} ${o} ${o} ${g}; transform: rotate(-20deg);
          display:flex; align-items:center; justify-content:center; }
  .logo img { width:16mm; transform: rotate(20deg); }
  .wm { position:absolute; left:50%; top:148mm; width:108mm; transform:translate(-50%,-50%); opacity:${Number(lh.watermarkOpacity) || 0.12}; }
  .foot1 { position:absolute; left:0; right:0; top:281.3mm; height:1.9mm; background:${g}; }
  .foot2 { position:absolute; left:0; right:0; top:283.2mm; bottom:0; background:${o}; color:#fff;
           display:flex; align-items:center; justify-content:center; gap:2mm; font-size:11pt; font-weight:500; padding:0 4mm; }
  .foot2 svg { flex:none; width:4mm; height:4mm; }
  </style></head><body><div class="page">
    ${lh.showWatermark && images.logo ? `<img class="wm" src="${images.logo}">` : ''}
    <div class="title">${esc(lh.title)}</div>
    <div class="band g"></div><div class="band o1"></div><div class="band o2"></div>
    ${lh.showLogo && images.logo ? `<div class="logo"><img src="${images.logo}"></div>` : ''}
    <div class="who">
      <div class="n">${esc(lh.name)}</div>
      ${lh.designation ? `<div class="d">${esc(lh.designation)}</div>` : ''}
      ${lh.phone ? `<div class="p">${esc(lh.phone)}</div>` : ''}
      ${lh.extraLine ? `<div class="p">${esc(lh.extraLine)}</div>` : ''}
    </div>
    ${lh.footer ? `<div class="foot1"></div><div class="foot2">
      <svg viewBox="0 0 24 24" fill="#fff"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>
      <span>${esc(lh.footer)}</span></div>` : ''}
  </div></body></html>`;
}

/** Page margins (mm) where letter text may go, so it never covers the header or footer. */
export function contentMargins(lh) {
  if (lh.mode === 'image') {
    const side = Number(lh.imageSideMm) || 18;
    return { top: Number(lh.imageTopMm) || 60, bottom: Number(lh.imageBottomMm) || 25, left: side, right: side };
  }
  const extra = (lh.designation ? 1 : 0) + (lh.phone ? 1 : 0) + (lh.extraLine ? 1 : 0);
  return { top: Math.max(46, 34 + extra * 6 + 4), bottom: lh.footer ? 22 : 15, left: 18, right: 16 };
}

export function fillTemplate(tpl, vars) {
  return String(tpl ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k] ?? '') : m));
}

/** The letter text, laid out to sit inside contentMargins(). */
export function contentHtml(lh, letter, images, recipientName = '') {
  const m = contentMargins(lh);
  const pageH = 297 - m.top - m.bottom;
  const vars = { name: recipientName || '', नाव: recipientName || '' };
  const toText = fillTemplate(letter.to_text, vars).trim();
  const body = fillTemplate(letter.body, vars);
  const subject = fillTemplate(letter.subject, vars).trim();
  const dateStr = formatDate(letter.letter_date, lh.marathiDigits);
  const ref = lh.showRef && letter.ref_no ? `${esc(lh.refLabel)} ${esc(lh.marathiDigits ? toMarathiDigits(letter.ref_no) : letter.ref_no)}` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${fontCss()}
  @page { size: A4; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; }
  * { box-sizing: border-box; }
  html,body { margin:0; background: transparent; font-family:'Mukta', sans-serif; color:#111;
              font-size:${Number(lh.bodySize) || 13}pt; line-height:1.55; }
  .wrap { min-height:${pageH - 3}mm; display:flex; flex-direction:column; }
  .meta { display:flex; justify-content:space-between; align-items:baseline; margin-bottom:5mm; font-weight:600; }
  .to { white-space:pre-wrap; margin-bottom:4mm; }
  .subject { font-weight:700; margin-bottom:4mm; white-space:pre-wrap; }
  .body { white-space:pre-wrap; text-align:justify; flex:1 0 auto; overflow-wrap:anywhere; }
  .sign { margin-top:8mm; align-self:flex-end; text-align:center; min-width:62mm; break-inside:avoid; page-break-inside:avoid; }
  .sign img { display:block; margin:1mm auto 0; height:20mm; max-width:62mm; object-fit:contain; }
  .sign .gap { height:16mm; }
  .sign .who { font-weight:600; }
  </style></head><body><div class="wrap">
    <div class="meta"><span>${ref}</span><span>${esc(lh.dateLabel)} ${esc(dateStr)}</span></div>
    ${toText ? `<div class="to">${lh.toLabel ? esc(lh.toLabel) + '\n' : ''}${esc(toText)}</div>` : ''}
    ${subject ? `<div class="subject">${esc(lh.subjectLabel)} ${esc(subject)}</div>` : ''}
    <div class="body">${esc(body)}</div>
    <div class="sign">
      ${lh.closing ? `<div>${esc(lh.closing)}</div>` : ''}
      ${letter.include_signature && images.signature ? `<img src="${images.signature}">` : '<div class="gap"></div>'}
      ${lh.signerName ? `<div class="who">${esc(lh.signerName)}</div>` : ''}
      ${lh.signerTitle ? `<div>${esc(lh.signerTitle)}</div>` : ''}
    </div>
  </div></body></html>`;
}
