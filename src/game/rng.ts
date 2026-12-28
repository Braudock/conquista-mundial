/** Gerador determinístico mulberry32, para partidas reproduzíveis e testes. */
export function nextRandom(state: number): { state: number; value: number } {
  let t = (state + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), 1 | t);
  r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
  const value = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  return { state: t, value };
}

export function roll(state: number, min: number, max: number): { state: number; value: number } {
  const next = nextRandom(state);
  return { state: next.state, value: min + (max - min) * next.value };
}
