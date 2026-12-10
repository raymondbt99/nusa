import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const name = String(body?.name ?? '').trim();
    const password = String(body?.password ?? '');

    if (!name || !password) {
      return NextResponse.json(
        { message: 'Nama dan password wajib diisi.' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });

    if (!user || !verifyPassword(password, user.password)) {
      return NextResponse.json(
        { message: 'Nama atau password salah.' },
        { status: 401 }
      );
    }

    const token = createSessionToken({
      id: user.id,
      name: user.name,
      role: user.role,
    });

    const response = NextResponse.json({
      status: 'success',
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24,
    });

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      { message: 'Terjadi kesalahan saat login.' },
      { status: 500 }
    );
  }
}
