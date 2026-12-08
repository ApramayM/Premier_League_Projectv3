'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '../types';
import Brand from '../brand';

type GoogleIdentity = {
  initialize: (o: { client_id: string; nonce: string; callback: (r: { credential: string }) => void }) => void;
  renderButton: (el: HTMLElement, o: Record<string, string | number>) => void;
};

export default function Login() {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const google = useRef<HTMLDivElement>(null);
  const [googleReady, setGoogleReady] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('mode') === 'login') setMode('login');
    let alive = true;
    (async () => {
      const config = await api<{ configured: boolean; clientId?: string; nonce?: string }>('/api/auth/config').catch(() => ({ configured: false }) as { configured: false });
      if (!config.configured || !alive) return;
      const id = () => (window as Window & { google?: { accounts: { id: GoogleIdentity } } }).google?.accounts.id;
      if (!id()) await new Promise<void>((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => resolve(); s.onerror = () => reject();
        document.head.appendChild(s);
      }).catch(() => undefined);
      const g = id();
      if (!g || !google.current || !alive) return;
      g.initialize({
        client_id: config.clientId!, nonce: config.nonce!,
        callback: async ({ credential }) => {
          try { await api('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential }) }); window.location.assign('/'); }
          catch (e) { setError((e as Error).message); }
        },
      });
      g.renderButton(google.current, { theme: 'outline', size: 'large', type: 'standard', text: 'continue_with', width: 320 });
      setGoogleReady(true);
    })();
    return () => { alive = false; };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify({ username, password }) });
      window.location.assign('/');
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <Brand />
      <div className="auth-card">
        <h1>{mode === 'register' ? 'Start with $1,000' : 'Welcome back'}</h1>
        <p className="muted">{mode === 'register' ? 'Pick a name for the table and a password. That’s it — no email needed.' : 'Log in with the name you play under.'}</p>

        <form onSubmit={submit} className="auth-form">
          <label>
            <span>Player name</span>
            <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. Gaffer99" maxLength={20} required />
            {mode === 'register' && <small>Shown on the public table.</small>}
          </label>
          <label>
            <span>Password</span>
            <input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} minLength={mode === 'register' ? 8 : 1} required />
            {mode === 'register' && <small>At least 8 characters. There’s no reset by email, so save it in your password manager.</small>}
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button wide" disabled={busy}>{busy ? 'One moment…' : mode === 'register' ? 'Create account & play' : 'Log in'}</button>
        </form>

        <div className={googleReady ? 'divider' : 'hidden'}><span>or</span></div>
        <div ref={google} className="google" />

        <p className="switch">
          {mode === 'register' ? <>Already playing? <button className="link" onClick={() => { setMode('login'); setError(''); }}>Log in</button></>
            : <>New here? <button className="link" onClick={() => { setMode('register'); setError(''); }}>Create an account</button></>}
        </p>
      </div>
      <a className="link back" href="/">← Back to matches</a>
      <p className="muted small fine">Virtual money only. No deposits, withdrawals, prizes or real-money betting.</p>
    </main>
  );
}
