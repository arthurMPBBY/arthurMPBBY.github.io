import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OrderBook } from '../src/lib/book.ts';
import { createRandom } from '../src/lib/random.ts';

test('no mesmo preço, executa primeiro quem chegou primeiro', () => {
  const book = new OrderBook();
  book.limit('sell', 1000, 5, 'ana');
  book.limit('sell', 1000, 5, 'bia');
  const { trades } = book.market('buy', 7, 'eu');
  assert.deepEqual(trades.map((t) => [t.seller, t.quantity]), [['ana', 5], ['bia', 2]]);
});

test('preço melhor passa na frente e o negócio sai no preço de quem esperava', () => {
  const book = new OrderBook();
  book.limit('sell', 1010, 5, 'cara');
  book.limit('sell', 1000, 5, 'barata');
  const { trades, resting } = book.limit('buy', 1010, 12, 'eu');
  assert.deepEqual(trades.map((t) => t.price), [1000, 1010]);
  assert.equal(resting, 2);
  assert.equal(book.best('buy'), 1010);
  assert.equal(book.best('sell'), null);
});

test('ordem a mercado não fica no livro', () => {
  const book = new OrderBook();
  assert.equal(book.market('sell', 3, 'eu').unfilled, 3);
  assert.equal(book.size('sell'), 0);
});

test('cancelar tira só a ordem pedida', () => {
  const book = new OrderBook();
  const { id } = book.limit('buy', 900, 1, 'eu');
  book.limit('buy', 900, 2, 'outro');
  assert.equal(book.cancel(id), true);
  assert.equal(book.cancel(id), false);
  assert.deepEqual(book.depth('buy', 5), [{ price: 900, quantity: 2 }]);
});

test('recusa quantidade e preço inválidos', () => {
  const book = new OrderBook();
  assert.throws(() => book.limit('buy', 10.5, 1, 'eu'), RangeError);
  assert.throws(() => book.market('buy', 0, 'eu'), RangeError);
});

test('com ordens aleatórias o livro nunca cruza e nenhuma quantidade some', () => {
  const book = new OrderBook();
  const random = createRandom(7);
  let sent = 0;
  let traded = 0;
  for (let i = 0; i < 20000; i++) {
    const quantity = 1 + Math.floor(random() * 20);
    const { trades } = book.limit(random() < 0.5 ? 'buy' : 'sell', 950 + Math.floor(random() * 100), quantity, 'x');
    sent += quantity;
    traded += trades.reduce((sum, trade) => sum + trade.quantity, 0);
    const bid = book.best('buy');
    const ask = book.best('sell');
    if (bid !== null && ask !== null) assert.ok(bid < ask);
  }
  const resting = [...book.depth('buy', 1000), ...book.depth('sell', 1000)].reduce((sum, level) => sum + level.quantity, 0);
  assert.equal(sent, resting + traded * 2);
});
