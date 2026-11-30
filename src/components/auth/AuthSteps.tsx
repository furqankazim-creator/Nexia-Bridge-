import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../../api/client';

export type Step =
  | { kind: 'verify' | 'signin'; challenge: string }
  | { kind: 'pending' }
  | { kind: 'forgot' }
  | { kind: 'reset'; setupCode?: string }
  | { kind: 'password'; challenge: string };

const INPUT = 'w-full text-base px-4 py-3.5 rounded-2xl border border-[#E8E2D9] dark:border-[#38325E] bg-white dark:bg-[#1F1B3A] text-[#1F1B3A] dark:text-white placeholder:text-[#9A97B0] outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900/40';
const MAIN = 'w-full py-3.5 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-60 text-white font-heading font-semibold text-base flex items-center justify-center gap-2';

const TITLE = {
  verify: 'Check your email',
  signin: 'Enter your sign-in code',
  pending: 'Waiting for approval',
  forgot: 'Reset your password',
  reset: 'Choose a new password',
  password: 'Choose your own password',
};
const LEAD = {
  verify: 'We sent a 6-digit code to confirm your email address.',
  signin: 'We sent a 6-digit code to your email.',
  pending: 'Your account was created. Your clinic administrator has to approve it before you can sign in.',
  forgot: 'Enter your email and we will send you a code.',
  reset: 'If that email has an account, a code is on its way. Enter it with your new password.',
  password: 'Replace the temporary password before opening your portal.',
};

interface Props {
  step: Step;
  setStep: (s: Step) => void;
  email: string;
  setEmail: (v: string) => void;
  enterCode: (challenge: string, code: string) => Promise<void>;
  changeTemporaryPassword: (challenge: string, password: string) => Promise<void>;
  /** Back to the sign-in form, optionally with a message to show there. */
  onDone: (message?: string) => void;
}

/** The screens that follow the sign-in form: emailed code, waiting for approval, forgotten password. */
export const AuthSteps: React.FC<Props> = ({ step, setStep, email, setEmail, enterCode, changeTemporaryPassword, onDone }) => {
  const [code, setCode] = useState(step.kind === 'reset' ? step.setupCode ?? '' : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const choosingPassword = step.kind === 'reset' || step.kind === 'password';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (choosingPassword && password !== confirm) { setError('The passwords do not match.'); return; }
    setBusy(true);
    try {
      if (step.kind === 'verify' || step.kind === 'signin') {
        await enterCode(step.challenge, code.trim());
        setCode('');
      } else if (step.kind === 'forgot') {
        await api('/api/auth/forgot', { method: 'POST', body: { email } });
        setStep({ kind: 'reset' });
      } else if (step.kind === 'password') {
        await changeTemporaryPassword(step.challenge, password);
      } else if (step.kind === 'reset') {
        await api('/api/auth/reset', { method: 'POST', body: { email, code: code.trim(), password } });
        onDone(step.setupCode ? 'Password set. Sign in to open your portal.' : 'Password changed. Sign in with the new one.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const codeInput = <input aria-label="Code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="6-digit code" className={`${INPUT} tracking-[0.3em] text-center`} />;

  return (
    <form onSubmit={submit} className="space-y-3" noValidate data-testid={`auth-step-${step.kind}`}>
      <h2 className="font-heading text-lg font-bold">{TITLE[step.kind]}</h2>
      <p className="text-sm text-[#6B6785] dark:text-[#A5A0C2]">{step.kind === 'reset' && step.setupCode ? 'Set a password for your new Nexia Bridge login.' : LEAD[step.kind]}</p>
      {(step.kind === 'verify' || step.kind === 'signin') && codeInput}
      {step.kind === 'forgot' && <input aria-label="Email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className={INPUT} />}
      {choosingPassword && (
        <>
          {step.kind === 'reset' && !step.setupCode && codeInput}
          {step.kind === 'reset' && step.setupCode && <p className="break-all text-sm font-semibold">{email}</p>}
          <input aria-label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password (8+ characters)" className={INPUT} />
          <input aria-label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm new password" className={INPUT} />
        </>
      )}
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl px-3 py-2.5">{error}</p>}
      {step.kind !== 'pending' && (
        <button type="submit" disabled={busy} className={MAIN}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          {step.kind === 'forgot' ? 'Send code' : choosingPassword ? 'Save password' : 'Continue'}
        </button>
      )}
      <button type="button" onClick={() => onDone()} className="w-full text-sm font-semibold text-[#4F46E5] dark:text-indigo-300 underline">Back to sign in</button>
    </form>
  );
};
