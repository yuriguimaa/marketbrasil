/**
 * API dos fundos de investimento (dados da CVM importados por jobs/cvm-funds.ts).
 *   GET /api/funds                   lista com busca, filtros (xp=1: só fundos da XP; quota=1: só com cota diária), ordem e paginação
 *   GET /api/funds/lookup?ids=…      dados de alguns fundos (comparador, carteira, watchlist)
 *   GET /api/funds/:id/history       cotas diárias
 * Os dados mudam uma vez por dia: a CDN guarda as respostas por uma hora.
 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import { getDb } from './db.js';

const CATEGORIES = ['renda-fixa', 'multimercado', 'acoes', 'cambial', 'fidc', 'fii', 'fip', 'fiagro', 'outros'] as const;
const SORTS: Record<string, string> = {
  name: 'name', netWorth: 'net_worth', holders: 'holders', month: 'ret_month', year: 'ret_year', m12: 'ret_12m', m24: 'ret_24m',
  adminFee: 'admin_fee', perfFee: 'perf_fee', minInvestment: 'min_investment', redemptionDays: 'redemption_days', vol12m: 'vol_12m',
  xpRisk: 'xp_risk', xpMinInvestment: 'xp_min_investment',
};
const DAY = 86_400_000;

const COLUMNS = `id, name, legal_name, kind, category, cvm_class, anbima, benchmark, manager, administrator, audience, open,
  admin_fee, perf_fee, min_investment, redemption_days, net_worth, holders, first_date::text as first_date, last_date::text as last_date,
  last_quota, prev_quota, ret_month, ret_year, ret_12m, ret_24m, vol_12m,
  xp_name, xp_risk, xp_min_investment, xp_quotation, xp_settlement`;

export interface FundDTO {
  id: string; cnpj: string; name: string; legalName: string; kind: string; category: string; cvmClass: string | null; anbima: string | null;
  benchmark: string | null; manager: string | null; administrator: string | null; audience: string | null; open: boolean | null;
  adminFee: number | null; perfFee: number | null; minInvestment: number | null; redemptionDays: number | null; netWorth: number | null; holders: number | null;
  firstDate: string | null; lastDate: string | null; quota: number | null; prevQuota: number | null;
  returns: { month?: number; year?: number; m12?: number; m24?: number }; vol12m: number | null;
  /** Dados da lista da XP (null quando a XP não distribui o fundo). */
  xp: { name: string; risk: number | null; minInvestment: number | null; quotation: string | null; settlement: string | null } | null;
}

const n = (v: unknown) => (v == null ? null : Number(v));
const opt = (v: unknown) => (v == null ? undefined : Number(v));
export const formatCnpj = (id: string) => id.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function toDTO(r: any): FundDTO {
  return {
    id: r.id, cnpj: formatCnpj(r.id), name: r.name, legalName: r.legal_name, kind: r.kind, category: r.category, cvmClass: r.cvm_class, anbima: r.anbima,
    benchmark: r.benchmark, manager: r.manager, administrator: r.administrator, audience: r.audience, open: r.open,
    adminFee: n(r.admin_fee), perfFee: n(r.perf_fee), minInvestment: n(r.min_investment), redemptionDays: n(r.redemption_days),
    netWorth: n(r.net_worth), holders: n(r.holders), firstDate: r.first_date, lastDate: r.last_date,
    quota: n(r.last_quota), prevQuota: n(r.prev_quota),
    returns: { month: opt(r.ret_month), year: opt(r.ret_year), m12: opt(r.ret_12m), m24: opt(r.ret_24m) },
    vol12m: n(r.vol_12m),
    xp: r.xp_name == null ? null
      : { name: r.xp_name, risk: n(r.xp_risk), minInvestment: n(r.xp_min_investment), quotation: r.xp_quotation, settlement: r.xp_settlement },
  };
}

const cacheable = (reply: FastifyReply) => reply.header('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');

interface ListQuery { q?: string; category?: string; audience?: string; open?: string; maxRedemption?: number; xp?: string; quota?: string; sort: string; dir: number; offset: number; limit: number }

