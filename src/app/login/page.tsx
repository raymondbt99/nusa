'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ToastProvider';
import {
  BarChart3,
  Eye,
  EyeOff,
  Layers,
  Lock,
  LogIn,
  ShieldCheck,
  User,
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json?.message ?? 'Login gagal.';
        setError(msg);
        showError(msg, 'Login Gagal');
        return;
      }
      showSuccess(`Selamat datang, ${json?.user?.name ?? name}!`, 'Login Berhasil');
      router.push('/');
      router.refresh();
    } catch {
      const msg = 'Tidak dapat terhubung ke server.';
      setError(msg);
      showError(msg, 'Login Gagal');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-100 via-indigo-50/50 to-slate-200 flex items-center justify-center p-4 md:p-8 text-slate-900">
      <div className="w-full max-w-4xl bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden grid grid-cols-1 md:grid-cols-2">
        {/* Left Brand & Showcase Panel */}
        <section className="relative bg-gradient-to-br from-indigo-700 via-indigo-800 to-slate-900 text-white p-8 md:p-10 flex flex-col justify-between overflow-hidden">
          <div className="absolute -top-16 -right-16 w-56 h-56 rounded-full bg-indigo-500/20 blur-2xl pointer-events-none" />
          <div className="absolute -bottom-20 -left-16 w-64 h-64 rounded-full bg-sky-400/10 blur-2xl pointer-events-none" />

          <div className="relative z-10 space-y-6">
            <div className="flex items-center gap-3.5">
              <div className="bg-white/95 p-2 rounded-2xl shadow-md shrink-0">
                <Image
                  src="/images/nusa.png"
                  alt="Logo PT Nusa Sarana Indonesia"
                  width={44}
                  height={44}
                  className="object-contain rounded-lg"
                  priority
                />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-200">
                  PT Nusa Sarana Indonesia
                </p>
                <p className="text-xs text-slate-300">Inventory Analytics Portal</p>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <h2 className="text-2xl font-bold tracking-tight leading-snug">
                Segmentasi Frekuensi Barang Keluar
              </h2>
              <p className="text-xs text-indigo-100/90 leading-relaxed">
                Pengelompokan barang otomatis berbasis algoritma{' '}
                <span className="font-semibold text-white">K-Means Clustering (K=3)</span>{' '}
                untuk mendukung keputusan pengadaan dan pengendalian stok.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex items-start gap-3 bg-white/10 backdrop-blur-sm rounded-2xl p-3.5 border border-white/10">
                <BarChart3 className="w-4 h-4 text-emerald-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold">Klasterisasi Tinggi, Sedang &amp; Rendah</p>
                  <p className="text-[11px] text-indigo-100/80">
                    Evaluasi kualitas cluster otomatis dengan metrik Silhouette Score.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 bg-white/10 backdrop-blur-sm rounded-2xl p-3.5 border border-white/10">
                <Layers className="w-4 h-4 text-amber-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold">Monitoring Barang Keluar Bulanan</p>
                  <p className="text-[11px] text-indigo-100/80">
                    Import Excel, kelola data barang keluar per periode, dan export laporan.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 bg-white/10 backdrop-blur-sm rounded-2xl p-3.5 border border-white/10">
                <ShieldCheck className="w-4 h-4 text-sky-300 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold">Kontrol Akses Berbasis Role</p>
                  <p className="text-[11px] text-indigo-100/80">
                    Pemisahan hak akses aman untuk Admin dan User.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="relative z-10 text-[11px] text-indigo-200/70 pt-8">
            &copy; 2026 PT Nusa Sarana Indonesia
          </p>
        </section>

        {/* Right Login Form Panel */}
        <section className="p-8 md:p-10 flex flex-col justify-center">
          <div className="space-y-2 mb-6">
            <div className="flex md:hidden items-center gap-2.5 mb-3">
              <Image
                src="/images/nusa.png"
                alt="Logo PT Nusa Sarana Indonesia"
                width={36}
                height={36}
                className="object-contain rounded-lg"
                priority
              />
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                PT Nusa Sarana Indonesia
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Selamat Datang
            </h1>
            <p className="text-xs text-slate-500">
              Masukkan akun Anda untuk mengakses dashboard K-Means Inventaris.
            </p>
          </div>

          {error && (
            <div className="mb-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs px-4 py-3 rounded-xl">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="name" className="block text-xs font-semibold text-slate-700">
                Nama Pengguna
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Masukkan nama pengguna"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-xs font-semibold text-slate-700">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-50 mt-2"
            >
              <LogIn className="w-4 h-4" />
              {loading ? 'Memproses...' : 'Masuk ke Dashboard'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
