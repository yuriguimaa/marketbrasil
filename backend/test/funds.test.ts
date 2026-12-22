import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { cleanSeries, epochDay, isSubclass, returnsOf, shortName, subclassLabel, yearChunks } from '../jobs/cvm.js';
import { FundBuilder, writeFunds } from '../jobs/cvm-funds.js';
import { cleanTerm, parseXpRows } from '../jobs/xp-funds.js';
import { readFileSync } from 'node:fs';
import { ensureSchema, pglite, setDb, type Db } from '../src/funds/db.js';

// ---------- funções puras ----------

test('nome curto no padrão de mercado', () => {
  assert.equal(shortName('QUARTER PRECATÓRIOS FUNDO DE INVESTIMENTO EM  COTAS DE FUNDOS DE INVESTIMENTO FINANCEIRO'), 'Quarter Precatórios FIC FIF');
  assert.equal(shortName('BB TOP RF ARROJADO FUNDO DE INVESTIMENTO FINANCEIRO RENDA FIXA LONGO PRAZO RESPONSABILIDADE LIMITADA'), 'BB Top RF Arrojado FIF Renda Fixa LP');
  assert.equal(shortName('SANTANDER RENDA FIXA REFERENCIADO DI - FIF RESP LIMITADA'), 'Santander Renda Fixa Referenciado DI - FIF');
});

test('remove cota absurda isolada e mantém a última de cada dia', () => {
  const { days, quotas } = cleanSeries([1, 2, 3, 4, 4], [10, 10.1, 1010, 10.2, 10.3]);
  assert.deepEqual(days, [1, 2, 4]);
  assert.deepEqual(quotas, [10, 10.1, 10.3]);
});

const D = (iso: string) => epochDay(iso);

test('rentabilidade no mês, no ano e em 12 meses', () => {
  const r = returnsOf([D('2025-12-15'), D('2025-12-31'), D('2026-11-30'), D('2026-12-15')], [1, 1.1, 1.2, 1.32]);
  assert.ok(Math.abs(r.month! - 10) < 1e-9);          // desde 30/11
  assert.ok(Math.abs(r.year! - 20) < 1e-9);           // desde 31/12 do ano anterior
  assert.ok(Math.abs(r.m12! - 32) < 1e-9);            // desde 15/12 do ano anterior
  assert.equal(r.m24, undefined);                     // histórico curto
});

test('blocos anuais usam o dia do ano', () => {
  const c = yearChunks([D('2025-12-31'), D('2026-01-01'), D('2026-01-02')], [1, 2, 3]);
  assert.deepEqual(c.get(2025), { days: [365], quotas: [1] });
  assert.deepEqual(c.get(2026), { days: [1, 2], quotas: [2, 3] });
});

// ---------- importação + API num Postgres em memória ----------

const CLASSES = `ID_Registro_Fundo;ID_Registro_Classe;CNPJ_Classe;Tipo_Classe;Denominacao_Social;Situacao;Classificacao;Indicador_Desempenho;Classificacao_Anbima;Forma_Condominio;Exclusivo;Publico_Alvo;Patrimonio_Liquido
1;10;57070106000189;Classes de Cotas de Fundos FIF;QUARTER PRECATÓRIOS FUNDO DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO FINANCEIRO;Em Funcionamento Normal;Multimercado;Não se aplica;Multimercados Livre;Aberto;N;Profissional;100
2;20;11111111000111;Classes de Cotas de Fundos FIF;EXEMPLO DI FUNDO DE INVESTIMENTO FINANCEIRO RENDA FIXA;Em Funcionamento Normal;Renda Fixa;CDI;;Aberto;N;Público Geral;50
3;30;22222222000122;Classes de Cotas de Fundos FIF;FUNDO EXCLUSIVO;Em Funcionamento Normal;Ações;;;Aberto;S;Profissional;10
4;40;33333333000133;Classes de Cotas de Fundos FIF;FUNDO CANCELADO;Cancelado;Ações;;;Aberto;N;Público Geral;10`;
const PARENTS = `ID_Registro_Fundo;Gestor;Administrador
1;QUARTER GESTORA;ADM A
2;GESTORA EXEMPLO;ADM B`;
const EXTRATO = `TP_FUNDO_CLASSE;CNPJ_FUNDO_CLASSE;DT_COMPTC;APLIC_MIN;TAXA_ADM;EXISTE_TAXA_PERFM;TAXA_PERFM;QT_DIA_PAGTO_RESGATE;CLASSE_ANBIMA
CLASSES - FIF;11.111.111/0001-11;2026-01-10;100.00;0.30;N;;0;RF DI
CLASSES - FIF;11.111.111/0001-11;2025-01-10;500.00;262600.00;N;;5;RF DI`;
const daily = (rows: [string, string, number, number][]) => 'TP_FUNDO_CLASSE;CNPJ_FUNDO_CLASSE;ID_SUBCLASSE;DT_COMPTC;VL_QUOTA;VL_PATRIM_LIQ;NR_COTST\n'
  + rows.map(([cnpj, d, q, pl]) => `CLASSES - FIF;${cnpj};;${d};${q};${pl};10`).join('\n');