export async function fundRoutes(api: FastifyInstance, limited: object) {
  const unavailable = (reply: FastifyReply) => reply.code(503).send({ error: 'fundos indisponíveis: banco não configurado' });

  api.get<{ Querystring: ListQuery }>('/funds', {
    config: limited,
    schema: {
      querystring: {
        type: 'object',
        properties: {
          q: { type: 'string', maxLength: 80 },
          category: { type: 'string', enum: [...CATEGORIES, ''] },
          audience: { type: 'string', enum: ['geral', 'qualificado', 'profissional', ''] },
          open: { type: 'string', enum: ['1', ''] },
          maxRedemption: { type: 'integer', minimum: 0, maximum: 3650 },
          xp: { type: 'string', enum: ['1', ''] },
          quota: { type: 'string', enum: ['1', ''] },
          sort: { type: 'string', enum: Object.keys(SORTS), default: 'netWorth' },
          dir: { type: 'integer', enum: [1, -1], default: -1 },
          offset: { type: 'integer', minimum: 0, maximum: 100_000, default: 0 },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
        },
      },
    },
  }, async (req, reply) => {
    const db = await getDb();
    if (!db) return unavailable(reply);
    const { q, category, audience, open, maxRedemption, xp, quota, sort, dir, offset, limit } = req.query;
    const where: string[] = [];
    const params: unknown[] = [];
    const p = (v: unknown) => { params.push(v); return '$' + params.length; };
    const term = q?.trim();
    if (term) {
      const dig = term.replace(/\D/g, '');
      // busca só pelo CNPJ quando o texto inteiro parece um número
      if (dig.length >= 3 && /^[\d./\s-]+$/.test(term)) where.push(`id like ${p('%' + dig + '%')}`);
      else for (const w of plain(term).split(/\s+/).filter(Boolean).slice(0, 6)) where.push(`search like ${p('%' + w.replace(/[\\%_]/g, '\\$&') + '%')}`);
    }
    if (category) where.push(`category = ${p(category)}`);
    if (audience) where.push(`audience = ${p(audience)}`);
    if (open === '1') where.push('open is true');
    if (maxRedemption != null) where.push(`redemption_days <= ${p(maxRedemption)}`);
    if (xp === '1') where.push('xp_name is not null');
    // só fundos com cota diária (comparador, carteira e watchlist precisam do histórico)
    if (quota === '1') where.push('last_quota is not null');
    const order = `${SORTS[sort]} ${dir === 1 ? 'asc' : 'desc'} nulls last, net_worth desc nulls last, id`;
    const sql = `select ${COLUMNS}, count(*) over()::int as total from public.funds
      ${where.length ? 'where ' + where.join(' and ') : ''} order by ${order} limit ${p(limit)} offset ${p(offset)}`;
    const [{ rows }, counts, last, xpCount] = await Promise.all([
      db.query(sql, params),
      xp === '1'
        ? db.query<{ category: string; n: number }>('select category, count(*)::int as n from public.funds where xp_name is not null group by category')
        : db.query<{ category: string; n: number }>('select category, n from public.fund_category_counts'),
      db.query<{ d: string | null }>('select max(last_date)::text as d from public.funds'),
      db.query<{ n: number }>('select count(*)::int as n from public.funds where xp_name is not null'),
    ]);
    cacheable(reply);
    return {
      total: rows[0]?.total ?? (offset ? (await db.query(`select count(*)::int as n from public.funds ${where.length ? 'where ' + where.join(' and ') : ''}`, params.slice(0, -2))).rows[0].n : 0),
      rows: rows.map(toDTO),
      counts: Object.fromEntries(counts.rows.map((c) => [c.category, Number(c.n)])),
      updatedAt: last.rows[0]?.d ?? null,
      xpTotal: Number(xpCount.rows[0]?.n ?? 0),
    };
  });

  api.get<{ Querystring: { ids: string } }>('/funds/lookup', {
    config: limited,
    schema: { querystring: { type: 'object', required: ['ids'], properties: { ids: { type: 'string', maxLength: 800 } } } },
  }, async (req, reply) => {
    const db = await getDb();
    if (!db) return unavailable(reply);
    const ids = [...new Set(req.query.ids.split(',').map((s) => s.replace(/\D/g, '')).filter((s) => s.length === 14))].slice(0, 50);
    if (!ids.length) return { rows: [] };
    const { rows } = await db.query(`select ${COLUMNS} from public.funds where id = any($1::text[])`, ['{' + ids.join(',') + '}']);
    cacheable(reply);
    return { rows: rows.map(toDTO) };
  });

  api.get<{ Params: { id: string }; Querystring: { from?: string } }>('/funds/:id/history', {
    config: limited,
    schema: {
      params: { type: 'object', properties: { id: { type: 'string', pattern: '^[0-9]{14}$' } } },
      querystring: { type: 'object', properties: { from: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' } } },
    },
  }, async (req, reply) => {
    const db = await getDb();
    if (!db) return unavailable(reply);
    const from = req.query.from ? Date.parse(req.query.from + 'T00:00:00Z') : 0;
    const fromYear = from ? new Date(from).getUTCFullYear() : 0;
    const { rows } = await db.query<{ year: number; days: number[]; quotas: number[] }>(
      'select year, days::int[] as days, quotas::float8[] as quotas from public.fund_quotes where fund_id = $1 and year >= $2 order by year',
      [req.params.id, fromYear],
    );
    if (!rows.length) return reply.code(404).send({ error: 'fundo sem histórico' });
    // [segundos desde 1970, cota]: compacto para o navegador, que monta as barras
    const points: [number, number][] = [];
    for (const r of rows) {
      const jan1 = Date.UTC(Number(r.year), 0, 1);
      r.days.forEach((d, i) => {
        const t = jan1 + (Number(d) - 1) * DAY;
        if (t >= from) points.push([t / 1000, Number(r.quotas[i])]);
      });
    }
    cacheable(reply);
    return { id: req.params.id, points };
  });
}
