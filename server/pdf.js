import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';

const CANDIDATES = [
  process.env.CHROMIUM_PATH,
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
].filter(Boolean);

let browserPromise = null;
let lastUsed = 0;
// Chromium holds ~200 MB. Close it after 2 idle minutes; the next letter starts it again (~2 s).
setInterval(async () => {
  if (!browserPromise || Date.now() - lastUsed < 120000) return;
  const p = browserPromise;
  browserPromise = null;
  const b = await p.catch(() => null);
  await b?.close().catch(() => {});
}, 30000).unref();

async function browser() {
  lastUsed = Date.now();
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    if (b && b.connected) return b;
  }
  const executablePath = CANDIDATES.find((p) => existsSync(p));
  if (!executablePath) throw new Error('Chromium not found. Set CHROMIUM_PATH.');
  browserPromise = puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--font-render-hinting=none'],
  });
  return browserPromise;
}

// Only one render at a time keeps memory small on a little Railway box.
let chain = Promise.resolve();
function serial(fn0) {
  const fn = async () => {
    lastUsed = Date.now();
    try { return await fn0(); } finally { lastUsed = Date.now(); }
  };
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

export function htmlToPdf(html, { transparent = false } = {}) {
  return serial(async () => {
    const b = await browser();
    const page = await b.newPage();
    try {
      // No network: everything (fonts, images) is inlined as data URIs.
      await page.setRequestInterception(true);
      page.on('request', (r) => (r.url().startsWith('data:') ? r.continue() : r.abort()));
      await page.setContent(html, { waitUntil: 'load', timeout: 30000 });
      await page.evaluate(() => document.fonts.ready);
      const buf = await page.pdf({
        printBackground: true,
        preferCSSPageSize: true,
        omitBackground: transparent,
        timeout: 60000,
      });
      return Buffer.from(buf);
    } finally {
      await page.close().catch(() => {});
    }
  });
}

/**
 * Put the letterhead under every page of the letter text, then append attachments
 * (PDF pages as-is, images as one A4 page each).
 */
export async function composeLetterPdf({ letterheadPdf, contentPdf, appendFiles = [], title = '' }) {
  const out = await PDFDocument.create();
  out.setTitle(title || 'Letter');
  out.setProducer('Keshav Patra');
  const [bg] = await out.embedPdf(letterheadPdf, [0]);
  const content = await PDFDocument.load(contentPdf);
  const pages = await out.embedPdf(contentPdf, content.getPageIndices());
  for (const p of pages) {
    const page = out.addPage([595.28, 841.89]);
    page.drawPage(bg, { x: 0, y: 0, width: 595.28, height: 841.89 });
    page.drawPage(p, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  const skipped = [];
  for (const f of appendFiles) {
    try {
      if (f.mime === 'application/pdf') {
        const src = await PDFDocument.load(f.data, { ignoreEncryption: true });
        const copied = await out.copyPages(src, src.getPageIndices());
        copied.forEach((pg) => out.addPage(pg));
      } else if (f.mime === 'image/jpeg' || f.mime === 'image/png') {
        const img = f.mime === 'image/png' ? await out.embedPng(f.data) : await out.embedJpg(f.data);
        const W = 595.28, H = 841.89, M = 28;
        const s = Math.min((W - 2 * M) / img.width, (H - 2 * M) / img.height);
        const page = out.addPage([W, H]);
        page.drawImage(img, {
          x: (W - img.width * s) / 2, y: (H - img.height * s) / 2,
          width: img.width * s, height: img.height * s,
        });
      } else {
        skipped.push(f.filename);
      }
    } catch (e) {
      console.warn('Could not append', f.filename, e.message);
      skipped.push(f.filename);
    }
  }
  return { bytes: Buffer.from(await out.save()), skipped };
}

/** Render HTML at a fixed pixel size to a JPEG (for thank-you cards). */
export function htmlToImage(html, { width = 1080, height = 1080, quality = 86 } = {}) {
  return serial(async () => {
    const b = await browser();
    const page = await b.newPage();
    try {
      await page.setRequestInterception(true);
      page.on('request', (r) => (r.url().startsWith('data:') ? r.continue() : r.abort()));
      await page.setViewport({ width, height, deviceScaleFactor: 1 });
      await page.setContent(html, { waitUntil: 'load', timeout: 30000 });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.__fit && window.__fit());
      const buf = await page.screenshot({ type: 'jpeg', quality, clip: { x: 0, y: 0, width, height } });
      return Buffer.from(buf);
    } finally {
      await page.close().catch(() => {});
    }
  });
}

export async function closeBrowser() {
  const b = await browserPromise?.catch(() => null);
  await b?.close().catch(() => {});
}
