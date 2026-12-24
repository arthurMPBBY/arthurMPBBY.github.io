import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percentile, simulate } from '../src/lib/futures.ts';

test('sem volatilidade, bate com a fórmula de juros compostos', () => {
  const result = simulate({ initial: 1000, monthly: 100, years: 1, annualReturn: 0.12, volatility: 0 }, 3, 1);
  const rate = 1.12 ** (1 / 12) - 1;
  const expected = 1000 * 1.12 + (100 * (1.12 - 1)) / rate;
  assert.ok(Math.abs(result.middle[12]! - expected) < 1e-6);
  assert.equal(result.lossChance, 0);
  assert.equal(result.invested, 2200);
});

test('a média de muitas trajetórias chega perto do retorno esperado', () => {
  const result = simulate({ initial: 100, monthly: 0, years: 1, annualReturn: 0.1, volatility: 0.2 }, 40000, 5);
  let sum = 0;
  for (let path = 0; path < result.paths; path++) sum += result.values[path * 13 + 12]!;
  // Erro padrão perto de 0,11; a folga é de cerca de quatro vezes isso.
  assert.ok(Math.abs(sum / result.paths - 110) < 0.45);
});

test('a mesma semente repete o resultado', () => {
  const plan = { initial: 10, monthly: 1, years: 2, annualReturn: 0.1, volatility: 0.3 };
  assert.deepEqual(simulate(plan, 50, 9).values, simulate(plan, 50, 9).values);
});

test('percentil interpola', () => {
  assert.equal(percentile(Float64Array.of(0, 10), 0.25), 2.5);
});
