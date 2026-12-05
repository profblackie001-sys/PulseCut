export interface SnappedCut {
  time: number;
  snapped: boolean;
}

// Moves each cut to the nearest beat within tolerance.
// Cuts stay in order and keep at least minGap seconds between them. Cuts that cannot move keep their voiceover time.
export function snapCutsToBeats(
  cuts: number[],
  beats: number[],
  toleranceSec = 0.15,
  minGap = 0.5
): SnappedCut[] {
  const sortedBeats = [...beats].filter(Number.isFinite).sort((a, b) => a - b);
  const result: SnappedCut[] = [];
  let previous = -Infinity;

  for (const cut of cuts) {
    let best: number | null = null;
    let bestDist = Infinity;
    for (const b of sortedBeats) {
      const d = Math.abs(b - cut);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
      if (b > cut + toleranceSec) break;
    }

    const canSnap = best !== null && bestDist <= toleranceSec && best - previous >= minGap;
    const time = canSnap ? (best as number) : cut;
    result.push({ time, snapped: canSnap });
    previous = time;
  }
  return result;
}
