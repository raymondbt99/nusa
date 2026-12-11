import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { syncItemFrequency } from '@/lib/syncItemFrequency';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month') ?? 'ALL';
    const department = searchParams.get('department') ?? 'ALL';
    const search = (searchParams.get('search') ?? '').trim();
    const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1);
    const pageSize = Math.min(1000, Math.max(1, Number(searchParams.get('pageSize') ?? 15) || 15));

    const whereClause: Record<string, unknown> = {};
    if (month !== 'ALL') {
      whereClause.monthLabel = month;
    }
    if (department !== 'ALL') {
      whereClause.department = department;
    }
    if (search) {
      whereClause.OR = [
        { transactionCode: { contains: search, mode: 'insensitive' } },
        { itemCode: { contains: search, mode: 'insensitive' } },
        { item: { itemName: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [transactions, aggSummary, uniqueItemGroups, monthGroups, deptGroups, itemsList] =
      await Promise.all([
        prisma.transactionLog.findMany({
          where: whereClause,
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
          orderBy: [{ date: 'desc' }, { transactionCode: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        prisma.transactionLog.aggregate({
          where: whereClause,
          _count: { id: true },
          _sum: { quantityOut: true },
        }),
        prisma.transactionLog.groupBy({
          by: ['itemCode'],
          where: whereClause,
        }),
        prisma.transactionLog.groupBy({
          by: ['monthLabel'],
          _count: { id: true },
          orderBy: { monthLabel: 'asc' },
        }),
        prisma.transactionLog.groupBy({
          by: ['department'],
          _count: { id: true },
          orderBy: { department: 'asc' },
        }),
        prisma.inventoryItem.findMany({
          select: { itemCode: true, itemName: true, unit: true },
          orderBy: { itemCode: 'asc' },
        }),
      ]);

    const totalTransactions = aggSummary._count.id;
    const totalQuantity = aggSummary._sum.quantityOut ?? 0;
    const uniqueItems = uniqueItemGroups.length;
    const totalPages = Math.max(1, Math.ceil(totalTransactions / pageSize));

    return NextResponse.json({
      transactions,
      months: monthGroups.map((m) => ({
        monthLabel: m.monthLabel,
        count: m._count.id,
      })),
      departments: deptGroups.map((d) => d.department),
      itemsList,
      pagination: {
        page,
        pageSize,
        totalItems: totalTransactions,
        totalPages,
      },
      summary: {
        totalTransactions,
        totalQuantity,
        uniqueItems,
      },
    });
  } catch (error) {
    console.error('Error fetching monthly transactions:', error);
    return NextResponse.json(
      { message: 'Gagal memuat data transaksi bulanan', detail: String(error) },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    if (user.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Hanya admin yang dapat menambah transaksi.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const itemCode = String(body?.itemCode ?? '').trim();
    const monthLabel = String(body?.monthLabel ?? '').trim();
    const department = String(body?.department ?? '').trim();
    const quantityOut = Number(body?.quantityOut ?? 0);
    const rawDate = String(body?.date ?? '').trim();
    const transactionType = String(body?.transactionType ?? 'Pengeluaran').trim();

    if (!itemCode || !monthLabel || !department || !rawDate || Number.isNaN(quantityOut)) {
      return NextResponse.json(
        { message: 'Barang, tanggal, periode, departemen, dan jumlah wajib diisi.' },
        { status: 400 }
      );
    }

    const parsedDate = new Date(rawDate);
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json({ message: 'Format tanggal tidak valid.' }, { status: 400 });
    }

    const itemExists = await prisma.inventoryItem.findUnique({ where: { itemCode } });
    if (!itemExists) {
      return NextResponse.json({ message: `Barang ${itemCode} tidak ditemukan.` }, { status: 404 });
    }

    const prefix = monthLabel.slice(0, 3).toUpperCase() || 'TRX';
    const customCode = String(body?.transactionCode ?? '').trim();
    const transactionCode =
      customCode || `${prefix}-${Date.now().toString().slice(-5)}`;

    const created = await prisma.transactionLog.create({
      data: {
        transactionCode,
        date: parsedDate,
        monthLabel,
        transactionType,
        quantityOut,
        department,
        hasAnomaly: quantityOut <= 0,
        itemCode,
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

    await syncItemFrequency(itemCode);

    return NextResponse.json({ status: 'success', data: created }, { status: 201 });
  } catch (error) {
    console.error('Error creating transaction:', error);
    return NextResponse.json(
      { message: 'Gagal menambah transaksi. Pastikan ID Transaksi belum digunakan.' },
      { status: 500 }
    );
  }
}
