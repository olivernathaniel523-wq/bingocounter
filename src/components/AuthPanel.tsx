import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Eye, EyeOff, LogIn, RefreshCw, UserPlus, X } from 'lucide-react';
import { FIREBASE_PROJECT_ID } from '../lib/firebase.ts';

interface AuthPanelProps {
  initialMode?: 'login' | 'signup';
  contextHint?: string;
  onGoogleLogin: () => Promise<unknown>;
  onLogin: (email: string, password: string) => Promise<unknown>;
  onSignup: (payload: {
    username: string;
    email: string;
    password: string;
  }) => Promise<unknown>;
  onSuccess?: () => void;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  initialMode,
  contextHint,
  onGoogleLogin,
  onLogin,
  onSignup,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode ?? 'login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const unauthorizedDomainMatch = error?.startsWith('unauthorized-domain:')
    ? error.split(':')[1]
    : error?.includes('unauthorized-domain')
      ? typeof window !== 'undefined'
        ? window.location.hostname
        : ''
      : null;

  const displayError = error?.startsWith('unauthorized-domain:')
    ? error.split(':').slice(2).join(':')
    : error;

  const handleCopyDomain = async () => {
    if (!unauthorizedDomainMatch) return;
    try {
      await navigator.clipboard.writeText(unauthorizedDomainMatch);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setGoogleSubmitting(true);
    try {
      await onGoogleLogin();
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'login') {
      if (!password) {
        setError('Please enter your password.');
        return;
      }
      setSubmitting(true);
      try {
        await onLogin(email.trim(), password);
        onSuccess?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Sign in failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const resolvedUsername = username.trim() || email.trim().split('@')[0];
    if (!/^[a-zA-Z0-9._@+\-\s]{2,64}$/.test(resolvedUsername)) {
      setError('Display name must be 2–64 characters.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await onSignup({
        username: resolvedUsername,
        email: email.trim(),
        password,
      });
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign up failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6">
      <div className="mb-5">
        <h2 className="font-display text-lg font-bold text-neutral-900">
          {mode === 'login' ? 'Sign In to Grand Hall Bingo' : 'Create Your Account'}
        </h2>
        <p className="mt-1 text-xs text-neutral-500">
          {contextHint ||
            'Access your caller dashboard, claim verification queue, and pinned cards.'}
        </p>
      </div>

      {/* Primary Google Sign-In */}
      <button
        type="button"
        disabled={googleSubmitting || submitting}
        onClick={handleGoogle}
        className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 disabled:opacity-50 cursor-pointer"
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        {googleSubmitting ? 'Connecting with Google...' : 'Continue with Google'}
      </button>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-neutral-200" />
        <span className="text-[11px] font-medium text-neutral-400">
          Or use Email & Password
        </span>
        <div className="h-px flex-1 bg-neutral-200" />
      </div>

      {/* Mode Tabs */}
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-neutral-200 bg-neutral-50 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
            mode === 'login'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-500 hover:text-neutral-900'
          }`}
        >
          <LogIn className="h-3.5 w-3.5" />
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
            mode === 'signup'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-500 hover:text-neutral-900'
          }`}
        >
          <UserPlus className="h-3.5 w-3.5" />
          Sign Up
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">
            Email Address
          </label>
          <input
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
          />
        </div>

        {mode === 'signup' && (
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Display Name
            </label>
            <input
              type="text"
              name="displayName"
              autoComplete="name"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. Olivia Garcia (optional)"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">
            Password
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'login' ? 'Enter your password' : 'Minimum 8 characters'}
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 pr-9 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mode === 'signup' && (
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Confirm Password
            </label>
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
            />
          </div>
        )}

        {displayError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-[#B91C1C]">
            <div>{displayError}</div>

            {unauthorizedDomainMatch && (
              <div className="mt-2 space-y-2 border-t border-red-200/80 pt-2 text-[11px] text-red-950">
                <div className="flex items-center justify-between gap-2 rounded border border-red-200 bg-white px-2.5 py-1.5">
                  <span className="truncate font-mono font-semibold text-neutral-900">
                    {unauthorizedDomainMatch}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyDomain}
                    className="inline-flex items-center gap-1 rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 font-semibold text-neutral-700 hover:bg-neutral-100 shrink-0 cursor-pointer"
                  >
                    {copiedDomain ? (
                      <>
                        <Check className="h-3 w-3 text-[#065F46]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#065F46] underline hover:text-emerald-900"
                  >
                    Open Firebase Authorized Domains
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex items-center gap-1 font-semibold text-neutral-700 underline hover:text-neutral-900 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh Page
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && displayError.toLowerCase().includes('already exists') && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className="mt-1.5 font-semibold underline hover:text-red-900 cursor-pointer"
              >
                Switch to Sign In with {email.trim()}
              </button>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || googleSubmitting}
          className="mt-1 flex w-full items-center justify-center gap-2 rounded-lg bg-[#065F46] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-50 cursor-pointer"
        >
          {submitting
            ? mode === 'login'
              ? 'Signing In...'
              : 'Creating Account...'
            : mode === 'login'
              ? 'Sign In'
              : 'Create Account'}
        </button>
      </form>
    </div>
  );
};

export const AuthModal: React.FC<
  AuthPanelProps & {
    onClose: () => void;
  }
> = ({ onClose, ...props }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-md">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in modal"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
        <AuthPanel
          {...props}
          onSuccess={() => {
            props.onSuccess?.();
            onClose();
          }}
        />
      </div>
    </div>
  );
};
