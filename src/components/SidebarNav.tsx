'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BarChart3, ListOrdered, LogOut, ShieldCheck, Building2 } from 'lucide-react';

interface SidebarNavProps {
  user: {
    name: string;
    role: 'USER' | 'ADMIN';
  };
  activePath: '/' | '/transaksi';
}

export default function SidebarNav({ user, activePath }: SidebarNavProps) {
  const router = useRouter();

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  const navItems = [
    { href: '/', label: 'Dashboard K-Means', icon: BarChart3 },
    { href: '/transaksi', label: 'Transaksi per Bulan', icon: ListOrdered },
  ] as const;

  return (
    <aside className="w-full md:w-64 md:min-h-screen bg-white border-b md:border-b-0 md:border-r border-slate-200 flex flex-col justify-between shrink-0">
      <div className="p-5 space-y-6">
        <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
          <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 leading-tight">
              PT Nusa Sarana Indonesia
            </p>
            <p className="text-xs text-slate-500 mt-0.5">K-Means Inventaris</p>
          </div>
        </div>

        <nav className="flex md:flex-col gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePath === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="p-5 border-t border-slate-100 flex md:flex-col items-center md:items-stretch justify-between gap-3">
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-800">
          <span className="inline-flex items-center gap-1.5 capitalize truncate">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {user.name}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] shrink-0">
            {user.role}
          </span>
        </div>

        <button
          onClick={handleLogout}
          className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar
        </button>
      </div>
    </aside>
  );
}
