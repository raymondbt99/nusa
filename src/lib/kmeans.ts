export type ClusterCategoryLabel = 'TINGGI' | 'SEDANG' | 'RENDAH';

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
      vectors.reduce((acc, v) => acc + Math.pow(v[f] - mean, 2), 0) / Math.max(n, 1);
    const std = Math.sqrt(variance);
    means[f] = mean;
    stds[f] = std === 0 ? 1 : std;
  }

  const scaled = vectors.map((v) => v.map((val, f) => (val - means[f]) / stds[f]));
  return { scaled, means, stds };
}

function initCentroidsDeterministic(vectors: number[][], k: number): number[][] {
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
            Math.round((c / (k - 1)) * (sortedIndices.length - 1))
          );
    chosen.push([...vectors[sortedIndices[pos]]]);
  }
  return chosen;
}

function calculateSilhouettes(
  vectors: number[][],
  assignments: number[],
  k: number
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
            0
          ) / sameClusterIndices.length;

    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c === ownCluster) continue;
      const peers = otherClustersMap.get(c);
      if (!peers || peers.length === 0) continue;
      const avgDist =
        peers.reduce((sum, idx) => sum + euclideanDistance(vectors[i], vectors[idx]), 0) /
        peers.length;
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
  options: { k?: number; useStandardize?: boolean; maxIterations?: number } = {}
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

  const rawVectors = items.map((item) => [item.freqSep, item.freqOct, item.freqNov]);
  const { scaled, means, stds } = useStandardize
    ? standardizeFeatures(rawVectors)
    : {
        scaled: rawVectors,
        means: [0, 0, 0],
        stds: [1, 1, 1],
      };

  const effectiveK = Math.min(k, items.length);
  let centroids = initCentroidsDeterministic(scaled, effectiveK);
  const assignments = Array(items.length).fill(0);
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
    c.map((val, d) => (useStandardize ? val * stds[d] + means[d] : val))
  );

  // Urutkan centroid berdasarkan total frekuensi rata-rata (tertinggi -> terendah)
  const labelsOrder: ClusterCategoryLabel[] = ['TINGGI', 'SEDANG', 'RENDAH'];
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
    rawToLabel.set(entry.rawIdx, labelsOrder[rankIdx] ?? 'RENDAH');
  });

  const { perItem: silhouettes, overall: silhouetteScore } = calculateSilhouettes(
    scaled,
    assignments,
    effectiveK
  );

  const centroidSummaries: CentroidSummary[] = rankedClusters.map((entry, rankIdx) => {
    const memberCount = assignments.filter((a) => a === entry.rawIdx).length;
    return {
      label: labelsOrder[rankIdx] ?? 'RENDAH',
      sep: Number(entry.sep.toFixed(2)),
      oct: Number(entry.oct.toFixed(2)),
      nov: Number(entry.nov.toFixed(2)),
      avgTotal3Months: Number(entry.totalSum.toFixed(2)),
      memberCount,
    };
  });

  const clusteredItems: ClusteredItemResult[] = items.map((item, idx) => {
    const rawCluster = assignments[idx];
    const dist = euclideanDistance(scaled[idx], centroids[rawCluster]);
    const totalFreq3Months = item.freqSep + item.freqOct + item.freqNov;

    return {
      ...item,
      totalFreq3Months,
      clusterIndex: rawToSortedIndex.get(rawCluster) ?? 0,
      clusterLabel: rawToLabel.get(rawCluster) ?? 'RENDAH',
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
