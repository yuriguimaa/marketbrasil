/**
 * MarketBrasil — serviço de dados (Fastify).
 * Expõe uma API única (/api/*) para o frontend e isola as integrações externas
 * (chaves de API, limites de requisição, cache e normalização de formatos).
 * Fora da Vercel também serve o build do frontend (frontend/dist).
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply } from 'fastify';
import compress from '@fastify/compress';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import './config.js';
import { coingecko } from './providers/coingecko.js';
import { bcb } from './providers/bcb.js';
import { fx } from './providers/fx.js';
import { brapi, marketCaps } from './providers/brapi.js';
import { finnhub } from './providers/finnhub.js';
import { news } from './providers/news.js';
import { calendar } from './providers/calendar.js';
import { getLogo } from './providers/logos.js';
import { B3_ETFS } from './b3-etfs.js';
import { B3_FIIS, FII_DY_UNRELIABLE } from './b3-fiis.js';
import { B3_STOCKS } from './b3-stocks.js';
import { yahoo, yearly, YAHOO_SYMBOLS } from './providers/yahoo.js';
import { B3_INDEX, B3_SYMBOLS, BCB_SERIES, COINGECKO_IDS, US_SYMBOLS } from './symbols.js';
import { PERIODS, type Bar, type History, type Period, type Provider, type Quotes } from './types.js';
import { cached } from './cache.js';
import { fundsConfigured, getDb } from './funds/db.js';
import { formatCnpj, fundRoutes } from './funds/routes.js';

/** Dados de um ETF da B3 além da cotação: cadastro da CVM e rendimentos de 12 meses. */
interface EtfInfo { cnpj?: string; netWorth?: number; netWorthDate?: string; manager?: string; administrator?: string; dy?: number }

// Fontes oficiais primeiro; o Yahoo (não oficial) só completa o que faltar.
// No histórico vale o primeiro provedor que retornar dados.
const PRIMARY: Provider[] = [coingecko, bcb, fx, brapi, finnhub];
const QUOTE_PROVIDERS: Provider[] = [...PRIMARY, yahoo];
const ALL_SYMBOLS = [...new Set([...YAHOO_SYMBOLS, ...B3_SYMBOLS, ...Object.keys(B3_INDEX), ...US_SYMBOLS, ...Object.keys(COINGECKO_IDS), ...Object.keys(BCB_SERIES), 'USDBRL'])];
const SYMBOL_RE = /^[A-Z0-9^.]{1,12}$/;

// ---------- Segurança ----------
/** CSP das páginas HTML: fontes do Google, logos do próprio backend e o widget do TradingView. */
const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' https://s3.tradingview.com",
  'frame-src https://*.tradingview.com https://*.tradingview-widget.com',
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self' https://oxtsadzdbjarcjygfmgk.supabase.co",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
/** SVG/PNG de terceiros (logos) servidos sem permissão para executar nada. */
const LOGO_CSP = "default-src 'none'; style-src 'unsafe-inline'";

/** CORS: por padrão só a própria origem. ALLOWED_ORIGINS=https://a.com,https://b.com libera outras. */
const allowedOrigins = new Set((process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean));

/**
 * Chave do limite por pessoa. Na Vercel todas as conexões chegam pelo proxy dela, então o IP do socket
 * é o mesmo para todo mundo; o IP real vem em x-real-ip, que a Vercel sempre reescreve (não dá para forjar).
 * Fora da Vercel, use TRUST_PROXY=1 atrás de um proxy reverso.
 * Observação: o contador fica na memória de cada instância; um limite global exige um store compartilhado (Redis).
 */
export function clientKey(req: { ip: string; headers: Record<string, string | string[] | undefined> }): string {
  const real = process.env.VERCEL ? req.headers['x-real-ip'] : undefined;
  return (typeof real === 'string' && real) || req.ip;
}

// ---------- Utilitários ----------
const parseSymbols = (raw?: string) => (raw ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => SYMBOL_RE.test(s)).slice(0, 300);

