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
        <main className="p-6 md:p-8 text-sm text-slate-500">Memuat data barang keluar...</main>
      }
    >
      <AuthenticatedTransactions />
    </Suspense>
  );
}
