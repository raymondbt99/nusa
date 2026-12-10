import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { syncItemFrequency } from '@/lib/syncItemFrequency';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    if (user.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Hanya admin yang dapat mengubah transaksi.' }, { status: 403 });
    }

    const { id } = await context.params;
    const existing = await prisma.transactionLog.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ message: 'Transaksi tidak ditemukan.' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const itemCode = String(body?.itemCode ?? existing.itemCode).trim();
    const monthLabel = String(body?.monthLabel ?? existing.monthLabel).trim();
    const department = String(body?.department ?? existing.department).trim();
    const quantityOut =
      body?.quantityOut !== undefined ? Number(body.quantityOut) : existing.quantityOut;
    const parsedDate = body?.date ? new Date(String(body.date)) : existing.date;

    if (isNaN(parsedDate.getTime()) || Number.isNaN(quantityOut)) {
      return NextResponse.json({ message: 'Tanggal atau jumlah tidak valid.' }, { status: 400 });
    }

    const updated = await prisma.transactionLog.update({
      where: { id },
      data: {
        itemCode,
        monthLabel,
        department,
        quantityOut,
        hasAnomaly: quantityOut <= 0,
        date: parsedDate,
      },
      include: {
        item: {
          select: {
            itemName: true,
            category: true,
            unit: true,
            clusterLabel: true,
          },
        },
      },
    });

    await syncItemFrequency(existing.itemCode);
    if (itemCode !== existing.itemCode) {
      await syncItemFrequency(itemCode);
    }

    return NextResponse.json({ status: 'success', data: updated });
  } catch (error) {
    console.error('Error updating transaction:', error);
    return NextResponse.json({ message: 'Gagal memperbarui transaksi.' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    if (user.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Hanya admin yang dapat menghapus transaksi.' }, { status: 403 });
    }

    const { id } = await context.params;
    const existing = await prisma.transactionLog.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ message: 'Transaksi tidak ditemukan.' }, { status: 404 });
    }

    await prisma.transactionLog.delete({ where: { id } });
    await syncItemFrequency(existing.itemCode);

    return NextResponse.json({ status: 'success' });
  } catch (error) {
    console.error('Error deleting transaction:', error);
    return NextResponse.json({ message: 'Gagal menghapus transaksi.' }, { status: 500 });
  }
}
