# 📊 Fase 3: Upload Excel Bulanan, Audit Anomali & Dashboard Analitik

Dokumen ini merupakan **tahap ketiga** (finalisasi MVP) yang berfokus pada alur operasional bulanan admin dan antarmuka visualisasi hasil clustering:

1. **Upload Excel Multi-Sheet & Bulanan (`POST /api/import`)** yang anti-duplikasi dan otomatis menghitung ulang frekuensi bulanan dari jumlah baris transaksi.
2. **Audit Anomali Transaksi** untuk mendeteksi baris dengan `Jumlah Keluar <= 0` (seperti kasus `ATK011` pada dataset awal).
3. **Dashboard Analitik & Rekomendasi Pengadaan Stok** menggunakan **Recharts** dan **Tailwind CSS**, lengkap dengan **What-If Simulator** dan **Export Laporan Excel**.

---

## 🎯 Target Capaian Fase 3

1. Admin dapat mengunggah file Excel bulanan (format `Detail Transaksi` dan/atau `Dataset KMeans`) dengan mode *Upsert* atau *Replace per Periode* tanpa duplikasi data.
2. Sistem otomatis menyinkronkan `freqSep`, `freqOct`, `freqNov`, dan `totalFreq3Months` pada `InventoryItem` berdasarkan hitungan jumlah transaksi (`COUNT`) di `TransactionLog`.
3. Dashboard menampilkan KPI cluster (`TINGGI`, `SEDANG`, `RENDAH`), indikator **Silhouette Score**, grafik perbandingan centroid, daftar anomali transaksi, serta rekomendasi strategi stok otomatis.

---

## 📦 Langkah 1: Instalasi Library UI & Grafik

Pastikan library ikon dan grafik sudah terpasang di proyek Next.js Anda:

```bash
npm install lucide-react recharts
```

---

## 🔄 Langkah 2: API Import Excel & Sinkronisasi Frekuensi (`src/app/api/import/route.ts`)

Endpoint ini mendukung dua jenis sheet sekaligus maupun salah satu saja:
* **`Detail Transaksi`**: Menyimpan log transaksi pengeluaran bulanan (menggunakan `upsert` berdasarkan `ID Transaksi` agar aman jika file yang sama diunggah ulang), menandai `hasAnomaly = true` bila `Jumlah Keluar <= 0`, lalu menghitung ulang frekuensi bulanan setiap barang secara otomatis.
* **`Dataset KMeans`**: Menyinkronkan data master barang (`Kode Barang`, `Nama Barang`, `Kategori`, `Satuan`) serta nilai frekuensi rekap bila tidak disertai log transaksi.

