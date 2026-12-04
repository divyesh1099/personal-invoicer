import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, parseContactsText, fmtTime } from '../api.js';
import ContactForm from '../components/ContactForm.jsx';

export default function ContactsPage() {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [data, setData] = useState(null);
  const [mode, setMode] = useState('');
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => api(`/contacts?q=${encodeURIComponent(q)}&group=${encodeURIComponent(group)}`).then(setData);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [q, group]);

  const importPaste = async () => {
    const list = parseContactsText(paste);
    if (!list.length) return setMsg('काही सापडले नाही. प्रत्येक ओळीत "नाव, मोबाईल" लिहा.');
    const r = await api('/contacts/import', { method: 'POST', body: { contacts: list } });
    setMsg(`${r.added} नवीन जोडले${r.skipped ? `, ${r.skipped} आधीच होते/चुकीचे` : ''}.`);
    setPaste('');
    setMode('');
    load();
  };
  const fromFile = async (file) => {
    if (file) setPaste(await file.text());
  };
  const fromPhone = async () => {
    try {
      const list = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: true });
      const r = await api('/contacts/import', {
        method: 'POST',
        body: { contacts: list.map((c) => ({ name: c.name?.[0] || c.tel?.[0], phone: c.tel?.[0] || '', email: c.email?.[0] || '' })) },
      });
      setMsg(`${r.added} नवीन जोडले.`);
      load();
    } catch {
      /* cancelled */
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>संपर्क</h1>
        <button className="btn primary" onClick={() => setMode(mode === 'add' ? '' : 'add')}>+ नवीन</button>
      </header>

      {mode === 'add' && (
        <ContactForm onSaved={() => { setMode(''); load(); }} onCancel={() => setMode('')} />
      )}

      <div className="actions">
        {'contacts' in navigator && <button className="btn small" onClick={fromPhone}>📱 फोनमधून आणा</button>}
        <button className="btn small" onClick={() => setMode(mode === 'import' ? '' : 'import')}>📋 Excel/CSV आयात</button>
        <a className="btn small" href="/api/export/contacts.csv">⬇️ Excel मध्ये घ्या</a>
      </div>

      {mode === 'import' && (
        <div className="card">
          <p className="small muted">Excel मधून कॉलम कॉपी करून पेस्ट करा, किंवा CSV फाईल निवडा. पहिल्या ओळीत Name, Phone, Email, Group असे शीर्षक असेल तर ते ओळखले जाईल.</p>
          <input type="file" accept=".csv,.txt" onChange={(e) => fromFile(e.target.files[0])} />
          <textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'रमेश पाटील, 9876543210, , कार्यकर्ते\nसुनील शिंदे, 9123456780'} />
          <button className="btn primary" onClick={importPaste}>आयात करा</button>
        </div>
      )}
      {msg && <div className="note">{msg}</div>}

      <input className="search" type="search" placeholder="नाव, मोबाईल, गट शोधा…" value={q} onChange={(e) => setQ(e.target.value)} />
      {data?.groups?.length > 0 && (
        <ul className="chips scroll">
          <li className={`chip${!group ? ' on' : ''}`} onClick={() => setGroup('')}>सर्व</li>
          {data.groups.map((g) => (
            <li key={g} className={`chip${group === g ? ' on' : ''}`} onClick={() => setGroup(group === g ? '' : g)}>{g}</li>
          ))}
        </ul>
      )}

      {data === null && <p className="muted">लोड होत आहे…</p>}
      {data?.contacts.length === 0 && <div className="empty">संपर्क नाहीत. पत्र पाठवताना जोडलेले लोक इथे आपोआप येतात.</div>}
      <ul className="list">
        {data?.contacts.map((c) => (
          <li key={c.id}>
            <Link to={`/contacts/${c.id}`} className="row">
              <div className="row-main">
                <div className="row-title">{c.name}</div>
                <div className="row-sub">{[c.phone, c.designation, c.groups].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="row-side">
                {c.letterCount > 0 && <span className="pill">{c.letterCount} पत्रे</span>}
                {c.lastSentAt && <div className="tiny muted">{fmtTime(c.lastSentAt)}</div>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
