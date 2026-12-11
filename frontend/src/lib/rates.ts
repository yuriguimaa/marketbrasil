/** Última mudança de uma taxa (Selic, CDI) a partir do histórico diário: quanto mudou e quando. */
export type RateChange = { delta: number; time: number };

export function lastRateChange(bars: { time: number; close: number }[]): RateChange | null {
  for (let i = bars.length - 1; i > 0; i--) {
    const delta = bars[i].close - bars[i - 1].close;
    // ruído de arredondamento da fonte não conta como mudança de taxa
    if (Math.abs(delta) >= 0.005) return { delta: Math.round(delta * 100) / 100, time: bars[i].time };
  }
  return null;
}
