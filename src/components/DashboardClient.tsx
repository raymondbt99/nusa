'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/ToastProvider';
import { downloadKMeansPdfReport } from '@/lib/exportPdf';
import { ExcelPreviewResult, parseAndValidateExcel } from '@/lib/excelPreview';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  ZAxis,
} from 'recharts';
import {
  Upload,
  Play,
  Package,
  Layers,
  Download,
  FileText,
  Search,
  ArrowUpDown,
  History,
  X,
  Building2,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';

interface CurrentUser {
  name: string;
  role: 'USER' | 'ADMIN';
}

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

interface ClusteringRunRecord {
  id: string;
  kValue: number;
  useStandardize: boolean;
  iterations: number;
  isConverged: boolean;
  silhouetteScore: number;
  centroids: CentroidSummary[];
  totalItems: number;
  executedAt: string;
}

interface DepartmentStat {
  department: string;
  transactionCount: number;
  totalQuantity: number;
}

interface TransactionDetail {
  id: string;
  transactionCode: string;
  date: string;
  monthLabel: string;
  transactionType: string;
  quantityOut: number;
  department: string;
  hasAnomaly: boolean;
}

interface DashboardData {
  items: InventoryItem[];
  latestRun: ClusteringRunRecord | null;
  recentRuns: ClusteringRunRecord[];
  departmentStats: DepartmentStat[];
  summary: {
    totalItems: number;
    totalTransactions: number;
    counts: Record<string, number>;
  };
}

type SortKey = 'totalFreq3Months' | 'freqSep' | 'freqOct' | 'freqNov' | 'silhouetteValue';

interface ScatterPoint {
  itemCode: string;
  itemName: string;
  x: number;
  y: number;
  clusterLabel: InventoryItem['clusterLabel'];
}

function CustomScatterTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: ScatterPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-md p-3 text-xs space-y-1">
      <div className="font-semibold text-slate-900">
        {pt.itemCode} — {pt.itemName}
      </div>
      <div className="text-slate-600">Total 3 Bulan: {pt.x} kali keluar</div>
      <div className="text-slate-600">Silhouette: {pt.y.toFixed(4)}</div>
      <div className="font-semibold text-indigo-700">Cluster: {pt.clusterLabel}</div>
    </div>
  );
}

