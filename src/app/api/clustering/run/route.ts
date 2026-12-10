import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { runKMeansClustering } from '@/lib/kmeans';
import { getSessionUser } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    if (user.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Hanya admin yang dapat menjalankan K-Means.' }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const useStandardize = Boolean(body?.useStandardize ?? false);

    const items = await prisma.inventoryItem.findMany({
      orderBy: { itemCode: 'asc' },
    });

    if (items.length < 3) {
      return NextResponse.json(
        { message: 'Minimal dibutuhkan 3 data barang untuk clustering K=3.' },
        { status: 400 }
      );
    }

    const result = runKMeansClustering(items, {
      k: 3,
      useStandardize,
      maxIterations: 100,
    });

    await prisma.$transaction([
      ...result.items.map((item) =>
        prisma.inventoryItem.update({
          where: { id: item.id },
          data: {
            totalFreq3Months: item.totalFreq3Months,
            clusterIndex: item.clusterIndex,
            clusterLabel: item.clusterLabel,
            distanceToCentroid: item.distanceToCentroid,
            silhouetteValue: item.silhouetteValue,
          },
        })
      ),
      prisma.clusteringRun.create({
        data: {
          kValue: result.k,
          useStandardize: result.useStandardize,
          iterations: result.iterations,
          isConverged: result.isConverged,
          silhouetteScore: result.silhouetteScore,
          centroids: JSON.parse(JSON.stringify(result.centroids)),
          totalItems: result.items.length,
        },
      }),
    ]);

    return NextResponse.json({
      status: 'success',
      data: result,
    });
  } catch (error) {
    console.error('Error menjalankan K-Means:', error);
    return NextResponse.json(
      { status: 'error', message: 'Gagal menjalankan clustering K-Means' },
      { status: 500 }
    );
  }
}
