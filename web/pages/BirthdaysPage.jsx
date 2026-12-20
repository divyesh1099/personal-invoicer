import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, MONTHS } from '../api.js';
import BirthdayInput, { birthdayBody } from '../components/BirthdayInput.jsx';
import GreetTabs from '../components/GreetTabs.jsx';
import { shrinkImage, canPickContacts, pickPhoneContacts } from '../images.js';

const GROUPS = [
  ['आज 🎂', (d) => d === 0],
  ['उद्या', (d) => d === 1],
  ['या आठवड्यात', (d) => d >= 2 && d <= 7],
  ['पुढील ३० दिवसांत', (d) => d >= 8 && d <= 30],
];

export async function greet(contactId, nav) {
  const r = await api(`/birthdays/${contactId}/greet`, { method: 'POST' });
  nav(`/thanks/${r.id}`);
}

export default function BirthdaysPage() {
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState('');

  const load = () => api('/birthdays').then(setData);
  useEffect(() => {
    load();
  }, []);

  const go = async (id) => {
    setBusy(id);
    try {
      await greet(id, nav);
    } catch (e) {
      alert(e.message);
      setBusy('');
    }
  };

  const Row = ({ b }) => (
    <li className="row">
      {b.photoUrl ? <img className="avatar" src={b.photoUrl} alt="" /> : <span className="avatar empty">🎂</span>}
      <div className="row-main">
        <Link to={`/contacts/${b.id}`} className="row-title plain">{b.name}</Link>
        <div className="row-sub">
          {b.day} {MONTHS[b.month - 1]}{b.age ? ` · ${b.age} वा वाढदिवस` : ''}{b.daysUntil > 1 ? ` · ${b.daysUntil} दिवसांनी` : ''}
        </div>
      </div>
      <div className="row-side">
        {b.greeting?.sent ? (
          <button className="btn small done" onClick={() => nav(`/thanks/${b.greeting.id}`)}>पाठवले</button>
        ) : b.daysUntil <= 1 ? (
          <button className="btn small primary" disabled={busy === b.id} onClick={() => go(b.id)}>🎂 शुभेच्छा</button>
        ) : (
          <button className="btn small" disabled={busy === b.id} onClick={() => go(b.id)}>कार्ड</button>
        )}
      </div>
    </li>
  );

  const list = data?.birthdays || [];
  return (
    <div className="page">
      <GreetTabs />
      <header className="page-head">
        <h1>🎂 वाढदिवस</h1>
        <button className="btn primary" onClick={() => setAdding(!adding)}>+ वाढदिवस</button>
      </header>
      {adding && <AddBirthday onDone={() => { setAdding(false); load(); }} />}

      {data === null && <p className="muted">लोड होत आहे…</p>}
      {data && list.length === 0 && (
        <div className="empty">
          <p>अजून कोणाचाही वाढदिवस जतन केलेला नाही.</p>
          <p className="small">"+ वाढदिवस" दाबा, किंवा संपर्कात तारीख भरा. Excel मधून "Birthday" कॉलमसह आयात केल्यास सगळ्यांचे एकदम भरले जातात.</p>
        </div>
      )}

      {GROUPS.map(([title, test]) => {
        const items = list.filter((b) => test(b.daysUntil));
        if (!items.length) return null;
        return (
          <section key={title}>
            <h3>{title} ({items.length})</h3>
            <ul className="list">{items.map((b) => <Row key={b.id} b={b} />)}</ul>
          </section>
        );
      })}

      {list.some((b) => b.daysUntil > 30) && (
        <>
          <button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? 'कमी दाखवा' : `सर्व वाढदिवस (${list.length})`}</button>
          {showAll && <ul className="list">{list.filter((b) => b.daysUntil > 30).map((b) => <Row key={b.id} b={b} />)}</ul>}
        </>
      )}
      {data?.missing > 0 && <p className="muted small">{data.missing} संपर्कांचा वाढदिवस भरलेला नाही.</p>}
    </div>
  );
}

