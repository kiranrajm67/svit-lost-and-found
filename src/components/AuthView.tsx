import { FormEvent, useState } from 'react';
import { Lock } from 'lucide-react';
import { apiRequest } from '../api';
import { User } from '../types';

interface AuthViewProps {
  onAuthSuccess: (token: string, user: User) => void;
}

export function AuthView({ onAuthSuccess }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [userType, setUserType] = useState<'student' | 'staff' | 'visitor'>(
    'student'
  );
  const [campusId, setCampusId] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: User }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          }
        );
        onAuthSuccess(res.token, res.user);
      } else {
        const res = await apiRequest<{ token: string; user: User }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({
              full_name: fullName,
              user_type: userType,
              campus_id: campusId,
              email,
              phone,
              password,
            }),
          }
        );
        onAuthSuccess(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Create Account
          </button>
        </div>

        <div className="flex items-center gap-3 pt-1">
          {!logoFailed && (
            <img
              src="/assets/aistudio/image_e592c257.png"
              alt="Sai Vidya Institute of Technology logo"
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="w-11 h-11 object-contain shrink-0"
            />
          )}
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {mode === 'login'
                ? 'Sign in to SVIT Lost & Found'
                : 'Create Campus Account'}
            </h1>
            <p className="text-xs text-slate-500">
              {mode === 'login'
                ? 'Access your dashboard, report items, and message securely.'
                : 'For SVIT students, teaching/non-teaching staff, and campus visitors.'}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'register' && (
          <>
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Full Name *
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#0F294A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="auth-type"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Campus Role *
                </label>
                <select
                  id="auth-type"
                  value={userType}
                  onChange={(e) =>
                    setUserType(
                      e.target.value as 'student' | 'staff' | 'visitor'
                    )
                  }
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0F294A]"
                >
                  <option value="student">Student</option>
                  <option value="staff">Staff / Faculty</option>
                  <option value="visitor">Visitor</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="auth-campus-id"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  USN / Staff ID
                </label>
                <input
                  id="auth-campus-id"
                  type="text"
                  value={campusId}
                  onChange={(e) => setCampusId(e.target.value)}
                  placeholder="Optional"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0F294A]"
                />
              </div>
            </div>
          </>
        )}

        <div>
          <label
            htmlFor="auth-email"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Email Address *
          </label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@svit.edu"
            className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#0F294A]"
          />
        </div>

        {mode === 'register' && (
          <div>
            <label
              htmlFor="auth-phone"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Phone Number *
            </label>
            <input
              id="auth-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile number"
              className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#0F294A]"
            />
            <p className="mt-1 text-[11px] text-slate-500 inline-flex items-center gap-1">
              <Lock className="w-3 h-3 text-emerald-700" aria-hidden="true" />
              Protected: Your email &amp; phone are never exposed publicly.
            </p>
          </div>
        )}

        <div>
          <label
            htmlFor="auth-password"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Password *
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#0F294A]"
          />
        </div>

        {mode === 'register' && (
          <div>
            <label
              htmlFor="auth-confirm"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Confirm Password *
            </label>
            <input
              id="auth-confirm"
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#0F294A]"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
        >
          {submitting
            ? 'Please wait...'
            : mode === 'login'
            ? 'Sign In'
            : 'Create Account'}
        </button>
      </form>
    </div>
  );
}