let db: Db;
let app: FastifyInstance;

before(async () => {
  db = await pglite();
  await ensureSchema(db);
  setDb(db);
  const b = new FundBuilder();
  b.setRegistry(CLASSES, PARENTS);
  b.addExtrato(EXTRATO);
  b.addDaily(daily([['57.070.106/0001-89', '2025-12-31', 1.0, 100], ['11.111.111/0001-11', '2025-12-31', 2.0, 50], ['22.222.222/0001-22', '2025-12-31', 5, 10]]));
  b.addDaily(daily([['57.070.106/0001-89', '2026-01-02', 1.1, 110], ['11.111.111/0001-11', '2026-01-02', 2.02, 55]]));
  await writeFunds(db, b.finish(), { years: [2025, 2026], full: true });
  const { buildApp } = await import('../src/app.js');
  app = await buildApp();
});
after(async () => { await app?.close(); await db?.end(); });

test('importa só fundos em funcionamento e não exclusivos, com extrato mais recente', async () => {
  const { rows } = await db.query('select id, name, admin_fee, min_investment, redemption_days, manager, benchmark from public.funds order by id');
  assert.deepEqual(rows.map((r) => r.id), ['11111111000111', '57070106000189']);
  const di = rows[0];
  assert.equal(di.name, 'Exemplo DI FIF Renda Fixa');
  assert.equal(Number(di.admin_fee).toFixed(2), '0.30');
  assert.equal(Number(di.min_investment), 100);
  assert.equal(di.redemption_days, 0);
  assert.equal(di.manager, 'GESTORA EXEMPLO');
  assert.equal(rows[1].benchmark, null); // "Não se aplica"
});

test('API: lista com busca sem acento, filtro e contagem por categoria', async () => {
  const res = await app.inject('/api/funds?q=precatorios');
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.total, 1);
  assert.equal(body.rows[0].name, 'Quarter Precatórios FIC FIF');
  assert.equal(body.rows[0].cnpj, '57.070.106/0001-89');
  assert.ok(Math.abs(body.rows[0].returns.year - 10) < 1e-4);
  assert.deepEqual(body.counts, { multimercado: 1, 'renda-fixa': 1 });
  assert.equal(body.updatedAt, '2026-01-02');
  assert.equal((await app.inject('/api/funds?category=renda-fixa&sort=name&dir=1')).json().rows[0].id, '11111111000111');
  assert.equal((await app.inject('/api/funds?q=57.070')).json().total, 1);
  assert.match(res.headers['cache-control'] as string, /s-maxage/);
});

test('API: busca por ids e histórico de cotas', async () => {
  const look = (await app.inject('/api/funds/lookup?ids=57070106000189,00000000000000')).json();
  assert.deepEqual(look.rows.map((r: any) => r.id), ['57070106000189']);
  const h = (await app.inject('/api/funds/57070106000189/history')).json();
  assert.deepEqual(h.points.map((p: number[]) => new Date(p[0] * 1000).toISOString().slice(0, 10)), ['2025-12-31', '2026-01-02']);
  assert.ok(Math.abs(h.points[1][1] - 1.1) < 1e-6);
  const from = (await app.inject('/api/funds/57070106000189/history?from=2026-01-01')).json();
  assert.equal(from.points.length, 1);
  assert.equal((await app.inject('/api/funds/99999999000199/history')).statusCode, 404);
  assert.equal((await app.inject('/api/funds/abc/history')).statusCode, 400);
});

