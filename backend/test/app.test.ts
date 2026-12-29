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

test('cotação dos ETFs sai das velas diárias; recém-listado usa a abertura', async () => {
  const { lastQuote } = await import('../src/providers/yahoo.js');
  const q = lastQuote('LFTS11', [bar(D, 100), bar(2 * D, 102, { volume: 10 })])!;
  assert.equal(q.prevClose, 100);
  assert.ok(Math.abs(q.changePct - 2) < 1e-9);
  assert.equal(q.volumeFin, 1020);
  assert.equal(lastQuote('XF3511', [bar(D, 10, { open: 8 })])!.changePct, 25);
  assert.equal(lastQuote('STRH11', []), undefined);
  // série sem os últimos pregões: vale o fechamento anterior informado à parte
  assert.ok(Math.abs(lastQuote('BOVV11', [bar(D, 170.42), bar(6 * D, 170.66)], {}, 173.12)!.changePct + 1.42) < 0.01);
  assert.equal(lastQuote('BOVV11', [bar(D, 170.42), bar(6 * D, 170.66)], {}, null), undefined);
});

test('nomes e categorias dos ETFs da B3', async () => {
  const { etfName, etfCategory } = await import('../jobs/b3-etfs.js');
  assert.equal(etfName('BB ETF IBOVESPA FUNDO DE ÍNDICE RESPONSABILIDADE LIMITADA'), 'BB ETF Ibovespa');
  assert.equal(etfName('TREND ETF B3 REALBRLCLASSE DE ÍNDICE  RESPONSABILIDADE LIMITADA'), 'Trend ETF B3 Real BRL');
  assert.equal(etfCategory('LFTS11', 'Investo Teva Tesouro Selic ETF', 'ETF-RF'), 'Renda Fixa');
  assert.equal(etfCategory('SPXB11', 'BTG Pactual S&P 500', 'ETF'), 'Internacional');
  assert.equal(etfCategory('BOVA11', 'iShares Ibovespa', 'ETF'), 'Renda Variável BR');
});

test('ETF: aplica o desdobramento que faltou e descarta preço antigo em outra escala', async () => {
  const { repairBars } = await import('../src/providers/yahoo.js');
  const split = repairBars([bar(D, 400), bar(2 * D, 408), bar(3 * D, 50), bar(4 * D, 51)], [{ date: 3 * D, numerator: 8, denominator: 1 }], false);
  assert.deepEqual(split.map((b) => b.close), [50, 51, 50, 51]);
  // já ajustado pela fonte: não divide de novo
  assert.deepEqual(repairBars([bar(D, 50), bar(2 * D, 51), bar(3 * D, 50)], [{ date: 3 * D, numerator: 8, denominator: 1 }], false).map((b) => b.close), [50, 51, 50]);
  assert.deepEqual(repairBars([bar(D, 63), bar(2 * D, 97), bar(3 * D, 98)], [], true).map((b) => b.close), [97, 98]);
  // queda forte de mercado em ETF de ações continua no histórico
  assert.equal(repairBars([bar(D, 100), bar(2 * D, 65)], [], false).length, 2);
});

test('dividend yield do ETF soma 12 meses e não inventa zero', async () => {
  const { yieldOf } = await import('../src/providers/yahoo.js');
  const now = 1000 * D;
  assert.equal(yieldOf([{ date: now - 400 * D, amount: 50 }, { date: now - 30 * D, amount: 1 }, { date: now - 60 * D, amount: 1 }], 100, now), 2);
  assert.equal(yieldOf([], 100, now), undefined);
});

test('ETF cruza com o cadastro da CVM pela razão social; nome ambíguo fica sem dado', async () => {
  const { matchEtfs, saveEtfs } = await import('../jobs/etf-info.js');
  const { ensureEtfSchema, pglite } = await import('../src/funds/db.js');
  const classes = ['ID_Registro_Fundo;CNPJ_Classe;Denominacao_Social;Situacao;Patrimonio_Liquido;Data_Patrimonio_Liquido',
    '1;10406511000161;ISHARES IBOVESPA CLASSE DE ÍNDICE - RESPONSABILIDADE LIMITADA;Em Funcionamento Normal;16544538470.23;2026-12-16',
    '2;11111111000111;ETF X FUNDO DE ÍNDICE;Em Funcionamento Normal;10;2026-12-16', '2;22222222000122;ETF X CLASSE DE ÍNDICE;Em Funcionamento Normal;20;2026-12-16'].join('\n');
  const funds = 'ID_Registro_Fundo;Denominacao_Social;Gestor;Administrador\n1;ISHARES;BLACKROCK BRASIL GESTORA DE INVESTIMENTOS LTDA;BANCO BNP PARIBAS BRASIL S/A\n2;Y;;';
  const rows = matchEtfs([{ acronym: 'BOVA', fundName: 'ISHARES IBOVESPA FUNDO DE  ÍNDICE RESPONSABILIDADE LIMITADA' }, { acronym: 'XXXX', fundName: 'ETF X FUNDO DE ÍNDICE' }], classes, funds);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ticker, 'BOVA11');
  assert.equal(rows[0].manager, 'BlackRock');
  assert.equal(rows[0].netWorth, 16544538470.23);
  const db = await pglite();
  await ensureEtfSchema(db); await ensureEtfSchema(db);
  await saveEtfs(db, rows); await saveEtfs(db, rows);
  assert.equal((await db.query('select * from public.etf_info')).rows.length, 1);
  await db.end();
});

