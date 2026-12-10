import { prisma } from '@/lib/prisma';

export async function syncItemFrequency(itemCode: string): Promise<void> {
  const [sepCount, octCount, novCount] = await Promise.all([
    prisma.transactionLog.count({
      where: { itemCode, monthLabel: { contains: 'September' } },
    }),
    prisma.transactionLog.count({
      where: { itemCode, monthLabel: { contains: 'Oktober' } },
    }),
    prisma.transactionLog.count({
      where: { itemCode, monthLabel: { contains: 'November' } },
    }),
  ]);

  await prisma.inventoryItem.update({
    where: { itemCode },
    data: {
      freqSep: sepCount,
      freqOct: octCount,
      freqNov: novCount,
      totalFreq3Months: sepCount + octCount + novCount,
    },
  });
}
