import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';

interface AuthPanelProps {
  initialMode?: 'login' | 'signup';
  hasAdmin: boolean;
  passcodeEnabled: boolean;
  contextHint?: string;
  onLogin: (identifier: string, password: string) => Promise<unknown>;
  onSignup: (payload: {
    username: string;
    email: string;
    password: string;
    adminPasscode?: string;
  }) => Promise<unknown>;
  onSuccess?: () => void;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  initialMode,
  hasAdmin,
  passcodeEnabled,
  contextHint,
  onLogin,
  onSignup,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>(
    initialMode ?? (hasAdmin ? 'login' : 'signup'),
  );
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'login') {
      if (!identifier.trim() || !password) {
        setError('Please enter your email or username and password.');
        return;
      }
      setSubmitting(true);
      try {
        await onLogin(identifier.trim(), password);
        onSuccess?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Sign in failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Sign Up validation
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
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
        ...(adminPasscode.trim() ? { adminPasscode: adminPasscode.trim() } : {}),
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
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-neutral-900">
            {mode === 'login' ? 'Sign In to Grand Hall Bingo' : 'Create Your Account'}
          </h2>
        </div>
        <p className="mt-1 text-xs text-neutral-500">
          {contextHint ||
            (mode === 'login'
              ? 'Access your caller dashboard, verification queue, and saved cards.'
              : !hasAdmin
                ? 'First account registered claims the Hall Admin role automatically.'
                : 'Register a player or caller account for this session.')}
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-neutral-200 bg-neutral-50 p-1">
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

      {!hasAdmin && mode === 'signup' && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-[#065F46]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            No Hall Admin is registered yet. Creating this account will grant you{' '}
            <strong>Hall Admin</strong> control.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === 'login' ? (
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Email or Username
            </label>
            <input
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com or username"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
            />
          </div>
        ) : (
          <>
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

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Display Name / Username
              </label>
              <input
                type="text"
                name="displayName"
                autoComplete="name"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. Oliver (optional — defaults to email prefix)"
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
              />
            </div>
          </>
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

        {mode === 'signup' && hasAdmin && passcodeEnabled && (
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-neutral-700 mb-1">
              <KeyRound className="h-3.5 w-3.5 text-neutral-400" />
              Hall Admin Passcode (Optional)
            </label>
            <input
              type="password"
              value={adminPasscode}
              onChange={(e) => setAdminPasscode(e.target.value)}
              placeholder="Leave blank for Player account"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 font-mono text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
            />
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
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