test('nomes e setores das ações da B3', async () => {
  const { stockName, stockSector } = await import('../jobs/b3-stocks.js');
  assert.equal(stockName('TAEE11', 'TRANSMISSORA ALIANÇA DE ENERGIA ELÉTRICA S.A.'), 'Taesa Unit');
  assert.equal(stockName('BRKM5', 'BRASKEM S.A.'), 'Braskem PNA');
  assert.equal(stockSector('EGIE3', 'Energia Elétrica'), 'Energia Elétrica');
  assert.equal(stockSector('ZZZZ3', 'Emp. Adm. Part. - Sem Setor Principal'), 'Outros');
});

test('ação: corrige o desdobramento sem descartar as velas longas', async () => {
  const { repairBars } = await import('../src/providers/yahoo.js');
  assert.equal(repairBars([bar(D, 1), bar(30 * D, 4), bar(60 * D, 5)], [], false, true, false).length, 3);
});

test('lista de ações: acrescenta as novas e nunca tira nem renomeia as que já estão no site', async () => {
  const { mergeStocks } = await import('../jobs/b3-stocks.js');
  const r = mergeStocks([['BBBB3', 'Bê ON', 'Bancos'], ['CCCC3', 'Cê ON', 'Varejo']], [['AAAA3', 'Á ON', 'Saúde'], ['CCCC3', 'Outro nome', 'Outros']]);
  assert.deepEqual(r.rows.map((x) => x[1]), ['Á ON', 'Bê ON', 'Cê ON']);
  assert.deepEqual([r.added.length, r.quiet], [1, ['BBBB3']]);
  assert.throws(() => mergeStocks([], Array.from({ length: 26 }, (_, i) => [`A${i}`, '', ''] as const)), /26 ações novas/);
});

test('notícias do papel: nomes, assunto e filtro de nomes que também são outra coisa', async () => {
  const { companyNames, slugOf, topicFilter } = await import('../src/providers/news.js');
  assert.deepEqual(companyNames('PCAR3'), ['Pão de Açúcar', 'GPA']);
  assert.deepEqual(companyNames('AXIA3'), ['Axia', 'Axia Energia', 'Eletrobras']);
  assert.equal(slugOf('Pão de Açúcar'), 'pao-de-acucar');
  // página "mundial" fala de futebol: nada cita MNDL3, nada entra
  assert.equal(topicFilter('MNDL3', ['Mundial'], '<item>Mundial de Clubes</item>')('Mundial de Clubes', 'Mundial de Clubes'), false);
  const vale = topicFilter('VALE3', ['Vale'], '<item>Vale (VALE3) sobe</item>');
  assert.equal(vale('minério cai e pesa em VALE3', 'Minério cai'), true);
  assert.equal(vale('texto', 'Lucro da Vale cresce'), true);
  assert.equal(vale('texto', 'Quanto custa um vale-presente'), false);
});

test('notícia: o título define a categoria antes do resumo', async () => {
  const { categoryOf } = await import('../src/providers/news.js');
  assert.equal(categoryOf('Ibovespa em dólar sobe hoje', 'Ibovespa em dólar sobe hoje'), 'Mercado');
  assert.equal(categoryOf('Ambev anuncia dividendos', 'Ambev anuncia dividendos. Com juros altos, papel cai'), 'Empresas');
  assert.equal(categoryOf('Veja a agenda', 'Copom decide'), 'Juros');
});

test('FIIs com DY não confiável estão na lista do site', async () => {
  const { B3_FIIS, FII_DY_UNRELIABLE } = await import('../src/b3-fiis.js');
  for (const s of FII_DY_UNRELIABLE) assert.ok(B3_FIIS.includes(s), s);
});
