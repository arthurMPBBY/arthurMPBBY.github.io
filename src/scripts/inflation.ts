import { BASKETS, GROUP_NAMES } from '../data/baskets.ts';
import ipca from '../data/ipca.json';
import { compare, type Comparison } from '../lib/inflation.ts';
import { Chart, INK } from './chart.ts';
import { get, roundMoney } from './dom.ts';

/** Gasto total usado quando a cesta é a média do país. */
const AVERAGE_TOTAL = 3000;
/** Menor escala das barras de efeito, em pontos, para diferença pequena não parecer grande. */
const SMALLEST_SCALE = 0.4;

const percent = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const points = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const weights = ipca.groups.map((group) => group.weight);
const average = weights.map((weight) => (weight / 100) * AVERAGE_TOTAL);
const lastMonth = new Date(Date.UTC(Number(ipca.last.slice(0, 4)), Number(ipca.last.slice(4)) - 1));
const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function startInflation(): void {
  const form = get('basket-form');
  const sliders = GROUP_NAMES.map((_, g) => get<HTMLInputElement>(`spend-${g}`));
  const chart = new Chart(get<HTMLCanvasElement>('basket-canvas'), { top: 10, right: 48, bottom: 26 }, draw);
  let spending = average;
  let months = 12;
  let result: Comparison;

  function calculate() {
    const total = spending.reduce((sum, value) => sum + value, 0);
    spending.forEach((value, g) => {
      const text = roundMoney.format(value);
      get(`amount-${g}`).textContent = text;
      sliders[g]!.setAttribute('aria-valuetext', text);
    });
    if (total <= 0) {
      get('basket-story').textContent = 'Coloque algum gasto para calcular.';
      return;
    }
    result = compare(ipca.groups, ipca.official, spending, months);
    chart.points = result.yours.length;

    const scale = Math.max(SMALLEST_SCALE, ...result.effects.map((effect) => Math.abs(effect) * 100));
    result.effects.forEach((effect, g) => {
      get(`rise-${g}`).textContent = `${percent.format(result.rises[g]! * 100)}%`;
      get(`effect-${g}`).textContent = points.format(effect * 100);
      const bar = get(`bar-${g}`);
      bar.style.setProperty('--size', String((Math.abs(effect) * 100) / scale));
      bar.classList.toggle('down', effect < 0);
    });
    get('basket-yours').textContent = `${percent.format(result.yours.at(-1)! * 100)}%`;
    get('basket-official').textContent = `${percent.format(result.official.at(-1)! * 100)}%`;
    get('basket-story').textContent = tellStory(result, total);
    draw();
  }

  function tellStory({ yours, official, effects, rises }: Comparison, total: number): string {
    const before = `O que hoje custa ${roundMoney.format(total)} custava ${roundMoney.format(total / (1 + yours.at(-1)!))} ${months === 12 ? 'há 12 meses' : 'no fim de 2019'}.`;
    if (Math.abs(yours.at(-1)! - official.at(-1)!) < 0.0005) return `Esta cesta é a média do país. ${before}`;
    const higher = yours.at(-1)! > official.at(-1)!;
    // O grupo que mais puxou na direção do resultado final.
    const main = effects.reduce((best, effect, g) => ((higher ? effect > effects[best]! : effect < effects[best]!) ? g : best), 0);
    const share = (spending[main]! / total) * 100;
    const name = GROUP_NAMES[main]!;
    const verb = higher ? 'puxou para cima' : 'segurou';
    // Gastar pouco também muda o resultado: quem não compra o que ficou barato perde o alívio.
    const cause = share > weights[main]! ? `${name} foi o que mais ${verb}` : `O que mais ${verb} foi gastar pouco com ${name.toLowerCase()}`;
    return `${cause}: subiu ${percent.format(rises[main]! * 100)}%, ${rises[main]! > official.at(-1)! ? 'acima' : 'abaixo'} da média, e leva ${Math.round(share)}% do seu dinheiro, contra ${Math.round(weights[main]!)}% no país. ${before}`;
  }

  function draw() {
    if (!chart.ready || !result) return;
    const { yours, official } = result;
    const low = Math.min(0, ...yours, ...official) * 1.1;
    const high = Math.max(...yours, ...official) * 1.12;
    const level = (value: number) => (value - low) / (high - low);
    const nameAt = (index: number) => {
      const date = new Date(lastMonth);
      date.setUTCMonth(date.getUTCMonth() - (yours.length - 1 - index));
      return monthName.format(date);
    };
    chart.clear();
    chart.grid(low * 100, high * 100, (value) => `${Math.round(value * 10) / 10}%`.replace('.', ','));
    chart.tick(0, months === 12 ? nameAt(0) : 'fim de 2019');
    chart.tick(yours.length - 1, nameAt(yours.length - 1));
    chart.line(official, level, INK.muted, 2);
    chart.line(yours, level, INK.accent, 2.5);
    const at = chart.index;
    if (at === null) {
      get('basket-read').textContent = 'Aponte para um mês para ver o acumulado até ali.';
      return;
    }
    chart.crosshair(at);
    chart.dot(at, level(official[at]!), INK.muted);
    chart.dot(at, level(yours[at]!), INK.accent);
    get('basket-read').textContent = `Até ${nameAt(at)}: você ${percent.format(yours[at]! * 100)}%, IPCA ${percent.format(official[at]! * 100)}%.`;
  }

  function choose(next: number[]) {
    spending = [...next];
    sliders.forEach((slider, g) => (slider.value = String(spending[g])));
    calculate();
  }

  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name === 'basket') {
      choose(BASKETS.find((basket) => basket.id === input.value)!.spending ?? average);
      return;
    }
    // A cesta deixou de ser a do exemplo.
    form.querySelectorAll<HTMLInputElement>('input[name="basket"]').forEach((radio) => (radio.checked = false));
    spending[sliders.indexOf(input)] = Number(input.value);
    calculate();
  });
  get('basket-period').addEventListener('input', (event) => {
    months = (event.target as HTMLInputElement).value === 'all' ? ipca.official.length : 12;
    calculate();
  });
  choose(BASKETS[0]!.spending ?? average);
}
