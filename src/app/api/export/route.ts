import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const [items, latestRun, anomalyLogs] = await Promise.all([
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
    ]);

    const workbook = XLSX.utils.book_new();

    const segmentationRows = items.map((item) => ({
      'Kode Barang': item.itemCode,
      'Nama Barang': item.itemName,
      Kategori: item.category,
      Satuan: item.unit,
      'September 2026': item.freqSep,
      'Oktober 2026': item.freqOct,
      'November 2026': item.freqNov,
      'Total 3 Bulan': item.totalFreq3Months,
      Cluster: item.clusterLabel,
      'Jarak Centroid': item.distanceToCentroid ?? '-',
      'Silhouette Value': item.silhouetteValue ?? '-',
    }));
    const segSheet = XLSX.utils.json_to_sheet(segmentationRows);
    XLSX.utils.book_append_sheet(workbook, segSheet, 'Hasil Segmentasi');

    const centroids = Array.isArray(latestRun?.centroids)
      ? (latestRun.centroids as Array<{
          label: string;
          sep: number;
          oct: number;
          nov: number;
          avgTotal3Months: number;
          memberCount: number;
        }>)
      : [];
    const centroidRows = centroids.map((c) => ({
      Cluster: c.label,
      'Centroid Sep': c.sep,
      'Centroid Okt': c.oct,
      'Centroid Nov': c.nov,
      'Rata-rata Total 3 Bulan': c.avgTotal3Months,
      'Jumlah Item': c.memberCount,
    }));
    const centroidSheet = XLSX.utils.json_to_sheet(centroidRows);
    XLSX.utils.book_append_sheet(workbook, centroidSheet, 'Ringkasan Centroid');

    const anomalyRows = anomalyLogs.map((log) => ({
      'ID Transaksi': log.transactionCode,
      'Kode Barang': log.itemCode,
      'Nama Barang': log.item?.itemName ?? '-',
      Bulan: log.monthLabel,
      'Jumlah Keluar': log.quantityOut,
      'Unit/Bagian': log.department,
    }));
    const anomalySheet = XLSX.utils.json_to_sheet(anomalyRows);
    XLSX.utils.book_append_sheet(workbook, anomalySheet, 'Audit Anomali');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="Laporan_KMeans_Inventaris.xlsx"',
      },
    });
  } catch (error) {
    console.error('Export error:', error);
    return NextResponse.json(
      { status: 'error', message: 'Gagal mengekspor laporan Excel' },
      { status: 500 }
    );
  }
}
