import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRandom } from '../src/lib/random.ts';
import { COST, countAtLeast, findBest, follow, shuffle, testLuck } from '../src/lib/strategy.ts';
import data from '../src/data/dollar.json' with { type: 'json' };

const market = { dollar: data.dollar, cash: data.cash.map((value) => value / 100) };

test('segue a regra numa série feita à mão', () => {
  // Médias de 1 e 2 semanas: compra depois da alta, vende depois da queda.
  const dollar = [10, 11, 12, 9, 9];
  const cash = [0, 0.01, 0.01, 0.01, 0.01];
  const { value, trades } = follow({ dollar, cash }, { short: 1, long: 2 });
  const expected = 1.01 * (1 - COST) * (12 / 11) * (9 / 12) * (1 - COST) * 1.01;
  assert.ok(Math.abs(value - expected) < 1e-12);
  assert.equal(trades, 2);
});

test('a decisão não espia o futuro', () => {
  const until = 500;
  const changed = market.dollar.map((price, week) => (week > until ? price * 3 : price));
  const path = new Float64Array(market.dollar.length);
  const other = new Float64Array(market.dollar.length);
  follow(market, { short: 4, long: 20 }, 0, market.dollar.length - 1, path);
  follow({ ...market, dollar: changed }, { short: 4, long: 20 }, 0, market.dollar.length - 1, other);
  assert.deepEqual(path.slice(0, until + 1), other.slice(0, until + 1));
});

test('embaralhar troca a ordem das semanas e mais nada', () => {
  const shuffled = shuffle(market.dollar, createRandom(3));
  const steps = (prices: ArrayLike<number>) => Array.from({ length: prices.length - 1 }, (_, i) => prices[i + 1]! / prices[i]!).sort((a, b) => a - b);
  const before = steps(market.dollar);
  steps(shuffled).forEach((step, i) => assert.ok(Math.abs(step - before[i]!) < 1e-9));
  assert.ok(Math.abs(shuffled.at(-1)! - market.dollar.at(-1)!) < 1e-9);
  assert.notDeepEqual([...shuffled].slice(0, 20), market.dollar.slice(0, 20));
});

test('em preço já embaralhado, a posição do resultado se espalha por igual', () => {
  // Se a regra não tem mérito, a fração de sorteios melhores que ela é uniforme entre 0 e 1.
  const random = createRandom(11);
  const pool = Array.from({ length: 400 }, () => shuffle(market.dollar, random));
  const luck = testLuck(pool, market.cash, { short: 4, long: 20 });
  const ranks = Array.from({ length: 200 }, () => {
    const { value } = follow({ dollar: shuffle(market.dollar, random), cash: market.cash }, { short: 4, long: 20 });
    return countAtLeast(luck, value) / luck.length;
  });
  const mean = ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length;
  // Erro padrão de 0,02 na média de 200 uniformes, mais 0,014 do conjunto de 400; a folga é de cerca de quatro vezes isso.
  assert.ok(Math.abs(mean - 0.5) < 0.1, `média ${mean}`);
});

test('conta quantos foram iguais ou melhores', () => {
  const sorted = Float64Array.of(1, 2, 2, 3);
  assert.deepEqual([0, 2, 2.5, 4].map((value) => countAtLeast(sorted, value)), [4, 3, 1, 0]);
});

test('a melhor regra do período ganha de todas as outras nele', () => {
  const { rule, value, tested } = findBest(market, 0, 572);
  assert.equal(tested, 576);
  assert.equal(follow(market, rule, 0, 572).value, value);
  for (const other of [{ short: 4, long: 20 }, { short: 10, long: 40 }]) assert.ok(follow(market, other, 0, 572).value <= value);
});
