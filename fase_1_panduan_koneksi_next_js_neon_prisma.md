# 🚀 Fase 1: Koneksi Next.js + Neon (PostgreSQL) + Prisma ORM

Dokumen ini berfokus khusus pada **tahap pertama** pengembangan: menyiapkan proyek **Next.js**, menghubungkannya ke database serverless **Neon (PostgreSQL)** menggunakan **Prisma ORM**, membuat tabel dari struktur dataset inventaris (`Dataset KMeans` & `Detail Transaksi`), serta melakukan _seeding_ (pengisian data awal) dari file Excel.

---

## 🎯 Target Capaian Fase 1

1. Proyek Next.js (TypeScript + App Router) berjalan di lokal.
2. Database Neon PostgreSQL aktif dan terhubung melalui `.env`.
3. Skema database (`prisma/schema.prisma`) berhasil di-push ke Neon dan dapat dilihat di **Prisma Studio** / **Neon Console**.
4. Data awal dari `Dataset_KMeans_Frekuensi_Transaksi.xlsx` (20 item barang & 246 detail transaksi) berhasil masuk ke Neon tanpa duplikasi.

---

## 📋 Langkah 1: Inisialisasi Proyek Next.js & Instalasi Package

Jalankan perintah berikut di terminal Anda:

```bash
# 1. Buat proyek Next.js baru
npx create-next-app@latest inventory-kmeans --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"

# 2. Masuk ke folder proyek
cd inventory-kmeans

# 3. Install Prisma, Prisma Client, dan library pembaca Excel (xlsx)
npm install @prisma/client xlsx
npm install -D prisma tsx
```

---

## ☁️ Langkah 2: Setup Database di Neon (PostgreSQL)

