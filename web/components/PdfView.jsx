import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Draws every page of a PDF (from a URL, or bytes) as images that fit the screen width. */
export default function PdfView({ src, data, maxPages = 30 }) {
  const box = useRef(null);
  const [state, setState] = useState('loading');
  const [pages, setPages] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let doc = null;
    const el = box.current;
    el.innerHTML = '';
    setState('loading');
    (async () => {
      try {
        let bytes = data;
        if (!bytes) {
          const res = await fetch(src, { credentials: 'same-origin' });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'PDF not available');
          bytes = new Uint8Array(await res.arrayBuffer());
        }
        doc = await pdfjs.getDocument({ data: bytes.slice ? bytes.slice(0) : bytes }).promise;
        if (cancelled) return;
        setPages(doc.numPages);
        const width = Math.min(el.clientWidth || 360, 900);
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
          const page = await doc.getPage(i);
          if (cancelled) return;
          const vp1 = page.getViewport({ scale: 1 });
          const scale = (width / vp1.width) * dpr;
          const vp = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = vp.width;
          canvas.height = vp.height;
          canvas.className = 'pdf-page';
          canvas.style.width = '100%';
          el.appendChild(canvas);
          await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
          if (i === 1) setState('ok');
        }
        setState('ok');
      } catch (e) {
        if (!cancelled) setState(e.message || 'error');
      }
    })();
    return () => {
      cancelled = true;
      doc?.destroy();
    };
  }, [src, data, maxPages]);

  return (
    <div className="pdf-view">
      {state === 'loading' && <div className="pdf-loading">पत्र तयार होत आहे…</div>}
      {state !== 'loading' && state !== 'ok' && <div className="error">{state}</div>}
      <div ref={box} />
      {pages > maxPages && <p className="muted">पुढील पाने पाहण्यासाठी PDF डाउनलोड करा.</p>}
    </div>
  );
}