function AddBirthday({ onDone }) {
  const [contacts, setContacts] = useState([]);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null);
  const [bday, setBday] = useState(null);
  const [newC, setNewC] = useState({ name: '', phone: '' });
  const [photo, setPhoto] = useState(null); // File/Blob of the person's photo
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const fromPhone = async () => {
    try {
      const [p] = await pickPhoneContacts({ withPhoto: true });
      if (!p) return;
      const digits = p.phone.replace(/\D/g, '').slice(-10);
      const saved = digits && contacts.find((c) => c.phone.replace(/\D/g, '').endsWith(digits));
      if (saved) { setPicked(saved); setBday(saved.birthday); } else { setPicked(null); setNewC({ name: p.name, phone: p.phone }); }
      if (p.icon) setPhoto(p.icon);
    } catch {
      /* cancelled */
    }
  };

  useEffect(() => {
    api('/contacts').then((r) => setContacts(r.contacts));
  }, []);
  const shown = q.trim() ? contacts.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q)).slice(0, 8) : [];

  const save = async () => {
    setError('');
    if (!bday?.day || !bday?.month) return setError('दिवस आणि महिना निवडा');
    if (!picked && !newC.name.trim()) return setError('व्यक्ती निवडा किंवा नवीन नाव लिहा');
    setBusy(true);
    try {
      let cid = picked?.id;
      if (picked) await api(`/contacts/${picked.id}/birthday`, { method: 'PUT', body: birthdayBody(bday) });
      else {
        const r = await api('/contacts', { method: 'POST', body: { ...newC, ...birthdayBody(bday) } });
        cid = r.contact.id;
        if (r.existed) await api(`/contacts/${cid}/birthday`, { method: 'PUT', body: birthdayBody(bday) });
      }
      if (photo && cid) {
        const form = new FormData();
        form.append('file', await shrinkImage(photo, 1200));
        await api(`/contacts/${cid}/photo`, { method: 'POST', form });
      }
      onDone();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="card">
      {picked ? (
        <div className="picked"><span>{picked.name} <small className="muted">{picked.phone}</small></span>
          <button className="link" onClick={() => setPicked(null)}>बदला</button></div>
      ) : (
        <>
          {canPickContacts() && <button type="button" className="btn wide" onClick={fromPhone}>📱 फोनमधील संपर्कातून निवडा</button>}
          <input className="search" type="search" placeholder="संपर्क शोधा…" value={q} onChange={(e) => setQ(e.target.value)} />
          {shown.length > 0 && (
            <ul className="pick-list">
              {shown.map((c) => <li key={c.id}><label onClick={() => { setPicked(c); setQ(''); setBday(c.birthday); }}><span>{c.name}<small>{c.phone}</small></span></label></li>)}
            </ul>
          )}
          <p className="muted small">किंवा नवीन व्यक्ती:</p>
          <div className="grid2">
            <input placeholder="नाव" value={newC.name} onChange={(e) => setNewC({ ...newC, name: e.target.value })} />
            <input placeholder="मोबाईल" inputMode="tel" value={newC.phone} onChange={(e) => setNewC({ ...newC, phone: e.target.value })} />
          </div>
        </>
      )}
      <b className="small">वाढदिवस</b>
      <BirthdayInput value={bday} onChange={setBday} />
      <div className="image-row">
        <div>
          <b className="small">📷 त्यांचा फोटो (कार्डवर दिसेल)</b>
          <div>
            <label className="btn small">
              {photo ? 'फोटो बदला' : '+ फोटो निवडा'}
              <input type="file" accept="image/*" hidden onChange={(e) => setPhoto(e.target.files[0] || null)} />
            </label>
          </div>
        </div>
        {photo && <img src={URL.createObjectURL(photo)} alt="" />}
      </div>
      {error && <div className="error">{error}</div>}
      <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'थांबा…' : 'जतन करा'}</button>
    </div>
  );
}
