import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { shrinkImage, toDataUrl, canPickContacts, pickPhoneContacts } from '../images.js';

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

/** Who gets it: saved contact, the phone's contact list, or a new name + number. */
export function ContactChooser({ contact, setContact, newC, setNewC, locked, withPhoto, onPhonePhoto }) {
  const [contacts, setContacts] = useState([]);
  const [search, setSearch] = useState('');
  useEffect(() => {
    if (!locked) api('/contacts').then((r) => setContacts(r.contacts));
  }, [locked]);
  const shown = search.trim()
    ? contacts.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()) || c.phone.includes(search.replace(/\s/g, ''))).slice(0, 8)
    : [];

  const fromPhone = async () => {
    try {
      const [p] = await pickPhoneContacts({ withPhoto });
      if (!p) return;
      const digits = p.phone.replace(/\D/g, '').slice(-10);
      const saved = digits && contacts.find((c) => c.phone.replace(/\D/g, '').endsWith(digits));
      if (saved) setContact(saved);
      else {
        setContact(null);
        setNewC({ name: p.name, phone: p.phone });
      }
      if (p.icon && onPhonePhoto) onPhonePhoto(p.icon);
    } catch {
      /* cancelled */
    }
  };

  if (contact) {
    return (
      <div className="picked">
        <span>{contact.name} <small className="muted">{contact.phone}</small></span>
        {!locked && <button type="button" className="link" onClick={() => setContact(null)}>बदला</button>}
      </div>
    );
  }
  return (
    <>
      {canPickContacts() && (
        <button type="button" className="btn wide" onClick={fromPhone}>📱 फोनमधील संपर्कातून निवडा</button>
      )}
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
  );
}

