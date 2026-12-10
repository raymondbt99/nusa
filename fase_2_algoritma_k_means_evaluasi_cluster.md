# 🧠 Fase 2: Algoritma K-Means ($K=3$), Pelabelan Kategori & Silhouette Score

Dokumen ini membahas **tahap kedua** pengembangan: mengimplementasikan algoritma **K-Means ($K=3$)** berdasarkan frekuensi transaksi bulanan (`freqSep`, `freqOct`, `freqNov`) dari database Neon, mengurutkan centroid agar label `TINGGI`, `SEDANG`, dan `RENDAH` akurat, menghitung **Silhouette Score**, serta menyimpannya kembali ke Neon melalui API Route Next.js.

## 🎯 Target Capaian Fase 2

1. Memperbarui skema Prisma (`prisma/schema.prisma`) untuk menyimpan riwayat eksekusi clustering (`ClusteringRun`) dan metrik evaluasi per item (`silhouetteValue`).
2. Membangun mesin K-Means ($K=3$) murni di TypeScript (`src/lib/kmeans.ts`) dengan dukungan opsi _Raw Scale_ (3–5) maupun _Z-Score Standardization_, jarak Euclidean 3 dimensi, serta pengurutan centroid otomatis (`TINGGI` > `SEDANG` > `RENDAH`).
3. Menghitung **Silhouette Score** untuk mengukur kualitas pemisahan cluster pada rentang frekuensi yang sempit.
4. Menyediakan endpoint `POST /api/clustering/run` untuk menjalankan clustering dan memperbarui hasil ke Neon.

## 🗄️ Langkah 1: Perbarui `prisma/schema.prisma` untuk Hasil & Riwayat Clustering

Tambahkan model `ClusteringRun` serta kolom `silhouetteValue` pada `InventoryItem` di `prisma/schema.prisma`:

```prisma
enum FrequencyCluster {
  TINGGI
  SEDANG
  RENDAH
  UNASSIGNED
}

model InventoryItem {
  id                  String            @id @default(cuid())
  itemCode            String            @unique
  itemName            String
  category            String
  unit                String

  // Fitur Input K-Means (frekuensi bulanan = jumlah baris transaksi)
  freqSep             Int               @default(0)
  freqOct             Int               @default(0)
  freqNov             Int               @default(0)
  totalFreq3Months    Int               @default(0)

  // Output K-Means
  clusterIndex        Int?
  clusterLabel        FrequencyCluster  @default(UNASSIGNED)
  distanceToCentroid  Float?
  silhouetteValue     Float?

  transactions        TransactionLog[]
  createdAt           DateTime          @default(now())
  updatedAt           DateTime          @updatedAt
}

model ClusteringRun {
  id              String   @id @default(cuid())
  kValue          Int      @default(3)
  useStandardize  Boolean  @default(false)
  iterations      Int
  isConverged     Boolean  @default(true)
  silhouetteScore Float
  centroids       Json     // Array centroid terurut: TINGGI, SEDANG, RENDAH
  totalItems      Int
  executedAt      DateTime @default(now())
}
```

Setelah diedit, sinkronkan ke Neon:

```bash
npx prisma db push
npx prisma generate
```

## ⚙️ Langkah 2: Implementasi K-Means ($K=3$) & Silhouette Score (`src/lib/kmeans.ts`)

Buat file `src/lib/kmeans.ts`. Perhatikan bahwa vektor fitur tiap barang adalah 3 dimensi:

$$
x_i = (\text{freqSep}_i, \text{freqOct}_i, \text{freqNov}_i)
$$

Jarak Euclidean antar dua titik $a$ dan $b$ dihitung dengan:

$$
d(a, b) = \sqrt{\sum_{j=1}^{3} (a_j - b_j)^2}
$$

