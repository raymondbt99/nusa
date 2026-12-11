'use client';

import React, { useCallback, useEffect, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { useToast } from '@/components/ToastProvider';
import { Plus, Pencil, Trash2, X, Users } from 'lucide-react';

interface CurrentUser {
  id: string;
  name: string;
  role: 'USER' | 'ADMIN';
}

interface UserRecord {
  id: string;
  name: string;
  role: 'USER' | 'ADMIN';
  createdAt: string;
  updatedAt: string;
}

export default function UsersManagementClient({ user }: { user: CurrentUser }) {
  const { showSuccess, showError } = useToast();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [formName, setFormName] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<'USER' | 'ADMIN'>('USER');

  const fetchUsers = useCallback(async () => {
    const res = await fetch('/api/users');
    if (res.ok) {
      const json = await res.json();
      setUsers(json.users ?? []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/users')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { users?: UserRecord[] } | null) => {
        if (active && json?.users) setUsers(json.users);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openCreateModal = () => {
    setEditingUser(null);
    setFormName('');
    setFormPassword('');
    setFormRole('USER');
    setModalOpen(true);
  };

  const openEditModal = (u: UserRecord) => {
    setEditingUser(u);
    setFormName(u.name);
    setFormPassword('');
    setFormRole(u.role);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const url = editingUser ? `/api/users/${editingUser.id}` : '/api/users';
      const method = editingUser ? 'PATCH' : 'POST';
      const payload = editingUser
        ? {
            role: formRole,
            ...(formPassword.trim() ? { password: formPassword } : {}),
          }
        : {
            name: formName.trim(),
            password: formPassword,
            role: formRole,
          };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json?.message ?? 'Gagal menyimpan user.';
        setErrorMessage(msg);
        showError(msg, 'Simpan User Gagal');
        return;
      }

      setModalOpen(false);
      await fetchUsers();
      const okMsg = editingUser
        ? `User "${editingUser.name}" berhasil diperbarui.`
        : `User baru "${json?.user?.name ?? formName}" berhasil ditambahkan.`;
      setStatusMessage(okMsg);
      showSuccess(okMsg, editingUser ? 'User Diperbarui' : 'User Ditambahkan');
    } catch {
      showError('Terjadi kesalahan jaringan saat menyimpan user.', 'Simpan User Gagal');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (u: UserRecord) => {
    if (!window.confirm(`Hapus user "${u.name}" (${u.role})?`)) {
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    const res = await fetch(`/api/users/${u.id}`, { method: 'DELETE' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json?.message ?? 'Gagal menghapus user.';
      setErrorMessage(msg);
      showError(msg, 'Hapus User Gagal');
      return;
    }
    await fetchUsers();
    const okMsg = `User "${u.name}" berhasil dihapus.`;
    setStatusMessage(okMsg);
    showSuccess(okMsg, 'User Dihapus');
  };

  return (
    <main className="p-6 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
          <header className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                <Users className="w-6 h-6 text-indigo-600" />
                Manajemen User
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Kelola akun pengguna dan hak akses role (User &amp; Admin)
              </p>
            </div>

            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition self-start sm:self-center"
            >
              <Plus className="w-4 h-4" />
              Tambah User
            </button>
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

          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-3.5 px-4">Nama Pengguna</th>
                    <th className="py-3.5 px-4">Role</th>
                    <th className="py-3.5 px-4">Dibuat Pada</th>
                    <th className="py-3.5 px-4 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-sm text-slate-400">
                        Memuat daftar user...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-sm text-slate-400">
                        Belum ada user terdaftar.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const isSelf = u.id === user.id;
                      return (
                        <tr key={u.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-semibold capitalize">
                            {u.name}
                            {isSelf && (
                              <span className="ml-2 text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                Anda
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                u.role === 'ADMIN'
                                  ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                                  : 'bg-slate-100 text-slate-700 border-slate-300'
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500">
                            {new Date(u.createdAt).toLocaleString('id-ID')}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => openEditModal(u)}
                                title="Edit role / reset password"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDelete(u)}
                                disabled={isSelf}
                                title={isSelf ? 'Tidak dapat menghapus akun sendiri' : 'Hapus user'}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition disabled:opacity-30 disabled:pointer-events-none"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

      {/* Modal Tambah / Edit User */}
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
                {editingUser ? `Edit User "${editingUser.name}"` : 'Tambah User Baru'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="block font-semibold text-slate-700">Nama Pengguna</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingUser)}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: budi"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-semibold text-slate-700">
                  {editingUser ? 'Password Baru (kosongkan jika tidak diubah)' : 'Password'}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  minLength={4}
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  placeholder="Minimal 4 karakter"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-semibold text-slate-700">Role</label>
                <SearchableSelect
                  options={[
                    { value: 'USER', label: 'USER', hint: 'Lihat Dashboard & Barang Keluar' },
                    { value: 'ADMIN', label: 'ADMIN', hint: 'Akses Penuh' },
                  ]}
                  value={formRole}
                  onChange={(val) => setFormRole(val as 'USER' | 'ADMIN')}
                  searchPlaceholder="Cari role..."
                />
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
