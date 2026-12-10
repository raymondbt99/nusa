import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const totalItems = await prisma.inventoryItem.count();
    const totalTransactions = await prisma.transactionLog.count();
    const anomalies = await prisma.transactionLog.count({
      where: { hasAnomaly: true },
    });

    return NextResponse.json({
      status: "connected",
      database: "Neon PostgreSQL",
      summary: {
        totalItems, // Harus bernilai 20
        totalTransactions, // Harus bernilai 246
        anomalies, // Harus bernilai 3 (ATK011)
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        message: "Gagal terhubung ke database Neon",
        detail: String(error),
      },
      { status: 500 },
    );
  }
}
