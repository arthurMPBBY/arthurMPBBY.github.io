export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** Vale 1 na etapa pedida e cai a 0 nas vizinhas. */
export const hump = (stage: number, at: number) => smooth(at - 1, at, stage) * (1 - smooth(at, at + 1, stage));
/** Aproximação que não depende da taxa de quadros. */
export const follow = (current: number, target: number, rate: number, seconds: number) =>
  mix(current, target, 1 - Math.exp(-rate * seconds));
