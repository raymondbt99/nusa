import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';

function parseExcelDate(rawDate: unknown): Date {
  if (typeof rawDate === 'number') {
    return new Date(Math.round((rawDate - 25569) * 86400 * 1000));
  }
  const parsed = new Date(String(rawDate));
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    if (user.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Hanya admin yang dapat mengimpor data.' }, { status: 403 });
    }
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

        const prefix = monthLabel ? monthLabel.slice(0, 3).toUpperCase() : 'TRX';
        const transactionCode = row['ID Transaksi']
          ? String(row['ID Transaksi']).trim()
          : `${prefix}-${String(i + 1).padStart(4, '0')}`;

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
