'use client';

import {
  BarChart3,
  CheckSquare,
  CreditCard,
  FileText,
  Gamepad2,
  LogOut,
  Menu,
  Package,
  Radio,
  Scale,
  Settings,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useAdminAuth, type AdminRoleCode } from '@/lib/auth-context';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: AdminRoleCode[];
  permission?: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: '/dashboard',
    label: 'Overview',
    icon: BarChart3,
    permission: 'admin:read',
  },
  {
    href: '/dashboard/users',
    label: 'Users',
    icon: Users,
    roles: ['SUPER_ADMIN', 'MODERATOR'],
  },
  {
    href: '/dashboard/questions',
    label: 'Questions',
    icon: FileText,
    permission: 'questions:manage',
  },
  {
    href: '/dashboard/games',
    label: 'Game Content',
    icon: Gamepad2,
    permission: 'questions:manage',
  },
  {
    href: '/dashboard/ai',
    label: 'AI Generation',
    icon: Sparkles,
    permission: 'questions:manage',
  },
  {
    href: '/dashboard/scoring',
    label: 'Scoring',
    icon: Scale,
    permission: 'scoring:manage',
  },
  {
    href: '/dashboard/assessments',
    label: 'Assessments',
    icon: CheckSquare,
    roles: ['SUPER_ADMIN', 'MODERATOR'],
  },
  {
    href: '/dashboard/packages',
    label: 'Packages & Allowances',
    icon: Package,
    permission: 'admin:read',
  },
  {
    href: '/dashboard/payments',
    label: 'Payments',
    icon: CreditCard,
    permission: 'payments:verify',
  },
  {
    href: '/dashboard/moderation',
    label: 'Moderation',
    icon: ShieldAlert,
    permission: 'moderation:manage',
  },
  {
    href: '/dashboard/anonymous-reports',
    label: 'Anonymous Reports',
    icon: Radio,
    permission: 'reports:manage',
  },
  {
    href: '/dashboard/admin',
    label: 'Administration',
    icon: Settings,
    roles: ['SUPER_ADMIN'],
  },
];

export function DashboardShell({
  title,
  subtitle,
  requiredPermission,
  requiredRoles,
  children,
}: {
  title: string;
  subtitle?: string;
  requiredPermission?: string;
  requiredRoles?: AdminRoleCode[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { admin, loading, signOut, hasPermission, hasRole } = useAdminAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !admin) {
      router.replace('/login');
    }
  }, [admin, loading, router]);

  if (loading || !admin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-4 text-sm text-slate-600 shadow-sm">
          Verifying administrator session...
        </div>
      </div>
    );
  }

  const authorized =
    admin.role === 'SUPER_ADMIN' ||
    ((!requiredPermission || hasPermission(requiredPermission)) &&
      (!requiredRoles || hasRole(...requiredRoles)));

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (admin.role === 'SUPER_ADMIN') return true;
    if (item.roles && !hasRole(...item.roles)) return false;
    if (item.permission && !hasPermission(item.permission)) return false;
    return true;
  });

  const handleLogout = async () => {
    await signOut();
    router.replace('/login');
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 flex-col border-r border-slate-200 bg-slate-900 text-slate-100 lg:flex">
        <div className="border-b border-slate-800 px-5 py-5">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-400">
            Pairly Console
          </p>
          <p className="mt-1 truncate text-sm font-semibold text-white">
            {admin.displayName}
          </p>
          <span className="mt-1 inline-block rounded bg-teal-900/80 px-2 py-0.5 text-[11px] font-medium text-teal-200">
            {admin.role}
          </span>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-slate-900 text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
              <div>
                <p className="text-sm font-semibold">{admin.displayName}</p>
                <p className="text-xs text-teal-300">{admin.role}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded p-1 text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-slate-800 p-3">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-slate-500 sm:text-sm">{subtitle}</p>
              )}
            </div>
          </div>
          <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 sm:inline-block">
            {admin.email ?? admin.id}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {!authorized ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
              Your role ({admin.role}) does not have permission to view this
              section.
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
