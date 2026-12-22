import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { run, saveSeries } from '../jobs/bcb-series.js';
import { buildApp } from '../src/app.js';
import { clearCache } from '../src/cache.js';
import { ensureBcbSchema, pglite, setDb, type Db } from '../src/funds/db.js';
import { bcb, fetchSeries, isFresh, storedSeries } from '../src/providers/bcb.js';

const DAY = 86400;
const today = Math.floor(Date.now() / 1000 / DAY) * DAY;
const daily = (n: number, rate: number, end = today) => Array.from({ length: n }, (_, i) => ({ time: end - (n - 1 - i) * DAY, value: rate }));
const realFetch = globalThis.fetch;
let db: Db;

before(async () => {
  db = await pglite();
  setDb(db);
  // Banco Central fora do ar durante todos os testes
  globalThis.fetch = async () => new Response('fora do ar', { status: 503 });
});
after(async () => { globalThis.fetch = realFetch; setDb(null); await db.end(); });

test('importação tenta de novo, grava, e o histórico sai do banco com o Banco Central fora do ar', async () => {
  let calls = 0;
  await run({ attempts: 2, waitMs: 0, log: () => {}, fetcher: async () => { if (++calls === 1) throw new Error('503'); return daily(800, 13.65); } });
  assert.equal(calls, 4); // três séries e a repetição da que falhou
  const h = await bcb.history!('CDI', '1A');
  assert.equal(h?.source, 'live');
  assert.equal(h?.bars.at(-1)?.time, today);
  assert.equal(h?.bars.at(-1)?.close, 13.65);
  assert.ok(h!.bars.length >= 365 && h!.bars.length < 400, `${h!.bars.length} barras`);
  assert.equal((await bcb.quotes(['CDI', 'SELIC'])).SELIC.price, 13.65);
});

test('série mais antiga ou pela metade não substitui a do banco', async () => {
  assert.equal(await saveSeries(db, 'CDI', daily(800, 1, today - 5 * DAY)), false);
  assert.equal(await saveSeries(db, 'CDI', daily(100, 1)), false);
  assert.equal(await saveSeries(db, 'CDI', []), false);
  assert.equal((await storedSeries(db, 'CDI')).at(-1)?.value, 13.65);
  assert.equal(await saveSeries(db, 'CDI', daily(801, 13.4)), true);
});

test('falha só avisa quando a série do banco está velha', async () => {
  const down = { attempts: 1, waitMs: 0, log: () => {}, fetcher: async () => { throw new Error('503'); } };
  await run(down);
  await db.query(`update public.bcb_series set days = array[1, 2], rates = array[1, 1] where symbol = 'CDI'`);
  await assert.rejects(run(down), /CDI/);
  assert.equal(isFresh('CDI', []), false);
  assert.equal(isFresh('IPCA', daily(2, 0.3, today - 60 * DAY)), true);
});

test('período longo vai em janelas sem repetir nem pular dias', async () => {
  const down = globalThis.fetch;
  const spans: [number, number][] = [];
  const at = (d: string) => { const [dd, mm, yy] = d.split('/').map(Number); return Date.UTC(yy, mm - 1, dd) / 1000 / DAY; };
  globalThis.fetch = async (u) => {
    const q = new URL(String(u)).searchParams;
    spans.push([at(q.get('dataInicial')!), at(q.get('dataFinal')!)]);
    const data = [];
    for (let d = at(q.get('dataInicial')!); d <= at(q.get('dataFinal')!); d++) {
      const t = new Date(d * DAY * 1000).toISOString().slice(0, 10).split('-').reverse().join('/');
      data.push({ data: t, valor: '10' });
    }
    return Response.json(data);
  };
  try {
    const days = (await fetchSeries('CDI', 3650)).map((p) => p.time / DAY);
    assert.ok(spans.length > 5 && spans.every(([a, b]) => b - a <= 400));
    assert.equal(days.length, 3651);
    assert.ok(days.every((d, i) => !i || d === days[i - 1] + 1));
  } finally { globalThis.fetch = down; }
});

test('mês repetido na emenda das janelas entra uma vez; nova tentativa continua de onde parou', async () => {
  const down = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => (++calls === 2 ? new Response('', { status: 503 }) : Response.json([{ data: '01/11/2025', valor: '0.3' }, { data: '01/10/2025', valor: '0.2' }]));
  try {
    const done = new Map();
    await assert.rejects(fetchSeries('IPCA', 700, 1, done), /503/);
    assert.deepEqual((await fetchSeries('IPCA', 700, 1, done)).map((p) => p.value), [0.2, 0.3]);
    assert.equal(calls, 3);
  } finally { globalThis.fetch = down; }
});

test('API: meses de IPCA negativo ou zero continuam no histórico', async () => {
  const vals = [0.4, 0.5, -0.36, -0.68, 0, 0.59, 0.41, 0.62, -0.1, 0.3];
  const now = new Date();
  const month = (i: number) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - vals.length + i, 1) / 1000;
  await db.query('delete from public.bcb_series where symbol = $1', ['IPCA']);
  await saveSeries(db, 'IPCA', vals.map((value, i) => ({ time: month(i), value })));
  clearCache();
  const app = await buildApp();
  try {
    const r = await app.inject('/api/history?symbol=IPCA&period=1A');
    assert.deepEqual(r.json().bars.map((b: { close: number }) => b.close), vals);
  } finally { await app.close(); }
});

test('a tabela pode ser criada mais de uma vez', async () => { await ensureBcbSchema(db); await ensureBcbSchema(db); });
