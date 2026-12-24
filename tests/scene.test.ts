import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix3, Vector3 } from 'three';
import { Dice } from '../src/scene/dice.ts';
import { Ripple } from '../src/scene/ripple.ts';
import { ballOf, STAGE, TRANSITIONS } from '../src/scene/shapes.glsl.ts';

test('a onda se espalha, não explode e morre', () => {
  const ripple = new Ripple();
  const energy = () => ripple.height.reduce((sum, value) => sum + value * value, 0);
  for (let i = 0; i < 30; i++) {
    ripple.press(0.5, 0.5, 0.11, 3);
    ripple.step(1 / 60);
  }
  const peak = energy();
  assert.ok(peak > 0.1);
  assert.ok(ripple.height.every((value) => Math.abs(value) <= 2));
  // Uma aba lenta entrega passos grandes; a conta divide e continua estável.
  for (let i = 0; i < 100; i++) ripple.step(0.05);
  assert.ok(energy() < peak * 1e-3, `sobrou ${energy()} de ${peak}`);
});

test('o dado sempre para com uma face virada para cima', () => {
  const turns = [new Matrix3(), new Matrix3()];
  const places = [new Vector3(), new Vector3()];
  const dice = new Dice(turns, places);
  const floor = places.map((place) => place.y);
  for (let now = 10_000; now < 400_000; now += 10_000) {
    dice.roll(now);
    dice.update(now + 300, false);
    assert.ok(places[0]!.y > floor[0]! + 0.3, 'no meio do lance o dado está no ar');
    dice.update(now + 5000, false);
    turns.forEach((turn, i) => {
      const up = [0, 1, 2].map((axis) => new Vector3().setComponent(axis, 1).applyMatrix3(turn).y);
      assert.ok(Math.max(...up.map(Math.abs)) > 0.9999, `inclinado: ${up}`);
      assert.ok(Math.abs(places[i]!.y - floor[i]!) < 1e-9);
    });
  }
});

test('cada seção da página tem uma forma e cada fio um novelo', () => {
  assert.equal(TRANSITIONS, STAGE.end);
  const used = new Set(Array.from({ length: 1000 }, (_, i) => ballOf(i / 999)));
  assert.deepEqual([...used], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
});
