import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import PdfView from '../components/PdfView.jsx';
import { PhotoPicker, useCardPreview } from './ThanksEditPage.jsx';

const TEXT_FIELDS = [
  ['title', 'मुख्य शीर्षक (सर्वात वर)'],
  ['name', 'नाव (पट्टीवर)'],
  ['designation', 'पद'],
  ['phone', 'मोबाईल ओळ'],
  ['extraLine', 'अजून एक ओळ (ऐच्छिक)'],
  ['footer', 'खालचा पत्ता'],
];
const LETTER_FIELDS = [
  ['dateLabel', 'दिनांक शब्द'],
  ['refLabel', 'जावक क्रमांक शब्द'],
  ['refPrefix', 'जावक क्रमांकाची सुरुवात'],
  ['toLabel', '"प्रति" शब्द'],
  ['subjectLabel', '"विषय" शब्द'],
  ['closing', 'शेवटचा शब्द (उदा. आपला स्नेहांकित)'],
  ['signerName', 'सहीखालील नाव'],
  ['signerTitle', 'सहीखालील पद (ऐच्छिक)'],
];

export default function SettingsPage() {
  const session = useSession();
  const isAdmin = session.user.role === 'admin';
  const [s, setS] = useState(null);
  const [lh, setLh] = useState(null);
  const [tpl, setTpl] = useState({ messageTemplate: '', emailSubjectTemplate: '', nextRefNo: 1 });
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const apply = (r) => {
    setS(r);
    setLh(r.letterhead);
    setTpl({ messageTemplate: r.messageTemplate, emailSubjectTemplate: r.emailSubjectTemplate, nextRefNo: r.nextRefNo });
  };
  useEffect(() => {
    api('/settings').then(apply);
  }, []);

  const showPreview = async (letterhead = lh) => {
    setBusy('preview');
    try {
      const res = await api('/settings/preview', { method: 'POST', body: { letterhead } });
      setPreview(new Uint8Array(await res.arrayBuffer()));
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy('');
    }
  };
  useEffect(() => {
    if (lh && !preview) showPreview(lh);
  }, [lh]);

  if (!s || !lh) return <div className="page muted">लोड होत आहे…</div>;

  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' || e.target.type === 'range' ? Number(e.target.value) : e.target.value;
    setLh({ ...lh, [k]: v });
  };
  const flash = (m) => {
    setMsg(m);
    setTimeout(() => setMsg(''), 3000);
  };

  const save = async () => {
    setBusy('save');
    try {
      apply(await api('/settings', { method: 'PUT', body: { letterhead: lh, ...tpl } }));
      flash('✅ जतन झाले. नवीन पत्रांवर हे लेटरहेड येईल.');
      showPreview(lh);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy('');
    }
  };

  const upload = async (kind, file) => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    setBusy(kind);
    try {
      const r = await api(`/settings/image/${kind}`, { method: 'POST', form });
      apply(r);
      showPreview(r.letterhead);
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy('');
    }
  };
  const resetImage = async (kind) => {
    const r = await api(`/settings/image/${kind}`, { method: 'DELETE' });
    apply(r);
    showPreview(r.letterhead);
  };
  const resetText = () => {
    if (!confirm('सर्व लेटरहेड मजकूर मूळ प्रमाणे करायचा?')) return;
    const d = s.defaults.letterhead;
    const next = { ...lh };
    for (const k of Object.keys(d)) if (!/Key$/.test(k)) next[k] = d[k];
    setLh(next);
    showPreview(next);
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>सेटिंग्ज</h1>
        <button className="btn small" onClick={session.signOut}>लॉग आउट</button>
      </header>

      <section className="card">
        <h2>लेटरहेड</h2>
        {!isAdmin && <p className="muted">फक्त admin हे बदलू शकतात.</p>}
        <div className="preview-wrap">
          {preview ? <PdfView data={preview} maxPages={1} /> : <p className="muted">पूर्वावलोकन तयार होत आहे…</p>}
          <button className="btn small" onClick={() => showPreview()} disabled={busy === 'preview'}>
            {busy === 'preview' ? 'तयार होत आहे…' : '👁 बदल पहा'}
          </button>
        </div>

        <div className="seg">
          <button className={lh.mode === 'design' ? 'on' : ''} onClick={() => setLh({ ...lh, mode: 'design' })}>✏️ मजकूर बदलून</button>
          <button className={lh.mode === 'image' ? 'on' : ''} onClick={() => setLh({ ...lh, mode: 'image' })}>🖼 स्वतःचा लेटरहेड फोटो</button>
        </div>

        {lh.mode === 'design' ? (
          <>
            {TEXT_FIELDS.map(([k, label]) => (
              <label key={k}>{label}<input value={lh[k] || ''} onChange={set(k)} /></label>
            ))}
            <div className="grid3">
              <label>शीर्षक रंग<input type="color" value={lh.titleColor} onChange={set('titleColor')} /></label>
              <label>हिरवा<input type="color" value={lh.greenColor} onChange={set('greenColor')} /></label>
              <label>केशरी<input type="color" value={lh.orangeColor} onChange={set('orangeColor')} /></label>
            </div>
            <label>शीर्षक आकार: {lh.titleSize}<input type="range" min="16" max="40" value={lh.titleSize} onChange={set('titleSize')} /></label>
            <label className="check"><input type="checkbox" checked={lh.showLogo} onChange={set('showLogo')} /> वर लोगो दाखवा</label>
            <label className="check"><input type="checkbox" checked={lh.showWatermark} onChange={set('showWatermark')} /> मधोमध फिका लोगो (watermark)</label>
            {lh.showWatermark && (
              <label>फिकेपणा: {Math.round(lh.watermarkOpacity * 100)}%
                <input type="range" min="3" max="35" value={Math.round(lh.watermarkOpacity * 100)} onChange={(e) => setLh({ ...lh, watermarkOpacity: Number(e.target.value) / 100 })} />
              </label>
            )}
            <ImageRow label="लोगो" kind="logo" url={s.images.logo} custom={!!lh.logoKey} busy={busy} onUpload={upload} onReset={resetImage} />
          </>
        ) : (
          <>
            <p className="small muted">संपूर्ण A4 लेटरहेडचा फोटो किंवा स्कॅन (मजकूर नसलेला) टाका. पत्राचा मजकूर वर आणि खाली सोडलेल्या जागेत येईल.</p>
            <ImageRow label="लेटरहेड फोटो" kind="background" url={s.images.background} custom={!!lh.backgroundKey} busy={busy} onUpload={upload} onReset={resetImage} />
            <div className="grid3">
              <label>वरची जागा (mm)<input type="number" value={lh.imageTopMm} onChange={set('imageTopMm')} /></label>
              <label>खालची जागा (mm)<input type="number" value={lh.imageBottomMm} onChange={set('imageBottomMm')} /></label>
              <label>बाजूची जागा (mm)<input type="number" value={lh.imageSideMm} onChange={set('imageSideMm')} /></label>
            </div>
          </>
        )}

        <h3>पत्रातील शब्द</h3>
        {LETTER_FIELDS.map(([k, label]) => (
          <label key={k}>{label}<input value={lh[k] || ''} onChange={set(k)} /></label>
        ))}
        <label>मजकूर अक्षर आकार: {lh.bodySize}<input type="range" min="10" max="16" step="0.5" value={lh.bodySize} onChange={set('bodySize')} /></label>
        <label className="check"><input type="checkbox" checked={lh.showRef} onChange={set('showRef')} /> जावक क्रमांक दाखवा</label>
        <label className="check"><input type="checkbox" checked={lh.marathiDigits} onChange={set('marathiDigits')} /> तारीख मराठी अंकात (०४/१२/२०२६)</label>
        <ImageRow label="सही" kind="signature" url={s.images.signature} custom={!!lh.signatureKey} busy={busy} onUpload={upload} onReset={resetImage}
          hint="पांढऱ्या कागदावर सही करून फोटो काढा. पारदर्शक PNG सर्वात चांगला." />
        <button className="link" onClick={resetText}>↺ मूळ मजकूर परत आणा</button>
      </section>

      <section className="card">
        <h2>पाठवण्याचा संदेश</h2>
        <p className="small muted">WhatsApp/SMS/ईमेलमध्ये जाणारा मजकूर. {'{name}'} = नाव, {'{subject}'} = विषय, {'{link}'} = पत्राची लिंक, {'{sender}'} = आपले नाव, {'{date}'} = तारीख</p>
        <textarea rows={6} value={tpl.messageTemplate} onChange={(e) => setTpl({ ...tpl, messageTemplate: e.target.value })} />
        <label>ईमेलचा विषय<input value={tpl.emailSubjectTemplate} onChange={(e) => setTpl({ ...tpl, emailSubjectTemplate: e.target.value })} /></label>
        <label>पुढचा जावक क्रमांक<input type="number" min="1" value={tpl.nextRefNo} onChange={(e) => setTpl({ ...tpl, nextRefNo: e.target.value })} /></label>
        <p className="small muted">ईमेल: {s.emailEnabled ? '✅ थेट इथून जातो (PDF जोडून)' : 'फोनचे ईमेल ॲप उघडते (लिंकसह). थेट पाठवण्यासाठी Resend जोडावे लागेल.'}</p>
      </section>

      {isAdmin && (
        <div className="sticky-actions">
          <button className="btn primary big" onClick={save} disabled={busy === 'save'}>{busy === 'save' ? 'जतन होत आहे…' : 'सर्व जतन करा'}</button>
        </div>
      )}

      <ThanksSettingsCard isAdmin={isAdmin} />
      <PasswordCard />
      {isAdmin && <UsersCard />}
      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}

