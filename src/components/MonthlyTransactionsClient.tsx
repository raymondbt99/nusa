'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { useToast } from '@/components/ToastProvider';
import { downloadMonthlyTransactionsPdfReport } from '@/lib/exportPdf';
import {
  Calendar,
  Package,
  Search,
  Plus,
  Pencil,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  FileText,
} from 'lucide-react';

interface CurrentUser {
  name: string;
  role: 'USER' | 'ADMIN';
}

interface TransactionItem {
  id: string;
  transactionCode: string;
  date: string;
  monthLabel: string;
  transactionType: string;
  quantityOut: number;
  department: string;
  itemCode: string;
  item: {
    itemName: string;
    category: string;
    unit: string;
    clusterLabel: 'TINGGI' | 'SEDANG' | 'RENDAH' | 'UNASSIGNED';
  };
}

interface InventoryOption {
  itemCode: string;
  itemName: string;
  unit: string;
}

interface TransactionsResponse {
  transactions: TransactionItem[];
  months: Array<{ monthLabel: string; count: number }>;
  departments: string[];
  itemsList: InventoryOption[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  summary: {
    totalTransactions: number;
    totalQuantity: number;
    uniqueItems: number;
  };
}

export default function MonthlyTransactionsClient({ user }: { user: CurrentUser }) {
  const isAdmin = user.role === 'ADMIN';
  const { showSuccess, showError } = useToast();

  const [data, setData] = useState<TransactionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState('ALL');
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTrx, setEditingTrx] = useState<TransactionItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const [formCode, setFormCode] = useState('');
  const [formDate, setFormDate] = useState('2026-11-01');
  const [formMonth, setFormMonth] = useState('November 2026');
  const [formItemCode, setFormItemCode] = useState('');
  const [formDept, setFormDept] = useState('Operasional');
  const [formQty, setFormQty] = useState(1);