```typescript
export type ClusterCategoryLabel = "TINGGI" | "SEDANG" | "RENDAH";

export interface ItemFeatureInput {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  unit: string;
  freqSep: number;
  freqOct: number;
  freqNov: number;
}

export interface CentroidSummary {
  label: ClusterCategoryLabel;
  sep: number;
  oct: number;
  nov: number;
  avgTotal3Months: number;
  memberCount: number;
}

export interface ClusteredItemResult extends ItemFeatureInput {
  totalFreq3Months: number;
  clusterIndex: number;
  clusterLabel: ClusterCategoryLabel;
  distanceToCentroid: number;
  silhouetteValue: number;
}

export interface KMeansOutput {
  k: number;
  useStandardize: boolean;
  iterations: number;
  isConverged: boolean;
  silhouetteScore: number;
  centroids: CentroidSummary[];
  items: ClusteredItemResult[];
}

function euclideanDistance(a: number[], b: number[]): number {
  let sumSq = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq);
}

function standardizeFeatures(vectors: number[][]): {
  scaled: number[][];
  means: number[];
  stds: number[];
} {
  const numFeatures = vectors[0]?.length ?? 3;
  const n = vectors.length;
  const means = Array(numFeatures).fill(0);
  const stds = Array(numFeatures).fill(1);

  for (let f = 0; f < numFeatures; f++) {
    const mean = vectors.reduce((acc, v) => acc + v[f], 0) / Math.max(n, 1);
    const variance =
      vectors.reduce((acc, v) => acc + Math.pow(v[f] - mean, 2), 0) /
      Math.max(n, 1);
    const std = Math.sqrt(variance);
    means[f] = mean;
    stds[f] = std === 0 ? 1 : std;
  }

  const scaled = vectors.map((v) =>
    v.map((val, f) => (val - means[f]) / stds[f]),
  );
  return { scaled, means, stds };
}

function initCentroidsDeterministic(
  vectors: number[][],
  k: number,
): number[][] {
  if (vectors.length === 0) return [];
  // Urutkan indeks berdasarkan jumlah nilai fitur (total frekuensi)
  const sortedIndices = vectors
    .map((v, idx) => ({ idx, score: v.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => a.score - b.score)
    .map((item) => item.idx);

  const chosen: number[][] = [];
  for (let c = 0; c < k; c++) {
    const pos =
      k === 1
        ? 0
        : Math.min(
            sortedIndices.length - 1,
            Math.round((c / (k - 1)) * (sortedIndices.length - 1)),
          );
    chosen.push([...vectors[sortedIndices[pos]]]);
  }
  return chosen;
}

function calculateSilhouettes(
  vectors: number[][],
  assignments: number[],
  k: number,
): { perItem: number[]; overall: number } {
  const n = vectors.length;
  if (n <= 1) {
    return { perItem: vectors.map(() => 0), overall: 0 };
  }

  const perItem: number[] = Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    const ownCluster = assignments[i];
    const sameClusterIndices: number[] = [];
    const otherClustersMap = new Map<number, number[]>();

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const c = assignments[j];
      if (c === ownCluster) {
        sameClusterIndices.push(j);
      } else {
        if (!otherClustersMap.has(c)) otherClustersMap.set(c, []);
        otherClustersMap.get(c)!.push(j);
      }
    }

    const a =
      sameClusterIndices.length === 0
        ? 0
        : sameClusterIndices.reduce(
            (sum, idx) => sum + euclideanDistance(vectors[i], vectors[idx]),
            0,
          ) / sameClusterIndices.length;

    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c === ownCluster) continue;
      const peers = otherClustersMap.get(c);
      if (!peers || peers.length === 0) continue;
      const avgDist =
        peers.reduce(
          (sum, idx) => sum + euclideanDistance(vectors[i], vectors[idx]),
          0,
        ) / peers.length;
      if (avgDist < b) b = avgDist;
    }

    if (!isFinite(b) || (a === 0 && b === 0)) {
      perItem[i] = 0;
    } else {
      perItem[i] = (b - a) / Math.max(a, b);
    }
  }

  const overall = perItem.reduce((acc, val) => acc + val, 0) / n;
  return { perItem, overall };
}

export function runKMeansClustering(
  items: ItemFeatureInput[],
  options: {
    k?: number;
    useStandardize?: boolean;
    maxIterations?: number;
  } = {},
): KMeansOutput {
  const k = options.k ?? 3;
  const useStandardize = options.useStandardize ?? false;
  const maxIterations = options.maxIterations ?? 100;

  if (items.length === 0) {
    return {
      k,
      useStandardize,
      iterations: 0,
      isConverged: true,
      silhouetteScore: 0,
      centroids: [],
      items: [],
    };
  }

  const rawVectors = items.map((item) => [
    item.freqSep,
    item.freqOct,
    item.freqNov,
  ]);
  const { scaled, means, stds } = useStandardize
    ? standardizeFeatures(rawVectors)
    : {
        scaled: rawVectors,
        means: [0, 0, 0],
        stds: [1, 1, 1],
      };

  const effectiveK = Math.min(k, items.length);
  let centroids = initCentroidsDeterministic(scaled, effectiveK);
  let assignments = Array(items.length).fill(0);
  let iterations = 0;
  let isConverged = false;

  for (let iter = 1; iter <= maxIterations; iter++) {
    iterations = iter;
    let changed = false;

    // 1. Assignment step
    for (let i = 0; i < scaled.length; i++) {
      let bestCluster = 0;
      let bestDist = Infinity;
      for (let c = 0; c < effectiveK; c++) {
        const dist = euclideanDistance(scaled[i], centroids[c]);
        if (dist < bestDist) {
          bestDist = dist;
          bestCluster = c;
        }
      }
      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster;
        changed = true;
      }
    }

    // 2. Update centroid step
    const nextCentroids = centroids.map((oldCentroid, cIdx) => {
      const members = scaled.filter((_, idx) => assignments[idx] === cIdx);
      if (members.length === 0) return [...oldCentroid];
      const dim = oldCentroid.length;
      return Array.from({ length: dim }, (_, d) => {
        const sum = members.reduce((acc, vec) => acc + vec[d], 0);
        return sum / members.length;
      });
    });

    centroids = nextCentroids;

    if (!changed) {
      isConverged = true;
      break;
    }
  }

  // Kembalikan centroid ke skala asli untuk pelabelan & interpretasi bisnis
  const rawCentroids = centroids.map((c) =>
    c.map((val, d) => (useStandardize ? val * stds[d] + means[d] : val)),
  );

  // Urutkan centroid berdasarkan total frekuensi rata-rata (tertinggi -> terendah)
  const labelsOrder: ClusterCategoryLabel[] = ["TINGGI", "SEDANG", "RENDAH"];
  const rankedClusters = rawCentroids
    .map((vec, rawIdx) => ({
      rawIdx,
      sep: vec[0] ?? 0,
      oct: vec[1] ?? 0,
      nov: vec[2] ?? 0,
      totalSum: (vec[0] ?? 0) + (vec[1] ?? 0) + (vec[2] ?? 0),
    }))
    .sort((a, b) => b.totalSum - a.totalSum);

  const rawToSortedIndex = new Map<number, number>();
  const rawToLabel = new Map<number, ClusterCategoryLabel>();

  rankedClusters.forEach((entry, rankIdx) => {
    rawToSortedIndex.set(entry.rawIdx, rankIdx);
    rawToLabel.set(entry.rawIdx, labelsOrder[rankIdx] ?? "RENDAH");
  });

  const { perItem: silhouettes, overall: silhouetteScore } =
    calculateSilhouettes(scaled, assignments, effectiveK);

  const centroidSummaries: CentroidSummary[] = rankedClusters.map(
    (entry, rankIdx) => {
      const memberCount = assignments.filter((a) => a === entry.rawIdx).length;
      return {
        label: labelsOrder[rankIdx] ?? "RENDAH",
        sep: Number(entry.sep.toFixed(2)),
        oct: Number(entry.oct.toFixed(2)),
        nov: Number(entry.nov.toFixed(2)),
        avgTotal3Months: Number(entry.totalSum.toFixed(2)),
        memberCount,
      };
    },
  );

  const clusteredItems: ClusteredItemResult[] = items.map((item, idx) => {
    const rawCluster = assignments[idx];
    const dist = euclideanDistance(scaled[idx], centroids[rawCluster]);
    const totalFreq3Months = item.freqSep + item.freqOct + item.freqNov;

    return {
      ...item,
      totalFreq3Months,
      clusterIndex: rawToSortedIndex.get(rawCluster) ?? 0,
      clusterLabel: rawToLabel.get(rawCluster) ?? "RENDAH",
      distanceToCentroid: Number(dist.toFixed(4)),
      silhouetteValue: Number((silhouettes[idx] ?? 0).toFixed(4)),
    };
  });

  return {
    k: effectiveK,
    useStandardize,
    iterations,
    isConverged,
    silhouetteScore: Number(silhouetteScore.toFixed(4)),
    centroids: centroidSummaries,
    items: clusteredItems,
  };
}
```

