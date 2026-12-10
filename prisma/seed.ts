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
  const itemsData = XLSX.utils.sheet_to_json<Record<string, unknown>>(kmeansSheet);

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

  // Bersihkan entri invalid jika sebelumnya sempat ter-seed dengan key "undefined"
  await prisma.transactionLog.deleteMany({
    where: { transactionCode: "undefined" },
  });

  // 2. Baca Sheet "Detail Transaksi"
  const trxSheet = workbook.Sheets["Detail Transaksi"];
  const trxData = XLSX.utils.sheet_to_json<Record<string, unknown>>(trxSheet);

  console.log(`Memasukkan ${trxData.length} detail transaksi ke Neon...`);

  const CHUNK_SIZE = 20;
  for (let i = 0; i < trxData.length; i += CHUNK_SIZE) {
    const chunk = trxData.slice(i, i + CHUNK_SIZE);
    await Promise.all(
      chunk.map((row, offset) => {
        const index = i + offset;
        const rawId = row["ID Transaksi"];
        const transactionCode = rawId
          ? String(rawId).trim()
          : `TRX-${String(index + 1).padStart(4, "0")}`;
        const quantityOut = Number(row["Jumlah Keluar"] ?? 0);
        const rawDate = row["Tanggal"];
        const parsedDate =
          typeof rawDate === "number"
            ? new Date(Math.round((rawDate - 25569) * 86400 * 1000))
            : new Date(String(rawDate));
        const monthLabel = String(row["Periode"] ?? row["Bulan"] ?? "").trim();
        const department = String(
          row["Departemen Peminta"] ?? row["Unit/Bagian"] ?? "",
        ).trim();

        return prisma.transactionLog.upsert({
          where: { transactionCode },
          update: {
            date: parsedDate,
            monthLabel,
            transactionType: String(
              row["Jenis Transaksi"] || "Pengeluaran",
            ).trim(),
            quantityOut,
            department,
            hasAnomaly: quantityOut <= 0,
            itemCode: String(row["Kode Barang"]).trim(),
          },
          create: {
            transactionCode,
            date: parsedDate,
            monthLabel,
            transactionType: String(
              row["Jenis Transaksi"] || "Pengeluaran",
            ).trim(),
            quantityOut,
            department,
            hasAnomaly: quantityOut <= 0,
            itemCode: String(row["Kode Barang"]).trim(),
          },
        });
      }),
    );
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