/** Corrige OHLC inconsistente, remove tempos repetidos e barras absurdamente fora da mediana local. */
export function cleanBars(bars: Bar[]): Bar[] {
  const seen = new Set<number>();
  const xs = bars.filter((b) => [b.open, b.high, b.low, b.close].every(Number.isFinite) && b.close > 0 && !seen.has(b.time) && seen.add(b.time))
    .sort((a, b) => a.time - b.time)
    .map((b) => ({ ...b, high: Math.max(b.high, b.open, b.close), low: Math.min(b.low, b.open, b.close), volume: Number.isFinite(b.volume) ? b.volume : 0 }));
  if (xs.length < 7) return xs;
  return xs.filter((b, i) => {
    const w = xs.slice(Math.max(0, i - 5), i + 6).map((x) => x.close).sort((a, c) => a - c);
    const r = b.close / w[w.length >> 1];
    return r > 0.25 && r < 4;
  });
}

/** Histórico limpo do primeiro provedor que responder com dados (oficiais antes do Yahoo). */
async function historyOf(symbol: string, period: Period): Promise<History | null> {
  for (const p of QUOTE_PROVIDERS) {
    if (!p.history || !p.supports(symbol)) continue;
    try {
      const h = await p.history(symbol, period);
      // taxas do Banco Central não são preços: IPCA negativo ou zero é dado válido e não pode ser descartado
      if (h?.bars && !(symbol in BCB_SERIES)) h.bars = cleanBars(h.bars);
      if (h && h.bars.length >= 2) return h;
    } catch (e) { console.warn(`[history] ${p.id} ${symbol}:`, (e as Error).message); }
  }
  return null;
}

/** Pregões de referência para as variações (5 = semana, 21 = mês, 252 = ano; 7, 30, 91, 183 e 365 para cripto, que negocia todo dia). */
export const PERF_DAYS = [5, 7, 21, 30, 63, 91, 126, 183, 252, 365] as const;

/**
 * Fechamento de referência para cada janela de PERF_DAYS, procurado pela data e não pela contagem de barras:
 * históricos longos de alguns provedores vêm espaçados (o de cripto chega com uma barra a cada ~4 dias).
 * Bolsa conta pregões (252 por ano); cripto, que negocia todo dia, conta dias corridos.
 * Se o histórico não alcança a data, a janela fica de fora: "12 meses" calculado sobre 3 meses seria um
 * número errado com rótulo certo. A folga de 10% cobre feriados e fins de semana nas pontas.
 */
export function perfRefs(bars: Bar[], calendarDays = false): Record<number, number> {
  if (bars.length < 2) return {};
  const DAY = 86400;
  const last = bars[bars.length - 1].time;
  const out: Record<number, number> = {};
  for (const d of PERF_DAYS) {
    const span = (calendarDays ? d : (d * 365) / 252) * DAY;
    const target = last - span;
    if (bars[0].time > target + span * 0.1) continue; // histórico não chega até lá
    let ref = bars[0];
    for (const b of bars) { if (b.time > target) break; ref = b; }
    out[d] = ref.close;
  }
  return out;
}