function ImageRow({ label, kind, url, custom, busy, onUpload, onReset, hint }) {
  return (
    <div className="image-row">
      <div>
        <b>{label}</b>
        {hint && <div className="small muted">{hint}</div>}
        <div className="actions">
          <label className="btn small">
            {busy === kind ? 'अपलोड…' : 'बदला'}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => onUpload(kind, e.target.files[0])} />
          </label>
          {custom && <button className="link" onClick={() => onReset(kind)}>मूळ वापरा</button>}
        </div>
      </div>
      {(url || kind !== 'background') && <img src={url || `/api/settings/image/${kind}`} alt="" />}
    </div>
  );
}

function PasswordCard() {
  const [f, setF] = useState({ current: '', next: '' });
  const [msg, setMsg] = useState('');
  const save = async (e) => {
    e.preventDefault();
    try {
      await api('/auth/password', { method: 'PUT', body: f });
      setMsg('✅ पासवर्ड बदलला');
      setF({ current: '', next: '' });
    } catch (err) {
      setMsg(err.message);
    }
  };
  return (
    <form className="card" onSubmit={save}>
      <h2>पासवर्ड बदला</h2>
      <label>सध्याचा पासवर्ड<input type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" /></label>
      <label>नवीन पासवर्ड (किमान ८)<input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" /></label>
      {msg && <div className="note">{msg}</div>}
      <button className="btn">बदला</button>
    </form>
  );
}

