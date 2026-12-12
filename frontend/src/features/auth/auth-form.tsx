'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Eye, EyeOff, FileText, LoaderCircle, LockKeyhole, Sparkles } from 'lucide-react';
import { useAuth } from './auth-provider';
import { humanizeApiError } from '@/lib/api';
import { BrandMark, Button } from '@/components/ui';

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const isSignup = mode === 'signup';
  const { login, register, status } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (status === 'authenticated') router.replace('/dashboard'); }, [status, router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (isSignup && new TextEncoder().encode(password).length > 72) {
      setError('Your password must be no more than 72 bytes.');
      return;
    }
    if (isSignup && password.length < 8) {
      setError('Use at least 8 characters for your password.');
      return;
    }
    setLoading(true);
    try {
      if (isSignup) await register({ name: name.trim(), email: email.trim(), password });
      else await login({ email: email.trim(), password });
      const requested = new URLSearchParams(window.location.search).get('next');
      const destination = requested?.startsWith('/') && !requested.startsWith('//') ? requested : '/dashboard';
      router.replace(destination);
    } catch (cause) {
      setError(humanizeApiError(cause));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-story" aria-label="ViralLens product introduction">
        <Link href="/" className="auth-brand"><BrandMark light /></Link>
        <div className="auth-story-content">
          <div className="eyebrow">The document intelligence workspace</div>
          <h1>Your documents<br />have <em>answers.</em></h1>
          <p>Upload your files. Ask better questions. Get answers grounded in your own information.</p>
          <div className="auth-art" aria-hidden="true">
            <div className="auth-art-paper back"><div className="art-label">Operations handbook</div><div className="art-line medium" /><div className="art-line" /><div className="art-line short" /></div>
            <div className="auth-art-paper front"><div className="art-label">People & culture · 2025</div><div className="art-line medium" /><div className="art-highlight">Employees receive 24 days of annual leave.</div><div className="art-line short" /></div>
            <div className="auth-art-cite"><FileText size={13} /> Employee handbook.pdf <span>· p. 04</span></div>
          </div>
        </div>
        <div className="auth-footer"><span>Built for the details that matter.</span><span>Private by design</span></div>
      </section>

      <section className="auth-form-side">
        <div className="auth-form-card">
          <div className="auth-mini-brand"><BrandMark /></div>
          <div className="eyebrow">{isSignup ? 'Create your workspace' : 'Welcome back'}</div>
          <h2>{isSignup ? 'Start with what you know.' : 'Good to have you back.'}</h2>
          <p>{isSignup ? 'Bring your documents together and make their knowledge easier to reach.' : 'Your documents are ready when you are.'}</p>
          <form className="auth-form" onSubmit={(event) => void onSubmit(event)}>
            {isSignup && <div><label className="field-label" htmlFor="name">Your name</label><input className="text-input" id="name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} minLength={1} maxLength={100} placeholder="e.g. Asha Mehta" required /></div>}
            <div><label className="field-label" htmlFor="email">Email address</label><input className="text-input" id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} placeholder="you@company.com" required /></div>
            <div><label className="field-label" htmlFor="password">Password</label><div className="input-wrap"><input className="text-input" id="password" type={showPassword ? 'text' : 'password'} autoComplete={isSignup ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={isSignup ? 8 : 1} maxLength={72} placeholder={isSignup ? 'At least 8 characters' : 'Enter your password'} required /><button className="icon-button input-trailing" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>{isSignup && <div className="password-note"><LockKeyhole size={12} /> 8+ characters · up to 72 bytes</div>}</div>
            {error && <div className="auth-error" role="alert"><span>{error}</span></div>}
            <Button type="submit" disabled={loading} icon={loading ? <LoaderCircle className="spin" size={15} /> : <ArrowRight size={15} />}>{loading ? 'One moment…' : isSignup ? 'Create account' : 'Sign in'}</Button>
          </form>
          <div className="auth-assurance"><span><Check size={13} /> Your files stay in your workspace</span><span><Sparkles size={13} /> Sources with every answer</span></div>
          <div className="auth-switch">{isSignup ? 'Already have a workspace?' : 'New to ViralLens?'} <Link href={isSignup ? '/login' : '/signup'}>{isSignup ? 'Sign in' : 'Create an account'}</Link></div>
          <div className="auth-legal">By continuing, you agree to use ViralLens in line with your organization’s data policies.</div>
        </div>
      </section>
    </main>
  );
}
