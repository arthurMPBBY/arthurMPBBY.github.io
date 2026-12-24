import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CornerDetector } from '../src/lib/corner.ts';

const create = () => new CornerDetector({ triggerSize: 2, dwellMs: 180, rearmDistance: 24, cooldownMs: 700 });
const at = (d: CornerDetector, x: number, y: number, now: number) => d.update(x, y, 800, 500, now);

test('só dispara depois da espera', () => {
  const d = create();
  assert.equal(at(d, 0, 0, 0), null);
  assert.equal(at(d, 1, 1, 179), null);
  assert.equal(at(d, 1, 1, 180), 'top-left');
});

test('passar rápido pelo canto não acumula tempo', () => {
  const d = create();
  at(d, 0, 0, 0);
  at(d, 10, 10, 100);
  at(d, 0, 0, 170);
  assert.equal(at(d, 0, 0, 300), null);
});

test('só rearma depois de se afastar', () => {
  const d = create();
  at(d, 800, 500, 0);
  assert.equal(at(d, 800, 500, 200), 'bottom-right');
  at(d, 790, 490, 1000);
  at(d, 800, 500, 1100);
  assert.equal(at(d, 800, 500, 2000), null);
  at(d, 400, 250, 2100);
  at(d, 800, 500, 2200);
  assert.equal(at(d, 800, 500, 2400), 'bottom-right');
});