1. Buka [console.neon.tech](https://console.neon.tech) dan buat **Project** baru (misal: `nusa`).
2. Di halaman **Dashboard / Connection Details**, salin **Connection String** PostgreSQL Anda. Formatnya terlihat seperti ini:
   ```text
   postgresql://neondb_owner:npg_rzt4CLsbVaX6@ep-summer-snow-bdtr9qqz-pooler.c-8.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```
3. Buat atau buka file `.env` di root proyek Next.js Anda, lalu tempelkan:
   ```env
   DATABASE_URL="postgresql://neondb_owner:npg_rzt4CLsbVaX6@ep-summer-snow-bdtr9qqz-pooler.c-8.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
   ```
   _(Pastikan file `.env` sudah tercatat di dalam `.gitignore` agar kredensial tidak terunggah ke GitHub)._

---

## 🗄️ Langkah 3: Konfigurasi Prisma & Skema Database

Inisialisasi Prisma di proyek Anda:

```bash
npx prisma init
```

Ganti isi file `prisma/schema.prisma` dengan skema yang sudah disesuaikan untuk menampung sheet **`Dataset KMeans`** (master barang & frekuensi bulanan) dan sheet **`Detail Transaksi`** (log transaksi):

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum FrequencyCluster {
  TINGGI
  SEDANG
  RENDAH
  UNASSIGNED
}

// Tabel Master & Rekap Frekuensi (dari sheet "Dataset KMeans")
model InventoryItem {
  id                  String            @id @default(cuid())
  itemCode            String            @unique // Contoh: ATK001, OPS005
  itemName            String            // Contoh: Kertas HVS A4 80 gsm
  category            String            // ATK, Kebersihan, Operasional
  unit                String            // Rim, Pcs, Pack, Box, Roll, Botol, Galon

  // Frekuensi transaksi per bulan (hasil hitung jumlah baris transaksi)
  freqSep             Int               @default(0)
  freqOct             Int               @default(0)
  freqNov             Int               @default(0)
  totalFreq3Months    Int               @default(0)

  // Kolom untuk hasil K-Means (diisi pada Fase 2)
  clusterLabel        FrequencyCluster  @default(UNASSIGNED)
  distanceToCentroid  Float?

  transactions        TransactionLog[]
  createdAt           DateTime          @default(now())
  updatedAt           DateTime          @updatedAt
}

// Tabel Log Transaksi Mentah (dari sheet "Detail Transaksi")
model TransactionLog {
  id              String        @id @default(cuid())
  transactionCode String        @unique // Contoh: TRX-0001
  date            DateTime
  monthLabel      String        // "September 2026", "Oktober 2026", "November 2026"
  transactionType String        @default("Pengeluaran")
  quantityOut     Int           // Jumlah Keluar
  department      String        // Unit/Bagian peminta
  hasAnomaly      Boolean       @default(false) // Penanda jika quantityOut <= 0

  itemCode        String
  item            InventoryItem @relation(fields: [itemCode], references: [itemCode], onDelete: Cascade)

  createdAt       DateTime      @default(now())

  @@index([itemCode])
  @@index([monthLabel])
}
```

### Sinkronkan Skema ke Neon:

```bash
# Push skema ke Neon PostgreSQL
npx prisma db push

# Generate Prisma Client
npx prisma generate
```

---

## 🔌 Langkah 4: Membuat Singleton Prisma Client (`src/lib/prisma.ts`)

Agar Next.js tidak membuat koneksi berlebihan (_too many connections_) ke Neon saat mode _development_ (_hot reload_), buat file `src/lib/prisma.ts`:

```typescript
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ["query", "error", "warn"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
```

---

## 🌱 Langkah 5: Script Seeding Data Awal dari Excel (`prisma/seed.ts`)

Letakkan file `Dataset_KMeans_Frekuensi_Transaksi.xlsx` di dalam folder `prisma/data/` (atau root proyek), lalu buat file `prisma/seed.ts` untuk memasukkan data awal ke Neon menggunakan `upsert` agar aman dijalankan berulang kali tanpa duplikasi:

```typescript
import { PrismaClient } from "@prisma/client";
import * as XLSX from "xlsx";
import path from "path";

const prisma = new PrismaClient();

async function main() {
  const filePath = path.join(
    process.cwd(),
    "Dataset_KMeans_Frekuensi_Transaksi.xlsx",
  );
  const workbook = XLSX.readFile(filePath);

  // 1. Baca Sheet "Dataset KMeans"
  const kmeansSheet = workbook.Sheets["Dataset KMeans"];
  const itemsData = XLSX.utils.sheet_to_json<Record<string, any>>(kmeansSheet);

  console.log(`Memasukkan ${itemsData.length} data master barang ke Neon...`);

  for (const row of itemsData) {
    const itemCode = String(row["Kode Barang"]).trim();
    const freqSep = Number(row["September 2026"] || 0);
    const freqOct = Number(row["Oktober 2026"] || 0);
    const freqNov = Number(row["November 2026"] || 0);

    await prisma.inventoryItem.upsert({
      where: { itemCode },
      update: {
        itemName: String(row["Nama Barang"]).trim(),
        category: String(row["Kategori"]).trim(),
        unit: String(row["Satuan"]).trim(),
        freqSep,
        freqOct,
        freqNov,
        totalFreq3Months: freqSep + freqOct + freqNov,
      },
      create: {
        itemCode,
        itemName: String(row["Nama Barang"]).trim(),
        category: String(row["Kategori"]).trim(),
        unit: String(row["Satuan"]).trim(),
        freqSep,
        freqOct,
        freqNov,
        totalFreq3Months: freqSep + freqOct + freqNov,
      },
    });
  }

  // 2. Baca Sheet "Detail Transaksi"
  const trxSheet = workbook.Sheets["Detail Transaksi"];
  const trxData = XLSX.utils.sheet_to_json<Record<string, any>>(trxSheet);

  console.log(`Memasukkan ${trxData.length} detail transaksi ke Neon...`);

  for (const row of trxData) {
    const transactionCode = String(row["ID Transaksi"]).trim();
    const quantityOut = Number(row["Jumlah Keluar"] || 0);
    const rawDate = row["Tanggal"];
    const parsedDate =
      typeof rawDate === "number"
        ? new Date(Math.round((rawDate - 25569) * 86400 * 1000))
        : new Date(String(rawDate));

    await prisma.transactionLog.upsert({
      where: { transactionCode },
      update: {
        date: parsedDate,
        monthLabel: String(row["Bulan"]).trim(),
        transactionType: String(row["Jenis Transaksi"] || "Pengeluaran").trim(),
        quantityOut,
        department: String(row["Unit/Bagian"]).trim(),
        hasAnomaly: quantityOut <= 0,
        itemCode: String(row["Kode Barang"]).trim(),
      },
      create: {
        transactionCode,
        date: parsedDate,
        monthLabel: String(row["Bulan"]).trim(),
        transactionType: String(row["Jenis Transaksi"] || "Pengeluaran").trim(),
        quantityOut,
        department: String(row["Unit/Bagian"]).trim(),
        hasAnomaly: quantityOut <= 0,
        itemCode: String(row["Kode Barang"]).trim(),
      },
    });
  }

  console.log("✅ Seeding selesai! Data berhasil tersimpan di Neon.");
}

main()
  .catch((e) => {
    console.error("❌ Error saat seeding:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

Tambahkan konfigurasi seed di `package.json`:

```json
{
  "prisma": {
    "seed": "tsx prisma/seed.ts"
  }
}
```

Jalankan perintah seeding dan verifikasi hasilnya:

```bash
# Jalankan script seed
npx prisma db seed

# Buka Prisma Studio di browser untuk mengecek isi database Neon secara visual
npx prisma studio
```

---

## ✅ Langkah 6: Uji Koneksi Lewat API Route Next.js (`src/app/api/health/route.ts`)

Buat endpoint sederhana untuk memastikan aplikasi Next.js dapat membaca data dari Neon:

```typescript
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const totalItems = await prisma.inventoryItem.count();
    const totalTransactions = await prisma.transactionLog.count();
    const anomalies = await prisma.transactionLog.count({
      where: { hasAnomaly: true },
    });

    return NextResponse.json({
      status: "connected",
      database: "Neon PostgreSQL",
      summary: {
        totalItems, // Harus bernilai 20
        totalTransactions, // Harus bernilai 246
        anomalies, // Harus bernilai 3 (ATK011)
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        message: "Gagal terhubung ke database Neon",
        detail: String(error),
      },
      { status: 500 },
    );
  }
}
```

Jalankan server dengan `npm run dev`, lalu buka `http://localhost:3000/api/health`. Jika muncul JSON dengan `totalItems: 20`, `totalTransactions: 246`, dan `anomalies: 3`, berarti koneksi Next.js + Neon + Prisma Anda sudah 100% berhasil!

---

## 🚦 Checklist Sebelum Lanjut ke Fase 2 (Algoritma K-Means)

- [ ] `npx prisma db push` berjalan tanpa error.
- [ ] `npx prisma db seed` sukses memasukkan 20 barang dan 246 transaksi.
- [ ] Endpoint `/api/health` mengembalikan status `connected`.