// ---------- lista de fundos da XP ----------

const XP_SHEET: unknown[][] = [
  ['Ativos', 'CNPJ', 'Aplicação Mínima', 'Cotização de Resgate', 'Liquidação de Resgate', 'ROA (%)', 'Rentabilidade Bruta 12M (%)', 'Risco', 'Ações'],
  ['Quarter Precatórios FIC FIF', '57.070.106/0001-89', 1000, 'D+30 (Dias Corridos)', 'D+1 (Dias Úteis)', 0.9, 19.2, 13, null],
  ['FII Exemplo - Subclasse A', '44.444.444/0001-44', 50000, 'Prazo de duração de 10 anos._x000D_', '-', 1.1, 'N/D', 50, null],
  ['FII Exemplo - Subclasse B', '44.444.444/0001-44', 25000, 'Prazo de duração de 10 anos.', 'null', 1.2, 'N/D', 50, null],
];

test('planilha da XP: um fundo por CNPJ, prazos limpos e sem o ROA', () => {
  const xs = parseXpRows(XP_SHEET);
  assert.equal(xs.length, 2);
  const fii = xs.find((x) => x.id === '44444444000144')!;
  assert.equal(fii.minInvestment, 25000); // entre subclasses, a menor aplicação
  assert.equal(fii.quotation, 'Prazo de duração de 10 anos.');
  assert.equal(fii.settlement, null);
  assert.equal(cleanTerm('D+30 (Dias Corridos)'), 'D+30 (Dias Corridos)');
  // a receita do assessor e a rentabilidade da planilha nunca saem dela
  assert.doesNotMatch(JSON.stringify(xs), /roa|0\.9|19\.2/i);
  assert.throws(() => parseXpRows([['Nome', 'Outra']]), /CNPJ|Ativos/);
});

test('arquivo publicado da XP não traz ROA nem rentabilidade', () => {
  const file = new URL('../data/xp-funds.json', import.meta.url);
  const { funds } = JSON.parse(readFileSync(file, 'utf8')) as { funds: Record<string, unknown>[] };
  assert.ok(funds.length > 0);
  for (const f of funds) assert.deepEqual(Object.keys(f).sort(), ['id', 'minInvestment', 'name', 'quotation', 'risk', 'settlement']);
});

test('fundos da XP entram mesmo sem cota diária e a API filtra por eles', async () => {
  const xdb = await pglite();
  await ensureSchema(xdb);
  const b = new FundBuilder();
  b.setXp(parseXpRows(XP_SHEET));
  b.setRegistry(CLASSES + '\n5;50;44444444000144;Classes de Cotas de Fundos FII;FII EXEMPLO FUNDO DE INVESTIMENTO IMOBILIÁRIO;Em Funcionamento Normal;;;;Fechado;S;Qualificado;900', PARENTS);
  b.addDaily(daily([['57.070.106/0001-89', '2026-01-02', 1.1, 110], ['11.111.111/0001-11', '2026-01-02', 2.02, 55]]));
  await writeFunds(xdb, b.finish(), { years: [2026], full: true });
  setDb(xdb);
  try {
    const all = (await app.inject('/api/funds')).json();
    assert.equal(all.total, 3);
    assert.equal(all.xpTotal, 2);
    const xp = (await app.inject('/api/funds?xp=1&sort=xpRisk&dir=1')).json();
    assert.deepEqual(xp.rows.map((r: any) => r.id), ['57070106000189', '44444444000144']);
    assert.deepEqual(xp.counts, { multimercado: 1, fii: 1 });
    const [quarter, fii] = xp.rows;
    assert.deepEqual(quarter.xp, { name: 'Quarter Precatórios FIC FIF', risk: 13, minInvestment: 1000, quotation: 'D+30 (Dias Corridos)', settlement: 'D+1 (Dias Úteis)' });
    assert.equal(fii.quota, null); // FII exclusivo, sem informe diário: entra pela lista da XP
    assert.equal(fii.category, 'fii');
    assert.equal((await app.inject('/api/funds?q=subclasse')).json().total, 1); // busca também pelo nome na XP
    // comparador e busca de ativos: só fundos com cota diária
    assert.deepEqual((await app.inject('/api/funds?quota=1&sort=name&dir=1')).json().rows.map((r: any) => r.id), ['11111111000111', '57070106000189']);
    assert.equal((await app.inject('/api/funds/44444444000144/history')).statusCode, 404);
  } finally {
    setDb(db);
    await xdb.end();
  }
});