function UsersCard() {
  const [users, setUsers] = useState([]);
  const [f, setF] = useState({ username: '', displayName: '', password: '', role: 'staff' });
  const [msg, setMsg] = useState('');
  const load = () => api('/users').then((r) => setUsers(r.users));
  useEffect(() => {
    load();
  }, []);
  const add = async (e) => {
    e.preventDefault();
    try {
      await api('/users', { method: 'POST', body: f });
      setF({ username: '', displayName: '', password: '', role: 'staff' });
      setMsg('✅ जोडले');
      load();
    } catch (err) {
      setMsg(err.message);
    }
  };
  const toggle = async (u) => {
    await api(`/users/${u.id}`, { method: 'PUT', body: { disabled: !u.disabled } });
    load();
  };
  return (
    <section className="card">
      <h2>लॉगिन (सहाय्यक)</h2>
      <p className="small muted">PA किंवा कार्यालयातील व्यक्तीला वेगळे लॉगिन द्या. "staff" पत्रे बनवू/पाठवू शकतात, लेटरहेड बदलू शकत नाहीत.</p>
      <ul className="files">
        {users.map((u) => (
          <li key={u.id}>
            {u.displayName} <span className="muted">({u.username}, {u.role}){u.disabled ? ' · बंद' : ''}</span>
            <button className="link" onClick={() => toggle(u)}>{u.disabled ? 'चालू करा' : 'बंद करा'}</button>
          </li>
        ))}
      </ul>
      <form onSubmit={add}>
        <div className="grid2">
          <label>Username<input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoCapitalize="none" /></label>
          <label>नाव<input value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></label>
        </div>
        <div className="grid2">
          <label>पासवर्ड<input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></label>
          <label>भूमिका
            <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
              <option value="staff">staff</option>
              <option value="admin">admin</option>
            </select>
          </label>
        </div>
        {msg && <div className="note">{msg}</div>}
        <button className="btn">+ लॉगिन जोडा</button>
      </form>
    </section>
  );
}

const THANKS_FIELDS = [
  ['heading', 'मोठे शीर्षक'],
  ['salutation', 'नावापुढचा नेहमीचा शब्द (उदा. प्रिय; रिकामे = काही नाही)'],
  ['cardLine', 'फोटोवरची ओळ'],
  ['tagline', 'नावावरची छोटी ओळ'],
  ['name', 'आपले नाव'],
  ['title', 'पद'],
  ['place', 'गाव / ठिकाण'],
  ['phone', 'मोबाईल'],
];

