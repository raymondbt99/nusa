import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import DashboardClient from '@/components/DashboardClient';

async function AuthenticatedHome() {
  await connection();
  const user = await getSessionUser();
  if (!user) {
    redirect('/login');
  }
  return <DashboardClient user={{ name: user.name, role: user.role }} />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <main className="p-6 md:p-8 text-sm text-slate-500">Memuat dashboard...</main>
      }
    >
      <AuthenticatedHome />
    </Suspense>
  );
}
