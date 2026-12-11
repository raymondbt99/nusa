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

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
      return NextResponse.json(
        { message: 'Format file harus .xlsx atau .xls.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(Buffer.from(arrayBuffer), { type: 'buffer' });

    const hasKmeans = workbook.SheetNames.includes('Dataset KMeans');
    const hasTrx = workbook.SheetNames.includes('Detail Transaksi');
    if (!hasKmeans && !hasTrx) {
      return NextResponse.json(
        {
          message:
            'Sheet tidak sesuai. File harus memiliki sheet "Dataset KMeans" atau "Detail Transaksi".',
        },
        { status: 400 }
      );
    }

    let importedItems = 0;
    let importedTransactions = 0;
    let detectedAnomalies = 0;

    // 1. Proses Sheet "Dataset KMeans" jika tersedia (batched)
    if (hasKmeans) {
      const sheet = workbook.Sheets['Dataset KMeans'];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

      if (rows.length > 0) {
        const headers = Object.keys(rows[0]);
        const missing = [
          'Kode Barang',
          'Nama Barang',
          'September 2026',
          'Oktober 2026',
          'November 2026',
        ].filter((col) => !headers.includes(col));
        if (missing.length > 0) {
          return NextResponse.json(
            { message: `Kolom wajib di sheet "Dataset KMeans" kurang: ${missing.join(', ')}` },
            { status: 400 }
          );
        }
      }

      const validRows = rows.filter((r) => Boolean(r['Kode Barang']));
      const ITEM_CHUNK = 10;
      for (let i = 0; i < validRows.length; i += ITEM_CHUNK) {
        const chunk = validRows.slice(i, i + ITEM_CHUNK);
        await Promise.all(
          chunk.map((row) => {
            const itemCode = String(row['Kode Barang']).trim();
            const rawSep = Number(row['September 2026'] ?? 0);
            const rawOct = Number(row['Oktober 2026'] ?? 0);
            const rawNov = Number(row['November 2026'] ?? 0);
            const freqSep = Number.isFinite(rawSep) ? Math.trunc(rawSep) : 0;
            const freqOct = Number.isFinite(rawOct) ? Math.trunc(rawOct) : 0;
            const freqNov = Number.isFinite(rawNov) ? Math.trunc(rawNov) : 0;

            return prisma.inventoryItem.upsert({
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
          })
        );
        importedItems += chunk.length;
      }
    }

    // 2. Proses Sheet "Detail Transaksi" jika tersedia (batched)
    if (hasTrx) {
      const sheet = workbook.Sheets['Detail Transaksi'];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

      if (rows.length > 0) {
        const headers = Object.keys(rows[0]);
        const missing = ['Kode Barang', 'Tanggal', 'Jumlah Keluar'].filter(
          (col) => !headers.includes(col)
        );
        if (!headers.includes('Periode') && !headers.includes('Bulan')) {
          missing.push('Periode/Bulan');
        }
        if (missing.length > 0) {
          return NextResponse.json(
            { message: `Kolom wajib di sheet "Detail Transaksi" kurang: ${missing.join(', ')}` },
            { status: 400 }
          );
        }
      }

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

      const validTrxRows = rows.filter((r) => Boolean(r['Kode Barang']));

      // Pastikan semua master barang tersedia dalam 1x query createMany
      const itemMetaMap = new Map<string, { itemName: string; category: string; unit: string }>();
      for (const row of validTrxRows) {
        const code = String(row['Kode Barang']).trim();
        if (!itemMetaMap.has(code)) {
          itemMetaMap.set(code, {
            itemName: String(row['Nama Barang'] ?? code).trim(),
            category: String(row['Kategori'] ?? 'Umum').trim(),
            unit: String(row['Satuan'] ?? 'Pcs').trim(),
          });
        }
      }

      const existingItems = await prisma.inventoryItem.findMany({
        where: { itemCode: { in: Array.from(itemMetaMap.keys()) } },
        select: { itemCode: true },
      });
      const existingSet = new Set(existingItems.map((it) => it.itemCode));
      const missingItems = Array.from(itemMetaMap.entries())
        .filter(([code]) => !existingSet.has(code))
        .map(([itemCode, meta]) => ({
          itemCode,
          itemName: meta.itemName,
          category: meta.category,
          unit: meta.unit,
        }));

      if (missingItems.length > 0) {
        await prisma.inventoryItem.createMany({
          data: missingItems,
          skipDuplicates: true,
        });
      }

      const TRX_CHUNK = 20;
      for (let i = 0; i < validTrxRows.length; i += TRX_CHUNK) {
        const chunk = validTrxRows.slice(i, i + TRX_CHUNK);
        await Promise.all(
          chunk.map((row, offset) => {
            const idx = i + offset;
            const itemCode = String(row['Kode Barang']).trim();
            const monthLabel = String(row['Bulan'] ?? row['Periode'] ?? '').trim();
            const rawQty = Number(row['Jumlah Keluar'] ?? 0);
            const quantityOut = Number.isFinite(rawQty) ? Math.trunc(rawQty) : 0;
            const department = String(
              row['Unit/Bagian'] ?? row['Departemen Peminta'] ?? '-'
            ).trim();
            const transactionType = String(row['Jenis Transaksi'] ?? 'Pengeluaran').trim();
            const date = parseExcelDate(row['Tanggal']);
            const hasAnomaly = quantityOut <= 0;
            if (hasAnomaly) detectedAnomalies++;

            const prefix = monthLabel ? monthLabel.slice(0, 3).toUpperCase() : 'TRX';
            const transactionCode = row['ID Transaksi']
              ? String(row['ID Transaksi']).trim()
              : `${prefix}-${String(idx + 1).padStart(4, '0')}`;

            return prisma.transactionLog.upsert({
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
          })
        );
        importedTransactions += chunk.length;
      }

      // 3. Sinkronisasi otomatis frekuensi bulanan dengan 1x groupBy
      const grouped = await prisma.transactionLog.groupBy({
        by: ['itemCode', 'monthLabel'],
        _count: { id: true },
      });

      const freqByItem = new Map<string, { sep: number; oct: number; nov: number }>();
      for (const g of grouped) {
        const current = freqByItem.get(g.itemCode) ?? { sep: 0, oct: 0, nov: 0 };
        if (g.monthLabel.includes('September')) current.sep += g._count.id;
        else if (g.monthLabel.includes('Oktober')) current.oct += g._count.id;
        else if (g.monthLabel.includes('November')) current.nov += g._count.id;
        freqByItem.set(g.itemCode, current);
      }

      const freqEntries = Array.from(freqByItem.entries());
      const SYNC_CHUNK = 10;
      for (let i = 0; i < freqEntries.length; i += SYNC_CHUNK) {
        const chunk = freqEntries.slice(i, i + SYNC_CHUNK);
        await Promise.all(
          chunk.map(([itemCode, counts]) =>
            prisma.inventoryItem.update({
              where: { itemCode },
              data: {
                freqSep: counts.sep,
                freqOct: counts.oct,
                freqNov: counts.nov,
                totalFreq3Months: counts.sep + counts.oct + counts.nov,
              },
            })
          )
        );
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
