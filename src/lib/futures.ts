import { createNormal, createRandom } from './random.ts';

export interface Plan {
  initial: number;
  monthly: number;
  years: number;
  /** Retorno médio esperado ao ano, em fração: 0.1 é 10%. */
  annualReturn: number;
  /** Volatilidade anual, em fração. */
  volatility: number;
}

export interface Simulation {
  months: number;
  /** Trajetórias em sequência: a de número p começa em p * (months + 1). */
  values: Float64Array;
  paths: number;
  invested: number;
  low: Float64Array;
  middle: Float64Array;
  high: Float64Array;
  /** Fração das trajetórias que termina abaixo do total investido. */
  lossChance: number;
}

/**
 * Movimento browniano geométrico em passos mensais, com aporte no fim de cada mês.
 * A deriva desconta metade da variância para a média do fator anual ser 1 + annualReturn.
 */
export function simulate(plan: Plan, paths: number, seed: number): Simulation {
  const months = Math.round(plan.years * 12);
  if (months < 1 || paths < 1 || plan.initial < 0 || plan.monthly < 0 || plan.volatility < 0 || plan.annualReturn <= -1) {
    throw new RangeError('plano inválido');
  }
  const normal = createNormal(createRandom(seed));
  const drift = (Math.log1p(plan.annualReturn) - plan.volatility ** 2 / 2) / 12;
  const spread = plan.volatility / Math.sqrt(12);
  const stride = months + 1;
  const values = new Float64Array(paths * stride);

  for (let path = 0; path < paths; path++) {
    let value = plan.initial;
    values[path * stride] = value;
    for (let month = 1; month <= months; month++) {
      value = value * Math.exp(drift + spread * normal()) + plan.monthly;
      values[path * stride + month] = value;
    }
  }

  const low = new Float64Array(stride);
  const middle = new Float64Array(stride);
  const high = new Float64Array(stride);
  const column = new Float64Array(paths);
  for (let month = 0; month < stride; month++) {
    for (let path = 0; path < paths; path++) column[path] = values[path * stride + month]!;
    column.sort();
    low[month] = percentile(column, 0.05);
    middle[month] = percentile(column, 0.5);
    high[month] = percentile(column, 0.95);
  }

  // Depois do laço, `column` tem os valores finais em ordem.
  const invested = plan.initial + plan.monthly * months;
  const losses = column.reduce((count, value) => count + (value < invested - 1e-6 ? 1 : 0), 0);
  return { months, values, paths, invested, low, middle, high, lossChance: losses / paths };
}

/** Percentil com interpolação linear sobre valores já ordenados. */
export function percentile(sorted: Float64Array, fraction: number): number {
  const position = (sorted.length - 1) * fraction;
  const below = Math.floor(position);
  const above = Math.min(below + 1, sorted.length - 1);
  return sorted[below]! + (sorted[above]! - sorted[below]!) * (position - below);
}
