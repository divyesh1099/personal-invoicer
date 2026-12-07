import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';

export function PhotoPicker({ photos, value, onChange }) {
  return (
    <div className="photo-pick">
      {photos.map((p) => (
        <button type="button" key={p.id} className={value === p.id ? 'on' : ''} onClick={() => onChange(p.id)} title={p.label}>
          <img src={p.url} alt={p.label} loading="lazy" />
        </button>
      ))}
    </div>
  );
}

export function useCardPreview(body, deps) {
  const [url, setUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const last = useRef(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const res = await api('/thanks/preview', { method: 'POST', body: body() });
        const blob = await res.blob();
        if (!alive) return;
        if (last.current) URL.revokeObjectURL(last.current);
        last.current = URL.createObjectURL(blob);
        setUrl(last.current);
      } catch {
        /* keep the old preview */
      } finally {
        if (alive) setBusy(false);
      }
    }, 700);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, deps);
  return { url, busy };
}

export default function ThanksEditPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [photos, setPhotos] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [contact, setContact] = useState(null);
  const [search, setSearch] = useState('');
  const [newC, setNewC] = useState({ name: '', phone: '' });
  const [f, setF] = useState({ work: '', note: '', photo: '' });
  const [kind, setKind] = useState('thanks');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/thanks-settings').then((r) => {
      setPhotos(r.photos);
      setF((x) => ({ ...x, photo: x.photo || r.settings.defaultPhoto }));
    });
    if (id) {
      api(`/thanks/${id}`).then((r) => {
        setContact({ id: r.thank.contactId, name: r.thank.name, phone: r.thank.phone });
        setF({ work: r.thank.work, note: r.thank.note, photo: r.thank.photo });
        setKind(r.thank.kind);
      });
    } else {
      api('/contacts').then((r) => {
        setContacts(r.contacts);
        const pre = params.get('contact');
        if (pre) setContact(r.contacts.find((c) => c.id === pre) || null);
      });
    }
  }, [id]);

  const name = contact?.name || newC.name;
  const preview = useCardPreview(() => ({ name, work: f.work, photo: f.photo, kind }), [name, f.work, f.photo, kind]);

  const shown = search.trim()
    ? contacts.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()) || c.phone.includes(search)).slice(0, 8)
    : [];

  const save = async (e) => {
    e.preventDefault();
    if (!contact && !newC.name.trim()) return setError('व्यक्ती निवडा किंवा नवीन नाव लिहा.');
    if (kind === 'thanks' && !f.work.trim()) return setError('कोणते काम केले ते लिहा.');
    setBusy(true);
    setError('');
    try {
      if (id) {
        await api(`/thanks/${id}`, { method: 'PUT', body: f });
        nav(`/thanks/${id}`, { replace: true });
      } else {
        const body = { ...f, ...(contact ? { contactId: contact.id } : { newContact: newC }) };
        const r = await api('/thanks', { method: 'POST', body });
        nav(`/thanks/${r.id}`, { replace: true });
      }
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="page" onSubmit={save}>
      <header className="page-head">
        <Link to={id ? `/thanks/${id}` : '/thanks'} className="back">‹ मागे</Link>
        <h1>{kind === 'birthday' ? 'शुभेच्छा कार्ड बदला' : id ? 'धन्यवाद बदला' : 'नवीन धन्यवाद'}</h1>
      </header>

      <div className="card">
        <b>कोणाला?</b>
        {contact ? (
          <div className="picked">
            <span>{contact.name} <small className="muted">{contact.phone}</small></span>
            {!id && <button type="button" className="link" onClick={() => setContact(null)}>बदला</button>}
          </div>
        ) : (
          <>
            <input className="search" type="search" placeholder="जतन केलेल्या संपर्कात शोधा…" value={search} onChange={(e) => setSearch(e.target.value)} />
            {shown.length > 0 && (
              <ul className="pick-list">
                {shown.map((c) => (
                  <li key={c.id}>
                    <label onClick={() => { setContact(c); setSearch(''); }}>
                      <span>{c.name}<small>{c.phone}</small></span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <p className="muted small">किंवा नवीन व्यक्ती:</p>
            <div className="grid2">
              <input placeholder="नाव" value={newC.name} onChange={(e) => setNewC({ ...newC, name: e.target.value })} />
              <input placeholder="मोबाईल" inputMode="tel" value={newC.phone} onChange={(e) => setNewC({ ...newC, phone: e.target.value })} />
            </div>
          </>
        )}
      </div>

      {kind === 'thanks' && <label>
        कोणते काम केले?
        <input value={f.work} onChange={(e) => setF({ ...f, work: e.target.value })} maxLength={300}
          placeholder="उदा. सातबारा उतारा दुरुस्ती करून दिली" />
      </label>}

      <div>
        <b className="small">फोटो निवडा</b>
        <PhotoPicker photos={photos} value={f.photo} onChange={(photo) => setF({ ...f, photo })} />
      </div>

      <div className="card-preview">
        {preview.url ? <img src={preview.url} alt="" style={{ opacity: preview.busy ? 0.6 : 1 }} /> : <div className="pdf-loading">फोटो तयार होत आहे…</div>}
      </div>

      <label>
        आतली टीप (फक्त आपल्यासाठी, पाठवली जात नाही)
        <textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </label>

      {error && <div className="error">{error}</div>}
      <div className="sticky-actions">
        <button className="btn primary big" disabled={busy}>{busy ? 'थांबा…' : id ? 'जतन करा' : 'पुढे → पाठवा'}</button>
      </div>
    </form>
  );
}
