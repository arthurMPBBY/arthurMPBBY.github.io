export interface Group {
  /** Peso oficial no IPCA, em %. */
  weight: number;
  /** Variação de preço de cada mês, em %. */
  changes: number[];
}

export interface Comparison {
  /** Custo da cesta em relação ao começo do período, mês a mês. 0.05 é 5% mais cara. */
  yours: number[];
  official: number[];
  /** Quanto cada grupo subiu no período. */
  rises: number[];
  /** Quanto cada grupo afasta a sua inflação da oficial. A soma é a diferença entre as duas. */
  effects: number[];
}

/** Junta variações mensais em % num acumulado que começa em 0. */
export function accumulate(changes: number[]): number[] {
  const path = [0];
  for (const change of changes) path.push((1 + path.at(-1)!) * (1 + change / 100) - 1);
  return path;
}

/**
 * Compara a sua cesta com a média do país nos últimos `months` meses.
 *
 * A cesta é fixa: as mesmas compras, aos preços de cada mês. Como `spending` é o gasto de hoje,
 * o gasto do passado sai dividindo cada grupo pelo que ele subiu desde então.
 */
export function compare(groups: Group[], official: number[], spending: number[], months: number): Comparison {
  const total = spending.reduce((sum, value) => sum + value, 0);
  if (groups.length !== spending.length || spending.some((value) => !(value >= 0)) || total <= 0) {
    throw new RangeError('cesta inválida');
  }
  const paths = groups.map((group) => accumulate(group.changes.slice(-months)));
  const rises = paths.map((path) => path.at(-1)!);

  const yourShares = sharesBefore(spending, rises);
  const officialShares = sharesBefore(groups.map((group) => group.weight), rises);
  const cost = (shares: number[]) => paths[0]!.map((_, month) => shares.reduce((sum, share, g) => sum + share * paths[g]![month]!, 0));
  const officialPath = accumulate(official.slice(-months));

  // Pesar mais num grupo só muda o resultado se ele subiu diferente da média.
  const average = cost(officialShares).at(-1)!;
  const effects = rises.map((rise, g) => (yourShares[g]! - officialShares[g]!) * (rise - average));
  return { yours: cost(yourShares), official: officialPath, rises, effects };
}

/** Fração de cada grupo no gasto do começo do período, a partir do gasto de hoje. */
function sharesBefore(today: number[], rises: number[]): number[] {
  const before = today.map((value, g) => value / (1 + rises[g]!));
  const total = before.reduce((sum, value) => sum + value, 0);
  return before.map((value) => value / total);
}
