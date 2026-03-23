'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

export default function RegisterPage() {
  const router = useRouter();

  const [form, setForm] = useState({
    tenantName:   '',
    subdomain:    '',
    fullName:     '',
    email:        '',
    password:     '',
    confirmPass:  '',
  });
  const [loading,  setLoading]  = useState(false);
  const [errors,   setErrors]   = useState<Record<string, string>>({});
  const [showPass, setShowPass] = useState(false);

  const set = (key: string) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setForm((p) => ({ ...p, [key]: e.target.value }));
    setErrors((p) => ({ ...p, [key]: '' }));
    // Auto-generate subdomain from company name
    if (key === 'tenantName') {
      const slug = e.target.value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      setForm((p) => ({ ...p, tenantName: e.target.value, subdomain: slug }));
    }
  };

  function validate() {
    const errs: Record<string, string> = {};
    if (!form.tenantName.trim())  errs.tenantName  = 'Company name is required.';
    if (!form.subdomain.trim())   errs.subdomain   = 'Subdomain is required.';
    if (!/^[a-z0-9-]{3,63}$/.test(form.subdomain))
      errs.subdomain = 'Subdomain: 3-63 chars, lowercase letters, numbers, hyphens only.';
    if (!form.fullName.trim())    errs.fullName    = 'Your name is required.';
    if (!form.email.trim())       errs.email       = 'Email is required.';
    if (form.password.length < 8) errs.password    = 'Password must be at least 8 characters.';
    if (!/[A-Z]/.test(form.password)) errs.password = 'Password must contain an uppercase letter.';
    if (!/[0-9]/.test(form.password)) errs.password = 'Password must contain a number.';
    if (!/[^A-Za-z0-9]/.test(form.password)) errs.password = 'Password must contain a special character.';
    if (form.password !== form.confirmPass)
      errs.confirmPass = 'Passwords do not match.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      const res  = await fetch('/api/auth/register-tenant', {
        method:      'POST',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({
          tenantName: form.tenantName.trim(),
          subdomain:  form.subdomain.trim().toLowerCase(),
          admin: {
            fullName: form.fullName.trim(),
            email:    form.email.trim().toLowerCase(),
            password: form.password,
          },
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.errors) {
          const errs: Record<string, string> = {};
          data.errors.forEach((e: { field: string; message: string }) => {
            errs[e.field] = e.message;
          });
          setErrors(errs);
        }
        toast.error(data.message || 'Registration failed.');
        return;
      }

      if (data.accessToken) {
        localStorage.setItem('accessToken', data.accessToken);
      }
      if (data.user) {
        localStorage.setItem('user', JSON.stringify(data.user));
      }

      toast.success('Account created! Welcome to Garment ERP.');
      router.push('/');
      router.refresh();

    } catch {
      toast.error('Network error. Make sure the backend is running.');
    } finally {
      setLoading(false);
    }
  }

  const inputCls = (field: string) => `
    w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none
    transition-all duration-150
    ${errors[field]
      ? 'border-red-400 focus:ring-2 focus:ring-red-400/20'
      : 'border-slate-200 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/10'
    }
  `;

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-slate-900 mb-4">
            <span className="text-white font-bold text-xl">G</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Create your ERP account
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Set up your factory workspace in minutes
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
          <form onSubmit={handleRegister} className="space-y-4" noValidate>

            {/* Company Name */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Company Name
              </label>
              <input
                type="text"
                value={form.tenantName}
                onChange={set('tenantName')}
                placeholder="My Garment Factory"
                autoFocus
                className={inputCls('tenantName')}
              />
              {errors.tenantName && (
                <p className="text-xs text-red-500">{errors.tenantName}</p>
              )}
            </div>

            {/* Subdomain */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Subdomain
              </label>
              <div className="flex items-center gap-0 rounded-xl border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-slate-500/10 focus-within:border-slate-500">
                <input
                  type="text"
                  value={form.subdomain}
                  onChange={set('subdomain')}
                  placeholder="myfactory"
                  className="flex-1 px-3.5 py-2.5 text-sm outline-none border-0 bg-transparent"
                />
                <span className="px-3 py-2.5 text-xs text-slate-400 bg-slate-50 border-l border-slate-200 whitespace-nowrap">
                  .garment-erp.com
                </span>
              </div>
              {errors.subdomain && (
                <p className="text-xs text-red-500">{errors.subdomain}</p>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-400 tracking-widest uppercase mb-3">
                Admin Account
              </p>
            </div>

            {/* Full Name */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Your Full Name
              </label>
              <input
                type="text"
                value={form.fullName}
                onChange={set('fullName')}
                placeholder="John Smith"
                autoComplete="name"
                className={inputCls('fullName')}
              />
              {errors.fullName && (
                <p className="text-xs text-red-500">{errors.fullName}</p>
              )}
            </div>

            {/* Email */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Email Address
              </label>
              <input
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder="you@company.com"
                autoComplete="email"
                className={inputCls('email')}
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
                  value={form.password}
                  onChange={set('password')}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  className={`${inputCls('password')} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-medium"
                >
                  {showPass ? 'Hide' : 'Show'}
                </button>
              </div>
              <p className="text-xs text-slate-400">
                Min 8 chars, uppercase, number, special character
              </p>
              {errors.password && (
                <p className="text-xs text-red-500">{errors.password}</p>
              )}
            </div>

            {/* Confirm Password */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Confirm Password
              </label>
              <input
                type="password"
                value={form.confirmPass}
                onChange={set('confirmPass')}
                placeholder="••••••••"
                autoComplete="new-password"
                className={inputCls('confirmPass')}
              />
              {errors.confirmPass && (
                <p className="text-xs text-red-500">{errors.confirmPass}</p>
              )}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className="
                w-full py-2.5 rounded-xl text-sm font-semibold mt-2
                bg-slate-900 text-white
                hover:bg-slate-700 active:scale-[0.99]
                transition-all duration-150
                disabled:opacity-60 disabled:cursor-not-allowed
                flex items-center justify-center gap-2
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
                  Creating account…
                </>
              ) : (
                'Create Account'
              )}
            </button>

          </form>
        </div>

        <p className="text-center text-xs text-slate-400 mt-6">
          Already have an account?{' '}
          <button
            onClick={() => router.push('/login')}
            className="text-slate-600 font-medium hover:underline"
          >
            Sign in
          </button>
        </p>

      </div>
    </div>
  );
}