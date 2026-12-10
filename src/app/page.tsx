import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import DashboardClient from '@/components/DashboardClient';

async function AuthenticatedDashboard() {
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
        <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-500 text-sm">
          Memuat dashboard...
        </main>
      }
    >
      <AuthenticatedDashboard />
    </Suspense>
  );
}