test('banco já criado ganha as colunas da XP', async () => {
  const old = await pglite();
  await old.script(readFileSync(new URL('../../supabase/migrations/003_funds.sql', import.meta.url), 'utf8').replace(/^revoke .*$/m, ''));
  await ensureSchema(old);
  const { rows } = await old.query<{ n: number }>(`select count(*)::int as n from information_schema.columns where table_name = 'funds' and column_name like 'xp_%'`);
  assert.equal(rows[0].n, 5);
  await old.end();
});

test('subclasse da XP: rótulo do nome comercial contra o nome oficial', () => {
  assert.equal(subclassLabel('Kinea IPCA Dinâmico II FIF RF RL - Subclasse II'), 'ii');
  assert.equal(subclassLabel('OWN Participações FIF em Ações - Sub A'), 'a');
  assert.equal(subclassLabel('Verde FIC FIF'), null);
  assert.ok(isSubclass('SUBCLASSE II DO KINEA IPCA DINÂMICO II', 'ii'));
  assert.ok(!isSubclass('SUBCLASSE III DO KINEA IPCA DINÂMICO II', 'ii'));
  assert.ok(isSubclass('SUBCLASSE KADIMA HIGH VOL FIC', 'kadima high v'));
});

test('fundo dividido em subclasses segue com a cota da subclasse', async () => {
  const day = (i: number) => new Date(Date.UTC(2025, 10, 1) + i * 86_400_000).toISOString().slice(0, 10);
  const HEAD = 'CNPJ_FUNDO_CLASSE;ID_SUBCLASSE;DT_COMPTC;VL_QUOTA;VL_PATRIM_LIQ;NR_COTST\n';
  const build = (subs: [string, number, number][], xpName?: string) => {
    const b = new FundBuilder();
    if (xpName) b.setXp([{ id: '11111111000111', name: xpName } as any]);
    b.setRegistry(CLASSES, PARENTS, 'ID_Subclasse;Denominacao_Social\nS1;SUBCLASSE I DO EXEMPLO\nS2;SUBCLASSE II DO EXEMPLO');
    const rows: string[] = [];
    for (let i = 0; i < 40; i++) rows.push(`11111111000111;;${day(i)};${2 + i * 0.001};100;5`);
    for (let i = 40; i < 80; i++) for (const [s, q, pl] of subs) rows.push(`11111111000111;${s};${day(i)};${q + (i - 40) * 0.001};${pl};5`);
    b.addDaily(HEAD + rows.join('\n'));
    return b.finish();
  };
  // cota contínua: emenda as duas séries; sem indicação da XP, vale a de maior patrimônio
  const joined = build([['S1', 2.04, 90], ['S2', 1.5, 10]]);
  assert.equal(joined.quotes.get('11111111000111')!.days.length, 80);
  assert.ok(!joined.funds[0].restarted);
  // a XP vende a subclasse II, cuja cota recomeçou: só o histórico dela, sem salto inventado
  const cut = build([['S1', 2.04, 90], ['S2', 1.5, 10]], 'Exemplo DI - Subclasse II');
  assert.equal(cut.quotes.get('11111111000111')!.quotas[0], 1.5);
  assert.equal(cut.funds[0].firstDate, day(40));
  assert.ok(cut.funds[0].restarted);

  // no banco, a cota antiga sai junto (inclusive de anos que a carga diária não regrava)
  const mem = await pglite();
  await ensureSchema(mem);
  await writeFunds(mem, joined, { years: [2025, 2026], full: true });
  await mem.query("insert into public.fund_quotes values ('11111111000111', 2024, '{1}', '{1}')");
  await writeFunds(mem, cut, { years: [2025, 2026], full: false });
  const { rows } = await mem.query('select year, quotas::float8[] as quotas from public.fund_quotes order by year');
  assert.deepEqual(rows.map((r: any) => Number(r.year)), [2025, 2026]);
  assert.equal(rows[0].quotas[0], 1.5);
  assert.equal((await mem.query('select first_date::text as d from public.funds')).rows[0].d, day(40));
  await mem.end();
});
