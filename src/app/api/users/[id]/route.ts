import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser, hashPassword } from '@/lib/auth';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    if (session.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Hanya admin yang dapat mengubah user.' }, { status: 403 });
    }

    const { id } = await context.params;
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ message: 'User tidak ditemukan.' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const role = body?.role === 'ADMIN' ? 'ADMIN' : body?.role === 'USER' ? 'USER' : existing.role;
    const newPassword = body?.password ? String(body.password) : '';

    if (id === session.id && role !== 'ADMIN') {
      return NextResponse.json(
        { message: 'Tidak dapat menurunkan role akun yang sedang Anda gunakan.' },
        { status: 400 }
      );
    }

    if (newPassword && newPassword.length < 4) {
      return NextResponse.json(
        { message: 'Password baru minimal 4 karakter.' },
        { status: 400 }
      );
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        role,
        ...(newPassword ? { password: hashPassword(newPassword) } : {}),
      },
      select: {
        id: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ status: 'success', user: updated });
  } catch (error) {
    console.error('Error updating user:', error);
    return NextResponse.json({ message: 'Gagal memperbarui user.' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ message: 'Silakan login terlebih dahulu.' }, { status: 401 });
    }
    if (session.role !== 'ADMIN') {
      return NextResponse.json({ message: 'Hanya admin yang dapat menghapus user.' }, { status: 403 });
    }

    const { id } = await context.params;
    if (id === session.id) {
      return NextResponse.json(
        { message: 'Tidak dapat menghapus akun yang sedang login.' },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ message: 'User tidak ditemukan.' }, { status: 404 });
    }

    await prisma.user.delete({ where: { id } });
    return NextResponse.json({ status: 'success' });
  } catch (error) {
    console.error('Error deleting user:', error);
    return NextResponse.json({ message: 'Gagal menghapus user.' }, { status: 500 });
  }
}
