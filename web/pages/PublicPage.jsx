import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, fmtDate, fmtSize } from '../api.js';
import PdfView from '../components/PdfView.jsx';

export default function PublicPage() {
  const { token } = useParams();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/public/${token}`).then(setD).catch((e) => setError(e.message));
  }, [token]);

  if (error) return <div className="public"><div className="card center">{error}</div></div>;
  if (!d) return <div className="public center muted">लोड होत आहे…</div>;

  const extra = d.attachments.filter((a) => !(d.mergedAttachments && ['application/pdf', 'image/jpeg', 'image/png'].includes(a.mime)));

  return (
    <div className="public">
      <header className="public-head">
        <img src="/icon-192.png" alt="" width="44" height="44" />
        <div>
          <b>{d.sender}</b>
          <div className="small">{d.senderTitle}</div>
        </div>
      </header>
      <div className="card">
        <p className="muted small">{d.recipientName && `प्रति: ${d.recipientName} · `}{fmtDate(d.date)}</p>
        <h1>{d.subject || 'पत्र'}</h1>
        <div className="actions">
          <a className="btn primary" href={`/api/public/${token}/pdf?download=1`}>⬇️ PDF डाउनलोड</a>
        </div>
      </div>
      <PdfView src={`/api/public/${token}/pdf`} />
      {extra.length > 0 && (
        <div className="card">
          <b>📎 सोबतच्या फाईल्स</b>
          <ul className="files">
            {extra.map((a) => (
              <li key={a.id}>
                <a href={`/api/public/${token}/files/${a.id}`}>{a.filename}</a> <span className="muted">{fmtSize(a.size)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
