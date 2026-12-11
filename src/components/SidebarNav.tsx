'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BarChart3, ListOrdered, LogOut, ShieldCheck, Users } from 'lucide-react';

interface SidebarNavProps {
  user: {
    name: string;
    role: 'USER' | 'ADMIN';
  };
}

export default function SidebarNav({ user }: SidebarNavProps) {
  const router = useRouter();
  const pathname = usePathname();

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  const navItems: Array<{
    href: '/' | '/transaksi' | '/users';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { href: '/', label: 'Dashboard K-Means', icon: BarChart3 },
    { href: '/transaksi', label: 'Barang Keluar per Bulan', icon: ListOrdered },
    ...(user.role === 'ADMIN'
      ? [{ href: '/users' as const, label: 'Manajemen User', icon: Users }]
      : []),
  ];

  return (
    <aside className="w-full md:w-64 md:sticky md:top-0 md:h-screen bg-white border-b md:border-b-0 md:border-r border-slate-200 flex flex-col justify-between shrink-0">
      <div className="p-5 space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="p-1.5 rounded-xl bg-slate-50 border border-slate-200 shrink-0">
            <Image
              src="/images/nusa.png"
              alt="Logo PT Nusa Sarana Indonesia"
              width={36}
              height={36}
              className="object-contain rounded-lg"
              priority
            />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 leading-tight">
              PT Nusa Sarana Indonesia
            </p>
          </div>
        </div>

        <nav className="flex md:flex-col gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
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