export default function ThanksEditPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [photos, setPhotos] = useState([]);
  const [contact, setContact] = useState(null);
  const [newC, setNewC] = useState({ name: '', phone: '' });
  const [f, setF] = useState({ work: '', note: '', photo: '' });
  const [kind, setKind] = useState('thanks');
  const [sal, setSal] = useState(null); // word before the name; null until loaded
  // Work photos: saved ones {key, url} and new ones {file, url, data}.
  const [work, setWork] = useState([]);
  const [removed, setRemoved] = useState([]);
  const [personUrl, setPersonUrl] = useState(null);
  const [personVer, setPersonVer] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/thanks-settings').then((r) => {
      setPhotos(r.photos);
      setF((x) => ({ ...x, photo: x.photo || r.settings.defaultPhoto }));
      if (!id) setSal((x) => (x === null ? r.settings.salutation ?? 'प्रिय' : x));
    });
    if (id) {
      api(`/thanks/${id}`).then((r) => {
        const t = r.thank;
        setContact({ id: t.contactId, name: t.name, phone: t.phone });
        setF({ work: t.work, note: t.note, photo: t.photo });
        setKind(t.kind);
        setSal(t.salutationShown ?? '');
        setWork(t.workPhotos);
        setPersonUrl(t.personPhotoUrl);
      });
    } else if (params.get('contact')) {
      api(`/contacts/${params.get('contact')}`).then((r) => setContact(r.contact)).catch(() => {});
    }
  }, [id]);

  const name = contact?.name || newC.name;
  const preview = useCardPreview(
    () => ({
      kind, name, work: f.work, photo: f.photo, salutation: sal ?? undefined,
      workPhotos: work.map((w) => (w.key ? { key: w.key } : { data: w.data })),
      contactId: contact?.id,
    }),
    [name, f.work, f.photo, kind, sal, work.map((w) => w.key || w.url).join(), personVer],
  );

  const addWork = async (files) => {
    const room = 3 - work.length;
    const next = [];
    for (const file of [...files].slice(0, room)) {
      const small = await shrinkImage(file, 1400);
      const data = await toDataUrl(await shrinkImage(file, 800, 0.8));
      next.push({ file: small, url: URL.createObjectURL(small), data });
    }
    setWork([...work, ...next]);
  };
  const dropWork = (i) => {
    const w = work[i];
    if (w.key) setRemoved([...removed, w.key]);
    setWork(work.filter((_, j) => j !== i));
  };

  const setPersonPhoto = async (file) => {
    if (!file || !contact?.id) return;
    const form = new FormData();
    form.append('file', await shrinkImage(file, 1200));
    try {
      const r = await api(`/contacts/${contact.id}/photo`, { method: 'POST', form });
      setPersonUrl(r.photoUrl);
      setPersonVer((v) => v + 1);
    } catch (e) {
      alert(e.message);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    if (!contact && !newC.name.trim()) return setError('व्यक्ती निवडा किंवा नवीन नाव लिहा.');
    if (kind === 'thanks' && !f.work.trim()) return setError('कोणते काम केले ते लिहा.');
    setBusy(true);
    setError('');
    try {
      let tid = id;
      if (id) await api(`/thanks/${id}`, { method: 'PUT', body: { ...f, salutation: sal ?? '' } });
      else {
        const body = { ...f, kind, salutation: sal ?? '', ...(contact ? { contactId: contact.id } : { newContact: newC }) };
        tid = (await api('/thanks', { method: 'POST', body })).id;
      }
      for (const key of removed) await api(`/thanks/${tid}/photos/${key}`, { method: 'DELETE' });
      const fresh = work.filter((w) => w.file);
      if (fresh.length) {
        const form = new FormData();
        fresh.forEach((w) => form.append('files', w.file));
        await api(`/thanks/${tid}/photos`, { method: 'POST', form });
      }
      nav(`/thanks/${tid}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const bday = kind === 'birthday';
  return (
    <form className="page" onSubmit={save}>
      <header className="page-head">
        <Link to={id ? `/thanks/${id}` : '/thanks'} className="back">‹ मागे</Link>
        <h1>{bday ? 'शुभेच्छा कार्ड बदला' : id ? 'धन्यवाद बदला' : 'नवीन धन्यवाद'}</h1>
      </header>

      <div className="card">
        <b>कोणाला?</b>
        <ContactChooser contact={contact} setContact={setContact} newC={newC} setNewC={setNewC} locked={!!id} />
      </div>

      {!bday && sal !== null && (
        <div className="card">
          <b>नावापुढचा शब्द</b>
          <ul className="chips">
            {['प्रिय', 'आदरणीय', 'मा.', 'श्री.', 'सौ.', ''].map((w) => (
              <li key={w || 'none'} className={`chip${sal === w ? ' on' : ''}`} onClick={() => setSal(w)}>{w || 'काहीही नाही'}</li>
            ))}
          </ul>
          <input value={sal} onChange={(e) => setSal(e.target.value)} maxLength={40} placeholder="किंवा स्वतः लिहा (रिकामे ठेवल्यास फक्त नाव)" />
          <p className="muted small">कार्डवर: <b>{sal.trim() ? sal.trim() + ' ' : ''}{name || 'नाव'},</b></p>
        </div>
      )}

      {!bday && (
        <>
          <label>
            कोणते काम केले?
            <input value={f.work} onChange={(e) => setF({ ...f, work: e.target.value })} maxLength={300}
              placeholder="उदा. गावातील रस्ता डांबरीकरण" />
          </label>
          <div className="card">
            <b>📷 कामाचे फोटो ({work.length}/3)</b>
            <div className="thumbs">
              {work.map((w, i) => (
                <div key={w.key || w.url} className="thumb">
                  <img src={w.url} alt="" />
                  <button type="button" onClick={() => dropWork(i)} aria-label="काढा">×</button>
                </div>
              ))}
              {work.length < 3 && (
                <label className="thumb add">
                  + फोटो
                  <input type="file" accept="image/*" multiple hidden onChange={(e) => { addWork(e.target.files); e.target.value = ''; }} />
                </label>
              )}
            </div>
            <p className="muted small">कामाचे २-३ फोटो टाकल्यास ते कार्डवर दिसतात.</p>
          </div>
        </>
      )}

      {bday && contact?.id && (
        <div className="card image-row">
          <div>
            <b>🎂 {contact.name} यांचा फोटो</b>
            <div className="small muted">हा फोटो कार्डवर मोठ्या गोलात दिसतो.</div>
            <label className="btn small">
              {personUrl ? 'फोटो बदला' : '+ फोटो टाका'}
              <input type="file" accept="image/*" hidden onChange={(e) => setPersonPhoto(e.target.files[0])} />
            </label>
          </div>
          {personUrl && <img src={personUrl} alt="" />}
        </div>
      )}

      <div>
        <b className="small">आपला फोटो</b>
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
