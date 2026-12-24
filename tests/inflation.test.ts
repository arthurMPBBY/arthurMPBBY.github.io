import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accumulate, compare } from '../src/lib/inflation.ts';
import ipca from '../src/data/ipca.json' with { type: 'json' };

const weights = ipca.groups.map((group) => group.weight);

test('com os pesos oficiais, a conta refaz o IPCA do IBGE', () => {
  // O IBGE publica com duas casas: cada mês carrega um erro de uns 0,003 ponto. Acumulado, ele cresce
  // com a raiz do número de meses. A folga é de cinco vezes isso, e vale também para os meses que virão.
  const margin = (month: number, level: number) => 5 * 0.00003 * Math.sqrt(month) * (1 + level);
  for (const months of [12, ipca.official.length]) {
    const { yours, official } = compare(ipca.groups, ipca.official, weights, months);
    yours.forEach((value, month) => {
      const difference = Math.abs(value - official[month]!);
      assert.ok(difference <= margin(month, official[month]!), `mês ${month}: ${value} e ${official[month]}`);
    });
  }
});

test('quem gasta com uma coisa só tem a inflação dessa coisa', () => {
  const onlyFood = weights.map((_, g) => (g === 0 ? 500 : 0));
  const { yours, rises } = compare(ipca.groups, ipca.official, onlyFood, 12);
  assert.ok(Math.abs(yours.at(-1)! - rises[0]!) < 1e-12);
});

test('dobrar todos os gastos não muda a inflação', () => {
  const basket = [900, 700, 80, 60, 200, 1200, 250, 0, 100];
  const once = compare(ipca.groups, ipca.official, basket, 12);
  const twice = compare(ipca.groups, ipca.official, basket.map((value) => value * 2), 12);
  assert.ok(Math.abs(once.yours.at(-1)! - twice.yours.at(-1)!) < 1e-12);
});

test('os efeitos dos grupos somam a diferença para a média do país', () => {
  const basket = [500, 500, 20, 80, 250, 60, 200, 100, 60];
  const { yours, effects } = compare(ipca.groups, ipca.official, basket, 24);
  const average = compare(ipca.groups, ipca.official, weights, 24).yours.at(-1)!;
  assert.ok(Math.abs(effects.reduce((sum, value) => sum + value, 0) - (yours.at(-1)! - average)) < 1e-12);
});

test('dois aumentos seguidos acumulam, não somam', () => {
  assert.deepEqual(accumulate([10, 10]).map((value) => Number(value.toFixed(6))), [0, 0.1, 0.21]);
});

test('cesta vazia é recusada', () => {
  assert.throws(() => compare(ipca.groups, ipca.official, weights.map(() => 0), 12), RangeError);
});