Buat file `src/app/api/import/route.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { prisma } from '@/lib/prisma';

function parseExcelDate(rawDate: unknown): Date {
  if (typeof rawDate === 'number') {
    return new Date(Math.round((rawDate - 25569) * 86400 * 1000));
  }
  const parsed = new Date(String(rawDate));
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const replacePeriod = formData.get('replacePeriod') === 'true';

    if (!file) {
      return NextResponse.json({ message: 'File Excel (.xlsx) wajib dipilih.' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(Buffer.from(arrayBuffer), { type: 'buffer' });

    let importedItems = 0;
    let importedTransactions = 0;
    let detectedAnomalies = 0;

    // 1. Proses Sheet "Dataset KMeans" jika tersedia
    if (workbook.SheetNames.includes('Dataset KMeans')) {
      const sheet = workbook.Sheets['Dataset KMeans'];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

      for (const row of rows) {
        if (!row['Kode Barang']) continue;
        const itemCode = String(row['Kode Barang']).trim();
        const freqSep = Number(row['September 2026'] ?? 0);
        const freqOct = Number(row['Oktober 2026'] ?? 0);
        const freqNov = Number(row['November 2026'] ?? 0);

        await prisma.inventoryItem.upsert({
          where: { itemCode },
          update: {
            itemName: String(row['Nama Barang'] ?? itemCode).trim(),
            category: String(row['Kategori'] ?? 'Umum').trim(),
            unit: String(row['Satuan'] ?? 'Pcs').trim(),
            freqSep,
            freqOct,
            freqNov,
            totalFreq3Months: freqSep + freqOct + freqNov,
          },
          create: {
            itemCode,
            itemName: String(row['Nama Barang'] ?? itemCode).trim(),
            category: String(row['Kategori'] ?? 'Umum').trim(),
            unit: String(row['Satuan'] ?? 'Pcs').trim(),
            freqSep,
            freqOct,
            freqNov,
            totalFreq3Months: freqSep + freqOct + freqNov,
          },
        });
        importedItems++;
      }
    }

    // 2. Proses Sheet "Detail Transaksi" jika tersedia
    if (workbook.SheetNames.includes('Detail Transaksi')) {
      const sheet = workbook.Sheets['Detail Transaksi'];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

      // Opsional: hapus data periode yang sama jika admin memilih mode Replace
      if (replacePeriod && rows.length > 0) {
        const periods = Array.from(
          new Set(rows.map((r) => String(r['Bulan'] ?? r['Periode'] ?? '').trim()).filter(Boolean))
        );
        if (periods.length > 0) {
          await prisma.transactionLog.deleteMany({
            where: { monthLabel: { in: periods } },
          });
        }
      }

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row['Kode Barang']) continue;

        const itemCode = String(row['Kode Barang']).trim();
        const itemName = String(row['Nama Barang'] ?? itemCode).trim();
        const category = String(row['Kategori'] ?? 'Umum').trim();
        const unit = String(row['Satuan'] ?? 'Pcs').trim();
        const monthLabel = String(row['Bulan'] ?? row['Periode'] ?? '').trim();
        const quantityOut = Number(row['Jumlah Keluar'] ?? 0);
        const department = String(row['Unit/Bagian'] ?? row['Departemen Peminta'] ?? '-').trim();
        const transactionType = String(row['Jenis Transaksi'] ?? 'Pengeluaran').trim();
        const date = parseExcelDate(row['Tanggal']);
        const hasAnomaly = quantityOut <= 0;

        if (hasAnomaly) detectedAnomalies++;

        // Pastikan master barang ada sebelum insert transaksi
        await prisma.inventoryItem.upsert({
          where: { itemCode },
          update: {},
          create: { itemCode, itemName, category, unit },
        });

        const transactionCode = row['ID Transaksi']
          ? String(row['ID Transaksi']).trim()
          : `${itemCode}-${monthLabel}-${i + 1}`;

        await prisma.transactionLog.upsert({
          where: { transactionCode },
          update: {
            date,
            monthLabel,
            transactionType,
            quantityOut,
            department,
            hasAnomaly,
            itemCode,
          },
          create: {
            transactionCode,
            date,
            monthLabel,
            transactionType,
            quantityOut,
            department,
            hasAnomaly,
            itemCode,
          },
        });
        importedTransactions++;
      }

      // 3. Sinkronisasi otomatis frekuensi bulanan (COUNT baris transaksi per barang)
      const allItems = await prisma.inventoryItem.findMany({ select: { itemCode: true } });
      for (const item of allItems) {
        const [sepCount, octCount, novCount] = await Promise.all([
          prisma.transactionLog.count({
            where: { itemCode: item.itemCode, monthLabel: { contains: 'September' } },
          }),
          prisma.transactionLog.count({
            where: { itemCode: item.itemCode, monthLabel: { contains: 'Oktober' } },
          }),
          prisma.transactionLog.count({
            where: { itemCode: item.itemCode, monthLabel: { contains: 'November' } },
          }),
        ]);

        // Hanya timpa jika ada log transaksi untuk item tersebut
        if (sepCount + octCount + novCount > 0) {
          await prisma.inventoryItem.update({
            where: { itemCode: item.itemCode },
            data: {
              freqSep: sepCount,
              freqOct: octCount,
              freqNov: novCount,
              totalFreq3Months: sepCount + octCount + novCount,
            },
          });
        }
      }
    }

    return NextResponse.json({
      status: 'success',
      summary: {
        importedItems,
        importedTransactions,
        detectedAnomalies,
      },
    });
  } catch (error) {
    console.error('Import error:', error);
    return NextResponse.json(
      { status: 'error', message: 'Gagal memproses file Excel', detail: String(error) },
      { status: 500 }
    );
  }
}
```

---

## 📡 Langkah 3: API Pengambil Data Dashboard (`src/app/api/dashboard/route.ts`)

Endpoint `GET /api/dashboard` menyajikan seluruh data yang dibutuhkan halaman utama dalam satu panggilan:

