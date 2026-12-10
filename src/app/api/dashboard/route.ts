import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const [items, latestRun, anomalyLogs, totalTransactions] = await Promise.all([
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
      prisma.transactionLog.count(),
    ]);

    const counts = {
      TINGGI: items.filter((i) => i.clusterLabel === 'TINGGI').length,
      SEDANG: items.filter((i) => i.clusterLabel === 'SEDANG').length,
      RENDAH: items.filter((i) => i.clusterLabel === 'RENDAH').length,
      UNASSIGNED: items.filter((i) => i.clusterLabel === 'UNASSIGNED').length,
    };

    return NextResponse.json({
      items,
      latestRun,
      anomalyLogs,
      summary: {
        totalItems: items.length,
        totalTransactions,
        totalAnomalies: anomalyLogs.length,
        counts,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { message: 'Gagal memuat data dashboard', detail: String(error) },
      { status: 500 }
    );
  }
}
