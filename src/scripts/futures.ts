import { simulate, type Plan, type Simulation } from '../lib/futures.ts';
import { Chart, INK } from './chart.ts';
import { get, roundMoney, whenVisible } from './dom.ts';

const PATHS = 1000;
const DRAWN = 320;
const FIELDS = ['initial', 'monthly', 'years', 'annualReturn', 'volatility'] as const;
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

export function startFutures(): void {
  const chart = new Chart(get<HTMLCanvasElement>('futures-canvas'), { top: 4, right: 58, bottom: 26 }, draw);
  const read = get('chart-read');
  const inputs = Object.fromEntries(FIELDS.map((id) => [id, get<HTMLInputElement>(id)])) as Record<(typeof FIELDS)[number], HTMLInputElement>;
  let seed = 2026;
  let result: Simulation;
  let pending = 0;

  function readPlan(): Plan {
    return {
      initial: Number(inputs.initial.value),
      monthly: Number(inputs.monthly.value),
      years: Number(inputs.years.value),
      annualReturn: Number(inputs.annualReturn.value) / 100,
      volatility: Number(inputs.volatility.value) / 100,
    };
  }

  function calculate() {
    pending = 0;
    const plan = readPlan();
    result = simulate(plan, PATHS, seed);
    chart.points = result.months + 1;
    const percent = (value: string) => `${value.replace('.', ',')}%`;
    const labels = {
      initial: roundMoney.format(plan.initial),
      monthly: roundMoney.format(plan.monthly),
      years: plan.years === 1 ? '1 ano' : `${plan.years} anos`,
      annualReturn: percent(inputs.annualReturn.value),
      volatility: percent(inputs.volatility.value),
    };
    for (const id of FIELDS) {
      get(`${id}-out`).textContent = labels[id];
      inputs[id].setAttribute('aria-valuetext', labels[id]);
    }
    const end = result.months;
    get('out-invested').textContent = roundMoney.format(result.invested);
    get('out-low').textContent = roundMoney.format(result.low[end]!);
    get('out-middle').textContent = roundMoney.format(result.middle[end]!);
    get('out-high').textContent = roundMoney.format(result.high[end]!);
    get('out-loss').textContent = `${Math.round(result.lossChance * 100)}%`;
    draw();
  }

  function draw() {
    if (!chart.ready || !result) return;
    const { months, values, invested, low, middle, high } = result;
    const { context } = chart;
    const stride = months + 1;
    const top = Math.max(high[months]! * 1.25, invested * 1.1, 1);
    const level = (v: number) => v / top;
    const x = (m: number) => chart.x(m);
    const y = (v: number) => chart.y(level(v));
    chart.clear();
    chart.grid(0, top, (v) => compact.format(v));
    const years = months / 12;
    const yearGap = Math.max(1, Math.ceil(years / 6));
    for (let year = yearGap; year < years; year += yearGap) chart.tick(year * 12, year === 1 ? '1 ano' : `${year} anos`);

    context.save();
    context.beginPath();
    context.rect(0, 0, x(months), y(0));
    context.clip();
    context.lineWidth = 1;
    context.globalAlpha = 0.24;
    const step = Math.max(1, Math.floor(months / 160));
    for (let path = 0; path < DRAWN; path++) {
      const start = path * stride;
      const final = values[start + months]!;
      context.strokeStyle = final < invested - 1e-6 ? '#f07f63' : final > middle[months]! ? '#5fbdb0' : '#d9b271';
      context.beginPath();
      context.moveTo(x(0), y(values[start]!));
      for (let m = step; m < months; m += step) context.lineTo(x(m), y(values[start + m]!));
      context.lineTo(x(months), y(final));
      context.stroke();
    }
    context.globalAlpha = 1;
    chart.line(low, level, INK.text, 1.25);
    chart.line(high, level, INK.text, 1.25);
    chart.line(middle, level, INK.text, 3);
    const month = chart.index;
    if (month !== null) {
      chart.crosshair(month);
      for (const series of [low, middle, high]) chart.dot(month, level(series[month]!), INK.text);
    }
    context.restore();

    if (month === null) {
      read.textContent = 'Linha grossa: caso do meio. Entre as linhas finas ficam 90% dos casos.';
    } else {
      const label = month % 12 === 0 ? `Ano ${month / 12}` : `Mês ${month}`;
      read.textContent = `${label}: de ${roundMoney.format(low[month]!)} a ${roundMoney.format(high[month]!)}, com ${roundMoney.format(middle[month]!)} no meio.`;
    }
  }

  const request = () => {
    if (!pending) pending = requestAnimationFrame(calculate);
  };
  get('futures-form').addEventListener('input', request);
  get('futures-form').addEventListener('submit', (event) => event.preventDefault());
  get('reroll').addEventListener('click', () => {
    seed = Math.floor(Math.random() * 2 ** 32);
    request();
  });
  // Só calcula quando a pessoa está chegando perto.
  let started = false;
  whenVisible(get('futures-demo'), (visible) => {
    if (visible && !started) {
      started = true;
      calculate();
    }
  });
}
