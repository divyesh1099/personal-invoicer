import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, whatsappUrl, smsUrl, fmtTime } from '../api.js';
import { Stars } from './ThanksPage.jsx';

const LABEL = { whatsapp: '🟢 WhatsApp लिंक', share: '📷 फोटोसह शेअर', sms: '💬 SMS', copy: '🔗 कॉपी' };

const logThanks = (id, channel) =>
  fetch(`/api/thanks/${id}/send`, {
    method: 'POST', credentials: 'same-origin', keepalive: true,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ channel }),
  }).catch(() => {});

export default function ThanksDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [t, setT] = useState(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  const load = () => api(`/thanks/${id}`).then((r) => setT(r.thank));
  useEffect(() => {
    load();
  }, [id]);

  // Fetch the card image early, so the share/save buttons work instantly on the first tap.
  const ver = t?.updatedAt;
  useEffect(() => {
    if (!ver) return;
    let alive = true;
    setFile(null);
    fetch(`/api/thanks/${id}/card.jpg?v=${encodeURIComponent(ver)}`, { credentials: 'same-origin' })
      .then((r) => r.blob())
      .then((blob) => alive && setFile(new File([blob], t.kind === 'birthday' ? 'shubhechha.jpg' : 'dhanyavad.jpg', { type: 'image/jpeg' })))
      .catch(() => {});
    return () => { alive = false; };
  }, [id, ver]);

  const flash = (m) => {
    setToast(m);
    setTimeout(() => setToast(''), 3000);
  };
  const mark = (ch) => logThanks(id, ch).then(() => setTimeout(load, 400));

  if (!t) return <div className="page muted">लोड होत आहे…</div>;
  const cardUrl = `/api/thanks/${id}/card.jpg?v=${encodeURIComponent(t.updatedAt)}`;
  const bday = t.kind === 'birthday';

  const shareWithPhoto = async () => {
    try {
      let img = file;
      if (!img) {
        setBusy(true);
        const blob = await (await fetch(cardUrl, { credentials: 'same-origin' })).blob();
        img = new File([blob], 'dhanyavad.jpg', { type: 'image/jpeg' });
        setFile(img);
        setBusy(false);
      }
      if (navigator.canShare?.({ files: [img] })) {
        await navigator.clipboard?.writeText(t.message).catch(() => {});
        await navigator.share({ files: [img], text: t.message });
        mark('share');
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(img);
        a.download = img.name;
        a.click();
        await navigator.clipboard?.writeText(t.message).catch(() => {});
        flash('फोटो डाउनलोड झाला आणि संदेश कॉपी झाला. WhatsApp मध्ये फोटो जोडून संदेश पेस्ट करा.');
      }
    } catch (e) {
      setBusy(false);
      if (e.name === 'NotAllowedError') flash('फोटो तयार आहे. पुन्हा "फोटोसह WhatsApp" दाबा.');
    }
  };

  const saveCard = (img) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(img);
    a.download = img.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Chat with this exact number opens with the message; the card is saved to the phone first so it can be attached.
  const directWithPhoto = () => {
    if (!t.phone) return alert('मोबाईल नंबर नाही');
    const url = whatsappUrl(t.phone, t.message);
    if (file) {
      saveCard(file);
      flash('कार्ड फोनमध्ये सेव्ह झाले. चॅटमध्ये 📎 → Gallery → हे कार्ड निवडा.');
      mark('whatsapp');
      setTimeout(() => { window.location.href = url; }, 900);
    } else {
      mark('whatsapp');
      window.location.href = url;
    }
  };

  const remove = async () => {
    if (!confirm('हे हटवायचे?')) return;
    await api(`/thanks/${id}`, { method: 'DELETE' });
    nav('/thanks', { replace: true });
  };

  return (
    <div className="page">
      <header className="page-head">
        <Link to={bday ? '/birthdays' : '/thanks'} className="back">‹ {bday ? 'वाढदिवस' : 'धन्यवाद'}</Link>
        <Link to={`/thanks/${id}/edit`} className="btn small">✏️ बदला</Link>
      </header>
      <h1>{t.name}</h1>
      <p className="muted">{t.phone || 'मोबाईल नाही'}{bday ? ' · 🎂 वाढदिवस शुभेच्छा' : ` · ${t.work}`}</p>

      {bday && !t.personPhotoUrl && (
        <Link to={`/thanks/${id}/edit`} className="banner">📷 {t.name} यांचा फोटो टाका, म्हणजे तो कार्डवर मोठा दिसेल →</Link>
      )}
      <div className="card-preview"><img src={cardUrl} alt="धन्यवाद कार्ड" /></div>

      <div className="send-big">
        <button className="btn wa big" onClick={shareWithPhoto} disabled={busy || !file}>
          {busy || !file ? 'कार्ड तयार होत आहे…' : '📷 फोटोसह WhatsApp'}
        </button>
        <p className="muted small">कार्डचा फोटो आणि संदेश एकत्र जातात. WhatsApp निवडा → <b>{t.name}</b> यांना शोधून निवडा → पाठवा.</p>
        <div className="send-row">
          <button className="btn" onClick={directWithPhoto}>🟢 थेट नंबरवर</button>
          <a className="btn" href={smsUrl(t.phone, t.message)}
            onClick={(e) => { if (!t.phone) { e.preventDefault(); return alert('मोबाईल नंबर नाही'); } mark('sms'); }}>
            💬 SMS
          </a>
        </div>
        <p className="muted small">नंबर WhatsApp मध्ये सेव्ह नसेल तर "थेट नंबरवर" वापरा: संदेशासह चॅट उघडते आणि कार्ड फोनमध्ये सेव्ह होते. चॅटमध्ये 📎 → Gallery मधून ते कार्ड जोडा.</p>
      </div>

      <section className="card">
        <b>{bday ? 'त्यांचे उत्तर' : 'अभिप्राय'}</b>
        {bday ? (
          t.feedback ? <p className="quote">“{t.feedback}” <span className="muted small">{fmtTime(t.feedbackAt)}</span></p>
            : <p className="muted">{t.firstOpenedAt ? `👁 ${fmtTime(t.firstOpenedAt)} ला कार्ड पाहिले.` : 'अजून उत्तर नाही.'}</p>
        ) : t.rating ? (
          <>
            <p><Stars n={t.rating} /> <span className="muted small">{fmtTime(t.feedbackAt)}</span></p>
            {t.feedback && <p className="quote">“{t.feedback}”</p>}
          </>
        ) : (
          <p className="muted">{t.firstOpenedAt ? `👁 ${fmtTime(t.firstOpenedAt)} ला लिंक पाहिली, अभिप्राय अजून नाही.` : 'अजून अभिप्राय नाही.'}</p>
        )}
      </section>

      <details className="more">
        <summary>{t.sends.length ? `${t.sends.length} वेळा पाठवले · शेवटचे ${fmtTime(t.sends[0].at)}` : 'अजून पाठवले नाही'}</summary>
        <ul className="timeline">
          {t.sends.map((s, i) => <li key={i}>{LABEL[s.channel] || s.channel} · {fmtTime(s.at)}</li>)}
        </ul>
        <div className="actions subtle">
          <button className="link" onClick={() => { navigator.clipboard?.writeText(t.message); mark('copy'); flash('संदेश कॉपी केला'); }}>🔗 संदेश कॉपी</button>
          <a className="link" href={t.link} target="_blank" rel="noreferrer">लिंक उघडा</a>
          {t.contactId && <Link className="link" to={`/contacts/${t.contactId}`}>संपर्क</Link>}
          <button className="link danger" onClick={remove}>हटवा</button>
        </div>
      </details>
      {t.note && <p className="muted small">टीप: {t.note}</p>}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