## 🌐 Langkah 3: API Route Eksekusi Clustering (`src/app/api/clustering/run/route.ts`)

Buat endpoint `POST /api/clustering/run` untuk mengambil data `InventoryItem` dari Neon, menjalankan `runKMeansClustering`, lalu menyimpan label `TINGGI`, `SEDANG`, dan `RENDAH` serta riwayat `ClusteringRun` ke Neon:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { runKMeansClustering } from "@/lib/kmeans";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const useStandardize = Boolean(body?.useStandardize ?? false);

    const items = await prisma.inventoryItem.findMany({
      orderBy: { itemCode: "asc" },
    });

    if (items.length < 3) {
      return NextResponse.json(
        { message: "Minimal dibutuhkan 3 data barang untuk clustering K=3." },
        { status: 400 },
      );
    }

    const result = runKMeansClustering(items, {
      k: 3,
      useStandardize,
      maxIterations: 100,
    });

    await prisma.$transaction([
      ...result.items.map((item) =>
        prisma.inventoryItem.update({
          where: { id: item.id },
          data: {
            totalFreq3Months: item.totalFreq3Months,
            clusterIndex: item.clusterIndex,
            clusterLabel: item.clusterLabel,
            distanceToCentroid: item.distanceToCentroid,
            silhouetteValue: item.silhouetteValue,
          },
        }),
      ),
      prisma.clusteringRun.create({
        data: {
          kValue: result.k,
          useStandardize: result.useStandardize,
          iterations: result.iterations,
          isConverged: result.isConverged,
          silhouetteScore: result.silhouetteScore,
          centroids: JSON.parse(JSON.stringify(result.centroids)),
          totalItems: result.items.length,
        },
      }),
    ]);

    return NextResponse.json({
      status: "success",
      data: result,
    });
  } catch (error) {
    console.error("Error menjalankan K-Means:", error);
    return NextResponse.json(
      { status: "error", message: "Gagal menjalankan clustering K-Means" },
      { status: 500 },
    );
  }
}
```

## 🧪 Langkah 4: Pengujian Cepat via `curl` atau REST Client

Setelah server Next.js berjalan (`npm run dev`), uji endpoint clustering:

```bash
curl -X POST http://localhost:3000/api/clustering/run \
  -H "Content-Type: application/json" \
  -d '{"useStandardize": false}'
```

Periksa respons JSON untuk memastikan setiap barang sudah memiliki `clusterLabel` (`TINGGI`, `SEDANG`, atau `RENDAH`), `silhouetteValue`, serta ringkasan `centroids` dan `silhouetteScore`.

## 🚦 Checklist Sebelum Lanjut ke Fase 3 (Dashboard & Upload Bulanan)

- [ ] Model `ClusteringRun` sudah ditambahkan dan di-push ke Neon.
- [ ] `POST /api/clustering/run` mengembalikan status `200` dengan 3 kategori (`TINGGI`, `SEDANG`, `RENDAH`).
- [ ] Nilai `clusterLabel` pada tabel `InventoryItem` di Neon sudah terupdate.

## 📌 Catatan Ruang Lingkup

Aplikasi ini berfokus murni pada implementasi **K-Means Clustering ($K=3$)** untuk mengukur dan mengelompokkan **frekuensi transaksi/pembelian barang** (`freqSep`, `freqOct`, `freqNov`).
