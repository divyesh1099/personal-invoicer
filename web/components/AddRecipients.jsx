import { useEffect, useMemo, useState } from 'react';
import { api, parseContactsText } from '../api.js';

const hasPicker = () => 'contacts' in navigator && 'select' in navigator.contacts;

export default function AddRecipients({ letterId, existing, onDone, onCancel }) {
  const [contacts, setContacts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(new Set());
  const [pickedGroups, setPickedGroups] = useState(new Set());
  const [newOnes, setNewOnes] = useState([]);
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [paste, setPaste] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const already = useMemo(() => new Set(existing.map((d) => d.contactId)), [existing]);

  useEffect(() => {
    api('/contacts').then((r) => {
      setContacts(r.contacts);
      setGroups(r.groups);
    });
  }, []);

  const shown = contacts.filter((c) => {
    const s = q.trim().toLowerCase();
    return !s || c.name.toLowerCase().includes(s) || c.phone.includes(s) || c.email.toLowerCase().includes(s) || c.groups.toLowerCase().includes(s);
  });

  const toggle = (id) => {
    const n = new Set(picked);
    n.has(id) ? n.delete(id) : n.add(id);
    setPicked(n);
  };
  const toggleGroup = (g) => {
    const n = new Set(pickedGroups);
    n.has(g) ? n.delete(g) : n.add(g);
    setPickedGroups(n);
  };

  const addNew = (e) => {
    e?.preventDefault();
    if (!form.name.trim()) return setError('नाव लिहा');
    if (!form.phone.trim() && !form.email.trim()) return setError('मोबाईल किंवा ईमेल लिहा');
    setNewOnes([...newOnes, form]);
    setForm({ name: '', phone: '', email: '' });
    setError('');
  };

  const fromPhone = async () => {
    try {
      const list = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: true });
      setNewOnes([
        ...newOnes,
        ...list.map((c) => ({ name: c.name?.[0] || c.tel?.[0] || 'नाव नाही', phone: c.tel?.[0] || '', email: c.email?.[0] || '' })),
      ]);
    } catch {
      /* cancelled */
    }
  };

  const total = picked.size + newOnes.length + pickedGroups.size;

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      let added = 0;
      const body = { contactIds: [...picked], newContacts: newOnes };
      added += (await api(`/letters/${letterId}/deliveries`, { method: 'POST', body })).added;
      for (const g of pickedGroups) added += (await api(`/letters/${letterId}/deliveries`, { method: 'POST', body: { group: g } })).added;
      onDone(added);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="card add-recipients">
      <h2>कोणाला पाठवायचे?</h2>

      <div className="actions">
        {hasPicker() && <button className="btn" onClick={fromPhone}>📱 फोनमधील संपर्क निवडा</button>}
        <button className="btn" onClick={() => setPaste(paste === null ? '' : null)}>📋 यादी पेस्ट करा</button>
      </div>

      {paste !== null && (
        <div className="paste">
          <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)}
            placeholder={'प्रत्येक ओळीत: नाव, मोबाईल, ईमेल\nरमेश पाटील, 9876543210\nसुनील शिंदे, 9123456780, sunil@gmail.com'} />
          <button className="btn small" onClick={() => {
            setNewOnes([...newOnes, ...parseContactsText(paste)]);
            setPaste(null);
          }}>जोडा</button>
        </div>
      )}

      <form className="new-person" onSubmit={addNew}>
        <input placeholder="नाव" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input placeholder="मोबाईल" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <input placeholder="ईमेल (ऐच्छिक)" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <button className="btn small">+ जोडा</button>
      </form>

      {newOnes.length > 0 && (
        <ul className="chips">
          {newOnes.map((n, i) => (
            <li key={i} className="chip on">
              {n.name} {n.phone && <small>{n.phone}</small>}
              <button onClick={() => setNewOnes(newOnes.filter((_, j) => j !== i))}>×</button>
            </li>
          ))}
        </ul>
      )}

      {groups.length > 0 && (
        <>
          <h3>गट</h3>
          <ul className="chips">
            {groups.map((g) => (
              <li key={g} className={`chip${pickedGroups.has(g) ? ' on' : ''}`} onClick={() => toggleGroup(g)}>
                👥 {g}
              </li>
            ))}
          </ul>
        </>
      )}

      {contacts.length > 0 && (
        <>
          <h3>जतन केलेले संपर्क</h3>
          <input className="search" type="search" placeholder="शोधा…" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="pick-list">
            {shown.slice(0, 300).map((c) => (
              <li key={c.id}>
                <label className={already.has(c.id) ? 'muted' : ''}>
                  <input type="checkbox" disabled={already.has(c.id)} checked={already.has(c.id) || picked.has(c.id)} onChange={() => toggle(c.id)} />
                  <span>
                    {c.name}
                    <small>{[c.phone, c.groups].filter(Boolean).join(' · ')}{already.has(c.id) ? ' · आधीच आहे' : ''}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}

      {error && <div className="error">{error}</div>}
      <div className="sticky-actions">
        {onCancel && <button className="btn" onClick={onCancel}>रद्द</button>}
        <button className="btn primary big" disabled={!total || busy} onClick={save}>
          {busy ? 'थांबा…' : `पुढे (${total} निवडले)`}
        </button>
      </div>
    </div>
  );
}