```typescript
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const [items, latestRun, anomalyLogs, totalTransactions] = await Promise.all([
      prisma.inventoryItem.findMany({
        orderBy: [{ totalFreq3Months: 'desc' }, { itemCode: 'asc' }],
      }),
      prisma.clusteringRun.findFirst({
        orderBy: { executedAt: 'desc' },
      }),
      prisma.transactionLog.findMany({
        where: { hasAnomaly: true },
        include: { item: { select: { itemName: true } } },
        orderBy: { date: 'desc' },
      }),
      prisma.transactionLog.count(),
    ]);

    const counts = {
      TINGGI: items.filter((i) => i.clusterLabel === 'TINGGI').length,
      SEDANG: items.filter((i) => i.clusterLabel === 'SEDANG').length,
      RENDAH: items.filter((i) => i.clusterLabel === 'RENDAH').length,
      UNASSIGNED: items.filter((i) => i.clusterLabel === 'UNASSIGNED').length,
    };

    return NextResponse.json({
      items,
      latestRun,
      anomalyLogs,
      summary: {
        totalItems: items.length,
        totalTransactions,
        totalAnomalies: anomalyLogs.length,
        counts,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { message: 'Gagal memuat data dashboard', detail: String(error) },
      { status: 500 }
    );
  }
}
```

---

## 🖥️ Langkah 4: Halaman Dashboard & Studio K-Means (`src/app/page.tsx`)

Buat komponen utama dashboard yang memuat:
1. **Panel Upload Excel** + tombol **"Jalankan K-Means ($K=3$)"** (dengan toggle Z-Score).
2. **4 Kartu KPI Utama**: Total Barang & Transaksi, Jumlah Kategori `TINGGI`, `SEDANG`, `RENDAH`, serta **Silhouette Score**.
3. **Grafik Perbandingan Centroid Bulanan** (Recharts `BarChart`).
4. **Tabel Hasil Segmentasi Barang** lengkap dengan badge kategori dan **Rekomendasi Pengadaan Stok Otomatis**:
   * `TINGGI`: *"Fast-Moving — Pertahankan safety stock tinggi & jadwal restock rutin mingguan/dua mingguan."*
   * `SEDANG`: *"Moderate-Moving — Pemesanan terjadwal bulanan mengikuti rata-rata pemakaian."*
   * `RENDAH`: *"Slow-Moving — Pengadaan berbasis permintaan (on-demand) untuk mencegah penumpukan stok."*
5. **Panel Audit Anomali** untuk meninjau transaksi dengan `Jumlah Keluar <= 0`.

