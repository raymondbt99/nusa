import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser, hashPassword } from '@/lib/auth';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    if (user.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Hanya admin yang dapat mengakses manajemen user.' }, { status: 403 });
    }

    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });

    return NextResponse.json({ users });
  } catch (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json(
      { message: 'Gagal memuat daftar user.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    if (session.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Hanya admin yang dapat menambahkan user.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const name = String(body?.name ?? '').trim();
    const password = String(body?.password ?? '');
    const role = body?.role === 'ADMIN' ? 'ADMIN' : 'USER';

    if (!name || password.length < 4) {
      return NextResponse.json(
        { message: 'Nama pengguna wajib diisi dan password minimal 4 karakter.' },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (existing) {
      return NextResponse.json(
        { message: `User "${name}" sudah terdaftar.` },
        { status: 409 }
      );
    }

    const created = await prisma.user.create({
      data: {
        name,
        password: hashPassword(password),
        role,
      },
      select: {
        id: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ status: 'success', user: created }, { status: 201 });
  } catch (error) {
    console.error('Error creating user:', error);
    return NextResponse.json(
      { message: 'Gagal menambahkan user baru.' },
      { status: 500 }
    );
  }
}
