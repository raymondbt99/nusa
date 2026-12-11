import * as XLSX from 'xlsx';

export interface ExcelPreviewResult {
  isValid: boolean;
  fileName: string;
  fileSizeKb: number;
  errors: string[];
  warnings: string[];
  sheetsFound: string[];
  kmeansCount: number;
  trxCount: number;
  kmeansPreview: Array<{
    itemCode: string;
    itemName: string;
    category: string;
    unit: string;
    sep: number;
    oct: number;
    nov: number;
  }>;
  trxPreview: Array<{
    period: string;
    itemCode: string;
    itemName: string;
    department: string;
    quantityOut: number;
  }>;
}

export async function parseAndValidateExcel(file: File): Promise<ExcelPreviewResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fileName = file.name;
  const fileSizeKb = Math.round(file.size / 1024);

  const lower = fileName.toLowerCase();
  if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
    errors.push('Format file harus .xlsx atau .xls.');
    return {
      isValid: false,
      fileName,
      fileSizeKb,
      errors,
      warnings,
      sheetsFound: [],
      kmeansCount: 0,
      trxCount: 0,
      kmeansPreview: [],
      trxPreview: [],
    };
  }

  if (file.size > 10 * 1024 * 1024) {
    errors.push('Ukuran file maksimal 10 MB.');
    return {
      isValid: false,
      fileName,
      fileSizeKb,
      errors,
      warnings,
      sheetsFound: [],
      kmeansCount: 0,
      trxCount: 0,
      kmeansPreview: [],
      trxPreview: [],
    };
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetsFound = workbook.SheetNames;

  const hasKmeans = sheetsFound.includes('Dataset KMeans');
  const hasTrx = sheetsFound.includes('Detail Transaksi');

  if (!hasKmeans && !hasTrx) {
    errors.push(
      'Workbook harus memiliki minimal salah satu sheet: "Dataset KMeans" atau "Detail Transaksi".'
    );
  }

  let kmeansCount = 0;
  let trxCount = 0;
  let kmeansPreview: ExcelPreviewResult['kmeansPreview'] = [];
  let trxPreview: ExcelPreviewResult['trxPreview'] = [];

  if (hasKmeans) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets['Dataset KMeans']
    );
    kmeansCount = rows.length;
    if (rows.length === 0) {
      errors.push('Sheet "Dataset KMeans" kosong.');
    } else {
      const headers = Object.keys(rows[0]);
      const required = ['Kode Barang', 'Nama Barang', 'September 2026', 'Oktober 2026', 'November 2026'];
      const missing = required.filter((col) => !headers.includes(col));
      if (missing.length > 0) {
        errors.push(`Kolom wajib di sheet "Dataset KMeans" tidak ditemukan: ${missing.join(', ')}.`);
      }

      const emptyCodes = rows.filter((r) => !r['Kode Barang']).length;
      if (emptyCodes > 0) {
        warnings.push(`${emptyCodes} baris di "Dataset KMeans" tidak memiliki Kode Barang dan akan dilewati.`);
      }

      kmeansPreview = rows.slice(0, 8).map((r) => ({
        itemCode: String(r['Kode Barang'] ?? '-').trim(),
        itemName: String(r['Nama Barang'] ?? '-').trim(),
        category: String(r['Kategori'] ?? '-').trim(),
        unit: String(r['Satuan'] ?? '-').trim(),
        sep: Number(r['September 2026'] ?? 0),
        oct: Number(r['Oktober 2026'] ?? 0),
        nov: Number(r['November 2026'] ?? 0),
      }));
    }
  }

  if (hasTrx) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets['Detail Transaksi']
    );
    trxCount = rows.length;
    if (rows.length === 0) {
      errors.push('Sheet "Detail Transaksi" kosong.');
    } else {
      const headers = Object.keys(rows[0]);
      const required = ['Kode Barang', 'Tanggal', 'Jumlah Keluar'];
      const missing = required.filter((col) => !headers.includes(col));
      if (!headers.includes('Periode') && !headers.includes('Bulan')) {
        missing.push('Periode/Bulan');
      }
      if (missing.length > 0) {
        errors.push(`Kolom wajib di sheet "Detail Transaksi" tidak ditemukan: ${missing.join(', ')}.`);
      }

      const emptyCodes = rows.filter((r) => !r['Kode Barang']).length;
      if (emptyCodes > 0) {
        warnings.push(`${emptyCodes} baris di "Detail Transaksi" tidak memiliki Kode Barang dan akan dilewati.`);
      }

      trxPreview = rows.slice(0, 8).map((r) => ({
        period: String(r['Periode'] ?? r['Bulan'] ?? '-').trim(),
        itemCode: String(r['Kode Barang'] ?? '-').trim(),
        itemName: String(r['Nama Barang'] ?? '-').trim(),
        department: String(r['Departemen Peminta'] ?? r['Unit/Bagian'] ?? '-').trim(),
        quantityOut: Number(r['Jumlah Keluar'] ?? 0),
      }));
    }
  }

  return {
    isValid: errors.length === 0,
    fileName,
    fileSizeKb,
    errors,
    warnings,
    sheetsFound,
    kmeansCount,
    trxCount,
    kmeansPreview,
    trxPreview,
  };
}
