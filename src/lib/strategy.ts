export interface Market {
  /** Preço do dólar no fim de cada semana. */
  dollar: ArrayLike<number>;
  /** Rendimento do CDI em cada semana, em fração. */
  cash: ArrayLike<number>;
}

export interface Rule {
  /** Semanas da média curta. */
  short: number;
  /** Semanas da média longa. */
  long: number;
}

/** Fração perdida a cada troca entre dólar e CDI. */
export const COST = 0.002;
export const SHORT = { min: 1, max: 12 };
export const LONG = { min: 13, max: 60 };

/**
 * Segue a regra e devolve quanto vale, no fim, cada real investido.
 * Fechou a semana com a média curta acima da longa: passa a semana seguinte em dólar. Senão, no CDI.
 * A decisão só usa preços já conhecidos. `path`, se vier, recebe o valor semana a semana.
 */
export function follow(market: Market, rule: Rule, from = 0, to = market.dollar.length - 1, path?: Float64Array): { value: number; trades: number } {
  const { dollar, cash } = market;
  const { short, long } = rule;
  let shortSum = 0;
  let longSum = 0;
  let value = 1;
  let trades = 0;
  let holding = false;
  if (path) path[from] = 1;
  for (let week = Math.max(0, from - long + 1); week < to; week++) {
    const first = Math.max(0, from - long + 1);
    shortSum += dollar[week]! - (week - short >= first ? dollar[week - short]! : 0);
    longSum += dollar[week]! - (week - long >= first ? dollar[week - long]! : 0);
    if (week < from) continue;
    const wanted = week - first >= long - 1 && shortSum / short > longSum / long;
    if (wanted !== holding) {
      holding = wanted;
      trades++;
      value *= 1 - COST;
    }
    value *= holding ? dollar[week + 1]! / dollar[week]! : 1 + cash[week + 1]!;
    if (path) path[week + 1] = value;
  }
  return { value, trades };
}

/** As mesmas semanas do dólar em ordem sorteada: começa e termina no mesmo preço, sem nenhuma tendência. */
export function shuffle(dollar: ArrayLike<number>, random: () => number): Float64Array {
  const steps = Float64Array.from({ length: dollar.length - 1 }, (_, i) => dollar[i + 1]! / dollar[i]!);
  for (let i = steps.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [steps[i], steps[j]] = [steps[j]!, steps[i]!];
  }
  const prices = new Float64Array(dollar.length);
  prices[0] = dollar[0]!;
  for (let i = 0; i < steps.length; i++) prices[i + 1] = prices[i]! * steps[i]!;
  return prices;
}

/** Aplica a regra em cada dólar embaralhado. Devolve os resultados em ordem crescente. */
export function testLuck(shuffled: Float64Array[], cash: ArrayLike<number>, rule: Rule): Float64Array {
  return Float64Array.from(shuffled, (dollar) => follow({ dollar, cash }, rule).value).sort();
}

/** Quantos resultados do acaso foram iguais ou melhores que este. */
export function countAtLeast(sorted: Float64Array, value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < value) low = middle + 1;
    else high = middle;
  }
  return sorted.length - low;
}

/** Testa todas as combinações de médias num período e fica com a que mais rendeu. */
export function findBest(market: Market, from: number, to: number): { rule: Rule; value: number; tested: number } {
  let best = { rule: { short: SHORT.min, long: LONG.min }, value: -Infinity, tested: 0 };
  let tested = 0;
  for (let short = SHORT.min; short <= SHORT.max; short++) {
    for (let long = LONG.min; long <= LONG.max; long++) {
      tested++;
      const { value } = follow(market, { short, long }, from, to);
      if (value > best.value) best = { rule: { short, long }, value, tested };
    }
  }
  return { ...best, tested };
}
