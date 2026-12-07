import { useState } from 'react';
import { api } from '../api.js';
import BirthdayInput, { birthdayBody } from './BirthdayInput.jsx';

export default function ContactForm({ contact, onSaved, onCancel }) {
  const [f, setF] = useState({ name: '', phone: '', email: '', designation: '', groups: '', notes: '', ...(contact || {}) });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = contact
        ? await api(`/contacts/${contact.id}`, { method: 'PUT', body: { ...f, ...birthdayBody(f.birthday) } })
        : await api('/contacts', { method: 'POST', body: { ...f, ...birthdayBody(f.birthday) } });
      if (r.existed) alert(`हा नंबर आधीच "${r.contact.name}" म्हणून जतन आहे.`);
      onSaved(r.contact);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={save}>
      <label>नाव *<input value={f.name} onChange={set('name')} required /></label>
      <div className="grid2">
        <label>मोबाईल<input inputMode="tel" value={f.phone} onChange={set('phone')} /></label>
        <label>ईमेल<input type="email" value={f.email} onChange={set('email')} /></label>
      </div>
      <b className="small">🎂 वाढदिवस</b>
      <BirthdayInput value={f.birthday} onChange={(birthday) => setF({ ...f, birthday })} />
      <label>पद / ओळख<input value={f.designation} onChange={set('designation')} placeholder="उदा. सरपंच, हिवरगाव" /></label>
      <label>गट (स्वल्पविरामाने वेगळे)<input value={f.groups} onChange={set('groups')} placeholder="उदा. कार्यकर्ते, सरपंच" /></label>
      <label>टीप<textarea rows={2} value={f.notes} onChange={set('notes')} /></label>
      {error && <div className="error">{error}</div>}
      <div className="actions">
        {onCancel && <button type="button" className="btn" onClick={onCancel}>रद्द</button>}
        <button className="btn primary" disabled={busy}>जतन करा</button>
      </div>
    </form>
  );
}
