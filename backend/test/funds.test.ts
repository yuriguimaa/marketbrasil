import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { cleanSeries, epochDay, returnsOf, shortName, yearChunks } from '../jobs/cvm.js';
import { FundBuilder, writeFunds } from '../jobs/cvm-funds.js';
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
