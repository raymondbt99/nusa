import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface PdfReportItem {
  itemCode: string;
  itemName: string;
  category: string;
  unit: string;
  freqSep: number;
  freqOct: number;
  freqNov: number;
  totalFreq3Months: number;
  clusterLabel: 'TINGGI' | 'SEDANG' | 'RENDAH' | 'UNASSIGNED';
}

export interface PdfCentroidSummary {
  label: 'TINGGI' | 'SEDANG' | 'RENDAH';
  sep: number;
  oct: number;
  nov: number;
  avgTotal3Months: number;
  memberCount: number;
}

export interface PdfReportPayload {
  userName: string;
  items: PdfReportItem[];
  centroids: PdfCentroidSummary[];
  silhouetteScore: number | null;
  totalTransactions: number;
  counts: Record<string, number>;
}

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch('/images/nusa.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function getStrategyText(label: string): string {
  switch (label) {
    case 'TINGGI':
      return 'Fast-Moving — Pertahankan safety stock tinggi & restock rutin mingguan/dua mingguan.';
    case 'SEDANG':
      return 'Moderate-Moving — Pemesanan terjadwal bulanan mengikuti rata-rata pemakaian.';
    case 'RENDAH':
      return 'Slow-Moving — Pengadaan berbasis permintaan (on-demand) untuk cegah overstock.';
    default:
      return 'Belum dikelompokkan.';
  }
}

