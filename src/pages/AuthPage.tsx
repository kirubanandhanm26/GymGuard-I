import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/api';

type AuthTab = 'setup' | 'login' | 'register';

export const AuthPage: React.FC = () => {
  const { authStatus, statusError, refreshAuthStatus, login, register, setupAdmin, user } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AuthTab>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    if (authStatus?.needsSetup) {
      setTab('setup');
    } else if (tab === 'setup' && authStatus && !authStatus.needsSetup) {
      setTab('login');
    }
  }, [authStatus, tab]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (tab === 'setup') {
        await setupAdmin(name, email, password, passcode || undefined);
      } else if (tab === 'register') {
        await register(name, email, password);
      } else {
        await login(email, password);
      }
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid lg:grid-cols-12 bg-[#f4f6fa]">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-slate-900 p-12 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-blue-600">
            <ShieldCheck className="h-6 w-6 text-white" aria-hidden="true" />
          </div>
          <span className="font-display text-xl font-semibold tracking-tight">GymGuard</span>
        </div>

        <div className="max-w-md space-y-5">
          <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight text-balance">
            Spot declining member engagement before renewal day arrives.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Manage memberships, daily check-ins, freezes, consent-verified outreach, and leak-free churn risk scoring from one calm operational suite.
          </p>
          <div className="grid grid-cols-2 gap-6 pt-6 border-t border-slate-800">
            <div>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">12 mo</p>
              <p className="mt-1 text-xs text-slate-400">Time-separated renewal history</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">RBAC</p>
              <p className="mt-1 text-xs text-slate-400">Admin, Manager & Staff access</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">GymGuard Admin Suite · Member Retention Operations</p>
      </div>

      {/* Right Auth Form Panel */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-6 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-blue-600 text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-semibold text-slate-900">GymGuard</span>
          </div>

          <div className="mb-6">
            <h2 className="font-display text-2xl font-semibold text-slate-900">
              {tab === 'setup'
                ? 'Set up workspace owner'
                : tab === 'register'
                  ? 'Create staff account'
                  : 'Sign in to GymGuard'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {tab === 'setup'
                ? 'First-run setup creates your administrator account and locks public admin creation.'
                : tab === 'register'
                  ? 'New public accounts receive Staff access for attendance and member follow-ups.'
                  : 'Enter your GymGuard credentials to access the admin suite.'}
            </p>
          </div>

          {/* Interactive Tabs */}
          <div className="mb-6 flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="tablist">
            {authStatus?.needsSetup && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'setup'}
                onClick={() => { setTab('setup'); setError(null); }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  tab === 'setup'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Owner Setup
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              onClick={() => { setTab('login'); setError(null); }}
              className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              onClick={() => { setTab('register'); setError(null); }}
              className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register Staff
            </button>
          </div>

          {statusError && !error && (
            <div role="alert" className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 space-y-2">
              <p className="font-semibold">Backend connection issue</p>
              <p>{statusError}</p>
              <button
                type="button"
                onClick={() => void refreshAuthStatus()}
                className="font-semibold text-amber-950 underline cursor-pointer"
              >
                Retry connection
              </button>
            </div>
          )}

          {error && (
            <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(tab === 'setup' || tab === 'register') && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@ironpeakgym.com"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={tab === 'login' ? 1 : 8}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={tab === 'login' ? 'Enter password' : 'Minimum 8 characters'}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            {tab === 'setup' && authStatus?.envPasscodeConfigured && (
              <div>
                <label htmlFor="auth-passcode" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Admin setup passcode
                </label>
                <input
                  id="auth-passcode"
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Configured server passcode"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:from-indigo-700 hover:to-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting
                ? 'Please wait…'
                : tab === 'setup'
                  ? 'Create Owner Account & Enter'
                  : tab === 'register'
                    ? 'Create Staff Account'
                    : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 text-xs text-slate-500 flex items-start gap-2">
            <Lock className="h-4 w-4 shrink-0 text-slate-400 mt-0.5" aria-hidden="true" />
            <p>
              Email and password sign-in uses salted scrypt hashing and in-memory signed JWT sessions.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
