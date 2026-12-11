# 💻 Panduan Menjalankan Proyek di Komputer Lain (CMD VS Code)

Panduan ini berisi urutan perintah di **Command Prompt (CMD)** pada terminal **VS Code** untuk menjalankan proyek **PT Nusa Sarana Indonesia — Segmentasi Frekuensi Barang Keluar (K-Means)** di komputer baru.

---

## ✅ Prasyarat di Komputer Baru

1. **Node.js** (disarankan versi 20 LTS atau lebih baru) sudah terpasang. Cek di CMD:
   ```cmd
   node -v
   npm -v
   ```
2. **Git** sudah terpasang (jika mengambil kode dari GitHub).
3. Pastikan terminal VS Code berada di mode **Command Prompt (cmd)** (klik ikon panah `v` di sebelah tanda `+` pada panel Terminal VS Code → pilih **Command Prompt**).

---

## 🚀 Langkah-Langkah di CMD VS Code

### 1. Clone Repository & Masuk ke Folder `inventory-kmeans`

```cmd
git clone <URL_REPOSITORY_GITHUB_ANDA>
cd inventory-kmeans
```

> **Catatan:** Karena file `.env` dan konfigurasi database Neon sudah tersedia, Anda tidak perlu membuat file `.env` baru atau menjalankan `npx prisma db push` / `npx prisma db seed` ulang.

### 2. Install Dependencies

```cmd
npm install
```

Perintah ini akan mengunduh `node_modules` yang dibutuhkan serta otomatis menyiapkan Prisma Client melalui script `postinstall` di `package.json`.

### 3. Jalankan Server Lokal

```cmd
npm run dev
```

Jika berhasil, buka browser dan akses:

- **`http://localhost:3000`** (otomatis diarahkan ke `/login`)
- Login awal Admin: **Nama Pengguna:** `rika` | **Password:** `123456`

---

## 🛠️ Catatan Tambahan

- **Port 3000 sedang dipakai aplikasi lain**: jalankan di port lain, misalnya:
  ```cmd
  npm run dev -- -p 3001
  ```
- **Build produksi di lokal**:
  ```cmd
  npm run build
  npm run start
  ```
  _(Pastikan `npm run dev` sudah dihentikan dengan `Ctrl + C` sebelum menjalankan `npm run build` di Windows agar file engine Prisma tidak terkunci)._