export async function downloadKMeansPdfReport(payload: PdfReportPayload): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const logoDataUrl = await loadLogoDataUrl();

  // 1. Kop Surat (Letterhead)
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', 14, 10, 22, 22);
  }

  const textStartX = logoDataUrl ? 40 : 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(30, 41, 59);
  doc.text('PT NUSA SARANA INDONESIA', textStartX, 17);

  doc.setFontSize(10);
  doc.setTextColor(67, 56, 202);
  doc.text('LAPORAN SEGMENTASI FREKUENSI BARANG KELUAR (K-MEANS K=3)', textStartX, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  doc.text(
    `Periode Data: September – November 2026   |   Tanggal Cetak: ${printDate}`,
    textStartX,
    29
  );

  // Garis Kop Surat Ganda
  doc.setDrawColor(49, 46, 129);
  doc.setLineWidth(0.8);
  doc.line(14, 35, pageWidth - 14, 35);
  doc.setLineWidth(0.25);
  doc.line(14, 36.3, pageWidth - 14, 36.3);

  // 2. Ringkasan Eksekutif
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('I. Ringkasan Eksekutif', 14, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const silhouetteText =
    payload.silhouetteScore !== null ? payload.silhouetteScore.toFixed(4) : '-';
  doc.text(
    `Total Jenis Barang: ${payload.items.length} item   |   Total Log Barang Keluar: ${payload.totalTransactions} kali   |   Silhouette Score: ${silhouetteText}`,
    14,
    50
  );
  doc.text(
    `Distribusi Kategori:   TINGGI: ${payload.counts.TINGGI ?? 0} item   •   SEDANG: ${payload.counts.SEDANG ?? 0} item   •   RENDAH: ${payload.counts.RENDAH ?? 0} item`,
    14,
    55
  );

  // 3. Tabel Ringkasan 3 Kategori (Centroid)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('II. Ringkasan 3 Kategori Frekuensi (Centroid)', 14, 64);

  autoTable(doc, {
    startY: 67,
    margin: { left: 14, right: 14 },
    head: [['Kategori', 'Jml Item', 'Sep', 'Okt', 'Nov', 'Rata-rata', 'Strategi Pengadaan']],
    body: payload.centroids.map((c) => [
      c.label,
      String(c.memberCount),
      c.sep.toFixed(2),
      c.oct.toFixed(2),
      c.nov.toFixed(2),
      c.avgTotal3Months.toFixed(2),
      getStrategyText(c.label),
    ]),
    styles: { fontSize: 7.5, cellPadding: 2.2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [67, 56, 202], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 20 },
      1: { halign: 'center', cellWidth: 16 },
      2: { halign: 'center', cellWidth: 13 },
      3: { halign: 'center', cellWidth: 13 },
      4: { halign: 'center', cellWidth: 13 },
      5: { halign: 'center', cellWidth: 18 },
      6: { cellWidth: 'auto' },
    },
  });

  // 4. Tabel Rincian Barang per Kategori
  const afterCentroidY = (doc.lastAutoTable?.finalY ?? 100) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('III. Daftar Rincian Barang Berdasarkan Kategori', 14, afterCentroidY);

  const clusterRank: Record<string, number> = {
    TINGGI: 0,
    SEDANG: 1,
    RENDAH: 2,
    UNASSIGNED: 3,
  };
  const sortedItems = [...payload.items].sort((a, b) => {
    const rankDiff = (clusterRank[a.clusterLabel] ?? 3) - (clusterRank[b.clusterLabel] ?? 3);
    if (rankDiff !== 0) return rankDiff;
    return b.totalFreq3Months - a.totalFreq3Months;
  });

  autoTable(doc, {
    startY: afterCentroidY + 3,
    margin: { left: 14, right: 14 },
    head: [['No', 'Kode', 'Nama Barang', 'Kategori', 'Satuan', 'Sep', 'Okt', 'Nov', 'Total', 'Cluster']],
    body: sortedItems.map((it, idx) => [
      String(idx + 1),
      it.itemCode,
      it.itemName,
      it.category,
      it.unit,
      String(it.freqSep),
      String(it.freqOct),
      String(it.freqNov),
      String(it.totalFreq3Months),
      it.clusterLabel,
    ]),
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 18, fontStyle: 'bold' },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 23 },
      4: { cellWidth: 15 },
      5: { halign: 'center', cellWidth: 11 },
      6: { halign: 'center', cellWidth: 11 },
      7: { halign: 'center', cellWidth: 11 },
      8: { halign: 'center', cellWidth: 13, fontStyle: 'bold' },
      9: { halign: 'center', cellWidth: 20, fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.column.index === 9) {
        const val = String(hookData.cell.raw);
        if (val === 'TINGGI') {
          hookData.cell.styles.textColor = [4, 120, 87];
          hookData.cell.styles.fillColor = [209, 250, 229];
        } else if (val === 'SEDANG') {
          hookData.cell.styles.textColor = [180, 83, 9];
          hookData.cell.styles.fillColor = [254, 243, 199];
        } else if (val === 'RENDAH') {
          hookData.cell.styles.textColor = [51, 65, 85];
          hookData.cell.styles.fillColor = [241, 245, 249];
        }
      }
    },
  });

  // 5. Blok Tanda Tangan
  let sigY = (doc.lastAutoTable?.finalY ?? 200) + 12;
  if (sigY > 250) {
    doc.addPage();
    sigY = 25;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);

  doc.text('Dibuat oleh,', 20, sigY);
  doc.text('Mengetahui,', pageWidth - 65, sigY);

  doc.text(`( ${payload.userName} )`, 20, sigY + 20);
  doc.text('( Pimpinan / Atasan )', pageWidth - 65, sigY + 20);

  doc.save('Laporan_KMeans_Barang_Keluar_PT_Nusa_Sarana_Indonesia.pdf');
}

export interface MonthlyPdfTransactionRow {
  transactionCode: string;
  date: string;
  monthLabel: string;
  itemCode: string;
  quantityOut: number;
  department: string;
  item: {
    itemName: string;
    category: string;
    unit: string;
    clusterLabel: string;
  };
}

export interface MonthlyPdfReportPayload {
  userName: string;
  selectedMonth: string;
  selectedDept: string;
  totalTransactions: number;
  totalQuantity: number;
  uniqueItems: number;
  transactions: MonthlyPdfTransactionRow[];
}

