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
import {
  Upload,
  Play,
  AlertTriangle,
  CheckCircle2,
  Package,
  Layers,
  Download,
  Calculator,
} from 'lucide-react';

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
  label: 'TINGGI' | 'SEDANG' | 'RENDAH';
  sep: number;
  oct: number;
  nov: number;
  avgTotal3Months: number;
  memberCount: number;
}

interface DashboardData {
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
}

export default function InventoryKMeansDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [useStandardize, setUseStandardize] = useState(false);
  const [loadingRun, setLoadingRun] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filterLabel, setFilterLabel] = useState<string>('ALL');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // What-If Simulator state
  const [simSep, setSimSep] = useState(4);
  const [simOct, setSimOct] = useState(4);
  const [simNov, setSimNov] = useState(4);

  const fetchDashboard = async () => {
    const res = await fetch('/api/dashboard');
    if (res.ok) {
      setData(await res.json());
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/dashboard')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json) setData(json);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRunKMeans = async () => {
    setLoadingRun(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/clustering/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useStandardize }),
      });
      if (res.ok) {
        await fetchDashboard();
        setStatusMessage('Clustering K-Means (K=3) berhasil diperbarui.');
      }
    } finally {
      setLoadingRun(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMessage(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/import', { method: 'POST', body: formData });
      if (res.ok) {
        const json = await res.json();
        await fetchDashboard();
        setStatusMessage(
          `Import selesai: ${json.summary.importedItems} item, ${json.summary.importedTransactions} transaksi (${json.summary.detectedAnomalies} anomali).`
        );
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const getRecommendation = (label: InventoryItem['clusterLabel']) => {
    switch (label) {
      case 'TINGGI':
        return 'Fast-Moving — Pertahankan safety stock tinggi & jadwal restock rutin mingguan/dua mingguan.';
      case 'SEDANG':
        return 'Moderate-Moving — Pemesanan terjadwal bulanan mengikuti rata-rata pemakaian.';
      case 'RENDAH':
        return 'Slow-Moving — Pengadaan berbasis permintaan (on-demand) untuk mencegah penumpukan stok.';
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

  const predictWhatIf = () => {
    const centroids = data?.latestRun?.centroids ?? [];
    if (centroids.length === 0) return null;

    let bestLabel: CentroidSummary['label'] = centroids[0].label;
    let bestDist = Infinity;

    for (const c of centroids) {
      const dist = Math.sqrt(
        Math.pow(simSep - c.sep, 2) +
          Math.pow(simOct - c.oct, 2) +
          Math.pow(simNov - c.nov, 2)
      );
      if (dist < bestDist) {
        bestDist = dist;
        bestLabel = c.label;
      }
    }

    return { label: bestLabel, distance: bestDist.toFixed(3) };
  };

  const whatIfResult = predictWhatIf();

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

            <a
              href="/api/export"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium transition"
            >
              <Download className="w-4 h-4 text-slate-600" />
              <span>Export Excel</span>
            </a>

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

        {statusMessage && (
          <div className="bg-indigo-50 border border-indigo-200 text-indigo-800 px-4 py-3 rounded-xl text-sm">
            {statusMessage}
          </div>
        )}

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

        {/* Simulasi Prediksi Barang Baru (What-If Calculator) */}
        <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
                <Calculator className="w-5 h-5 text-indigo-600" />
                <h2>Simulasi Prediksi Barang Baru (What-If Calculator)</h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Masukkan simulasi frekuensi bulanan untuk memprediksi kategori cluster berdasarkan jarak Euclidean ke centroid terakhir.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs text-slate-600 flex items-center gap-1.5">
                Sep:
                <input
                  type="number"
                  min={0}
                  value={simSep}
                  onChange={(e) => setSimSep(Number(e.target.value))}
                  className="w-16 px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600 flex items-center gap-1.5">
                Okt:
                <input
                  type="number"
                  min={0}
                  value={simOct}
                  onChange={(e) => setSimOct(Number(e.target.value))}
                  className="w-16 px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600 flex items-center gap-1.5">
                Nov:
                <input
                  type="number"
                  min={0}
                  value={simNov}
                  onChange={(e) => setSimNov(Number(e.target.value))}
                  className="w-16 px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </label>

              {whatIfResult ? (
                <div className="flex items-center gap-2 pl-2">
                  <span className="text-xs text-slate-500">Prediksi:</span>
                  <span
                    className={`inline-block px-3 py-1 rounded-full text-xs font-semibold border ${getBadgeStyle(
                      whatIfResult.label
                    )}`}
                  >
                    {whatIfResult.label}
                  </span>
                  <span className="text-xs text-slate-400">(d = {whatIfResult.distance})</span>
                </div>
              ) : (
                <span className="text-xs text-slate-400">Jalankan K-Means terlebih dahulu</span>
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
