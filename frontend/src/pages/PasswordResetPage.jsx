import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../api/services';
import { Button } from '../components/ui/Button';
import { AlertBanner } from '../components/ui/Feedback';
import { formatApiError } from '../utils/format';

export function PasswordResetPage() {
  const [step, setStep] = useState('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    setLoading(true);
    try {
      const res = await authApi.requestReset(email);
      setMsg(res.message || 'Reset token generated.');
      if (res.reset_token) {
        setToken(res.reset_token);
      }
      setStep('confirm');
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    setLoading(true);
    try {
      const res = await authApi.confirmReset(token, newPassword);
      setMsg(res.message || 'Password reset successfully.');
      setStep('done');
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900 mb-1">Reset Password</h1>
        <p className="text-sm text-slate-500 mb-5">Request a secure reset token to set a new password.</p>

        {error && <AlertBanner type="error" className="mb-4">{error}</AlertBanner>}
        {msg && <AlertBanner type="success" className="mb-4">{msg}</AlertBanner>}

        {step === 'request' && (
          <form onSubmit={handleRequest} className="space-y-4">
            <div>
              <label className="form-label">Registered Email</label>
              <input
                type="email"
                required
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@flexprint.local"
              />
            </div>
            <Button type="submit" className="w-full" loading={loading}>
              Request Reset Token
            </Button>
          </form>
        )}

        {step === 'confirm' && (
          <form onSubmit={handleConfirm} className="space-y-4">
            <div>
              <label className="form-label">Reset Token</label>
              <input
                type="text"
                required
                className="form-input font-mono text-xs"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">New Password</label>
              <input
                type="password"
                minLength={6}
                required
                className="form-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" loading={loading}>
              Set New Password
            </Button>
          </form>
        )}

        <div className="mt-5 text-center">
          <Link to="/login" className="text-xs font-medium text-blue-600 hover:underline">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