```tsx
'use client';

import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { Upload, Play, AlertTriangle, CheckCircle2, Package, Layers } from 'lucide-react';

interface InventoryItem {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  unit: string;
  freqSep: number;
  freqOct: number;
  freqNov: number;
  totalFreq3Months: number;
  clusterLabel: 'TINGGI' | 'SEDANG' | 'RENDAH' | 'UNASSIGNED';
  distanceToCentroid: number | null;
  silhouetteValue: number | null;
}

interface CentroidSummary {
  label: string;
  sep: number;
  oct: number;
  nov: number;
  avgTotal3Months: number;
  memberCount: number;
}

export default function InventoryKMeansDashboard() {
  const [data, setData] = useState<{
    items: InventoryItem[];
    latestRun: {
      iterations: number;
      silhouetteScore: number;
      useStandardize: boolean;
      centroids: CentroidSummary[];
    } | null;
    anomalyLogs: Array<{
      id: string;
      transactionCode: string;
      itemCode: string;
      monthLabel: string;
      quantityOut: number;
      department: string;
      item?: { itemName: string };
    }>;
    summary: {
      totalItems: number;
      totalTransactions: number;
      totalAnomalies: number;
      counts: Record<string, number>;
    };
  } | null>(null);

  const [useStandardize, setUseStandardize] = useState(false);
  const [loadingRun, setLoadingRun] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filterLabel, setFilterLabel] = useState<string>('ALL');

  const fetchDashboard = async () => {
    const res = await fetch('/api/dashboard');
    if (res.ok) {
      setData(await res.json());
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const handleRunKMeans = async () => {
    setLoadingRun(true);
    try {
      const res = await fetch('/api/clustering/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useStandardize }),
      });
      if (res.ok) await fetchDashboard();
    } finally {
      setLoadingRun(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/import', { method: 'POST', body: formData });
      if (res.ok) await fetchDashboard();
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const getRecommendation = (label: InventoryItem['clusterLabel']) => {
    switch (label) {
      case 'TINGGI':
        return 'Fast-Moving: Jaga safety stock tinggi & restock rutin.';
      case 'SEDANG':
        return 'Moderate: Pesan terjadwal bulanan sesuai rata-rata.';
      case 'RENDAH':
        return 'Slow-Moving: Beli on-demand untuk hindari overstock.';
      default:
        return 'Belum dikelompokkan. Jalankan K-Means.';
    }
  };

  const getBadgeStyle = (label: InventoryItem['clusterLabel']) => {
    switch (label) {
      case 'TINGGI':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'SEDANG':
        return 'bg-amber-100 text-amber-800 border-amber-300';
      case 'RENDAH':
        return 'bg-slate-100 text-slate-700 border-slate-300';
      default:
        return 'bg-gray-100 text-gray-500 border-gray-200';
    }
  };

  const filteredItems =
    data?.items.filter((item) => filterLabel === 'ALL' || item.clusterLabel === filterLabel) ?? [];

  return (
    <main className="min-h-screen bg-slate-50 p-6 md:p-10 text-slate-900">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header & Action Bar */}
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Segmentasi Frekuensi Transaksi Inventaris (K-Means)
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Pengelompokan barang ke dalam kategori Tinggi, Sedang, dan Rendah berbasis Neon PostgreSQL & Prisma
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium cursor-pointer transition">
              <Upload className="w-4 h-4 text-slate-600" />
              <span>{uploading ? 'Mengunggah...' : 'Upload Excel (.xlsx)'}</span>
              <input type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="hidden" />
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 bg-slate-100 px-3 py-2 rounded-xl">
              <input
                type="checkbox"
                checked={useStandardize}
                onChange={(e) => setUseStandardize(e.target.checked)}
                className="rounded"
              />
              Z-Score Scale
            </label>

            <button
              onClick={handleRunKMeans}
              disabled={loadingRun}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              {loadingRun ? 'Memproses...' : 'Jalankan K-Means (K=3)'}
            </button>
          </div>
        </header>

        {/* KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>TOTAL BARANG / LOG</span>
              <Package className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-2 text-2xl font-bold">
              {data?.summary.totalItems ?? 0}{' '}
              <span className="text-sm font-normal text-slate-400">
                ({data?.summary.totalTransactions ?? 0} trx)
              </span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-emerald-200 shadow-sm">
            <span className="text-xs font-semibold text-emerald-700">FREKUENSI TINGGI</span>
            <div className="mt-2 text-2xl font-bold text-emerald-700">
              {data?.summary.counts.TINGGI ?? 0} <span className="text-sm font-normal">item</span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-amber-200 shadow-sm">
            <span className="text-xs font-semibold text-amber-700">FREKUENSI SEDANG</span>
            <div className="mt-2 text-2xl font-bold text-amber-700">
              {data?.summary.counts.SEDANG ?? 0} <span className="text-sm font-normal">item</span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <span className="text-xs font-semibold text-slate-600">FREKUENSI RENDAH</span>
            <div className="mt-2 text-2xl font-bold text-slate-700">
              {data?.summary.counts.RENDAH ?? 0} <span className="text-sm font-normal">item</span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-indigo-200 shadow-sm">
            <div className="flex items-center justify-between text-indigo-600 text-xs font-semibold">
              <span>SILHOUETTE SCORE</span>
              <Layers className="w-4 h-4" />
            </div>
            <div className="mt-2 text-2xl font-bold text-indigo-700">
              {data?.latestRun ? data.latestRun.silhouetteScore.toFixed(3) : '-'}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {data?.latestRun ? `Konvergen dalam ${data.latestRun.iterations} iterasi` : 'Belum dijalankan'}
            </p>
          </div>
        </section>

        {/* Grafik Centroid & Panel Anomali */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-semibold mb-4">Profil Rata-Rata Frekuensi per Cluster (Centroid)</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.latestRun?.centroids ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" />
                  <YAxis domain={[0, 6]} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="sep" name="September 2026" fill="#6366f1" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="oct" name="Oktober 2026" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="nov" name="November 2026" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Audit Anomali Jumlah Keluar <= 0 */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
            <div className="flex items-center gap-2 text-rose-600 font-semibold text-base mb-3">
              <AlertTriangle className="w-5 h-5" />
              <h2>Audit Anomali Transaksi ({data?.summary.totalAnomalies ?? 0})</h2>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Transaksi dengan nilai <code>Jumlah Keluar &le; 0</code> tetap dihitung dalam frekuensi kejadian, namun ditandai untuk audit stok fisik.
            </p>
            <div className="space-y-2.5 overflow-y-auto max-h-60 pr-1">
              {data?.anomalyLogs.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-emerald-600 bg-emerald-50 p-3 rounded-xl">
                  <CheckCircle2 className="w-4 h-4" /> Tidak ada anomali kuantitas.
                </div>
              ) : (
                data?.anomalyLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-semibold text-rose-900">
                      <span>
                        {log.transactionCode} • {log.itemCode}
                      </span>
                      <span>Qty: {log.quantityOut}</span>
                    </div>
                    <div className="text-slate-600">
                      {log.item?.itemName} ({log.monthLabel} — {log.department})
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Tabel Hasil Clustering & Rekomendasi Stok */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="text-base font-semibold">Hasil Pengelompokan Barang & Rekomendasi Stok</h2>
            <div className="flex gap-2">
              {['ALL', 'TINGGI', 'SEDANG', 'RENDAH'].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilterLabel(tab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    filterLabel === tab
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab === 'ALL' ? 'Semua' : tab}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-3.5 px-4">Kode</th>
                  <th className="py-3.5 px-4">Nama Barang</th>
                  <th className="py-3.5 px-4">Kategori</th>
                  <th className="py-3.5 px-4 text-center">Sep</th>
                  <th className="py-3.5 px-4 text-center">Okt</th>
                  <th className="py-3.5 px-4 text-center">Nov</th>
                  <th className="py-3.5 px-4 text-center">Total</th>
                  <th className="py-3.5 px-4">Cluster</th>
                  <th className="py-3.5 px-4">Rekomendasi Pengadaan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs font-semibold">{item.itemCode}</td>
                    <td className="py-3 px-4 font-medium">{item.itemName}</td>
                    <td className="py-3 px-4 text-slate-500">{item.category}</td>
                    <td className="py-3 px-4 text-center">{item.freqSep}</td>
                    <td className="py-3 px-4 text-center">{item.freqOct}</td>
                    <td className="py-3 px-4 text-center">{item.freqNov}</td>
                    <td className="py-3 px-4 text-center font-bold">{item.totalFreq3Months}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold border ${getBadgeStyle(
                          item.clusterLabel
                        )}`}
                      >
                        {item.clusterLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {getRecommendation(item.clusterLabel)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
```

---

## 📥 Langkah 5: Fitur Tambahan yang Direkomendasikan (Opsional Lanjutan)

Jika Anda ingin memperkaya aplikasi setelah dashboard utama berjalan:
1. **Export Hasil ke Excel (`GET /api/export`)**: Menggunakan `XLSX.utils.json_to_sheet` untuk mengunduh tabel hasil segmentasi, centroid, dan daftar anomali ke file `.xlsx` siap cetak/laporan.
2. **Simulasi Prediksi Barang Baru (*What-If Calculator*)**: Form kecil di dashboard untuk memasukkan input `(Sep, Okt, Nov)` lalu menghitung jarak Euclidean ke centroid terakhir guna memprediksi masuk ke kategori `TINGGI`, `SEDANG`, atau `RENDAH` tanpa mengubah database.
3. **Sliding Window Bulan Dinamis**: Jika nanti data sudah lebih dari 3 bulan (misalnya ada Desember 2026 & Januari 2027), ubah struktur penyimpanan frekuensi bulanan menjadi tabel relasional `MonthlyFrequency(itemCode, yearMonth, freqCount)` agar fitur input K-Means otomatis mengambil **3 bulan terakhir** secara dinamis.

---

## ✅ Ringkasan Urutan Eksekusi 3 Fase

1. **`FASE_1_SETUP_NEON_PRISMA.md`**: Setup Next.js + koneksi Neon PostgreSQL + seeding 20 barang & 246 transaksi.
2. **`FASE_2_KMEANS_CLUSTERING.md`**: Mesin algoritma K-Means ($K=3$) + pengurutan label `TINGGI/SEDANG/RENDAH` + Silhouette Score.
3. **`FASE_3_UPLOAD_AND_DASHBOARD.md`**: Upload Excel bulanan + sinkronisasi frekuensi otomatis + dashboard analitik & audit anomali.