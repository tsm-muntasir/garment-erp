'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

export default function LoginPage() {
  const router = useRouter();

  const [subdomain, setSubdomain] = useState('');
  const [email,     setEmail]     = useState('');
  const [password,  setPassword]  = useState('');
  const [loading,   setLoading]   = useState(false);
  const [errors,    setErrors]    = useState<Record<string, string>>({});
  const [showPass,  setShowPass]  = useState(false);

  // ── Validate ───────────────────────────────────────────────────────────────
  function validate() {
    const errs: Record<string, string> = {};
    if (!subdomain.trim()) errs.subdomain = 'Company subdomain is required.';
    if (!email.trim())     errs.email     = 'Email is required.';
    if (!password)         errs.password  = 'Password is required.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  // ── Submit ─────────────────────────────────────────────────────────────────
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      const res  = await fetch('/api/auth/login', {
        method:      'POST',
        credentials: 'include',       // sends/receives cookies
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({
          subdomain: subdomain.trim().toLowerCase(),
          email:     email.trim().toLowerCase(),
          password,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        // Show field-level errors if backend returns them
        if (data.errors) {
          const errs: Record<string, string> = {};
          data.errors.forEach((e: { field: string; message: string }) => {
            errs[e.field] = e.message;
          });
          setErrors(errs);
        }
        toast.error(data.message || 'Login failed. Check your credentials.');
        return;
      }

      // Store access token in localStorage for API calls
      if (data.accessToken) {
        localStorage.setItem('accessToken', data.accessToken);
      }

      // Store user info for display in sidebar/header
      if (data.user) {
        localStorage.setItem('user', JSON.stringify(data.user));
      }

      toast.success(`Welcome back, ${data.user?.full_name || 'User'}!`);

      // Redirect to dashboard
      router.push('/');
      router.refresh();

    } catch (err) {
      toast.error('Network error. Make sure the backend is running.');
    } finally {
      setLoading(false);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">

        {/* Logo / Brand */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-slate-900 mb-4">
            <span className="text-white font-bold text-xl">G</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Garment ERP
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Sign in to your account
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
          <form onSubmit={handleLogin} className="space-y-5" noValidate>

            {/* Subdomain */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Company Subdomain
              </label>
              <input
                type="text"
                value={subdomain}
                onChange={(e) => {
                  setSubdomain(e.target.value);
                  setErrors((p) => ({ ...p, subdomain: '' }));
                }}
                placeholder="e.g. myfactory"
                autoComplete="organization"
                autoFocus
                className={`
                  w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none
                  transition-all duration-150
                  ${errors.subdomain
                    ? 'border-red-400 focus:ring-2 focus:ring-red-400/20'
                    : 'border-slate-200 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/10'
                  }
                `}
              />
              {errors.subdomain && (
                <p className="text-xs text-red-500">{errors.subdomain}</p>
              )}
            </div>

            {/* Email */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setErrors((p) => ({ ...p, email: '' }));
                }}
                placeholder="you@company.com"
                autoComplete="email"
                className={`
                  w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none
                  transition-all duration-150
                  ${errors.email
                    ? 'border-red-400 focus:ring-2 focus:ring-red-400/20'
                    : 'border-slate-200 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/10'
                  }
                `}
              />
              {errors.email && (
                <p className="text-xs text-red-500">{errors.email}</p>
              )}
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrors((p) => ({ ...p, password: '' }));
                  }}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className={`
                    w-full px-3.5 py-2.5 pr-11 rounded-xl border text-sm outline-none
                    transition-all duration-150
                    ${errors.password
                      ? 'border-red-400 focus:ring-2 focus:ring-red-400/20'
                      : 'border-slate-200 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/10'
                    }
                  `}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors text-xs font-medium"
                >
                  {showPass ? 'Hide' : 'Show'}
                </button>
              </div>
              {errors.password && (
                <p className="text-xs text-red-500">{errors.password}</p>
              )}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className="
                w-full py-2.5 rounded-xl text-sm font-semibold
                bg-slate-900 text-white
                hover:bg-slate-700 active:scale-[0.99]
                transition-all duration-150
                disabled:opacity-60 disabled:cursor-not-allowed
                flex items-center justify-center gap-2
                mt-2
              "
            >
              {loading ? (
                <>
                  <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10"
                      stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Signing in…
                </>
              ) : (
                'Sign In'
              )}
            </button>

          </form>
        </div>

        {/* Footer hint */}
        <p className="text-center text-xs text-slate-400 mt-6">
          Don&apos;t have an account?{' '}
          <button
            onClick={() => router.push('/register')}
            className="text-slate-600 font-medium hover:underline"
          >
            Register your company
          </button>
        </p>

      </div>
    </div>
  );
}