export default function DashboardClient({ user }: { user: CurrentUser }) {
  const isAdmin = user.role === 'ADMIN';
  const { showSuccess, showError } = useToast();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [useStandardize, setUseStandardize] = useState(false);
  const [replacePeriod, setReplacePeriod] = useState(false);
  const [loadingRun, setLoadingRun] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const [filterLabel, setFilterLabel] = useState<string>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('totalFreq3Months');
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [itemTransactions, setItemTransactions] = useState<TransactionDetail[]>([]);
  const [loadingModal, setLoadingModal] = useState(false);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [excelPreview, setExcelPreview] = useState<ExcelPreviewResult | null>(null);
  const [previewTab, setPreviewTab] = useState<'kmeans' | 'trx'>('kmeans');
  const [importElapsedSec, setImportElapsedSec] = useState(0);

  const fetchDashboard = async () => {
    try {
      const res = await fetch('/api/dashboard');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMessage(err?.message ?? 'Gagal memuat data dashboard.');
        return;
      }
      setData(await res.json());
    } catch {
      setErrorMessage('Tidak dapat terhubung ke server dashboard.');
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/dashboard')
      .then(async (res) => {
        if (!res.ok) throw new Error('Gagal memuat data dashboard.');
        return res.json();
      })
      .then((json: DashboardData) => {
        if (active) setData(json);
      })
      .catch((err: unknown) => {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Gagal memuat data dashboard.');
        }
      })
      .finally(() => {
        if (active) setLoadingInitial(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRunKMeans = async () => {
    setLoadingRun(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/clustering/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useStandardize }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json?.message ?? 'Gagal menjalankan clustering K-Means.';
        setErrorMessage(msg);
        showError(msg, 'Clustering Gagal');
        return;
      }
      await fetchDashboard();
      const okMsg = `Clustering K-Means (K=3, ${useStandardize ? 'Z-Score' : 'Raw Scale'}) selesai — Silhouette Score: ${Number(json?.data?.silhouetteScore ?? 0).toFixed(4)}.`;
      setStatusMessage(okMsg);
      showSuccess(okMsg, 'K-Means Selesai');
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat menjalankan K-Means.';
      setErrorMessage(msg);
      showError(msg, 'Clustering Gagal');
    } finally {
      setLoadingRun(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const preview = await parseAndValidateExcel(file);
      setPendingFile(file);
      setExcelPreview(preview);
      setPreviewTab(preview.kmeansCount > 0 ? 'kmeans' : 'trx');
    } catch {
      setErrorMessage('Gagal membaca file Excel untuk pratinjau.');
    } finally {
      e.target.value = '';
    }
  };

  useEffect(() => {
    if (!uploading) return;
    const timer = setInterval(() => {
      setImportElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [uploading]);

  const handleConfirmImport = async () => {
    if (!pendingFile || !excelPreview?.isValid) return;
    const startTime = performance.now();
    setImportElapsedSec(0);
    setUploading(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const formData = new FormData();
      formData.append('file', pendingFile);
      formData.append('replacePeriod', String(replacePeriod));
      const res = await fetch('/api/import', { method: 'POST', body: formData });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json?.message ?? 'Gagal mengimpor file Excel.';
        setErrorMessage(msg);
        showError(msg, 'Import Excel Gagal');
        return;
      }
      setExcelPreview(null);
      setPendingFile(null);
      await fetchDashboard();
      const durationSec = ((performance.now() - startTime) / 1000).toFixed(1);
      const okMsg = `Import selesai dalam ${durationSec} detik (${replacePeriod ? 'Replace per Periode' : 'Upsert'}): ${json.summary.importedItems} item, ${json.summary.importedTransactions} data barang keluar.`;
      setStatusMessage(okMsg);
      showSuccess(okMsg, 'Import Excel Berhasil');
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat mengunggah file Excel.';
      setErrorMessage(msg);
      showError(msg, 'Import Excel Gagal');
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!data) return;
    setExportingPdf(true);
    try {
      await downloadKMeansPdfReport({
        userName: user.name,
        items: data.items,
        centroids: data.latestRun?.centroids ?? [],
        silhouetteScore: data.latestRun?.silhouetteScore ?? null,
        totalTransactions: data.summary.totalTransactions,
        counts: data.summary.counts,
      });
      showSuccess('Laporan PDF 3 kategori berhasil diunduh.', 'Download PDF Berhasil');
    } catch {
      showError('Gagal membuat laporan PDF.', 'Download PDF Gagal');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleOpenItemDetail = async (item: InventoryItem) => {
    setSelectedItem(item);
    setItemTransactions([]);
    setLoadingModal(true);
    try {
      const res = await fetch(`/api/items/${encodeURIComponent(item.itemCode)}/transactions`);
      if (res.ok) {
        const json = await res.json();
        setItemTransactions(json.transactions ?? []);
      }
    } finally {
      setLoadingModal(false);
    }
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(false);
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

  const getSilhouetteInterpretation = (score: number) => {
    if (score > 0.5) {
      return { text: 'Terpisah Baik', cls: 'bg-emerald-100 text-emerald-800' };
    }
    if (score >= 0.25) {
      return { text: 'Cukup (Rentang Sempit)', cls: 'bg-amber-100 text-amber-800' };
    }
    return { text: 'Tumpang Tindih', cls: 'bg-rose-100 text-rose-800' };
  };

  const categories = useMemo(() => {
    const set = new Set((data?.items ?? []).map((i) => i.category));
    return ['ALL', ...Array.from(set).sort()];
  }, [data?.items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = (data?.items ?? []).filter((item) => {
      if (filterLabel !== 'ALL' && item.clusterLabel !== filterLabel) return false;
      if (filterCategory !== 'ALL' && item.category !== filterCategory) return false;
      if (
        q &&
        !item.itemCode.toLowerCase().includes(q) &&
        !item.itemName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const valA = a[sortKey] ?? -999;
      const valB = b[sortKey] ?? -999;
      return sortAsc ? Number(valA) - Number(valB) : Number(valB) - Number(valA);
    });
  }, [data?.items, filterLabel, filterCategory, searchQuery, sortKey, sortAsc]);

  const scatterByLabel = useMemo(() => {
    const toPoint = (item: InventoryItem): ScatterPoint => ({
      itemCode: item.itemCode,
      itemName: item.itemName,
      x: item.totalFreq3Months,
      y: item.silhouetteValue ?? 0,
      clusterLabel: item.clusterLabel,
    });
    const items = data?.items ?? [];
    return {
      TINGGI: items.filter((i) => i.clusterLabel === 'TINGGI').map(toPoint),
      SEDANG: items.filter((i) => i.clusterLabel === 'SEDANG').map(toPoint),
      RENDAH: items.filter((i) => i.clusterLabel === 'RENDAH').map(toPoint),
    };
  }, [data?.items]);

  const silhouetteMeta = data?.latestRun
    ? getSilhouetteInterpretation(data.latestRun.silhouetteScore)
    : null;

  return (
    <main className="p-6 md:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
          {/* Header & Action Bar */}
          <header className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Segmentasi Frekuensi Barang Keluar (K-Means)
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Pengelompokan frekuensi jumlah barang keluar ke dalam kategori Tinggi, Sedang, dan Rendah
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
            {isAdmin && (
              <>
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium cursor-pointer transition">
                  <Upload className="w-4 h-4 text-slate-600" />
                  <span>{uploading ? 'Mengunggah...' : 'Upload Excel (.xlsx)'}</span>
                  <input type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="hidden" />
                </label>

                <label
                  className="inline-flex items-center gap-2 text-xs text-slate-600 bg-slate-100 px-3 py-2 rounded-xl"
                  title="Hapus data barang keluar pada periode yang sama di database sebelum mengimpor ulang"
                >
                  <input
                    type="checkbox"
                    checked={replacePeriod}
                    onChange={(e) => setReplacePeriod(e.target.checked)}
                    className="rounded"
                  />
                  Replace per Periode
                </label>
              </>
            )}

            <a
              href="/api/export"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium transition"
            >
              <Download className="w-4 h-4 text-slate-600" />
              <span>Export Excel</span>
            </a>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!data || exportingPdf}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-sm font-semibold transition disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              <span>{exportingPdf ? 'Menyiapkan PDF...' : 'Download PDF'}</span>
            </button>

            {isAdmin && (
              <>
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
              </>
            )}
          </div>
        </header>

        {errorMessage && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-sm flex items-center justify-between">
            <span>{errorMessage}</span>
            <button onClick={() => setErrorMessage(null)} className="text-rose-600 hover:text-rose-800">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {statusMessage && (
          <div className="bg-indigo-50 border border-indigo-200 text-indigo-800 px-4 py-3 rounded-xl text-sm flex items-center justify-between">
            <span>{statusMessage}</span>
            <button onClick={() => setStatusMessage(null)} className="text-indigo-600 hover:text-indigo-800">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* KPI Cards */}
        {loadingInitial ? (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm animate-pulse h-28" />
            ))}
          </section>
        ) : (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>TOTAL BARANG / LOG</span>
                <Package className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="mt-2 text-2xl font-bold">
                {data?.summary.totalItems ?? 0}{' '}
                <span className="text-sm font-normal text-slate-400">
                  ({data?.summary.totalTransactions ?? 0} keluar)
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
              <div className="mt-2 flex items-center gap-2">
                <span className="text-2xl font-bold text-indigo-700">
                  {data?.latestRun ? data.latestRun.silhouetteScore.toFixed(3) : '-'}
                </span>
                {silhouetteMeta && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${silhouetteMeta.cls}`}>
                    {silhouetteMeta.text}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {data?.latestRun
                  ? `Konvergen ${data.latestRun.iterations} iterasi • Frekuensi 3–5/bln`
                  : 'Belum dijalankan'}
              </p>
            </div>
          </section>
        )}

        {/* Grafik Centroid & Scatter Plot Sebaran Cluster */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-semibold mb-1">Profil Rata-Rata Frekuensi per Cluster (Centroid)</h2>
            <p className="text-xs text-slate-500 mb-4">
              Perbandingan rata-rata frekuensi barang keluar bulanan pada masing-masing cluster.
            </p>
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

          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-semibold mb-1">Sebaran Item: Total Frekuensi vs Silhouette</h2>
            <p className="text-xs text-slate-500 mb-4">
              Nilai Silhouette &lt; 0 menandakan item berada di perbatasan antar-cluster.
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" dataKey="x" name="Total Frekuensi" domain={['auto', 'auto']} />
                  <YAxis type="number" dataKey="y" name="Silhouette" domain={[-0.4, 0.8]} />
                  <ZAxis range={[70, 70]} />
                  <Tooltip content={<CustomScatterTooltip />} />
                  <Legend />
                  <Scatter name="TINGGI" data={scatterByLabel.TINGGI} fill="#10b981" />
                  <Scatter name="SEDANG" data={scatterByLabel.SEDANG} fill="#f59e0b" />
                  <Scatter name="RENDAH" data={scatterByLabel.RENDAH} fill="#64748b" />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* Permintaan per Departemen & Riwayat Eksekusi */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base mb-1">
              <Building2 className="w-5 h-5 text-indigo-600" />
              <h2>Barang Keluar per Departemen</h2>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Distribusi frekuensi barang keluar dari unit/bagian peminta.
            </p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.departmentStats ?? []} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" />
                  <YAxis type="category" dataKey="department" width={90} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="transactionCount" name="Frekuensi Barang Keluar" fill="#6366f1" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base mb-1">
              <History className="w-5 h-5 text-indigo-600" />
              <h2>Riwayat Eksekusi K-Means</h2>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Perbandingan Silhouette Score antara mode Raw Scale &amp; Z-Score.
            </p>
            <div className="space-y-2.5 overflow-y-auto max-h-56 pr-1">
              {(data?.recentRuns ?? []).length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada riwayat eksekusi.</p>
              ) : (
                data?.recentRuns.map((run) => (
                  <div
                    key={run.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between"
                  >
                    <div>
                      <div className="font-semibold text-slate-800">
                        {run.useStandardize ? 'Z-Score Scale' : 'Raw Scale'} • {run.iterations} iterasi
                      </div>
                      <div className="text-slate-500">
                        {new Date(run.executedAt).toLocaleString('id-ID')}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800 font-mono font-semibold">
                      {run.silhouetteScore.toFixed(4)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Tabel Hasil Clustering & Rekomendasi Stok */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">Hasil Pengelompokan Barang &amp; Rekomendasi Stok</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Klik baris barang untuk melihat riwayat barang keluar lengkap per item.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari kode / nama barang..."
                  className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs w-52 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'ALL' ? 'Semua Kategori' : cat}
                  </option>
                ))}
              </select>

              <div className="flex gap-1.5">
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
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-3.5 px-4">Kode</th>
                  <th className="py-3.5 px-4">Nama Barang</th>
                  <th className="py-3.5 px-4">Kategori</th>
                  <th className="py-3.5 px-4">Satuan</th>
                  <th className="py-3.5 px-3 text-center">
                    <button onClick={() => handleSort('freqSep')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Sep <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 text-center">
                    <button onClick={() => handleSort('freqOct')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Okt <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 text-center">
                    <button onClick={() => handleSort('freqNov')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Nov <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 text-center">
                    <button onClick={() => handleSort('totalFreq3Months')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Total <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 text-center">Jarak</th>
                  <th className="py-3.5 px-3 text-center">
                    <button onClick={() => handleSort('silhouetteValue')} className="inline-flex items-center gap-1 hover:text-slate-800">
                      Silhouette <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-4">Cluster</th>
                  <th className="py-3.5 px-4">Rekomendasi Pengadaan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const isBorderline = item.silhouetteValue !== null && item.silhouetteValue < 0;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => handleOpenItemDetail(item)}
                      className="hover:bg-indigo-50/40 cursor-pointer transition"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold">{item.itemCode}</td>
                      <td className="py-3 px-4 font-medium">{item.itemName}</td>
                      <td className="py-3 px-4 text-slate-500">{item.category}</td>
                      <td className="py-3 px-4 text-slate-500 text-xs">{item.unit}</td>
                      <td className="py-3 px-3 text-center">{item.freqSep}</td>
                      <td className="py-3 px-3 text-center">{item.freqOct}</td>
                      <td className="py-3 px-3 text-center">{item.freqNov}</td>
                      <td className="py-3 px-3 text-center font-bold">{item.totalFreq3Months}</td>
                      <td className="py-3 px-3 text-center font-mono text-xs text-slate-600">
                        {item.distanceToCentroid !== null ? item.distanceToCentroid.toFixed(3) : '-'}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-xs">
                        {item.silhouetteValue !== null ? (
                          <span
                            className={`px-2 py-0.5 rounded-md font-semibold ${
                              isBorderline ? 'bg-rose-100 text-rose-700' : 'text-slate-700'
                            }`}
                            title={isBorderline ? 'Item perbatasan antar-cluster' : undefined}
                          >
                            {item.silhouetteValue.toFixed(3)}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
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
                  );
                })}
                {filteredItems.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-8 text-center text-sm text-slate-400">
                      Tidak ada barang yang sesuai dengan filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Modal Pratinjau & Validasi Import Excel */}
      {excelPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => {
            if (!uploading) {
              setExcelPreview(null);
              setPendingFile(null);
            }
          }}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900">
                    Pratinjau &amp; Validasi Import Excel
                  </h3>
                  {excelPreview.isValid ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Valid
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                      <AlertCircle className="w-3.5 h-3.5" /> Gagal Validasi
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  File: <span className="font-semibold text-slate-700">{excelPreview.fileName}</span> ({excelPreview.fileSizeKb} KB) • Sheet: {excelPreview.sheetsFound.join(', ') || '-'}
                </p>
              </div>
              <button
                onClick={() => {
                  setExcelPreview(null);
                  setPendingFile(null);
                }}
                disabled={uploading}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {uploading && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-indigo-800">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                      Sedang mengimpor data ke database dan menyinkronkan frekuensi...
                    </span>
                    <span className="font-mono bg-indigo-100 px-2 py-0.5 rounded-md">
                      {importElapsedSec} dtk
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-indigo-100 rounded-full overflow-hidden">
                    <div className="h-full bg-indigo-600 rounded-full animate-pulse w-2/3" />
                  </div>
                </div>
              )}

              {excelPreview.errors.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-800 space-y-1">
                  <div className="font-semibold">Error Validasi:</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {excelPreview.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {excelPreview.warnings.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-800 space-y-1">
                  <div className="font-semibold">Peringatan:</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {excelPreview.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Sheet &quot;Dataset KMeans&quot;</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {excelPreview.kmeansCount} baris barang
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Sheet &quot;Detail Transaksi&quot;</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {excelPreview.trxCount} baris barang keluar
                  </div>
                </div>
              </div>

              {(excelPreview.kmeansPreview.length > 0 || excelPreview.trxPreview.length > 0) && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    {excelPreview.kmeansPreview.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPreviewTab('kmeans')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                          previewTab === 'kmeans'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Pratinjau Dataset KMeans (8 baris pertama)
                      </button>
                    )}
                    {excelPreview.trxPreview.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPreviewTab('trx')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                          previewTab === 'trx'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Pratinjau Detail Transaksi (8 baris pertama)
                      </button>
                    )}
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    {previewTab === 'kmeans' && excelPreview.kmeansPreview.length > 0 ? (
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                            <th className="py-2 px-3">Kode</th>
                            <th className="py-2 px-3">Nama Barang</th>
                            <th className="py-2 px-3">Kategori</th>
                            <th className="py-2 px-3">Satuan</th>
                            <th className="py-2 px-3 text-center">Sep</th>
                            <th className="py-2 px-3 text-center">Okt</th>
                            <th className="py-2 px-3 text-center">Nov</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {excelPreview.kmeansPreview.map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-3 font-mono font-semibold">{row.itemCode}</td>
                              <td className="py-2 px-3">{row.itemName}</td>
                              <td className="py-2 px-3 text-slate-500">{row.category}</td>
                              <td className="py-2 px-3 text-slate-500">{row.unit}</td>
                              <td className="py-2 px-3 text-center">{row.sep}</td>
                              <td className="py-2 px-3 text-center">{row.oct}</td>
                              <td className="py-2 px-3 text-center">{row.nov}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                            <th className="py-2 px-3">Periode</th>
                            <th className="py-2 px-3">Kode</th>
                            <th className="py-2 px-3">Nama Barang</th>
                            <th className="py-2 px-3">Departemen</th>
                            <th className="py-2 px-3 text-right">Jumlah Keluar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {excelPreview.trxPreview.map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-3">{row.period}</td>
                              <td className="py-2 px-3 font-mono font-semibold">{row.itemCode}</td>
                              <td className="py-2 px-3">{row.itemName}</td>
                              <td className="py-2 px-3">{row.department}</td>
                              <td className="py-2 px-3 text-right font-semibold">{row.quantityOut}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="p-5 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={replacePeriod}
                  onChange={(e) => setReplacePeriod(e.target.checked)}
                  className="rounded"
                />
                Replace per Periode (hapus data periode yang sama sebelum import)
              </label>

              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setExcelPreview(null);
                    setPendingFile(null);
                  }}
                  disabled={uploading}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={!excelPreview.isValid || uploading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {uploading ? `Mengimpor (${importElapsedSec} dtk)...` : 'Konfirmasi Import'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Riwayat Transaksi Barang */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-mono text-indigo-600 font-semibold">
                  {selectedItem.itemCode} • {selectedItem.category} ({selectedItem.unit})
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">{selectedItem.itemName}</h3>
              </div>
              <button
                onClick={() => setSelectedItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2">
              {loadingModal ? (
                <p className="text-sm text-slate-500">Memuat riwayat barang keluar...</p>
              ) : itemTransactions.length === 0 ? (
                <p className="text-sm text-slate-400">Belum ada data barang keluar untuk barang ini.</p>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                      <th className="py-2.5 px-3">ID Barang Keluar</th>
                      <th className="py-2.5 px-3">Tanggal</th>
                      <th className="py-2.5 px-3">Periode</th>
                      <th className="py-2.5 px-3">Departemen</th>
                      <th className="py-2.5 px-3 text-right">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {itemTransactions.map((trx) => (
                      <tr key={trx.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono font-semibold">{trx.transactionCode}</td>
                        <td className="py-2 px-3">
                          {new Date(trx.date).toLocaleDateString('id-ID')}
                        </td>
                        <td className="py-2 px-3">{trx.monthLabel}</td>
                        <td className="py-2 px-3">{trx.department}</td>
                        <td className="py-2 px-3 text-right font-semibold">{trx.quantityOut}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
