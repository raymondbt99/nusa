import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import MonthlyTransactionsClient from '@/components/MonthlyTransactionsClient';

async function AuthenticatedTransactions() {
  await connection();
  const user = await getSessionUser();
  if (!user) {
    redirect('/login');
  }
  return <MonthlyTransactionsClient user={{ name: user.name, role: user.role }} />;
}

export default function TransactionsPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-500 text-sm">
          Memuat data transaksi bulanan...
        </main>
      }
    >
      <AuthenticatedTransactions />
    </Suspense>
  );
}