function ThanksSettingsCard({ isAdmin }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState('');
  const load = (r) => {
    setD(r);
    setF(r.settings);
  };
  useEffect(() => {
    api('/thanks-settings').then(load);
  }, []);
  const [kind, setKind] = useState('thanks');
  const preview = useCardPreview(
    () => ({ kind, name: 'रमेश पाटील', work: 'सातबारा उतारा दुरुस्ती करून दिली', photo: kind === 'birthday' ? f?.bdayPhoto : f?.defaultPhoto, settings: f }),
    [JSON.stringify(f), kind],
  );
  if (!f) return null;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const save = async () => {
    try {
      load(await api('/thanks-settings', { method: 'PUT', body: f }));
      setMsg('✅ जतन झाले');
    } catch (e) {
      setMsg(e.message);
    }
  };
  const upload = async (file) => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    try {
      await api('/settings/thank-photo', { method: 'POST', form });
      load(await api('/thanks-settings'));
    } catch (e) {
      alert(e.message);
    }
  };
  const removePhoto = async (id) => {
    if (!confirm('हा फोटो काढायचा?')) return;
    await api(`/settings/thank-photo/${encodeURIComponent(id)}`, { method: 'DELETE' });
    load(await api('/thanks-settings'));
  };
  const custom = d.photos.filter((p) => !p.builtin);

  return (
    <section className="card">
      <h2>🎉 शुभेच्छा कार्डे</h2>
      <div className="seg">
        <button className={kind === 'thanks' ? 'on' : ''} onClick={() => setKind('thanks')}>🙏 धन्यवाद</button>
        <button className={kind === 'birthday' ? 'on' : ''} onClick={() => setKind('birthday')}>🎂 वाढदिवस</button>
      </div>
      <div className="card-preview small">{preview.url && <img src={preview.url} alt="" style={{ opacity: preview.busy ? 0.6 : 1 }} />}</div>
      <b className="small">{kind === 'birthday' ? 'वाढदिवस कार्डाचा फोटो' : 'धन्यवाद कार्डाचा फोटो'}</b>
      {kind === 'birthday'
        ? <PhotoPicker photos={d.photos} value={f.bdayPhoto} onChange={(bdayPhoto) => setF({ ...f, bdayPhoto })} />
        : <PhotoPicker photos={d.photos} value={f.defaultPhoto} onChange={(defaultPhoto) => setF({ ...f, defaultPhoto })} />}
      {isAdmin && (
        <div className="actions">
          <label className="btn small">+ नवीन फोटो<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => upload(e.target.files[0])} /></label>
          {custom.map((p) => <button key={p.id} className="link danger" onClick={() => removePhoto(p.id)}>{p.label} काढा</button>)}
        </div>
      )}
      <p className="small muted">पार्श्वभूमी काढलेला PNG फोटो दिल्यास तो वरच्या कार्डांसारखा वर्तुळासमोर दिसतो. साधा फोटो गोल चौकटीत दिसतो.</p>
      {kind === 'birthday' ? (
        <>
          <label>मोठे शीर्षक<input value={f.bdayHeading || ''} onChange={set('bdayHeading')} /></label>
          <label>शुभेच्छा ओळ<input value={f.bdayLine || ''} onChange={set('bdayLine')} /></label>
          <label>नावावरची छोटी ओळ<input value={f.bdayTagline || ''} onChange={set('bdayTagline')} /></label>
          <label>WhatsApp संदेश<textarea rows={6} value={f.bdayMessage} onChange={set('bdayMessage')} /></label>
          <p className="small muted">नाव, पद, मोबाईल "धन्यवाद" भागातूनच घेतले जातात.</p>
        </>
      ) : (
        <>
      {THANKS_FIELDS.map(([k, label]) => <label key={k}>{label}<input value={f[k] || ''} onChange={set(k)} /></label>)}
      <label className="check"><input type="checkbox" checked={f.showLogo} onChange={set('showLogo')} /> कमळ चिन्ह दाखवा</label>
      <label>
        WhatsApp संदेश
        <textarea rows={7} value={f.message} onChange={set('message')} />
      </label>
      <p className="small muted">{'{name}'} = नाव, {'{work}'} = काम, {'{link}'} = अभिप्रायाची लिंक, {'{sender}'} = आपले नाव</p>
        </>
      )}
      {msg && <div className="note">{msg}</div>}
      {isAdmin && <button className="btn primary" onClick={save}>शुभेच्छा कार्डे जतन करा</button>}
    </section>
  );
}
