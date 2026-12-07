import { createContext, useContext, useEffect, useState } from 'react';
import { Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom';
import BirthdaysPage from './pages/BirthdaysPage.jsx';
import { api } from './api.js';
import LoginPage from './pages/LoginPage.jsx';
import LettersPage from './pages/LettersPage.jsx';
import LetterEditPage from './pages/LetterEditPage.jsx';
import LetterPage from './pages/LetterPage.jsx';
import ContactsPage from './pages/ContactsPage.jsx';
import ContactPage from './pages/ContactPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import PublicPage from './pages/PublicPage.jsx';
import ThanksPage from './pages/ThanksPage.jsx';
import ThanksEditPage from './pages/ThanksEditPage.jsx';
import ThanksDetailPage from './pages/ThanksDetailPage.jsx';

const Ctx = createContext(null);
export const useSession = () => useContext(Ctx);

export default function App() {
  const loc = useLocation();
  if (loc.pathname.startsWith('/p/')) {
    return (
      <Routes>
        <Route path="/p/:token" element={<PublicPage />} />
      </Routes>
    );
  }
  return <SignedInApp />;
}

function SignedInApp() {
  const [session, setSession] = useState(undefined);

  const refresh = () =>
    api('/auth/me')
      .then((r) => setSession(r))
      .catch(() => setSession(null));

  useEffect(() => {
    refresh();
    const out = () => setSession(null);
    window.addEventListener('kp:signed-out', out);
    return () => window.removeEventListener('kp:signed-out', out);
  }, []);

  if (session === undefined) return <div className="center muted">लोड होत आहे…</div>;
  if (!session) return <LoginPage onDone={refresh} />;

  return (
    <Ctx.Provider value={{ ...session, refresh, signOut: () => api('/auth/logout', { method: 'POST' }).then(() => setSession(null)) }}>
      <div className="app">
        <main className="main">
          <Routes>
            <Route path="/" element={<LettersPage />} />
            <Route path="/letters/new" element={<LetterEditPage />} />
            <Route path="/letters/:id" element={<LetterPage />} />
            <Route path="/letters/:id/edit" element={<LetterEditPage />} />
            <Route path="/contacts" element={<ContactsPage />} />
            <Route path="/contacts/:id" element={<ContactPage />} />
            <Route path="/thanks" element={<ThanksPage />} />
            <Route path="/thanks/new" element={<ThanksEditPage />} />
            <Route path="/thanks/:id" element={<ThanksDetailPage />} />
            <Route path="/thanks/:id/edit" element={<ThanksEditPage />} />
            <Route path="/birthdays" element={<BirthdaysPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <nav className="tabs">
          <NavLink to="/" end>
            <span>📄</span>पत्रे
          </NavLink>
          <NavLink to="/thanks" className={() => (/^\/(thanks|birthdays)/.test(window.location.pathname) ? 'active' : '')}>
            <span>🎉</span>शुभेच्छा
          </NavLink>
          <NavLink to="/contacts">
            <span>👥</span>संपर्क
          </NavLink>
          <NavLink to="/history">
            <span>🕘</span>इतिहास
          </NavLink>
          <NavLink to="/settings">
            <span>⚙️</span>सेटिंग्ज
          </NavLink>
        </nav>
      </div>
    </Ctx.Provider>
  );
}
