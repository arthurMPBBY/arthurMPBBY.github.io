import { OrderBook, type Side, type Trade } from '../lib/book.ts';
import { createNormal, createRandom } from '../lib/random.ts';
import { get, integer, money, whenVisible } from './dom.ts';

const ME = 'você';
const CROWD = 'mercado';
const LEVELS = 8;
const TAPE = 16;

export function startBook(): void {
  const book = new OrderBook();
  const random = createRandom(Date.now());
  const normal = createNormal(random);
  const tape: Trade[] = [];
  let fair = 2500;
  let lastPrice = 2500;
  let position = 0;
  let cash = 0;
  let paused = false;
  let visible = false;
  let timer = 0;

  const price = get<HTMLInputElement>('price');
  const quantity = get<HTMLInputElement>('quantity');
  const message = get('book-message');
  const pause = get<HTMLButtonElement>('book-pause');
  const show = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

  function record(trades: Trade[]) {
    for (const trade of trades) {
      lastPrice = trade.price;
      // Comprar e vender de si mesmo se anula.
      if (trade.buyer === ME) {
        position += trade.quantity;
        cash -= trade.price * trade.quantity;
      }
      if (trade.seller === ME) {
        position -= trade.quantity;
        cash += trade.price * trade.quantity;
      }
      tape.unshift(trade);
    }
    tape.length = Math.min(tape.length, TAPE);
  }

  /** Um participante simulado age: quase sempre oferece perto do preço justo, às vezes tem pressa. */
  function act() {
    fair = Math.max(500, fair + normal() * 0.9);
    const side: Side = random() < 0.5 ? 'buy' : 'sell';
    const amount = 10 * (1 + Math.floor(-Math.log(1 - random()) * 9));
    if (random() < 0.2) {
      record(book.market(side, amount, CROWD).trades);
    } else {
      const away = 1 + Math.floor(-Math.log(1 - random()) * 4.5);
      record(book.limit(side, Math.round(fair) + (side === 'buy' ? -away : away), amount, CROWD).trades);
    }
    for (const each of ['buy', 'sell'] as const) if (book.size(each) > 90) book.dropWorst(each, CROWD);
  }

  // As linhas são criadas uma vez e só mudam de conteúdo, para não perder clique nem foco.
  function createRows(container: HTMLElement) {
    return Array.from({ length: LEVELS }, () => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'level';
      row.append(document.createElement('span'), document.createElement('span'));
      row.addEventListener('click', () => {
        price.value = row.dataset.price ?? price.value;
      });
      container.append(row);
      return row;
    });
  }
  const rows: Record<Side, HTMLButtonElement[]> = { buy: createRows(get('bids')), sell: createRows(get('asks')) };

  function draw() {
    const depth = { buy: book.depth('buy', LEVELS), sell: book.depth('sell', LEVELS) };
    const largest = Math.max(1, ...depth.buy.map((l) => l.quantity), ...depth.sell.map((l) => l.quantity));
    const mine = book.orders(ME);
    for (const side of ['buy', 'sell'] as const) {
      rows[side].forEach((row, i) => {
        const level = depth[side][i];
        row.style.visibility = level ? 'visible' : 'hidden';
        if (!level) return;
        row.dataset.price = show(level.price);
        row.style.setProperty('--fill', String(level.quantity / largest));
        row.classList.toggle('mine', mine.some((o) => o.side === side && o.price === level.price));
        row.children[0]!.textContent = show(level.price);
        row.children[1]!.textContent = integer.format(level.quantity);
      });
    }
    const bid = book.best('buy');
    const ask = book.best('sell');
    get('spread').textContent = bid !== null && ask !== null ? `Diferença de R$ ${show(ask - bid)}` : 'Um dos lados está vazio';

    get('tape').replaceChildren(
      ...tape.map((trade) => {
        const item = document.createElement('li');
        item.className = trade.aggressor;
        if (trade.buyer === ME || trade.seller === ME) item.classList.add('mine');
        const value = document.createElement('b');
        value.textContent = show(trade.price);
        const amount = document.createElement('span');
        amount.textContent = integer.format(trade.quantity);
        item.append(value, amount);
        return item;
      }),
    );
    get('position').textContent = integer.format(position);
    get('result').textContent = money.format((cash + position * lastPrice) / 100);
    drawMine(mine);
  }

  let drawnOrders = '';
  function drawMine(mine: ReturnType<OrderBook['orders']>) {
    const key = mine.map((o) => `${o.id}:${o.quantity}`).join();
    if (key === drawnOrders) return;
    drawnOrders = key;
    get('my-orders').replaceChildren(
      ...mine.map((order) => {
        const line = document.createElement('div');
        const text = document.createElement('span');
        text.textContent = `${order.side === 'buy' ? 'Compra' : 'Venda'} de ${integer.format(order.quantity)} a ${show(order.price)}`;
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.textContent = 'Cancelar';
        cancel.addEventListener('click', () => {
          message.textContent = book.cancel(order.id) ? 'Ordem cancelada.' : 'Essa ordem já tinha sido executada.';
          draw();
        });
        line.append(text, cancel);
        return line;
      }),
    );
  }

  const chosenSide = () => new FormData(get<HTMLFormElement>('ticket')).get('side') as Side;
  const filled = (trades: Trade[]) => trades.reduce((sum, trade) => sum + trade.quantity, 0);
  function average(trades: Trade[]) {
    return show(trades.reduce((sum, trade) => sum + trade.price * trade.quantity, 0) / filled(trades));
  }
  function readQuantity(): number | null {
    if (quantity.reportValidity()) return Number(quantity.value);
    return null;
  }

  get('ticket').addEventListener('submit', (event) => {
    event.preventDefault();
    const amount = readQuantity();
    const cents = Math.round(Number(price.value.trim().replace(',', '.')) * 100);
    if (amount === null) return;
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      message.textContent = 'Escreva o preço como 25,10.';
      price.focus();
      return;
    }
    if (book.orders(ME).length >= 5) {
      message.textContent = 'Você já tem 5 ordens no livro. Cancele uma antes.';
      return;
    }
    const { trades, resting } = book.limit(chosenSide(), cents, amount, ME);
    record(trades);
    const done = filled(trades);
    if (done === 0) message.textContent = `Ninguém aceitou ${show(cents)} ainda. Sua ordem está na fila.`;
    else if (resting === 0) message.textContent = `Executou ${integer.format(done)} a ${average(trades)} em média.`;
    else message.textContent = `Executou ${integer.format(done)} e ${integer.format(resting)} ficaram na fila.`;
    draw();
  });

  get('market-order').addEventListener('click', () => {
    const amount = readQuantity();
    if (amount === null) return;
    const { trades, unfilled } = book.market(chosenSide(), amount, ME);
    record(trades);
    const done = filled(trades);
    message.textContent = done === 0
      ? 'Não havia ninguém do outro lado.'
      : `Executou ${integer.format(done)} a ${average(trades)} em média${unfilled ? `. Faltou gente para ${integer.format(unfilled)}` : ''}.`;
    draw();
  });

  function schedule() {
    clearInterval(timer);
    timer = 0;
    if (visible && !paused) {
      timer = window.setInterval(() => {
        act();
        draw();
      }, 260);
    }
  }
  pause.addEventListener('click', () => {
    paused = !paused;
    pause.textContent = paused ? 'Continuar' : 'Pausar';
    schedule();
  });
  whenVisible(get('book'), (now) => {
    visible = now;
    schedule();
  });

  for (let i = 0; i < 260; i++) act();
  price.value = show(book.best('buy') ?? 2500);
  draw();
}
