import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/Button';
import { AlertBanner } from '../components/ui/Feedback';
import { formatApiError } from '../utils/format';

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or username is required.'),
  password: z.string().min(1, 'Password is required.'),
});

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '' },
  });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      await login(values.identifier, values.password);
      const dest = location.state?.from?.pathname || '/';
      navigate(dest, { replace: true });
    } catch (err) {
      setServerError(formatApiError(err));
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-slate-50 to-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="flex h-12 min-w-[3.5rem] px-3 items-center justify-center rounded-xl bg-blue-600 text-white font-bold text-base tracking-wide shadow-sm mb-3">
            FPM
          </div>
          <h1 className="text-xl font-bold text-slate-900">FlexPrint Manager</h1>
          <p className="text-sm text-slate-500 mt-1">Sign in to manage flex rolls, leftovers &amp; printing jobs</p>
        </div>

        {serverError && (
          <AlertBanner type="error" className="mb-4">
            {serverError}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label htmlFor="identifier" className="form-label">Email or Username</label>
            <input
              id="identifier"
              type="text"
              autoComplete="username"
              className="form-input"
              placeholder="admin@flexprint.local"
              {...register('identifier')}
            />
            {errors.identifier && <p className="form-error">{errors.identifier.message}</p>}
          </div>

          <div>
            <label htmlFor="password" className="form-label">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              className="form-input"
              placeholder="Enter password"
              {...register('password')}
            />
            {errors.password && <p className="form-error">{errors.password.message}</p>}
          </div>

          <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
            Sign In
          </Button>
        </form>

        <div className="mt-5 text-center">
          <Link to="/reset-password" className="text-xs font-medium text-blue-600 hover:underline">
            Forgot password? Reset here
          </Link>
        </div>
      </div>
    </div>
  );
}
