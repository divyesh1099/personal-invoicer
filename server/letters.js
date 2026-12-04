import { q, one, newId } from './db.js';
import {
  mergeLetterhead, letterheadHtml, contentHtml, defaultAsset, fillTemplate, formatDate,
  DEFAULT_MESSAGE, DEFAULT_EMAIL_SUBJECT,
} from './letterhead.js';
import { htmlToPdf, composeLetterPdf } from './pdf.js';

export const MERGEABLE = new Set(['application/pdf', 'image/jpeg', 'image/png']);

export async function putFile(mime, data) {
  const key = newId('f_');
  await q('INSERT INTO files (key, mime, data) VALUES ($1,$2,$3)', [key, mime, data]);
  return key;
}
export async function getFile(key) {
  if (!key) return null;
  return one('SELECT key, mime, data FROM files WHERE key=$1', [key]);
}
export async function deleteFiles(keys) {
  const list = keys.filter(Boolean);
  if (list.length) await q('DELETE FROM files WHERE key = ANY($1)', [list]);
}

export async function getSettings() {
  const s = await one('SELECT * FROM settings WHERE id=1');
  return {
    letterhead: mergeLetterhead(s?.letterhead),
    messageTemplate: s?.message_template || DEFAULT_MESSAGE,
    emailSubjectTemplate: s?.email_subject_template || DEFAULT_EMAIL_SUBJECT,
    nextRefNo: s?.next_ref_no ?? 1,
  };
}

async function imageUri(key, fallbackAsset) {
  if (key) {
    const f = await getFile(key);
    if (f) return `data:${f.mime};base64,${Buffer.from(f.data).toString('base64')}`;
  }
  return fallbackAsset ? defaultAsset(fallbackAsset) : null;
}

export async function letterheadImages(lh) {
  return {
    logo: await imageUri(lh.logoKey, 'lotus.png'),
    signature: await imageUri(lh.signatureKey, 'signature.png'),
    background: lh.mode === 'image' ? await imageUri(lh.backgroundKey, null) : null,
  };
}

export const isPersonalized = (l) => /\{(name|नाव)\}/.test(`${l.to_text}\n${l.subject}\n${l.body}`);

export async function renderLetterPdf(letter, { recipientName = '', letterhead } = {}) {
  const lh = letterhead || (await getSettings()).letterhead;
  const images = await letterheadImages(lh);
  const atts = letter.merge_attachments
    ? await q(
        `SELECT a.filename, a.mime, f.data FROM attachments a JOIN files f ON f.key=a.file_key
         WHERE a.letter_id=$1 ORDER BY a.position, a.created_at`,
        [letter.id],
      )
    : [];
  const [bg, content] = await Promise.all([
    htmlToPdf(letterheadHtml(lh, images)),
    htmlToPdf(contentHtml(lh, letter, images, recipientName), { transparent: true }),
  ]);
  const { bytes } = await composeLetterPdf({
    letterheadPdf: bg,
    contentPdf: content,
    appendFiles: atts.filter((a) => MERGEABLE.has(a.mime)),
    title: letter.subject,
  });
  return bytes;
}

/** Cached PDF for the letter, or for one recipient when the text uses {name}. */
export async function letterPdf(letter, delivery = null) {
  const personal = delivery && isPersonalized(letter);
  if (personal) {
    const f = await getFile(delivery.pdf_key);
    if (f) return f.data;
    const bytes = await renderLetterPdf(letter, { recipientName: delivery.name });
    const key = await putFile('application/pdf', bytes);
    await q('UPDATE deliveries SET pdf_key=$1 WHERE id=$2', [key, delivery.id]);
    return bytes;
  }
  const f = await getFile(letter.pdf_key);
  if (f) return f.data;
  const bytes = await renderLetterPdf(letter);
  const key = await putFile('application/pdf', bytes);
  await q('UPDATE letters SET pdf_key=$1, pdf_built_at=now() WHERE id=$2', [key, letter.id]);
  return bytes;
}

/** Throw away cached PDFs so the next view rebuilds them (after an edit). */
export async function invalidateLetterPdf(letterId) {
  const l = await one('SELECT pdf_key FROM letters WHERE id=$1', [letterId]);
  const ds = await q('SELECT pdf_key FROM deliveries WHERE letter_id=$1 AND pdf_key IS NOT NULL', [letterId]);
  await q('UPDATE letters SET pdf_key=NULL, pdf_built_at=NULL WHERE id=$1', [letterId]);
  await q('UPDATE deliveries SET pdf_key=NULL WHERE letter_id=$1', [letterId]);
  await deleteFiles([l?.pdf_key, ...ds.map((d) => d.pdf_key)]);
}

export function pdfFilename(letter, recipientName = '') {
  const base = String(letter.subject || 'patra').replace(/\{(name|नाव)\}/g, recipientName || '').replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 60) || 'patra';
  return `${base}${recipientName ? ' - ' + recipientName.slice(0, 30) : ''}.pdf`;
}

export function shareText(settings, letter, delivery, link) {
  const lh = settings.letterhead;
  const vars = {
    name: delivery?.name || '',
    नाव: delivery?.name || '',
    subject: fillTemplate(letter.subject, { name: delivery?.name || '' }) || '',
    link,
    sender: lh.signerName || lh.name || '',
    date: formatDate(letter.letter_date, lh.marathiDigits),
  };
  return {
    message: fillTemplate(settings.messageTemplate, vars).replace(/\n{3,}/g, '\n\n').trim(),
    emailSubject: fillTemplate(settings.emailSubjectTemplate, vars).trim() || vars.subject || 'पत्र',
  };
}
