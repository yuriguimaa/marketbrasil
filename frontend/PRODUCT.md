# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: an investment advisor (assessor de investimentos) and the clients they serve. The advisor uses the site to follow the market, compare assets and present products to clients, often in a conversation where the client is looking at the same screen. Clients also use it on their own to check quotes, their watchlist and their portfolio.

## Product Purpose

MarketBrasil puts the Brazilian (B3), American (NYSE/Nasdaq) and crypto markets in one panel: quotes, interactive charts, technical and fundamental indicators, rankings, an asset comparator, watchlists, a portfolio tracker, an economic calendar, news, and product pages that support advisory work (Cartões XP). Success: the advisor can answer a client's market question and back a recommendation conversation from one site, and the client comes back daily to check their own assets.

## Positioning

- Everything in one place: B3, US and crypto side by side, each market in its own currency (BRL for B3, USD for US and crypto).
- Free and without sign-up: watchlists, portfolio and preferences live in the browser (localStorage); an account is optional and only syncs the portfolio. No tracking cookies, no personal data sent to third parties.
- Analysis tools, not just quotes: comparator against CDI, Ibovespa and IPCA (return, volatility, drawdown, Sharpe), rankings, technical and fundamental indicators.
- Built to support advisory work: content an advisor can show a client, such as the Cartões XP line and the XP vs. banks comparison.

## Operating Context

- Advisor in a client conversation (in person or screen share), moving between overview, an asset page, the comparator and a product page.
- Client checking the market and their own watchlist or portfolio, on desktop or phone.
- Data arrives from a chain of providers (brapi, Finnhub, CoinGecko, Banco Central/SGS, AwesomeAPI, Yahoo Finance); B3 quotes and indices are delayed about 15 minutes; when a source is missing, values fall back to clearly marked demo data.
- Deployed on Vercel (frontend static, backend as a serverless function); also runs on its own server.

## Capabilities and Constraints

- Routes: Visão Geral, Mercado Brasileiro, Mercado Americano, Criptomoedas, ETFs, Rankings, Comparador de Ativos, Cartões XP, Notícias, Calendário Econômico, Minha Watchlist, Minha Carteira (with B3 import), Configurações, Sobre e termos, asset pages (/ativo/:symbol).
- Stack: React 18 + Vite + TypeScript, react-router, lightweight-charts; Fastify backend; Supabase for optional accounts.
- Market hours shown do not account for holidays.
- Terminology: "cotação com atraso", "ao vivo", "demonstração"; B3, CDI, Selic, IPCA, Ibovespa, IFIX; "Investback" (XP cashback).

## Brand Commitments

- Name: MarketBrasil.
- Language: Brazilian Portuguese throughout, with Brazilian number, currency and date formats.
- Dark theme is the default and stays.
- Informational only: content is informative and educational and must never read as an investment recommendation, offer or advisory service under CVM rules; the disclaimer stays visible. Product pages (Cartões XP) present reference data and tell the reader to confirm conditions with the issuer.
- Data source always visible: every quote shows whether it is live, delayed or demo.

## Evidence on Hand

- Live market data from the providers above; demo fallback data in the frontend.
- News headlines from RSS feeds (InfoMoney, Money Times, E-Investidor, Exame, Seu Dinheiro).
- Cartões XP reference data in `src/data/cards.ts` (December 2026).
- No testimonials, user counts, performance claims or press exist; do not invent them.

## Product Principles

1. One panel, three markets: never make the user leave to see another market or currency.
2. Show where every number comes from and how fresh it is.
3. Inform, never advise: present data and comparisons, leave the decision to the user and their advisor.
4. Useful without an account: nothing essential sits behind sign-up.
5. Fit the advisory conversation: a screen should make sense when an advisor turns it toward a client.
