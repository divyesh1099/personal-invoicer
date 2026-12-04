import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api, fmtSize } from '../api.js';

const EMPTY = { refNo: '', letterDate: '', toText: '', subject: '', body: '', includeSignature: true, mergeAttachments: true };

export default function LetterEditPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [f, setF] = useState(null);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bodyRef = useRef(null);
  const lastFocus = useRef('body');

  useEffect(() => {
    if (id) {
      api(`/letters/${id}`).then((r) => setF({ ...EMPTY, ...r.letter })).catch((e) => setError(e.message));
    } else {
      api('/letters/next-ref').then((r) => setF({ ...EMPTY, refNo: r.refNo, letterDate: r.date })).catch((e) => setError(e.message));
    }
  }, [id]);

  if (!f) return <div className="page">{error ? <div className="error">{error}</div> : <p className="muted">लोड होत आहे…</p>}</div>;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const insertName = () => {
    const k = lastFocus.current;
    const el = document.querySelector(`[name="${k}"]`);
    const v = f[k] || '';
    const pos = el?.selectionStart ?? v.length;
    setF({ ...f, [k]: v.slice(0, pos) + '{name}' + v.slice(el?.selectionEnd ?? pos) });
  };

  const save = async (e) => {
    e.preventDefault();
    if (!f.subject.trim() && !f.body.trim()) return setError('विषय किंवा मजकूर लिहा.');
    setBusy(true);
    setError('');
    try {
      const body = { refNo: f.refNo, letterDate: f.letterDate, toText: f.toText, subject: f.subject, body: f.body,
        includeSignature: f.includeSignature, mergeAttachments: f.mergeAttachments };
      let letterId = id;
      if (id) await api(`/letters/${id}`, { method: 'PUT', body });
      else letterId = (await api('/letters', { method: 'POST', body })).id;
      if (files.length) {
        const form = new FormData();
        files.forEach((file) => form.append('files', file));
        await api(`/letters/${letterId}/attachments`, { method: 'POST', form });
      }
      nav(`/letters/${letterId}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const track = (k) => ({ name: k, onFocus: () => (lastFocus.current = k) });

  return (
    <form className="page" onSubmit={save}>
      <header className="page-head">
        <Link to={id ? `/letters/${id}` : '/'} className="back">‹ मागे</Link>
        <h1>{id ? 'पत्र बदला' : 'नवीन पत्र'}</h1>
      </header>

      <div className="grid2">
        <label>
          जावक क्रमांक
          <input value={f.refNo} onChange={set('refNo')} placeholder="ऐच्छिक" />
        </label>
        <label>
          दिनांक
          <input type="date" value={f.letterDate} onChange={set('letterDate')} required />
        </label>
      </div>

      <label>
        प्रति (कोणाला)
        <textarea rows={3} value={f.toText} onChange={set('toText')} {...track('toText')}
          placeholder={'उदा. मा. जिल्हाधिकारी साहेब,\nजिल्हाधिकारी कार्यालय, अहिल्यानगर\n\nप्रत्येकाचे नाव आपोआप येण्यासाठी {name} लिहा'} />
      </label>

      <label>
        विषय
        <input value={f.subject} onChange={set('subject')} {...track('subject')} placeholder="पत्राचा विषय" />
      </label>

      <label>
        मजकूर
        <textarea ref={bodyRef} rows={12} value={f.body} onChange={set('body')} {...track('body')}
          placeholder={'महोदय,\n…'} className="body-text" />
      </label>

      <div className="hint">
        <button type="button" className="btn small" onClick={insertName}>+ {'{name}'} टाका</button>
        <span className="muted">{'{name}'} जिथे असेल तिथे प्रत्येक व्यक्तीचे नाव येईल, आणि प्रत्येकाला स्वतःचे पत्र जाईल.</span>
      </div>

      <label className="check">
        <input type="checkbox" checked={f.includeSignature} onChange={set('includeSignature')} /> सही लावा
      </label>
      <label className="check">
        <input type="checkbox" checked={f.mergeAttachments} onChange={set('mergeAttachments')} /> जोडलेले PDF आणि फोटो पत्रानंतर त्याच PDF मध्ये जोडा
      </label>

      {!id && (
        <div className="card">
          <b>📎 जोडपत्रे (Attachments)</b>
          <p className="muted small">PDF, फोटो, Word, Excel… कोणतीही फाईल (२५ MB पर्यंत)</p>
          <input type="file" multiple onChange={(e) => setFiles([...files, ...e.target.files])} />
          <ul className="files">
            {files.map((file, i) => (
              <li key={i}>
                {file.name} <span className="muted">{fmtSize(file.size)}</span>
                <button type="button" className="link danger" onClick={() => setFiles(files.filter((_, j) => j !== i))}>काढा</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <div className="error">{error}</div>}
      <div className="sticky-actions">
        <button className="btn primary big" disabled={busy}>
          {busy ? 'जतन होत आहे…' : id ? 'जतन करा' : 'जतन करा आणि पुढे'}
        </button>
      </div>
    </form>
  );
}
