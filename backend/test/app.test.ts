import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanBars } from '../src/app.js';
import type { Bar } from '../src/types.js';

const bar = (time: number, close: number, extra: Partial<Bar> = {}): Bar => ({ time, open: close, high: close, low: close, close, volume: 1, ...extra });

test('ordena por tempo e remove tempos repetidos', () => {
  const out = cleanBars([bar(3, 10), bar(1, 10), bar(1, 11), bar(2, 10)]);
  assert.deepEqual(out.map((b) => b.time), [1, 2, 3]);
});

test('corrige máxima e mínima inconsistentes', () => {
  const [b] = cleanBars([bar(1, 10, { open: 12, high: 9, low: 11 })]);
  assert.equal(b.high, 12);
  assert.equal(b.low, 10);
});

test('remove preço absurdo fora da mediana local', () => {
  const xs = Array.from({ length: 11 }, (_, i) => bar(i, i === 5 ? 1000 : 10));
  const out = cleanBars(xs);
  assert.equal(out.length, 10);
  assert.ok(out.every((b) => b.close === 10));
});

test('descarta preços zerados ou inválidos', () => {
  assert.equal(cleanBars([bar(1, 0), bar(2, Number.NaN), bar(3, 5)]).length, 1);
});

test('referências de variação usam o fechamento de N pregões atrás', async () => {
  const { perfRefs } = await import('../src/app.js');
  const bars = Array.from({ length: 300 }, (_, i) => bar(i, 100 + i));
  const r = perfRefs(bars);
  assert.equal(r[5], 394);
  assert.equal(r[252], 147);
  assert.equal(r[365], undefined); // 299 pregões não cobrem 365
});

test('ano com feriados (250 pregões) ainda conta como 12 meses', async () => {
  const { perfRefs } = await import('../src/app.js');
  const r = perfRefs(Array.from({ length: 251 }, (_, i) => bar(i, 100 + i)));
  assert.equal(r[252], 100);
});

test('histórico de 3 meses não vira variação de 12 meses', async () => {
  const { perfRefs } = await import('../src/app.js');
  const r = perfRefs(Array.from({ length: 92 }, (_, i) => bar(i, 100 + i)));
  assert.ok(r[91]);
  assert.equal(r[183], undefined);
  assert.equal(r[365], undefined);
});

test('limite por pessoa usa x-real-ip só na Vercel', async () => {
  const { clientKey } = await import('../src/app.js');
  const req = { ip: '10.0.0.1', headers: { 'x-real-ip': '200.1.2.3' } };
  const prev = process.env.VERCEL;
  delete process.env.VERCEL;
  assert.equal(clientKey(req), '10.0.0.1'); // fora da Vercel o cabeçalho pode ser forjado
  process.env.VERCEL = '1';
  assert.equal(clientKey(req), '200.1.2.3');
  if (prev === undefined) delete process.env.VERCEL; else process.env.VERCEL = prev;
});
