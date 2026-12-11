import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ itemCode: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    const { itemCode } = await context.params;
    const decodedCode = decodeURIComponent(itemCode);

    const [item, transactions] = await Promise.all([
      prisma.inventoryItem.findUnique({
        where: { itemCode: decodedCode },
      }),
      prisma.transactionLog.findMany({
        where: { itemCode: decodedCode },
        orderBy: [{ date: 'desc' }, { transactionCode: 'asc' }],
      }),
    ]);

    if (!item) {
      return NextResponse.json(
        { message: `Barang dengan kode ${decodedCode} tidak ditemukan.` },
        { status: 404 }
      );
    }

    return NextResponse.json({ item, transactions });
  } catch (error) {
    return NextResponse.json(
      { message: 'Gagal memuat riwayat transaksi barang', detail: String(error) },
      { status: 500 }
    );
  }
}
