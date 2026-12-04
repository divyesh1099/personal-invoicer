// Email goes through Resend's HTTP API (Railway blocks outgoing SMTP on most plans).
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function sendEmail({ to, subject, text, attachments = [], replyTo }) {
  if (!emailEnabled()) throw new Error('Email is not set up');
  const html = `<div style="font-family:Mukta,'Noto Sans Devanagari',Arial,sans-serif;font-size:15px;line-height:1.6;white-space:pre-wrap">${esc(text).replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1">$1</a>',
  )}</div>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject,
      text,
      html,
      reply_to: replyTo || process.env.EMAIL_REPLY_TO || undefined,
      attachments: attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.data).toString('base64') })),
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.message || `Email failed (${res.status})`);
  return body.id;
}
