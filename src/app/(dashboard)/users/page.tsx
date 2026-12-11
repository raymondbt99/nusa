import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import UsersManagementClient from '@/components/UsersManagementClient';

async function AuthenticatedUsers() {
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
        <main className="p-6 md:p-8 text-sm text-slate-500">Memuat manajemen user...</main>
      }
    >
      <AuthenticatedUsers />
    </Suspense>
  );
}
