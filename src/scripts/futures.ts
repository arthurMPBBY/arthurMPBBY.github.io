import { simulate, type Plan, type Simulation } from '../lib/futures.ts';
import { get, roundMoney, whenVisible } from './dom.ts';

const PATHS = 1000;
const DRAWN = 320;
const FIELDS = ['initial', 'monthly', 'years', 'annualReturn', 'volatility'] as const;
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

export function startFutures(): void {
  const canvas = get<HTMLCanvasElement>('futures-canvas');
  const context = canvas.getContext('2d')!;
  const read = get('chart-read');
  const inputs = Object.fromEntries(FIELDS.map((id) => [id, get<HTMLInputElement>(id)])) as Record<(typeof FIELDS)[number], HTMLInputElement>;
  let seed = 2026;
  let result: Simulation;
  let month: number | null = null;
  let pending = 0;
  let width = 0;
  let height = 0;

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
    if (month !== null) month = Math.min(month, end);
    draw();
  }

  function draw() {
    if (!width || !result) return;
    const { months, values, invested, low, middle, high } = result;
    const stride = months + 1;
    const right = 58;
    const bottom = 26;
    const top = Math.max(high[months]! * 1.25, invested * 1.1, 1);
    const x = (m: number) => (m / months) * (width - right);
    const y = (v: number) => (height - bottom) * (1 - v / top) + 4;
    context.clearRect(0, 0, width, height);

    context.font = '13px "Mona Sans Variable", sans-serif';
    context.fillStyle = '#a4ada8';
    context.strokeStyle = '#1e2524';
    context.lineWidth = 1;
    const gap = niceStep(top / 4);
    for (let v = 0; v <= top; v += gap) {
      context.beginPath();
      context.moveTo(0, y(v));
      context.lineTo(width - right, y(v));
      context.stroke();
      context.fillText(compact.format(v), width - right + 8, Math.max(y(v) + 4, 12));
    }
    const years = months / 12;
    const yearGap = Math.max(1, Math.ceil(years / 6));
    for (let year = yearGap; year < years; year += yearGap) context.fillText(year === 1 ? '1 ano' : `${year} anos`, x(year * 12) - 18, height - 4);

    context.save();
    context.beginPath();
    context.rect(0, 0, width - right, height - bottom + 4);
    context.clip();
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
    const line = (series: Float64Array, color: string, thickness: number) => {
      context.strokeStyle = color;
      context.lineWidth = thickness;
      context.beginPath();
      for (let m = 0; m <= months; m++) context.lineTo(x(m), y(series[m]!));
      context.stroke();
    };
    for (const series of [low, high]) {
      line(series, '#0c1012', 4);
      line(series, '#eceee8', 1.25);
    }
    line(middle, '#0c1012', 6);
    line(middle, '#eceee8', 3);
    if (month !== null) {
      context.strokeStyle = '#eba25a';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x(month), 0);
      context.lineTo(x(month), height);
      context.stroke();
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
  canvas.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    const position = Math.min(1, Math.max(0, (event.clientX - box.left) / (box.width - 58)));
    month = Math.round(position * result.months);
    draw();
  });
  canvas.addEventListener('pointerleave', () => {
    month = null;
    draw();
  });

  new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }).observe(canvas);

  // Só calcula quando a pessoa está chegando perto.
  let started = false;
  whenVisible(get('futures-demo'), (visible) => {
    if (visible && !started) {
      started = true;
      calculate();
    }
  });
}

function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  const unit = rough / power;
  return (unit > 5 ? 10 : unit > 2 ? 5 : unit > 1 ? 2 : 1) * power;
}
