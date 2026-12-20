import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fmtDate, fmtTime, CHANNEL, fmtBirthday } from '../api.js';
import { greet } from './BirthdaysPage.jsx';
import { shrinkImage } from '../images.js';
import ContactForm from '../components/ContactForm.jsx';

export default function ContactPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(false);

  const load = () => api(`/contacts/${id}`).then(setData);
  useEffect(() => {
    load();
  }, [id]);

  if (!data) return <div className="page muted">लोड होत आहे…</div>;
  const c = data.contact;

  const remove = async () => {
    if (!confirm(`${c.name} यांना संपर्क यादीतून काढायचे? पाठवलेला इतिहास राहील.`)) return;
    await api(`/contacts/${id}`, { method: 'DELETE' });
    nav('/contacts', { replace: true });
  };

  return (
    <div className="page">
      <header className="page-head">
        <Link to="/contacts" className="back">‹ संपर्क</Link>
      </header>
      {editing ? (
        <ContactForm contact={c} onSaved={() => { setEditing(false); load(); }} onCancel={() => setEditing(false)} />
      ) : (
        <div className="card">
          <div className="contact-head">
            <label className="avatar big" title="फोटो">
              {c.photoUrl ? <img src={c.photoUrl} alt="" /> : <span>📷<small>फोटो</small></span>}
              <input type="file" accept="image/*" hidden onChange={async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                const form = new FormData();
                form.append('file', await shrinkImage(file, 1200));
                await api(`/contacts/${c.id}/photo`, { method: 'POST', form }).catch((err) => alert(err.message));
                load();
              }} />
            </label>
            <h1>{c.name}</h1>
          </div>
          {c.designation && <p>{c.designation}</p>}
          <p>
            {c.phone && <a href={`tel:${c.phone}`}>📞 {c.phone}</a>} {c.email && <a href={`mailto:${c.email}`}>✉️ {c.email}</a>}
          </p>
          {c.birthday && <p>🎂 {fmtBirthday(c.birthday)}</p>}
          {c.groups && <p className="muted">गट: {c.groups}</p>}
          {c.notes && <p className="pre">{c.notes}</p>}
          <div className="actions">
            <Link className="btn primary" to={`/thanks/new?contact=${c.id}`}>🙏 धन्यवाद पाठवा</Link>
            {c.birthday && <button className="btn" onClick={() => greet(c.id, nav)}>🎂 शुभेच्छा</button>}
            <button className="btn" onClick={() => setEditing(true)}>✏️ बदला</button>
            <button className="link danger" onClick={remove}>काढा</button>
          </div>
        </div>
      )}

      {data.greetings?.length > 0 && (
        <>
          <h2>धन्यवाद / शुभेच्छा ({data.greetings.length})</h2>
          <ul className="list">
            {data.greetings.map((g) => (
              <li key={g.id}>
                <Link to={`/thanks/${g.id}`} className="row">
                  <div className="row-main">
                    <div className="row-title">{g.kind === 'birthday' ? '🎂 वाढदिवस शुभेच्छा' : `🙏 ${g.work}`}</div>
                    <div className="row-sub">{fmtTime(g.created_at)}</div>
                  </div>
                  <div className="row-side">{g.rating ? <span className="stars-sm">{'★'.repeat(g.rating)}</span> : null}</div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>पाठवलेली पत्रे ({data.letters.length})</h2>
      {data.letters.length === 0 && <p className="muted">अजून काही पाठवले नाही.</p>}
      <ul className="list">
        {data.letters.map((l) => (
          <li key={l.delivery_id}>
            <Link to={`/letters/${l.id}`} className="row">
              <div className="row-main">
                <div className="row-title">{String(l.subject || '(विषय नाही)').replace(/\{(name|नाव)\}/g, c.name)}</div>
                <div className="row-sub">
                  {fmtDate(l.letter_date)}
                  {(l.sends || []).slice(0, 3).map((s, i) => (
                    <span key={i}> · {CHANNEL[s.channel]?.icon} {fmtTime(s.at)}</span>
                  ))}
                </div>
              </div>
              <div className="row-side">
                {l.first_opened_at ? <span className="pill ok">👁 उघडले</span> : (l.sends || []).length ? <span className="pill">पाठवले</span> : <span className="pill warn">बाकी</span>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
