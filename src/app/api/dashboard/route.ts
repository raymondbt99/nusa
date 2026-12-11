import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    const [items, recentRuns, totalTransactions, departmentGroups] = await Promise.all([
      prisma.inventoryItem.findMany({
        orderBy: [{ totalFreq3Months: 'desc' }, { itemCode: 'asc' }],
      }),
      prisma.clusteringRun.findMany({
        orderBy: { executedAt: 'desc' },
        take: 5,
      }),
      prisma.transactionLog.count(),
      prisma.transactionLog.groupBy({
        by: ['department'],
        _count: { id: true },
        _sum: { quantityOut: true },
        orderBy: { _count: { id: 'desc' } },
      }),
    ]);

    const latestRun = recentRuns[0] ?? null;

    const counts = {
      TINGGI: items.filter((i) => i.clusterLabel === 'TINGGI').length,
      SEDANG: items.filter((i) => i.clusterLabel === 'SEDANG').length,
      RENDAH: items.filter((i) => i.clusterLabel === 'RENDAH').length,
      UNASSIGNED: items.filter((i) => i.clusterLabel === 'UNASSIGNED').length,
    };

    const departmentStats = departmentGroups.map((g) => ({
      department: g.department,
      transactionCount: g._count.id,
      totalQuantity: g._sum.quantityOut ?? 0,
    }));

    return NextResponse.json({
      items,
      latestRun,
      recentRuns,
      departmentStats,
      summary: {
        totalItems: items.length,
        totalTransactions,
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
