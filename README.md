# Personal letters (पत्र)

A phone-friendly website for **श्री. केशव बाळु दवंगे** to write letters on his letterhead and send them by WhatsApp, SMS or email, with a saved history of who got what and who opened it.

## What it does

- **Letters on the letterhead.** Write the date, reference no., "प्रति", subject and text. The app makes an A4 PDF with the letterhead, the text and the signature. Long letters run onto more pages, with the letterhead on each page.
- **Attachments.** Add PDFs, photos or any other file. PDFs and photos can be joined onto the end of the letter PDF. Other files go along as downloads.
- **Personal copies.** Write `{name}` in the text, and each person gets a PDF with their own name in it.
- **Sending.** Each person gets their own private link. WhatsApp and SMS open on the phone with the message and link filled in. "PDF शेअर" sends the PDF file itself through the phone's share menu (WhatsApp, Telegram…). Email opens the phone's mail app, or sends straight from the server with the PDF attached once Resend is set up.
- **Send to many.** Add people from saved contacts, groups, the phone's contacts (Android Chrome), a pasted list or a new entry. "सर्वांना WhatsApp" steps through everyone one tap at a time.
- **History.** Every send is saved: who, which letter, how, when, and whether they opened the link. Send again at any time from the letter or from the person's page. Export history and contacts to Excel (CSV).
- **Editable letterhead.** Settings → change the title, name, post, phone, address, colours, logo, signature and wording, with a live preview. Or upload a photo or scan of any printed letterhead and set the margins.
- **Logins.** One admin plus optional staff logins (staff can't change the letterhead).

## Stack

Node 22 · [Hono](https://hono.dev) · PostgreSQL (letters, contacts, history *and* files) · React + Vite PWA · Chromium for PDF rendering (proper Marathi/Devanagari shaping) · pdf-lib to put the letterhead under each page and append attachments · pdf.js to show PDFs on phones.

## Railway

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `ADMIN_USERNAME` | first login username (used only when there are no users yet) |
| `ADMIN_PASSWORD` | first login password (change it in Settings afterwards) |
| `ADMIN_DISPLAY_NAME` | optional |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional, to send email straight from the app, e.g. `EMAIL_FROM=श्री. केशव दवंगे <patra@yourdomain.com>` (domain verified in Resend) |
| `APP_BASE_URL` | optional, e.g. `https://patra.example.com` so links always use the custom domain |
| `RESET_ADMIN_PASSWORD` | emergency only: deploy once, sign in, then delete it |

Railway blocks outgoing SMTP on most plans, so email uses Resend's HTTP API.

## Run locally

```bash
npm install
npm run build
DATABASE_URL=postgres://... ADMIN_USERNAME=keshav ADMIN_PASSWORD=... npm start
```

Chrome or Chromium must be installed (`CHROMIUM_PATH` if it is not in a standard place).
