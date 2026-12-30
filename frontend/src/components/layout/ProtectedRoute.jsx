import React from 'react';
import { Navigate, useLocation, Link } from 'react-router-dom';
import { ShieldAlert, ToggleLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from '../ui/Feedback';
import { Card } from '../ui/Card';

export function ProtectedRoute({ children, permission = null, module: moduleFlag = null }) {
  const { isAuthenticated, loading, hasPermission, isModuleEnabled, isAdminPortal, moduleLabels } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageLoader label="Verifying session..." />;
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (moduleFlag && !isModuleEnabled(moduleFlag)) {
    const label = moduleLabels[moduleFlag] || moduleFlag;
    return (
      <div className="p-6 max-w-xl mx-auto">
        <Card className="p-8 text-center">
          <ToggleLeft className="h-10 w-10 text-slate-400 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900">Module Turned Off</h2>
          <p className="text-sm text-slate-600 mt-1">
            <strong>{label}</strong> is currently hidden/off for this workspace. Historical data is kept safe.
          </p>
          {isAdminPortal && (
            <Link
              to="/admin/modules"
              className="mt-4 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Open Modules &amp; Features
            </Link>
          )}
        </Card>
      </div>
    );
  }
  if (permission && !hasPermission(permission)) {
    return (
      <div className="p-6 max-w-xl mx-auto">
        <Card className="p-8 text-center">
          <ShieldAlert className="h-10 w-10 text-red-600 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900">Access Restricted</h2>
          <p className="text-sm text-slate-600 mt-1">
            You do not have permission to perform this action.
          </p>
        </Card>
      </div>
    );
  }
  return children;
}
