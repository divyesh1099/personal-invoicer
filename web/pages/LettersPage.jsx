import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, fmtTime } from '../api.js';

export default function LettersPage() {
  const [q, setQ] = useState('');
  const [letters, setLetters] = useState(null);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/stats').then(setStats).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/letters?q=${encodeURIComponent(q)}`)
        .then((r) => setLetters(r.letters))
        .catch((e) => setError(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="page">
      <header className="page-head">
        <h1>पत्रे</h1>
        <Link to="/letters/new" className="btn primary">
          + नवीन पत्र
        </Link>
      </header>

      {stats && (
        <div className="stats">
          <div><b>{stats.letters}</b><span>पत्रे</span></div>
          <div><b>{stats.sends}</b><span>पाठवली</span></div>
          <div><b>{stats.opened}</b><span>उघडली</span></div>
          <div><b>{stats.contacts}</b><span>संपर्क</span></div>
        </div>
      )}

      <input className="search" type="search" placeholder="शोधा: विषय, नाव, मोबाईल…" value={q} onChange={(e) => setQ(e.target.value)} />
      {error && <div className="error">{error}</div>}
      {letters === null && <p className="muted">लोड होत आहे…</p>}
      {letters?.length === 0 && (
        <div className="empty">
          <p>{q ? 'काही सापडले नाही.' : 'अजून एकही पत्र नाही.'}</p>
          {!q && <Link to="/letters/new" className="btn primary">पहिले पत्र तयार करा</Link>}
        </div>
      )}
      <ul className="list">
        {letters?.map((l) => (
          <li key={l.id}>
            <Link to={`/letters/${l.id}`} className="row">
              <div className="row-main">
                <div className="row-title">{l.subject || '(विषय नाही)'}</div>
                <div className="row-sub">
                  {fmtDate(l.letterDate)}
                  {l.refNo ? ` · ${l.refNo}` : ''}
                  {l.attachmentCount ? ` · 📎${l.attachmentCount}` : ''}
                </div>
              </div>
              <div className="row-side">
                {l.recipientCount > 0 ? (
                  <>
                    <span className="pill">{l.recipientCount} जण</span>
                    {l.openedCount > 0 && <span className="pill ok">👁 {l.openedCount}</span>}
                  </>
                ) : (
                  <span className="pill warn">पाठवले नाही</span>
                )}
                {l.lastSentAt && <div className="tiny muted">{fmtTime(l.lastSentAt)}</div>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
