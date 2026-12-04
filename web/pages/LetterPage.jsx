import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, logSend, whatsappUrl, smsUrl, mailtoUrl, fmtDate, fmtTime, fmtSize, CHANNEL } from '../api.js';
import PdfView from '../components/PdfView.jsx';
import AddRecipients from '../components/AddRecipients.jsx';
import { useSession } from '../App.jsx';

export default function LetterPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { emailEnabled } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('view');
  const [pdfVersion, setPdfVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState(null);
  const [toast, setToast] = useState('');

  const load = useCallback(() => api(`/letters/${id}`).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);

  const flash = (m) => {
    setToast(m);
    setTimeout(() => setToast(''), 2500);
  };

  if (!data) return <div className="page">{error ? <div className="error">{error}</div> : <p className="muted">लोड होत आहे…</p>}</div>;
  const { letter, attachments, deliveries } = data;

  const duplicate = async () => {
    const r = await api(`/letters/${id}/duplicate`, { method: 'POST' });
    nav(`/letters/${r.id}/edit`);
  };
  const remove = async () => {
    if (!confirm('हे पत्र हटवायचे? पाठवलेल्या लिंक बंद होतील.')) return;
    await api(`/letters/${id}`, { method: 'DELETE' });
    nav('/', { replace: true });
  };
  const rebuild = async () => {
    await api(`/letters/${id}/rebuild`, { method: 'POST' });
    setPdfVersion((v) => v + 1);
    flash('नवीन लेटरहेडसह पत्र पुन्हा तयार केले');
  };
  const addFiles = async (list) => {
    if (!list.length) return;
    const form = new FormData();
    [...list].forEach((f) => form.append('files', f));
    try {
      await api(`/letters/${id}/attachments`, { method: 'POST', form });
      setPdfVersion((v) => v + 1);
      load();
    } catch (e) {
      alert(e.message);
    }
  };
  const removeFile = async (a) => {
    if (!confirm(`${a.filename} काढायची?`)) return;
    await api(`/letters/${id}/attachments/${a.id}`, { method: 'DELETE' });
    setPdfVersion((v) => v + 1);
    load();
  };

  return (
    <div className="page">
      <header className="page-head">
        <Link to="/" className="back">‹ पत्रे</Link>
      </header>
      <h1 className="letter-title">{letter.subject || '(विषय नाही)'}</h1>
      <p className="muted">
        {fmtDate(letter.letterDate)}
        {letter.refNo ? ` · ${letter.refNo}` : ''}
        {letter.personalized && ' · प्रत्येकासाठी वेगळे नाव'}
      </p>

      <div className="seg">
        <button className={tab === 'view' ? 'on' : ''} onClick={() => setTab('view')}>📄 पत्र</button>
        <button className={tab === 'send' ? 'on' : ''} onClick={() => setTab('send')}>
          📤 पाठवा {deliveries.length > 0 && `(${deliveries.length})`}
        </button>
      </div>

      {tab === 'view' && (
        <>
          <div className="actions">
            <Link className="btn" to={`/letters/${id}/edit`}>✏️ बदला</Link>
            <a className="btn" href={`/api/letters/${id}/pdf?download=1`}>⬇️ PDF</a>
            <button className="btn" onClick={duplicate}>📋 कॉपी करून नवीन</button>
          </div>
          {letter.personalized && <p className="muted small">नमुना: {'{name}'} रिकामे दाखवले आहे. प्रत्येकाला त्याच्या नावासह पत्र जाईल.</p>}
          <PdfView key={pdfVersion} src={`/api/letters/${id}/pdf?v=${encodeURIComponent(letter.updatedAt)}-${pdfVersion}`} />

          <section className="card">
            <div className="card-head">
              <b>📎 जोडपत्रे ({attachments.length})</b>
              <label className="btn small">
                + फाईल जोडा
                <input type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} />
              </label>
            </div>
            <ul className="files">
              {attachments.map((a) => (
                <li key={a.id}>
                  <a href={`/api/letters/${id}/attachments/${a.id}`} target="_blank" rel="noreferrer">{a.filename}</a>{' '}
                  <span className="muted">{fmtSize(a.size)}{a.merged ? ' · PDF मध्ये जोडले' : ' · वेगळी फाईल'}</span>
                  <button className="link danger" onClick={() => removeFile(a)}>काढा</button>
                </li>
              ))}
            </ul>
          </section>

          <div className="actions subtle">
            <button className="link" onClick={rebuild}>🔄 सध्याच्या लेटरहेडने पुन्हा तयार करा</button>
            <button className="link danger" onClick={remove}>🗑 पत्र हटवा</button>
          </div>
          <div className="sticky-actions">
            <button className="btn primary big" onClick={() => setTab('send')}>पाठवा →</button>
          </div>
        </>
      )}

      {tab === 'send' && (
        <>
          {(adding || deliveries.length === 0) ? (
            <AddRecipients
              letterId={id}
              existing={deliveries}
              onDone={(n) => {
                setAdding(false);
                if (n) flash(`${n} जण जोडले`);
                load();
              }}
              onCancel={deliveries.length ? () => setAdding(false) : null}
            />
          ) : (
            <>
              <div className="actions">
                <button className="btn primary" onClick={() => setAdding(true)}>+ व्यक्ती जोडा</button>
                <button className="btn wa" onClick={() => setBulk({ channel: 'whatsapp', index: 0 })}>🟢 सर्वांना WhatsApp</button>
                <button className="btn" onClick={() => setBulk({ channel: 'sms', index: 0 })}>💬 सर्वांना SMS</button>
                {emailEnabled && <BulkEmail deliveries={deliveries} onDone={load} />}
              </div>
              <ul className="deliveries">
                {deliveries.map((d) => (
                  <DeliveryCard key={d.id} d={d} letterId={id} emailEnabled={emailEnabled} onChange={load} flash={flash} />
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {bulk && (
        <BulkSender
          channel={bulk.channel}
          deliveries={deliveries.filter((d) => !d.revoked && (bulk.channel === 'email' ? d.email : d.phone))}
          onClose={() => {
            setBulk(null);
            load();
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function sentSummary(d) {
  const by = {};
  for (const s of d.sends) if (!by[s.channel] && s.status !== 'failed') by[s.channel] = s.at;
  return by;
}

function DeliveryCard({ d, letterId, emailEnabled, onChange, flash }) {
  const [busy, setBusy] = useState('');
  const [shareFile, setShareFile] = useState(null);
  const by = useMemo(() => sentSummary(d), [d]);
  const mark = (channel) => logSend(d.id, channel).then(() => setTimeout(onChange, 400));

  const email = async () => {
    if (!d.email) return alert(`${d.name} यांचा ईमेल नाही. संपर्कात ईमेल जोडा.`);
    if (!emailEnabled) {
      mark('email');
      window.location.href = mailtoUrl(d.email, d.emailSubject, d.message);
      return;
    }
    setBusy('email');
    try {
      await api(`/deliveries/${d.id}/send`, { method: 'POST', body: { channel: 'email' } });
      flash(`${d.name} यांना ईमेल पाठवला`);
      onChange();
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy('');
    }
  };

  const share = async () => {
    try {
      let file = shareFile;
      if (!file) {
        setBusy('share');
        const res = await fetch(`/api/letters/${letterId}/pdf?delivery=${d.id}`, { credentials: 'same-origin' });
        const blob = await res.blob();
        const name = decodeURIComponent((res.headers.get('content-disposition') || '').match(/filename\*=UTF-8''([^;]+)/)?.[1] || 'patra.pdf');
        file = new File([blob], name, { type: 'application/pdf' });
        setShareFile(file);
        setBusy('');
      }
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: d.message });
        mark('share');
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        flash('PDF डाउनलोड झाली. आता WhatsApp मध्ये जोडा.');
      }
    } catch (e) {
      setBusy('');
      if (e.name === 'NotAllowedError') flash('PDF तयार आहे. पुन्हा "PDF शेअर" दाबा.');
    }
  };

  const copy = async () => {
    await navigator.clipboard?.writeText(d.message).catch(() => {});
    mark('copy');
    flash('संदेश आणि लिंक कॉपी केली');
  };

  const removeIt = async () => {
    if (!confirm(`${d.name} यांना या पत्रातून काढायचे?`)) return;
    await api(`/deliveries/${d.id}`, { method: 'DELETE' });
    onChange();
  };
  const toggleLink = async () => {
    await api(`/deliveries/${d.id}/link`, { method: 'POST', body: { enabled: d.revoked } });
    onChange();
  };

  return (
    <li className={`delivery${d.revoked ? ' revoked' : ''}`}>
      <div className="delivery-head">
        <div>
          <b>{d.name}</b>
          <div className="muted small">{[d.phone, d.email].filter(Boolean).join(' · ') || 'मोबाईल/ईमेल नाही'}</div>
        </div>
        <div className="status">
          {d.firstOpenedAt ? (
            <span className="pill ok" title={`पहिल्यांदा ${fmtTime(d.firstOpenedAt)}`}>👁 उघडले {d.openCount > 1 ? `×${d.openCount}` : ''}</span>
          ) : d.sends.length ? (
            <span className="pill">पाठवले</span>
          ) : (
            <span className="pill warn">बाकी</span>
          )}
          {d.revoked && <span className="pill bad">लिंक बंद</span>}
        </div>
      </div>
      <div className="send-row">
        <a className={`btn wa${by.whatsapp ? ' done' : ''}`} href={whatsappUrl(d.phone, d.message)} target="_blank" rel="noreferrer"
          onClick={(e) => { if (!d.phone) { e.preventDefault(); alert('मोबाईल नंबर नाही'); return; } mark('whatsapp'); }}>
          🟢 WhatsApp
        </a>
        <a className={`btn${by.sms ? ' done' : ''}`} href={smsUrl(d.phone, d.message)}
          onClick={(e) => { if (!d.phone) { e.preventDefault(); alert('मोबाईल नंबर नाही'); return; } mark('sms'); }}>
          💬 SMS
        </a>
        <button className={`btn${by.email ? ' done' : ''}`} onClick={email} disabled={busy === 'email'}>
          {busy === 'email' ? '…' : '✉️ ईमेल'}
        </button>
        <button className={`btn${by.share ? ' done' : ''}`} onClick={share} disabled={busy === 'share'}>
          {busy === 'share' ? 'तयार होत आहे…' : '📎 PDF शेअर'}
        </button>
      </div>
      <details className="more">
        <summary>
          {d.sends.length ? `${d.sends.length} वेळा पाठवले · शेवटचे ${fmtTime(d.sends[0].at)}` : 'अजून पाठवले नाही'}
        </summary>
        <ul className="timeline">
          {d.firstOpenedAt && <li>👁 पहिल्यांदा उघडले: {fmtTime(d.firstOpenedAt)} (एकूण {d.openCount} वेळा)</li>}
          {d.sends.map((s, i) => (
            <li key={i}>
              {CHANNEL[s.channel]?.icon} {CHANNEL[s.channel]?.label} · {fmtTime(s.at)}
              {s.status === 'sent' && ' · ✅ गेला'}
              {s.status === 'failed' && <span className="danger"> · ❌ {s.detail}</span>}
            </li>
          ))}
        </ul>
        <div className="actions subtle">
          <button className="link" onClick={copy}>🔗 संदेश कॉपी</button>
          <a className="link" href={d.link} target="_blank" rel="noreferrer">लिंक उघडा</a>
          <button className="link" onClick={toggleLink}>{d.revoked ? 'लिंक चालू करा' : 'लिंक बंद करा'}</button>
          <button className="link danger" onClick={removeIt}>काढा</button>
        </div>
      </details>
    </li>
  );
}

/** Steps through recipients one tap at a time (the phone has to open WhatsApp/SMS for each). */
function BulkSender({ channel, deliveries, onClose }) {
  const [i, setI] = useState(() => {
    const first = deliveries.findIndex((d) => !d.sends.some((s) => s.channel === channel));
    return first < 0 ? 0 : first;
  });
  const d = deliveries[i];
  const url = d && (channel === 'whatsapp' ? whatsappUrl(d.phone, d.message) : smsUrl(d.phone, d.message));
  const already = d && d.sends.some((s) => s.channel === channel);
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        {!deliveries.length ? (
          <p>कोणाचाही मोबाईल नंबर नाही.</p>
        ) : i >= deliveries.length ? (
          <>
            <h2>✅ सर्व झाले</h2>
            <p>{deliveries.length} जणांना {CHANNEL[channel].label} उघडले.</p>
          </>
        ) : (
          <>
            <p className="muted">{i + 1} / {deliveries.length}</p>
            <h2>{d.name}</h2>
            <p className="muted">{d.phone}{already ? ' · आधी पाठवले आहे' : ''}</p>
            <a className={`btn big ${channel === 'whatsapp' ? 'wa' : 'primary'}`} href={url} target="_blank" rel="noreferrer"
              onClick={() => {
                logSend(d.id, channel);
                setTimeout(() => setI(i + 1), 600);
              }}>
              {CHANNEL[channel].icon} {CHANNEL[channel].label} उघडा
            </a>
            <p className="muted small">WhatsApp मध्ये "Send" दाबा, मग इथे परत या. पुढचे नाव आपोआप येईल.</p>
            <button className="link" onClick={() => setI(i + 1)}>वगळा →</button>
          </>
        )}
        <button className="btn" onClick={onClose}>बंद करा</button>
      </div>
    </div>
  );
}

function BulkEmail({ deliveries, onDone }) {
  const [state, setState] = useState('');
  const run = async () => {
    const list = deliveries.filter((d) => d.email && !d.revoked && !d.sends.some((s) => s.channel === 'email' && s.status === 'sent'));
    if (!list.length) return alert('ईमेल पाठवायचा कोणी बाकी नाही.');
    if (!confirm(`${list.length} जणांना ईमेल पाठवायचा?`)) return;
    let ok = 0, fail = 0;
    for (const d of list) {
      setState(`${ok + fail + 1}/${list.length}`);
      try {
        await api(`/deliveries/${d.id}/send`, { method: 'POST', body: { channel: 'email' } });
        ok++;
      } catch {
        fail++;
      }
    }
    setState('');
    alert(`${ok} ईमेल गेले${fail ? `, ${fail} गेले नाहीत` : ''}.`);
    onDone();
  };
  return (
    <button className="btn" onClick={run} disabled={!!state}>
      {state ? `✉️ ${state}` : '✉️ सर्वांना ईमेल'}
    </button>
  );
}
