import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtTime } from '../api.js';
import GreetTabs from '../components/GreetTabs.jsx';

export const Stars = ({ n }) => (n ? <span className="stars-sm">{'★'.repeat(n)}<span>{'★'.repeat(5 - n)}</span></span> : null);

export default function ThanksPage() {
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => api(`/thanks?q=${encodeURIComponent(q)}`).then(setData), 200);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="page">
      <GreetTabs />
      <header className="page-head">
        <h1>🙏 धन्यवाद</h1>
        <Link to="/thanks/new" className="btn primary">+ नवीन</Link>
      </header>
      <p className="muted small">ज्यांचे काम केले त्यांना फोटोसह धन्यवाद संदेश पाठवा. ते लिंकवर आपला अभिप्राय (⭐) देऊ शकतात.</p>

      {data?.stats && (
        <div className="stats three">
          <div><b>{data.stats.total}</b><span>पाठवले</span></div>
          <div><b>{data.stats.rated}</b><span>अभिप्राय</span></div>
          <div><b>{data.stats.avg ? `${data.stats.avg}★` : '—'}</b><span>सरासरी</span></div>
        </div>
      )}

      <input className="search" type="search" placeholder="नाव, काम, अभिप्राय शोधा…" value={q} onChange={(e) => setQ(e.target.value)} />
      {data === null && <p className="muted">लोड होत आहे…</p>}
      {data?.thanks.length === 0 && (
        <div className="empty">
          <p>{q ? 'काही सापडले नाही.' : 'अजून कोणाला धन्यवाद पाठवले नाहीत.'}</p>
          {!q && <Link className="btn primary" to="/thanks/new">पहिला धन्यवाद पाठवा</Link>}
        </div>
      )}
      <ul className="list">
        {data?.thanks.map((t) => (
          <li key={t.id}>
            <Link to={`/thanks/${t.id}`} className="row">
              <div className="row-main">
                <div className="row-title">{t.name}</div>
                <div className="row-sub">{t.work || '—'}</div>
                {t.feedback && <div className="row-sub quote">“{t.feedback}”</div>}
              </div>
              <div className="row-side">
                {t.rating ? <Stars n={t.rating} /> : t.firstOpenedAt ? <span className="pill ok">👁 पाहिले</span> : t.sends.length ? <span className="pill">पाठवले</span> : <span className="pill warn">बाकी</span>}
                <div className="tiny muted">{fmtTime(t.lastSentAt || t.createdAt)}</div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
