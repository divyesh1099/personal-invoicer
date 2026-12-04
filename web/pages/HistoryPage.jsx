import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtTime, CHANNEL } from '../api.js';

export default function HistoryPage() {
  const [q, setQ] = useState('');
  const [channel, setChannel] = useState('');
  const [events, setEvents] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/history?q=${encodeURIComponent(q)}&channel=${channel}`).then((r) => setEvents(r.events));
    }, 200);
    return () => clearTimeout(t);
  }, [q, channel]);

  return (
    <div className="page">
      <header className="page-head">
        <h1>पाठवण्याचा इतिहास</h1>
        <a className="btn small" href="/api/export/history.csv">⬇️ Excel</a>
      </header>
      <input className="search" type="search" placeholder="नाव, मोबाईल, विषय…" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="chips scroll">
        <li className={`chip${!channel ? ' on' : ''}`} onClick={() => setChannel('')}>सर्व</li>
        {Object.entries(CHANNEL).map(([k, v]) => (
          <li key={k} className={`chip${channel === k ? ' on' : ''}`} onClick={() => setChannel(channel === k ? '' : k)}>
            {v.icon} {v.label}
          </li>
        ))}
      </ul>
      {events === null && <p className="muted">लोड होत आहे…</p>}
      {events?.length === 0 && <div className="empty">अजून काही पाठवले नाही.</div>}
      <ul className="list">
        {events?.map((e) => (
          <li key={e.id}>
            <Link to={`/letters/${e.letter_id}`} className="row">
              <div className="row-main">
                <div className="row-title">{CHANNEL[e.channel]?.icon} {e.name}</div>
                <div className="row-sub">{e.subject}</div>
                <div className="tiny muted">{fmtTime(e.created_at)}{e.actor ? ` · ${e.actor}` : ''}</div>
              </div>
              <div className="row-side">
                {e.status === 'failed' ? <span className="pill bad">गेला नाही</span> : e.first_opened_at ? <span className="pill ok">👁 उघडले</span> : <span className="pill">पाठवले</span>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <p className="muted small">"पाठवा" दाबल्यावर नोंद होते. "उघडले" म्हणजे त्या व्यक्तीने आपली लिंक उघडली.</p>
    </div>
  );
}
