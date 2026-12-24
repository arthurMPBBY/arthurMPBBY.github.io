/**
 * Busca os dados públicos que os projetos usam, confere e grava em src/data.
 *   IBGE, SIDRA tabela 7060: variação e peso mensal dos nove grupos do IPCA.
 *   Banco Central, séries 1 e 12 do SGS: dólar de venda e CDI por dia útil.
 * Se qualquer conferência falhar, nada é gravado.
 */
import { writeFileSync } from 'node:fs';

const GENERAL = '7169';
const GROUPS = ['7170', '7445', '7486', '7558', '7625', '7660', '7712', '7766', '7786'];
const DAY = 86_400_000;

function check(ok: boolean, problem: string): void {
  if (!ok) throw new Error(`Dados recusados: ${problem}`);
}

async function fetchJson(url: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    try {
      const answer = await fetch(url, { signal: AbortSignal.timeout(40_000) });
      if (!answer.ok) throw new Error(`${answer.status} em ${url}`);
      return await answer.json();
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((done) => setTimeout(done, attempt * 3000));
    }
  }
}

async function readInflation() {
  const answer = await fetchJson(
    `https://servicodados.ibge.gov.br/api/v3/agregados/7060/periodos/202001-203012/variaveis/63%7C66?localidades=N1%5Ball%5D&classificacao=315%5B${[GENERAL, ...GROUPS]}%5D`,
  );
  const series = (variable: string, category: string): Record<string, string> =>
    answer
      .find((v: any) => v.id === variable)
      .resultados.find((r: any) => category in r.classificacoes[0].categoria).series[0].serie;

  const months = Object.keys(series('63', GENERAL)).sort();
  const numbers = (variable: string, category: string) => months.map((month) => Number(series(variable, category)[month]));
  const official = numbers('63', GENERAL);
  const groups = GROUPS.map((id) => ({ id: Number(id), changes: numbers('63', id), weights: numbers('66', id) }));

  check(months.length >= 83 && months[0] === '202001', 'faltam meses no IPCA');
  check(months.every((month, i) => i === 0 || nextMonth(months[i - 1]!) === month), 'há um mês faltando no meio do IPCA');
  check([official, ...groups.flatMap((g) => [g.changes, g.weights])].flat().every(Number.isFinite), 'há mês sem valor no IPCA');
  // A prova real: os grupos, com os pesos do mês, precisam refazer o índice geral daquele mês.
  months.forEach((month, i) => {
    const total = groups.reduce((sum, g) => sum + g.weights[i]!, 0);
    const rebuilt = groups.reduce((sum, g) => sum + g.weights[i]! * g.changes[i]!, 0) / total;
    check(Math.abs(total - 100) < 0.05, `os pesos de ${month} somam ${total}`);
    check(Math.abs(rebuilt - official[i]!) < 0.03, `os grupos de ${month} não refazem o IPCA`);
  });
  return {
    source: 'IBGE, SIDRA, tabela 7060',
    first: months[0]!,
    last: months.at(-1)!,
    official,
    groups: groups.map(({ id, changes, weights }) => ({ id, weight: weights.at(-1)!, changes })),
  };
}

function nextMonth(month: string): string {
  const next = Number(month) + 1;
  return String(next % 100 === 13 ? next + 88 : next);
}

/** O Banco Central só entrega dez anos de série diária por pedido. */
async function readDaily(series: number, until: Date): Promise<Array<[time: number, value: number]>> {
  const rows: Array<[number, number]> = [];
  for (let year = 2005; year <= until.getUTCFullYear(); year += 9) {
    const last = Math.min(year + 8, until.getUTCFullYear());
    const part = await fetchJson(
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados?formato=json&dataInicial=01/01/${year}&dataFinal=31/12/${last}`,
    );
    for (const { data, valor } of part) {
      const [day, month, y] = data.split('/').map(Number);
      rows.push([Date.UTC(y, month - 1, day), Number(valor)]);
    }
  }
  check(rows.every(([time, value], i) => value > 0 && (i === 0 || time > rows[i - 1]![0])), `série ${series} fora de ordem ou com valor inválido`);
  return rows;
}

async function readDollar() {
  const [dollar, cash] = await Promise.all([readDaily(1, new Date()), readDaily(12, new Date())]);
  // 5 de janeiro de 1970 foi segunda-feira: cada número é uma semana de segunda a domingo.
  const weekOf = (time: number) => Math.floor((time / DAY - 4) / 7);
  const closes = new Map<number, number>();
  for (const [time, value] of dollar) closes.set(weekOf(time), value);
  const yields = new Map<number, number>();
  for (const [time, value] of cash) yields.set(weekOf(time), (yields.get(weekOf(time)) ?? 1) * (1 + value / 100));

  const weeks = [...closes.keys()].filter((week) => yields.has(week)).sort((a, b) => a - b);
  const prices = weeks.map((week) => closes.get(week)!);
  check(weeks.length >= 1100, 'faltam semanas de dólar');
  check(weeks.every((week, i) => i === 0 || week === weeks[i - 1]! + 1), 'há uma semana faltando no dólar');
  check(prices.every((price, i) => i === 0 || Math.abs(Math.log(price / prices[i - 1]!)) < 0.25), 'salto impossível no dólar');
  return {
    source: 'Banco Central do Brasil, SGS, séries 1 e 12',
    /** Segunda-feira da primeira semana. */
    monday: new Date((weeks[0]! * 7 + 4) * DAY).toISOString().slice(0, 10),
    dollar: prices,
    /** Rendimento do CDI em cada semana, em %. */
    cash: weeks.map((week) => Number(((yields.get(week)! - 1) * 100).toFixed(4))),
  };
}

const [ipca, dollar] = await Promise.all([readInflation(), readDollar()]);
const save = (name: string, data: unknown) => writeFileSync(new URL(`../src/data/${name}.json`, import.meta.url), `${JSON.stringify(data)}\n`);
save('ipca', ipca);
save('dollar', dollar);
console.log(`IPCA até ${ipca.last}; dólar em ${dollar.dollar.length} semanas desde ${dollar.monday}.`);
