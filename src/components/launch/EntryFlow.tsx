import React, { useEffect, useState } from 'react';
import { useAuth, type AdminKind } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import type { RoleType } from '../../types';
import { LaunchScreen } from './LaunchScreen';
import { AuthScreen, groupOf, type RoleGroup } from '../auth/AuthScreen';

type Step = { screen: 'landing' } | { screen: 'auth'; mode: 'login' | 'register'; group?: RoleGroup; role?: RoleType; adminKind?: AdminKind; setup?: { email: string; code: string } };

/**
 * The way in, the same for the real system and the practice version:
 * welcome page -> the portal you pick -> its sign-in page -> the portal.
 * The browser's Back button steps back through it, and every step opens at the top.
 */
export const EntryFlow: React.FC<{ real: boolean }> = ({ real }) => {
  const { setRole } = useApp();
  const { returnToAdminSignIn } = useAuth();
  const [step, setStep] = useState<Step>(() => {
    if (real) {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const email = params.get('setupEmail');
      const code = params.get('setupCode');
      if (email && code && /^\d{6}$/.test(code)) return { screen: 'auth', mode: 'login', setup: { email, code } };
      if (returnToAdminSignIn) return { screen: 'auth', mode: 'login', group: 'supervisor_admin', role: 'admin', adminKind: returnToAdminSignIn };
    }
    return { screen: 'landing' };
  });

  useEffect(() => {
    if (step.screen === 'auth' && step.setup) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, [step]);

  const go = (next: Step) => {
    if (next.screen === 'auth') window.history.pushState({ entry: 'auth' }, '');
    setStep(next);
  };
  const back = () => {
    if (window.history.state?.entry === 'auth') window.history.back();
    else setStep({ screen: 'landing' });
  };

  useEffect(() => {
    const onPop = () => setStep({ screen: 'landing' });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Each step opens at the top of the page.
  useEffect(() => {
    document.querySelectorAll('.app-scroll').forEach((e) => { e.scrollTop = 0; });
  }, [step.screen]);

  return (
    <div key={step.screen === 'auth' ? `auth-${step.mode}-${step.role ?? ''}-${step.adminKind ?? ''}` : 'landing'} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
      {step.screen === 'landing' ? (
        <LaunchScreen
          demo={!real}
          onChoose={(r, adminKind) => go({ screen: 'auth', mode: 'login', group: groupOf(r), role: r, adminKind })}
          onSignIn={() => go({ screen: 'auth', mode: 'login' })}
          onCreate={real ? () => go({ screen: 'auth', mode: 'register' }) : undefined}
        />
      ) : (
        <AuthScreen
          initialMode={step.mode}
          group={step.group}
          role={step.role}
          adminKind={step.adminKind}
          onBack={back}
          setup={step.setup}
          demo={real ? undefined : { onEnter: (r) => { setStep({ screen: 'landing' }); setRole(r); } }}
        />
      )}
    </div>
  );
};
