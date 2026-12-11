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

const D = 86400;
/** Barras diárias de pregão (sem fins de semana), uma por dia útil, terminando em `n` barras. */
const tradingDays = (n: number) => {
  const out: Bar[] = [];
  for (let t = 0; out.length < n; t += D) { const wd = new Date(t * 1000).getUTCDay(); if (wd % 6) out.push(bar(t, 100 + out.length)); }
  return out;
};

test('bolsa: referência de 21 pregões fica perto de um mês atrás', async () => {
  const { perfRefs } = await import('../src/app.js');
  const bars = tradingDays(300);
  const r = perfRefs(bars);
  const back = bars[bars.length - 1].close - r[21];
  assert.ok(back >= 20 && back <= 23, `voltou ${back} pregões`);
  assert.ok(r[252]);
});

test('cripto espaçada (uma barra a cada 4 dias): 7 dias olha 7 dias atrás, não 7 barras', async () => {
  const { perfRefs } = await import('../src/app.js');
  const bars = Array.from({ length: 92 }, (_, i) => bar(i * 4 * D, 100 + i));
  const r = perfRefs(bars, true);
  assert.equal(r[7], 100 + 89); // 8 dias atrás (2 barras), não 28
  assert.equal(r[91], 100 + 68);
});

test('histórico de 3 meses não vira variação de 6 ou 12 meses', async () => {
  const { perfRefs } = await import('../src/app.js');
  const bars = Array.from({ length: 92 }, (_, i) => bar(i * D, 100 + i));
  const r = perfRefs(bars, true);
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
