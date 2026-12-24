import data from '../data/dollar.json';
import { createRandom } from '../lib/random.ts';
import { countAtLeast, findBest, follow, LONG, SHORT, shuffle, testLuck, type Market, type Rule } from '../lib/strategy.ts';
import { Chart, INK } from './chart.ts';
import { get, roundMoney, whenVisible } from './dom.ts';

const SHUFFLES = 1000;
const INVESTED = 1000;
const BINS = 46;
const market: Market = { dollar: data.dollar, cash: data.cash.map((value) => value / 100) };
const last = data.dollar.length - 1;
const dateOf = (week: number) => new Date(Date.parse(data.monday) + (week * 7 + 4) * 86_400_000);
/** Última semana que a busca pela melhor regra pode ver. */
const split = data.dollar.findIndex((_, week) => dateOf(week).getUTCFullYear() === 2016) - 1;

const times = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact' });
const weeks = (count: number) => (count === 1 ? '1 semana' : `${count} semanas`);

export function startLuck(): void {
  const short = get<HTMLInputElement>('short');
  const long = get<HTMLInputElement>('long');
  const chart = new Chart(get<HTMLCanvasElement>('luck-canvas'), { top: 10, right: 76, bottom: 26 }, drawPaths);
  const odds = new Chart(get<HTMLCanvasElement>('odds-canvas'), { top: 26, right: 0, bottom: 26 }, drawOdds);
  chart.points = last + 1;

  const cash = Float64Array.from({ length: last + 1 }, () => INVESTED);
  for (let week = 1; week <= last; week++) cash[week] = cash[week - 1]! * (1 + market.cash[week]!);
  const dollar = Float64Array.from(market.dollar, (price) => (INVESTED * price) / market.dollar[0]!);
  const mine = new Float64Array(last + 1);
  const shuffled: Float64Array[] = [];
  let luck = new Float64Array();
  let value = 0;
  /** A regra na tela foi escolhida pela busca, olhando só até 2015? */
  let searched = false;
  let pending = 0;
  /** Quantas combinações existem e quantas teriam passado do CDI. */
  let tested = 0;
  let winners = 0;

  function calculate() {
    pending = 0;
    if (shuffled.length < SHUFFLES) return;
    const rule: Rule = { short: Number(short.value), long: Number(long.value) };
    for (const [input, id] of [[short, 'short-out'], [long, 'long-out']] as const) {
      const text = weeks(Number(input.value));
      get(id).textContent = text;
      input.setAttribute('aria-valuetext', text);
    }
    get('luck-rule').textContent = `Fica em dólar enquanto a média de ${weeks(rule.short)} estiver acima da de ${weeks(rule.long)}. No resto do tempo, rende CDI.`;

    const outcome = follow(market, rule, 0, last, mine);
    for (let week = 0; week <= last; week++) mine[week] = mine[week]! * INVESTED;
    value = outcome.value;
    luck = testLuck(shuffled, market.cash, rule) as Float64Array<ArrayBuffer>;
    get('luck-mine').textContent = roundMoney.format(mine[last]!);
    get('luck-cash').textContent = roundMoney.format(cash[last]!);
    get('luck-dollar').textContent = roundMoney.format(dollar[last]!);
    judge(rule);
    drawPaths();
    drawOdds();
  }

  function judge(rule: Rule) {
    const title = get('luck-title');
    const text = get('luck-text');
    if (searched) {
      const before = follow(market, rule, 0, split).value;
      const after = follow(market, rule, split, last).value;
      const cashBefore = cash[split]! / INVESTED;
      const cashAfter = cash[last]! / cash[split]!;
      const lost = after < cashAfter;
      title.textContent = lost ? 'Campeã até 2015. Depois, perdeu para o CDI.' : 'Campeã até 2015, e continuou na frente do CDI.';
      text.textContent = `De ${tested} combinações, esta foi a melhor até 2015: multiplicou o dinheiro por ${times.format(before)}, contra ${times.format(cashBefore)} do CDI. De 2016 em diante, só por ${times.format(after)}, e o CDI, por ${times.format(cashAfter)}.`;
      return;
    }
    const better = countAtLeast(luck, value);
    const share = better / luck.length;
    const beatsCash = mine[last]! > cash[last]!;
    title.textContent = share > 0.2 ? 'Tem cara de sorte.' : share > 0.05 ? 'Pode ser só sorte.' : beatsCash ? 'Bate a sorte e o CDI. Cuidado.' : 'Bate a sorte, mas perde para o CDI.';
    const count = better === 0 ? 'Nenhum dos 1.000 dólares embaralhados rendeu tanto.' : better === 1 ? 'Um dos 1.000 dólares embaralhados rendeu isto ou mais.' : `${better} dos 1.000 dólares embaralhados renderam isto ou mais.`;
    text.textContent = `${count} ${beatsCash ? `Das ${tested} combinações, só ${winners} passam do CDI, e é fácil escolher uma delas já sabendo o final.` : `Só que deixar tudo no CDI, sem fazer nada, daria ${roundMoney.format(cash[last]!)}.`}`;
  }

  function drawPaths() {
    if (!chart.ready || !value) return;
    const { context } = chart;
    const high = Math.max(cash[last]!, mine.reduce((most, v) => Math.max(most, v), 0)) * 1.06;
    const level = (v: number) => v / high;
    chart.clear();
    chart.grid(0, high, (v) => (v === 0 ? 'R$ 0' : `R$ ${compact.format(v)}`));
    for (let year = 2006; year <= dateOf(last).getUTCFullYear(); year += chart.width < 460 ? 10 : 5) {
      const week = data.dollar.findIndex((_, w) => dateOf(w).getUTCFullYear() === year);
      if (week > 0) chart.tick(week, String(year));
    }
    if (searched) {
      context.fillStyle = 'rgb(207 125 51 / 0.10)';
      context.fillRect(0, chart.y(1), chart.x(split), chart.y(0) - chart.y(1));
      context.fillStyle = INK.text;
      context.fillText('Escolhida olhando só até aqui', 10, chart.y(1) + 18);
    }
    chart.line(dollar, level, INK.quiet, 1.5);
    chart.line(cash, level, INK.text, 1.5);
    chart.line(mine, level, INK.accent, 2);
    const at = chart.index;
    if (at === null) {
      get('luck-read').textContent = 'R$ 1.000 investidos em janeiro de 2005. Cada troca custa 0,2%.';
      return;
    }
    chart.crosshair(at);
    chart.dot(at, level(dollar[at]!), INK.quiet);
    chart.dot(at, level(cash[at]!), INK.text);
    chart.dot(at, level(mine[at]!), INK.accent);
    get('luck-read').textContent = `${shortDate.format(dateOf(at))}: sua regra ${roundMoney.format(mine[at]!)}, CDI ${roundMoney.format(cash[at]!)}, dólar ${roundMoney.format(dollar[at]!)}.`;
  }

  function drawOdds() {
    if (!odds.ready || !luck.length) return;
    const { context } = odds;
    const cashValue = cash[last]! / INVESTED;
    const high = Math.max(luck[Math.floor(luck.length * 0.995)]!, value, cashValue) * 1.06;
    const low = luck[0]! * 0.9;
    const counts = new Array<number>(BINS).fill(0);
    // Quem passa do fim da escala fica na última coluna.
    const binOf = (v: number) => Math.min(BINS - 1, Math.floor(((v - low) / (high - low)) * BINS));
    for (const v of luck) counts[binOf(v)]!++;
    const tallest = Math.max(...counts);
    const slot = odds.width / BINS;
    const at = (v: number) => ((v - low) / (high - low)) * odds.width;
    odds.clear();
    const base = odds.y(0);
    counts.forEach((count, bin) => {
      if (count === 0) return;
      const top = odds.y(count / tallest);
      const start = bin * slot;
      const width = Math.min(slot - 2, 24);
      const cut = Math.min(Math.max(at(value) - start, 0), width);
      // A coluna em que a regra cai fica com as duas cores.
      for (const [from, size, color] of [[start, cut, INK.quiet], [start + cut, width - cut, INK.accent]] as const) {
        if (size <= 0) continue;
        context.fillStyle = color;
        context.beginPath();
        context.roundRect(from, top, size, base - top, [Math.min(2, size / 2), Math.min(2, size / 2), 0, 0]);
        context.fill();
      }
    });
    context.strokeStyle = INK.quiet;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, base + 0.5);
    context.lineTo(odds.width, base + 0.5);
    context.stroke();

    const mark = (v: number, name: string, dashed: boolean, row: number, before: boolean) => {
      const x = Math.min(at(v), odds.width - 1);
      context.strokeStyle = INK.text;
      context.lineWidth = 1.5;
      context.setLineDash(dashed ? [6, 4] : []);
      context.beginPath();
      context.moveTo(x, 6 + row * 18);
      context.lineTo(x, base);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = INK.text;
      const room = context.measureText(name).width + 8;
      context.fillText(name, before || x + room > odds.width ? Math.max(0, x - room) : x + 6, 15 + row * 18);
    };
    // Valores próximos: o da esquerda põe o nome à esquerda, em outra altura, e nada se atropela.
    const close = Math.abs(at(value) - at(cashValue)) < 90;
    mark(cashValue, 'CDI', true, 0, close && cashValue < value);
    mark(value, 'Sua regra', false, close ? 1 : 0, close && value <= cashValue);
    context.fillStyle = INK.muted;
    const label = (v: number) => roundMoney.format(v * INVESTED);
    context.fillText(label(low), 0, odds.height - 5);
    context.textAlign = 'right';
    context.fillText(label(high), odds.width, odds.height - 5);
  }

  const request = () => {
    if (!pending) pending = requestAnimationFrame(calculate);
  };
  get('luck-form').addEventListener('submit', (event) => event.preventDefault());
  for (const input of [short, long]) {
    input.addEventListener('input', () => {
      searched = false;
      request();
    });
  }
  get('find-best').addEventListener('click', () => {
    const { rule } = findBest(market, 0, split);
    short.value = String(rule.short);
    long.value = String(rule.long);
    searched = true;
    request();
  });

  // Embaralha um pouco por quadro, para a rolagem não travar.
  const random = createRandom(2026);
  function prepare() {
    for (let i = 0; i < 40; i++) shuffled.push(shuffle(market.dollar, random));
    if (shuffled.length < SHUFFLES) {
      requestAnimationFrame(prepare);
      return;
    }
    for (let s = SHORT.min; s <= SHORT.max; s++) {
      for (let l = LONG.min; l <= LONG.max; l++) {
        tested++;
        if (follow(market, { short: s, long: l }).value > cash[last]! / INVESTED) winners++;
      }
    }
    calculate();
  }
  whenVisible(get('luck-demo'), (visible) => {
    if (visible && shuffled.length === 0) prepare();
  });
}
