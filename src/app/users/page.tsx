import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import UsersManagementClient from '@/components/UsersManagementClient';

async function AuthenticatedUsersPage() {
  await connection();
  const user = await getSessionUser();
  if (!user) {
    redirect('/login');
  }
  if (user.role !== 'ADMIN') {
    redirect('/');
  }

  return <UsersManagementClient user={{ id: user.id, name: user.name, role: user.role }} />;
}

export default function UsersPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-500 text-sm">
          Memuat manajemen user...
        </main>
      }
    >
      <AuthenticatedUsersPage />
    </Suspense>
  );
}
