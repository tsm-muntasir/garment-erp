'use client';

// app/(dashboard)/layout.tsx
// Applies to all dashboard pages — checks auth, shows sidebar

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  Scissors,
  ShoppingBag,
  Factory,
  Package,
  CheckSquare,
  Ship,
  DollarSign,
  Users,
  LogOut,
} from 'lucide-react';

const navLinks = [
  { href: '/',           label: 'Dashboard',  icon: LayoutDashboard },
  { href: '/styles',     label: 'Styles',     icon: Scissors        },
  { href: '/orders',     label: 'Orders',     icon: ShoppingBag     },
  { href: '/production', label: 'Production', icon: Factory         },
  { href: '/inventory',  label: 'Inventory',  icon: Package         },
  { href: '/qc',         label: 'QC',         icon: CheckSquare     },
  { href: '/shipments',  label: 'Shipments',  icon: Ship            },
  { href: '/finance',    label: 'Finance',    icon: DollarSign      },
  { href: '/hr',         label: 'HR',         icon: Users           },
];

// Auth pages that must NEVER be redirected
const AUTH_PAGES = ['/login', '/register'];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router   = useRouter();
  const pathname = usePathname();
  const [user,    setUser]    = useState<{
    full_name?: string;
    email?: string;
    role?: string;
  } | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    // If this is an auth page — skip the auth check entirely
    // This handles the case where (auth) and (dashboard) layouts
    // are both being applied
    if (AUTH_PAGES.some((p) => pathname.startsWith(p))) {
      setChecked(true);
      return;
    }

    const token   = localStorage.getItem('accessToken');
    const userStr = localStorage.getItem('user');

    if (!token) {
      router.replace(`/login?from=${pathname}`);
      return;
    }

    if (userStr) {
      try {
        setUser(JSON.parse(userStr));
      } catch {
        // ignore JSON parse error
      }
    }

    setChecked(true);
  }, [router, pathname]);

  // Show spinner while checking auth
  if (!checked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-slate-400">
          <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
            <circle
              className="opacity-25" cx="12" cy="12" r="10"
              stroke="currentColor" strokeWidth="4"
            />
            <path
              className="opacity-75" fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
          <span className="text-sm">Loading…</span>
        </div>
      </div>
    );
  }

  // If on an auth page — render without sidebar
  if (AUTH_PAGES.some((p) => pathname.startsWith(p))) {
    return <>{children}</>;
  }

  // ── Logout ─────────────────────────────────────────────────────────────────
  async function handleLogout() {
    try {
      await fetch('/api/auth/logout', {
        method:      'POST',
        credentials: 'include',
      });
    } catch {
      // ignore
    }
    localStorage.removeItem('accessToken');
    localStorage.removeItem('user');
    router.replace('/login');
  }

  // ── Dashboard shell ────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-screen bg-slate-50">

      {/* Sidebar */}
      <aside className="w-56 flex-shrink-0 bg-white border-r border-slate-200 flex flex-col">

        {/* Brand */}
        <div className="px-5 py-5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center flex-shrink-0">
              <span className="text-white font-bold text-sm">G</span>
            </div>
            <span className="font-bold text-slate-900 text-sm tracking-tight">
              Garment ERP
            </span>
          </div>
        </div>

        {/* Nav links */}
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {navLinks.map(({ href, label, icon: Icon }) => {
            const isActive =
              href === '/'
                ? pathname === '/'
                : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`
                  flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm
                  transition-all duration-100
                  ${isActive
                    ? 'bg-slate-900 text-white font-medium'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }
                `}
              >
                <Icon className="h-4 w-4 flex-shrink-0" />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* User info + sign out */}
        <div className="px-3 py-4 border-t border-slate-100">
          {user && (
            <div className="px-3 py-2 mb-1">
              <p className="text-xs font-semibold text-slate-700 truncate">
                {user.full_name || user.email}
              </p>
              <p className="text-xs text-slate-400 capitalize mt-0.5">
                {user.role}
              </p>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="
              flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm
              text-slate-500 hover:bg-red-50 hover:text-red-600
              transition-all duration-100
            "
          >
            <LogOut className="h-4 w-4 flex-shrink-0" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-6 py-8">
          {children}
        </div>
      </main>

    </div>
  );
}