/** Executa `fn` para cada item com no máximo `limit` em paralelo (respeita os limites dos provedores). */
async function mapLimit<T>(items: T[], limit: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

// ---------- Arquivos do frontend ----------
const DIST = resolve(fileURLToPath(new URL('../../frontend/dist/', import.meta.url)));
/** Rotas do frontend (React Router). Demais caminhos sem arquivo recebem a SPA com status 404 real. */
const SPA_ROUTE = /^\/(?:(?:visao-geral|brasil|eua|cripto|fiis|etfs|rankings|comparador|analise|watchlist|carteira|noticias|configuracoes|sobre|entrar|calendario)\/?|ativo\/[A-Za-z0-9^.]{1,12}\/?)?$/;

// ---------- Aplicação ----------
export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    // atrás de proxy reverso (nginx, Cloudflare, Vercel…), TRUST_PROXY=1 usa o IP real do cliente
    trustProxy: process.env.TRUST_PROXY === '1',
    logger: process.env.LOG_LEVEL ? { level: process.env.LOG_LEVEL } : false,
    ajv: { customOptions: { coerceTypes: true, removeAdditional: false } },
  });

  // Cabeçalhos de segurança (a CSP vai só no HTML e nas logos, onde faz sentido)
  await app.register(helmet, {
    global: true,
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    hsts: false, // HSTS fica a cargo do HTTPS na frente (Vercel/nginx)
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
  });
  app.addHook('onSend', async (_req, reply) => { reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()'); });

  await app.register(cors, {
    origin: (origin, cb) => cb(null, !!origin && allowedOrigins.has(origin)),
    methods: ['GET', 'HEAD'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  });
  await app.register(compress, { global: true, threshold: 1024, encodings: ['gzip'] });
  // limite por IP para proteger as cotas dos provedores (aplicado só nas rotas de dados)
  await app.register(rateLimit, {
    global: false,
    max: Number(process.env.RATE_LIMIT ?? 240),
    timeWindow: '1 minute',
    keyGenerator: clientKey,
    errorResponseBuilder: () => ({ statusCode: 429, error: 'muitas requisições; tente novamente em 1 minuto' }),
  });

  // Erros padronizados em português: { error: "..." }
  app.setErrorHandler((err: FastifyError, req, reply) => {
    if (err.validation) return reply.code(400).send({ error: 'parâmetro inválido: ' + err.message.replace(/^querystring\/?\s*/, '') });
    if (err.statusCode === 429) return reply.code(429).send({ error: 'muitas requisições; tente novamente em 1 minuto' });
    req.log.error(err);
    if (!process.env.LOG_LEVEL) console.error(req.url, err);
    const api = req.url.startsWith('/api/');
    return reply.code(api ? 502 : 500).send({ error: api ? 'falha ao consultar provedor de dados' : 'erro interno' });
  });

  // ---------- Rotas da API ----------
  await app.register(async (api) => {
    api.addHook('onSend', async (_req, reply) => { if (!reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store'); });
    const limited = { rateLimit: {} };

    /**
     * Dados públicos e iguais para todos: a CDN atende os visitantes com a mesma resposta por `fresh` segundos e, por mais
     * `stale`, entrega a guardada na hora enquanto busca outra. O navegador sempre pergunta à CDN.
     */
    const share = (reply: FastifyReply, fresh: number, stale: number) => reply.header('Cache-Control', `public, max-age=0, s-maxage=${fresh}, stale-while-revalidate=${stale}`);

    // informa ao frontend quais ativos têm histórico/fundamentos reais, para não pedir o que não existe
    api.get('/status', { config: limited }, async (_req, reply) => {
      share(reply, 60, 600);
      return {
        ok: true,
        time: Date.now(),
        history: ALL_SYMBOLS.filter((s) => QUOTE_PROVIDERS.some((p) => p.history && p.supports(s))),
        fundamentals: ALL_SYMBOLS.filter((s) => brapi.supports(s) && !(s in B3_INDEX)),
        // fundos reais da CVM (sem banco configurado, o site mostra os fundos de exemplo)
        funds: fundsConfigured(),
        providers: [...QUOTE_PROVIDERS, news].map((p) => ({ id: p.id, name: p.name, scope: p.scope, enabled: p.enabled(), note: p.note })),
      };
    });

    await fundRoutes(api, limited);

    api.get<{ Querystring: { symbols: string } }>('/quotes', {
      config: limited,
      schema: { querystring: { type: 'object', required: ['symbols'], properties: { symbols: { type: 'string', minLength: 1, maxLength: 4000 } } } },
    }, async (req, reply) => {
      const symbols = parseSymbols(req.query.symbols);
      if (!symbols.length) return reply.code(400).send({ error: 'informe ao menos um símbolo válido em ?symbols=' });
      const results = await Promise.allSettled(PRIMARY.map((p) => p.quotes(symbols)));
      const quotes: Quotes = {};
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') Object.assign(quotes, r.value);
        else console.warn(`[quotes] ${PRIMARY[i].id}:`, (r.reason as Error)?.message);
      });
      const missing = symbols.filter((s) => !quotes[s] && yahoo.supports(s));
      if (missing.length) {
        try { Object.assign(quotes, await yahoo.quotes(missing)); } catch (e) { console.warn('[quotes] yahoo:', (e as Error).message); }
      }
      // resposta incompleta (fonte fora do ar) não é guardada
      const known = symbols.filter((s) => QUOTE_PROVIDERS.some((p) => p.supports(s))).length;
      if (known && Object.keys(quotes).length >= known * 0.9) share(reply, 10, 60);
      return { quotes };
    });

    api.get<{ Querystring: { symbol: string; period: Period } }>('/history', {
      config: limited,
      schema: {
        querystring: {
          type: 'object', required: ['symbol'],
          properties: { symbol: { type: 'string', minLength: 1, maxLength: 12 }, period: { type: 'string', enum: [...PERIODS], default: '1M' } },
        },
      },
    }, async (req, reply) => {
      const [symbol] = parseSymbols(req.query.symbol);
      if (!symbol) return reply.code(400).send({ error: 'símbolo inválido' });
      const h = await historyOf(symbol, req.query.period);
      if (h) { share(reply, 60, 600); return h; }
      return reply.code(404).send({ error: 'histórico indisponível' });
    });

    // Variações de vários ativos numa só chamada: o frontend pedia um histórico de 1 ano por ativo.
    // Devolve os fechamentos de referência; a variação é calculada no navegador sobre a cotação atual.
    api.get<{ Querystring: { symbols: string } }>('/perf', {
      config: limited,
      schema: { querystring: { type: 'object', required: ['symbols'], properties: { symbols: { type: 'string', minLength: 1, maxLength: 4000 } } } },
    }, async (req, reply) => {
      const symbols = parseSymbols(req.query.symbols).filter((s) => QUOTE_PROVIDERS.some((p) => p.history && p.supports(s)));
      const refs: Record<string, Record<number, number>> = {};
      await mapLimit(symbols, 6, async (s) => {
        try {
          const r = await cached(`perf:${s}`, 30 * 60_000, async () => {
            const h = await historyOf(s, '1A');
            if (!h) throw new Error('sem histórico');
            return perfRefs(h.bars, s in COINGECKO_IDS);
          });
          refs[s] = r;
        } catch { /* ativo fica sem variação */ }
      });
      // dados públicos e iguais para todos: a CDN da Vercel atende a maior parte dos acessos
      reply.header('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600');
      return { refs };
    });

    // Guardada por até um dia para ninguém esperar as centenas de consultas; o site vê a idade (`at`) e pede a nova em seguida.
    const LIST_CACHE = 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400';
    // Todos os ETFs da B3 numa resposta só (cotação + referências das variações). São centenas de consultas ao
    // provedor: a CDN guarda a resposta, então isso acontece no máximo uma vez a cada 10 minutos.
    api.get('/etfs', { config: limited }, async (_req, reply) => {
      const [data, db] = await Promise.all([yearly(B3_ETFS), getDb().catch(() => null)]);
      const quotes: Quotes = {};
      const refs: Record<string, Record<number, number>> = {};
      for (const [s, { quote, bars }] of Object.entries(data)) { quotes[s] = quote; refs[s] = perfRefs(cleanBars(bars)); }
      // cadastro da CVM; sem ele (banco fora do ar ou ainda sem a tabela) as cotações seguem normalmente
      const info: Record<string, EtfInfo> = {};
      for (const [s, { dy }] of Object.entries(data)) if (dy) info[s] = { dy };
      try {
        const { rows } = await db!.query('select ticker, cnpj, net_worth, net_worth_date::text as day, manager, administrator from public.etf_info');
        for (const r of rows) {
          info[r.ticker] = { ...info[r.ticker], cnpj: formatCnpj(r.cnpj), netWorth: r.net_worth == null ? undefined : Number(r.net_worth), netWorthDate: r.day ?? undefined, manager: r.manager ?? undefined, administrator: r.administrator ?? undefined };
        }
      } catch (e) { console.warn('[etfs] cadastro:', (e as Error).message); }
      const n = Object.keys(quotes).length;
      if (!n) return reply.code(502).send({ error: 'cotações dos ETFs indisponíveis no momento' });
      // resposta pela metade (provedor limitando) não fica guardada por muito tempo
      reply.header('Cache-Control', n >= B3_ETFS.length * 0.9 ? LIST_CACHE : 'public, max-age=30, s-maxage=60');
      return { quotes, refs, info, at: Date.now() };
    });

    // Todas as ações da B3, do mesmo jeito: cotação, referências das variações, rendimentos de 12 meses e valor de mercado.
    api.get('/stocks', { config: limited }, async (_req, reply) => {
      const [data, caps] = await Promise.all([
        yearly(B3_STOCKS),
        marketCaps().catch((e: Error): Record<string, number> => { console.warn('[stocks] valor de mercado:', e.message); return {}; }),
      ]);
      const quotes: Quotes = {};
      const refs: Record<string, Record<number, number>> = {};
      const dy: Record<string, number> = {};
      for (const [s, d] of Object.entries(data)) {
        // sem negócio no dia, a diferença é só arredondamento da fonte
        const flat = Math.abs(d.quote.change) < 0.005 && d.quote.volume === 0 ? { change: 0, changePct: 0 } : {};
        quotes[s] = { ...d.quote, ...flat, marketCap: caps[s.slice(0, 4)] };
        refs[s] = perfRefs(cleanBars(d.bars));
        if (d.dy) dy[s] = d.dy;
      }
      const n = Object.keys(quotes).length;
      if (!n) return reply.code(502).send({ error: 'cotações das ações indisponíveis no momento' });
      reply.header('Cache-Control', n >= B3_STOCKS.length * 0.9 ? LIST_CACHE : 'public, max-age=30, s-maxage=60');
      return { quotes, refs, dy, at: Date.now() };
    });

    // Todos os FIIs (e Fiagros, FI-Infras e FIPs) da lista, do mesmo jeito: cotação, referências e rendimentos de 12 meses.
    api.get('/fiis', { config: limited }, async (_req, reply) => {
      const data = await yearly(B3_FIIS);
      const quotes: Quotes = {};
      const refs: Record<string, Record<number, number>> = {};
      const dy: Record<string, number> = {};
      for (const [s, d] of Object.entries(data)) {
        const flat = Math.abs(d.quote.change) < 0.005 && d.quote.volume === 0 ? { change: 0, changePct: 0 } : {};
        quotes[s] = { ...d.quote, ...flat };
        refs[s] = perfRefs(cleanBars(d.bars));
        if (d.dy && !FII_DY_UNRELIABLE.has(s)) dy[s] = d.dy;
      }
      const n = Object.keys(quotes).length;
      if (!n) return reply.code(502).send({ error: 'cotações dos FIIs indisponíveis no momento' });
      reply.header('Cache-Control', n >= B3_FIIS.length * 0.9 ? LIST_CACHE : 'public, max-age=30, s-maxage=60');
      return { quotes, refs, dy, at: Date.now() };
    });

    api.get<{ Querystring: { symbol: string } }>('/fundamentals', {
      config: limited,
      schema: { querystring: { type: 'object', required: ['symbol'], properties: { symbol: { type: 'string', minLength: 1, maxLength: 12 } } } },
    }, async (req, reply) => {
      const [symbol] = parseSymbols(req.query.symbol);
      if (!symbol) return reply.code(400).send({ error: 'símbolo inválido' });
      try {
        const f = await brapi.fundamentals(symbol);
        if (f) return f;
      } catch (e) { console.warn('[fundamentals]', (e as Error).message); }
      return reply.code(404).send({ error: 'fundamentos indisponíveis' });
    });

    api.get<{ Querystring: { q?: string; limit: number } }>('/news', {
      config: limited,
      schema: { querystring: { type: 'object', properties: { q: { type: 'string', maxLength: 100 }, limit: { type: 'integer', minimum: 1, maximum: 100, default: 40 } } } },
    }, async (req, reply) => {
      const r = await news.list({ q: req.query.q?.slice(0, 40) || undefined, limit: req.query.limit });
      if (r.items.length) share(reply, 120, 600);
      return r;
    });

    // notícias de um ativo (página da ação, Bolsa e comparador)
    api.get<{ Querystring: { symbol: string } }>('/news/asset', {
      config: limited,
      schema: { querystring: { type: 'object', required: ['symbol'], properties: { symbol: { type: 'string', minLength: 1, maxLength: 12 } } } },
    }, async (req, reply) => {
      const [symbol] = parseSymbols(req.query.symbol);
      if (!symbol || !ALL_SYMBOLS.includes(symbol)) return reply.code(404).send({ error: 'ativo desconhecido' });
      try {
        const r = await news.about(symbol);
        share(reply, r.partial ? 60 : 900, 3600);
        return r;
      } catch (e) {
        console.warn('[news]', symbol, (e as Error).message);
        return reply.code(502).send({ error: 'notícias indisponíveis no momento' });
      }
    });

    api.get('/calendar', { config: limited }, async (_req, reply) => {
      try {
        const week = await calendar.week();
        // a CDN guarda a resposta: poucas consultas por hora às fontes (o Forex Factory limita o acesso)
        reply.header('Cache-Control', week.partial.length ? 'public, max-age=60, s-maxage=300' : 'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600');
        return week;
      } catch (e) {
        console.warn('[calendar]', (e as Error).message);
        return reply.code(502).send({ error: 'calendário indisponível no momento' });
      }
    });

    // logos: cache em memória e no navegador (1 dia), fora do limite de requisições
    api.get<{ Querystring: { symbol: string } }>('/logo', {
      schema: { querystring: { type: 'object', required: ['symbol'], properties: { symbol: { type: 'string', maxLength: 12 } } } },
    }, async (req, reply) => {
      const [symbol] = parseSymbols(req.query.symbol);
      const logo = symbol ? await getLogo(symbol) : null;
      reply.header('Cache-Control', 'public, max-age=86400');
      if (!logo) return reply.code(404).send('');
      return reply.type(logo.type).header('Content-Security-Policy', LOGO_CSP).send(logo.body);
    });
  }, { prefix: '/api' });

  // ---------- Frontend compilado (servidor próprio; na Vercel o site estático é servido por ela) ----------
  // Na Vercel o site é servido pela própria plataforma: não há frontend/dist dentro da função.
  // O plugin é carregado só quando necessário (algumas versões do Node na Vercel não suportam suas dependências ESM).
  const hasDist = !process.env.VERCEL && existsSync(resolve(DIST, 'index.html'));
  if (hasDist) {
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, {
      root: DIST,
      cacheControl: false,
      // arquivos com hash no nome são imutáveis; HTML sempre revalida
      setHeaders(res, path) {
        if (path.endsWith('.html')) {
          res.header('Cache-Control', 'no-cache');
          res.header('Content-Security-Policy', APP_CSP);
        } else {
          res.header('Cache-Control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
        }
      },
    });
  }

  app.setNotFoundHandler((req, reply) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return reply.code(405).send({ error: 'método não permitido' });
    const path = req.url.split('?')[0];
    if (path.startsWith('/api/')) return reply.code(404).send({ error: 'rota não encontrada' });
    if (!hasDist) return reply.code(503).type('text/plain; charset=utf-8').send('Frontend não compilado. Rode `npm run build` ou use `npm run dev:web`.');
    // rotas desconhecidas recebem a SPA (que mostra a página 404) com status 404 real, para SEO
    let decoded = path;
    try { decoded = decodeURIComponent(path); } catch { /* mantém */ }
    return reply.code(SPA_ROUTE.test(decoded) ? 200 : 404).sendFile('index.html');
  });

  return app;
}

// ---------- Uso como função serverless (Vercel) ----------
let ready: Promise<FastifyInstance> | null = null;
/** Handler Node (req, res) para a função da Vercel (api/index.js). */
export async function handler(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) {
  ready ??= buildApp().then(async (app) => { await app.ready(); return app; });
  const app = await ready;
  app.server.emit('request', req, res);
}
