import React, { useState } from 'react';
import { NavLink, Link, useNavigate, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Cylinder,
  Scissors,
  Printer,
  Users,
  IndianRupee,
  Cpu,
  UserCog,
  ShieldCheck,
  Layers,
  Tag,
  Truck,
  BarChart3,
  Wallet,
  Settings,
  History,
  PlusCircle,
  Search,
  User,
  Menu,
  X,
  LogOut,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ADMIN_NAV_ITEMS, EMPLOYEE_NAV_ITEMS, PERMISSIONS } from '../../constants/permissions';
import { Badge } from '../ui/Badge';

const ICONS = {
  LayoutDashboard,
  Cylinder,
  Scissors,
  Printer,
  Users,
  IndianRupee,
  Cpu,
  UserCog,
  ShieldCheck,
  Layers,
  Tag,
  Truck,
  BarChart3,
  Wallet,
  Settings,
  History,
  PlusCircle,
  Search,
  User,
  SlidersHorizontal,
};

export function AppShell() {
  const { user, isAdminPortal, hasPermission, isModuleEnabled, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navigate = useNavigate();

  const baseNav = isAdminPortal ? ADMIN_NAV_ITEMS : EMPLOYEE_NAV_ITEMS;
  // Strictly render navigation from BOTH backend effective permissions AND enabled module feature flags
  const visibleNav = baseNav.filter(
    (item) => (!item.permission || hasPermission(item.permission)) && (!item.module || isModuleEnabled(item.module))
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2.5 px-4 h-16 border-b border-slate-200">
        <div className="flex h-9 min-w-[2.5rem] px-2 items-center justify-center rounded-lg bg-blue-600 text-white font-bold text-xs tracking-wide shrink-0">
          FPM
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate">FlexPrint Manager</p>
          <p className="text-[11px] text-slate-500 truncate">
            {isAdminPortal ? 'Admin Portal' : `${user?.role_name || 'Employee'} Portal`}
          </p>
        </div>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {visibleNav.map((item) => {
          const Icon = ICONS[item.icon] || LayoutDashboard;
          return (
            <NavLink
              key={item.key}
              to={item.path}
              end={item.path === '/'}
              onClick={() => setDrawerOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 space-y-2">
        <Link
          to="/account"
          onClick={() => setDrawerOpen(false)}
          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-slate-100 transition-colors"
        >
          <div className="h-8 w-8 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold shrink-0">
            {(user?.full_name || 'U').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">{user?.full_name}</p>
            <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-50 w-72 max-w-[85vw] bg-white shadow-xl flex flex-col">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Badge variant="blue">{user?.role_name || 'User'}</Badge>
          </div>
          <div className="flex items-center gap-2">
            {hasPermission(PERMISSIONS.PRINTING_CREATE) && (
              <Link
                to={isModuleEnabled('v1_simple_billing') ? '/orders/new' : '/printing-jobs/new'}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
              >
                <PlusCircle className="h-4 w-4" />
                <span className="hidden sm:inline">
                  {isModuleEnabled('v1_simple_billing') ? 'New Order / Billing' : 'Add Printing Job'}
                </span>
                <span className="sm:hidden">New Order</span>
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