export async function downloadMonthlyTransactionsPdfReport(
  payload: MonthlyPdfReportPayload
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const logoDataUrl = await loadLogoDataUrl();

  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', 14, 10, 22, 22);
  }

  const textStartX = logoDataUrl ? 40 : 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(30, 41, 59);
  doc.text('PT NUSA SARANA INDONESIA', textStartX, 17);

  doc.setFontSize(10);
  doc.setTextColor(67, 56, 202);
  doc.text('LAPORAN DATA BARANG KELUAR PER BULAN', textStartX, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const periodeLabel = payload.selectedMonth === 'ALL' ? 'Semua Bulan' : payload.selectedMonth;
  const deptLabel = payload.selectedDept === 'ALL' ? 'Semua Departemen' : payload.selectedDept;
  doc.text(
    `Periode: ${periodeLabel}   |   Departemen: ${deptLabel}   |   Tanggal Cetak: ${printDate}`,
    textStartX,
    29
  );

  doc.setDrawColor(49, 46, 129);
  doc.setLineWidth(0.8);
  doc.line(14, 35, pageWidth - 14, 35);
  doc.setLineWidth(0.25);
  doc.line(14, 36.3, pageWidth - 14, 36.3);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('I. Ringkasan Data Barang Keluar', 14, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Total Barang Keluar: ${payload.totalTransactions} data   |   Jenis Barang Aktif: ${payload.uniqueItems} item   |   Total Kuantitas: ${payload.totalQuantity}`,
    14,
    50
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('II. Rincian Log Barang Keluar', 14, 59);

  autoTable(doc, {
    startY: 62,
    margin: { left: 14, right: 14 },
    head: [['No', 'ID', 'Tanggal', 'Periode', 'Kode', 'Nama Barang', 'Departemen', 'Jml', 'Cluster']],
    body: payload.transactions.map((trx, idx) => [
      String(idx + 1),
      trx.transactionCode,
      new Date(trx.date).toLocaleDateString('id-ID'),
      trx.monthLabel,
      trx.itemCode,
      trx.item.itemName,
      trx.department,
      `${trx.quantityOut} ${trx.item.unit}`,
      trx.item.clusterLabel,
    ]),
    styles: { fontSize: 7, cellPadding: 1.8, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { cellWidth: 18, fontStyle: 'bold' },
      2: { cellWidth: 18 },
      3: { cellWidth: 23 },
      4: { cellWidth: 14 },
      5: { cellWidth: 'auto' },
      6: { cellWidth: 21 },
      7: { halign: 'right', cellWidth: 16 },
      8: { halign: 'center', cellWidth: 18, fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.column.index === 8) {
        const val = String(hookData.cell.raw);
        if (val === 'TINGGI') {
          hookData.cell.styles.textColor = [4, 120, 87];
          hookData.cell.styles.fillColor = [209, 250, 229];
        } else if (val === 'SEDANG') {
          hookData.cell.styles.textColor = [180, 83, 9];
          hookData.cell.styles.fillColor = [254, 243, 199];
        } else if (val === 'RENDAH') {
          hookData.cell.styles.textColor = [51, 65, 85];
          hookData.cell.styles.fillColor = [241, 245, 249];
        }
      }
    },
  });

  let sigY = (doc.lastAutoTable?.finalY ?? 200) + 12;
  if (sigY > 250) {
    doc.addPage();
    sigY = 25;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);

  doc.text('Dibuat oleh,', 20, sigY);
  doc.text('Mengetahui,', pageWidth - 65, sigY);

  doc.text(`( ${payload.userName} )`, 20, sigY + 20);
  doc.text('( Pimpinan / Atasan )', pageWidth - 65, sigY + 20);

  const fileSlug = periodeLabel.replace(/\s+/g, '_');
  doc.save(`Laporan_Barang_Keluar_${fileSlug}_PT_Nusa_Sarana_Indonesia.pdf`);
}
