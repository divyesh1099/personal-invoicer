import { useState } from 'react';
import { api } from '../api.js';

export default function LoginPage({ onDone }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/auth/login', { method: 'POST', body: { username, password } });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit}>
        <img src="/icon-192.png" alt="" width="72" height="72" />
        <h1>पत्र व्यवस्थापन</h1>
        <p className="muted">लेटरहेडवर पत्र तयार करा आणि WhatsApp, SMS, ईमेलने पाठवा</p>
        <label>
          वापरकर्ता नाव (Username)
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" required />
        </label>
        <label>
          पासवर्ड (Password)
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn primary big" disabled={busy}>
          {busy ? 'थांबा…' : 'लॉग इन'}
        </button>
      </form>
    </div>
  );
}