  const fetchTransactions = useCallback(async () => {
    const params = new URLSearchParams({
      month: selectedMonth,
      department: selectedDept,
      search: searchQuery,
      page: String(page),
      pageSize: String(pageSize),
    });
    const res = await fetch(`/api/transactions?${params.toString()}`);
    if (res.ok) {
      setData(await res.json());
    }
  }, [selectedMonth, selectedDept, searchQuery, page, pageSize]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        month: selectedMonth,
        department: selectedDept,
        search: searchQuery,
        page: String(page),
        pageSize: String(pageSize),
      });
      fetch(`/api/transactions?${params.toString()}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((json: TransactionsResponse | null) => {
          if (json) setData(json);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [selectedMonth, selectedDept, searchQuery, page, pageSize]);

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    setErrorMessage(null);
    try {
      const params = new URLSearchParams({
        month: selectedMonth,
        department: selectedDept,
        search: searchQuery,
        page: '1',
        pageSize: '1000',
      });
      const res = await fetch(`/api/transactions?${params.toString()}`);
      if (!res.ok) {
        const msg = 'Gagal menyiapkan data laporan PDF.';
        setErrorMessage(msg);
        showError(msg, 'Download PDF Gagal');
        return;
      }
      const json = (await res.json()) as TransactionsResponse;
      await downloadMonthlyTransactionsPdfReport({
        userName: user.name,
        selectedMonth,
        selectedDept,
        totalTransactions: json.summary.totalTransactions,
        totalQuantity: json.summary.totalQuantity,
        uniqueItems: json.summary.uniqueItems,
        transactions: json.transactions,
      });
      showSuccess('Laporan PDF barang keluar per bulan berhasil diunduh.', 'Download PDF Berhasil');
    } catch {
      showError('Gagal membuat laporan PDF.', 'Download PDF Gagal');
    } finally {
      setExportingPdf(false);
    }
  };

  const openCreateModal = () => {
    setEditingTrx(null);
    setFormCode('');
    setFormDate('2026-11-01');
    setFormMonth(selectedMonth !== 'ALL' ? selectedMonth : 'November 2026');
    setFormItemCode(data?.itemsList[0]?.itemCode ?? '');
    setFormDept(selectedDept !== 'ALL' ? selectedDept : 'Operasional');
    setFormQty(1);
    setModalOpen(true);
  };

  const openEditModal = (trx: TransactionItem) => {
    setEditingTrx(trx);
    setFormCode(trx.transactionCode);
    setFormDate(new Date(trx.date).toISOString().slice(0, 10));
    setFormMonth(trx.monthLabel);
    setFormItemCode(trx.itemCode);
    setFormDept(trx.department);
    setFormQty(trx.quantityOut);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const payload = {
        transactionCode: formCode.trim() || undefined,
        date: formDate,
        monthLabel: formMonth,
        itemCode: formItemCode,
        department: formDept,
        quantityOut: Number(formQty),
      };

      const url = editingTrx ? `/api/transactions/${editingTrx.id}` : '/api/transactions';
      const method = editingTrx ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json?.message ?? 'Gagal menyimpan data barang keluar.';
        setErrorMessage(msg);
        showError(msg, 'Simpan Gagal');
        return;
      }

      setModalOpen(false);
      await fetchTransactions();
      const okMsg = editingTrx
        ? `Data barang keluar ${editingTrx.transactionCode} berhasil diperbarui.`
        : `Data barang keluar baru ${json?.data?.transactionCode ?? ''} berhasil ditambahkan.`;
      setStatusMessage(okMsg);
      showSuccess(okMsg, editingTrx ? 'Data Diperbarui' : 'Data Ditambahkan');
    } catch {
      showError('Terjadi kesalahan jaringan saat menyimpan data.', 'Simpan Gagal');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (trx: TransactionItem) => {
    if (!window.confirm(`Hapus data barang keluar ${trx.transactionCode} (${trx.item.itemName})?`)) {
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    const res = await fetch(`/api/transactions/${trx.id}`, { method: 'DELETE' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json?.message ?? 'Gagal menghapus data barang keluar.';
      setErrorMessage(msg);
      showError(msg, 'Hapus Gagal');
      return;
    }
    await fetchTransactions();
    const okMsg = `Data barang keluar ${trx.transactionCode} berhasil dihapus.`;
    setStatusMessage(okMsg);
    showSuccess(okMsg, 'Data Dihapus');
  };

  const itemOptions = useMemo(
    () =>
      (data?.itemsList ?? []).map((it) => ({
        value: it.itemCode,
        code: it.itemCode,
        label: it.itemName,
        hint: it.unit,
      })),
    [data?.itemsList]
  );

  const monthOptions = useMemo(
    () => [
      { value: 'September 2026', label: 'September 2026' },
      { value: 'Oktober 2026', label: 'Oktober 2026' },
      { value: 'November 2026', label: 'November 2026' },
    ],
    []
  );

  const deptOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...(data?.departments ?? []),
          'Administrasi',
          'Gudang',
          'Keuangan',
          'Marketing',
          'Operasional',
        ])
      )
        .sort()
        .map((dept) => ({ value: dept, label: dept })),
    [data?.departments]
  );

  const deptFilterOptions = useMemo(
    () => [{ value: 'ALL', label: 'Semua Departemen' }, ...deptOptions],
    [deptOptions]
  );

  const getBadgeStyle = (label: TransactionItem['item']['clusterLabel']) => {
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

  const totalItems = data?.pagination?.totalItems ?? 0;
  const totalPages = data?.pagination?.totalPages ?? 1;
  const startIndex = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(page * pageSize, totalItems);

  return (
    <main className="p-6 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
          {/* Header */}
          <header className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Data Barang Keluar per Bulan
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Rincian log barang keluar berdasarkan periode bulan dan departemen peminta
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={loading || exportingPdf}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold transition disabled:opacity-50"
              >
                <FileText className="w-4 h-4" />
                {exportingPdf ? 'Menyiapkan PDF...' : 'Download PDF'}
              </button>

              {isAdmin && (
                <button
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Barang Keluar
                </button>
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

          {/* Filter Bulan & Pencarian */}
          <section className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 mr-1">
                  <Calendar className="w-4 h-4 text-indigo-600" />
                  Periode:
                </span>
                <button
                  onClick={() => {
                    setSelectedMonth('ALL');
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    selectedMonth === 'ALL'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Semua Bulan
                </button>
                {(data?.months ?? []).map((m) => (
                  <button
                    key={m.monthLabel}
                    onClick={() => {
                      setSelectedMonth(m.monthLabel);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      selectedMonth === m.monthLabel
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {m.monthLabel} ({m.count})
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <SearchableSelect
                  options={deptFilterOptions}
                  value={selectedDept}
                  onChange={(val) => {
                    setSelectedDept(val);
                    setPage(1);
                  }}
                  searchPlaceholder="Cari departemen..."
                  className="w-48"
                />

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Cari ID / kode / barang..."
                    className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs w-56 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500 font-medium">TOTAL BARANG KELUAR</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {data?.summary.totalTransactions ?? 0}
                </div>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500 font-medium">JENIS BARANG AKTIF</div>
                <div className="text-xl font-bold text-slate-900 mt-1 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-indigo-600" />
                  {data?.summary.uniqueItems ?? 0} item
                </div>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500 font-medium">TOTAL KUANTITAS</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {data?.summary.totalQuantity ?? 0}
                </div>
              </div>
            </div>
          </section>

          {/* Tabel Transaksi + Pagination */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-3.5 px-4">ID Barang Keluar</th>
                    <th className="py-3.5 px-4">Tanggal</th>
                    <th className="py-3.5 px-4">Periode</th>
                    <th className="py-3.5 px-4">Kode</th>
                    <th className="py-3.5 px-4">Nama Barang</th>
                    <th className="py-3.5 px-4">Kategori</th>
                    <th className="py-3.5 px-4">Departemen</th>
                    <th className="py-3.5 px-4 text-right">Jumlah</th>
                    <th className="py-3.5 px-4">Cluster</th>
                    {isAdmin && <th className="py-3.5 px-4 text-center">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={isAdmin ? 10 : 9} className="py-8 text-center text-sm text-slate-400">
                        Memuat data barang keluar...
                      </td>
                    </tr>
                  ) : (data?.transactions ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 10 : 9} className="py-8 text-center text-sm text-slate-400">
                        Tidak ada data barang keluar yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    data?.transactions.map((trx) => (
                      <tr key={trx.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono text-xs font-semibold">
                          {trx.transactionCode}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {new Date(trx.date).toLocaleDateString('id-ID')}
                        </td>
                        <td className="py-3 px-4 text-xs">{trx.monthLabel}</td>
                        <td className="py-3 px-4 font-mono text-xs">{trx.itemCode}</td>
                        <td className="py-3 px-4 font-medium">{trx.item.itemName}</td>
                        <td className="py-3 px-4 text-xs text-slate-500">{trx.item.category}</td>
                        <td className="py-3 px-4 text-xs">{trx.department}</td>
                        <td className="py-3 px-4 text-right font-semibold">
                          {trx.quantityOut}{' '}
                          <span className="text-xs font-normal text-slate-400">{trx.item.unit}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getBadgeStyle(
                              trx.item.clusterLabel
                            )}`}
                          >
                            {trx.item.clusterLabel}
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-4 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => openEditModal(trx)}
                                title="Edit data barang keluar"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDelete(trx)}
                                title="Hapus data barang keluar"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Bar */}
            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-3">
                <span>
                  Menampilkan <strong>{startIndex}</strong>–<strong>{endIndex}</strong> dari{' '}
                  <strong>{totalItems}</strong> data barang keluar
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value={15}>15 / halaman</option>
                  <option value={25}>25 / halaman</option>
                  <option value={50}>50 / halaman</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Sebelumnya
                </button>

                <span className="px-3 py-1.5 font-semibold text-slate-800">
                  Halaman {page} / {totalPages}
                </span>

                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none"
                >
                  Berikutnya
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </section>
        </div>

      {/* Modal Create / Edit Transaksi */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full shadow-xl border border-slate-200 p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingTrx ? `Edit Barang Keluar ${editingTrx.transactionCode}` : 'Tambah Barang Keluar Baru'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              {!editingTrx && (
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">
                    ID Barang Keluar (opsional, otomatis jika kosong)
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="Contoh: NOV-0250"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Periode Bulan</label>
                  <SearchableSelect
                    options={monthOptions}
                    value={formMonth}
                    onChange={setFormMonth}
                    searchPlaceholder="Cari bulan..."
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block font-semibold text-slate-700">Barang</label>
                <SearchableSelect
                  options={itemOptions}
                  value={formItemCode}
                  onChange={setFormItemCode}
                  placeholder="Pilih barang..."
                  searchPlaceholder="Cari kode atau nama barang..."
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Departemen</label>
                  <SearchableSelect
                    options={deptOptions}
                    value={formDept}
                    onChange={setFormDept}
                    searchPlaceholder="Cari departemen..."
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700">Jumlah</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={formQty}
                    onChange={(e) => setFormQty(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-medium hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
