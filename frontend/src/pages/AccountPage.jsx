import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../api/services';
import { Card, CardHeader, CardBody } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { AlertBanner } from '../components/ui/Feedback';
import { formatApiError } from '../utils/format';

export function AccountPage() {
  const { user, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setStatus(null);
    setLoading(true);
    try {
      const res = await authApi.changePassword(currentPassword, newPassword);
      setStatus({ type: 'success', text: res.message });
      setCurrentPassword('');
      setNewPassword('');
      setTimeout(() => logout(), 1500);
    } catch (err) {
      setStatus({ type: 'error', text: formatApiError(err) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Account</h1>
        <p className="text-sm text-slate-500">Profile details, active permissions, and password management.</p>
      </div>

      <Card>
        <CardHeader title="Profile Details" />
        <CardBody className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Full Name</p>
            <p className="font-medium text-slate-900">{user?.full_name}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Email</p>
            <p className="font-medium text-slate-900">{user?.email}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Role</p>
            <Badge variant="blue">{user?.role_name}</Badge>
          </div>
          <div>
            <p className="text-xs text-slate-500">Account Status</p>
            <Badge>{user?.account_status || 'Active'}</Badge>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Effective Permissions" subtitle="Resolved by the backend from role permissions + user overrides" />
        <CardBody className="flex flex-wrap gap-1.5">
          {(user?.permissions || []).map((p) => (
            <Badge key={p} variant="gray">{p}</Badge>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Change Password" />
        <CardBody>
          {status && <AlertBanner type={status.type} className="mb-4">{status.text}</AlertBanner>}
          <form onSubmit={handleChangePassword} className="space-y-3 max-w-md">
            <div>
              <label className="form-label">Current Password</label>
              <input type="password" required className="form-input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </div>
            <div>
              <label className="form-label">New Password</label>
              <input type="password" minLength={6} required className="form-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <Button type="submit" loading={loading}>Update Password</Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
