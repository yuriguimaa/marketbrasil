# MarketBrasil

Plataforma de acompanhamento dos mercados brasileiro, americano e cripto: cotações, gráficos interativos (TradingView Lightweight Charts), indicadores técnicos e fundamentalistas, rankings, comparador de ativos, watchlists, carteira e notícias.

O site funciona sem cadastro: watchlists, carteira e preferências ficam salvas no navegador. A conta é opcional (veja abaixo).

## Como rodar

Requer Node 20+.

```bash
npm install
npm run dev:api     # serviço de dados (Fastify + TypeScript) em http://localhost:8787
npm run dev:web     # interface em http://localhost:5173
```

Testes e checagem de tipos (os mesmos que a CI roda a cada push e pull request, em `.github/workflows/ci.yml`):

```bash
npm test            # cálculos do comparador, indicadores, importação da B3, carteira e backend
npm run typecheck
```

### Publicar na Vercel (produção atual: https://marketbrasil.vercel.app)

O backend roda como função serverless (`api/index.js` → `backend/dist/app.js`, compilado de `backend/src` no build) e o frontend como site estático. Rotas, cabeçalhos de segurança e cache estão em `vercel.json`.

```bash
npx vercel login
npx vercel deploy --prod
```

Variáveis do projeto na Vercel (Settings → Environment Variables): `FINNHUB_TOKEN`, `BRAPI_TOKEN` (secretas) e `TRUST_PROXY=1`.
Cadeia de fontes: brapi/Finnhub/CoinGecko/BCB/AwesomeAPI primeiro; o Yahoo Finance completa o que faltar (por exemplo, a AwesomeAPI bloqueia IPs da Vercel e o dólar vem do Yahoo).

### Publicar em servidor próprio

```bash
SITE_URL=https://seu-dominio.com.br npm run build   # compila backend (tsc) e frontend (vite)
NODE_ENV=production npm start
```

O backend (Fastify) serve o `frontend/dist` com gzip, cache, cabeçalhos de segurança (helmet + CSP) e 404 real para rotas inexistentes. Coloque-o atrás de HTTPS (nginx, Cloudflare ou a hospedagem) e use `TRUST_PROXY=1`. Variáveis opcionais: `ALLOWED_ORIGINS`, `RATE_LIMIT` (veja `backend/.env.example`). O relatório da auditoria técnica está em [AUDITORIA.md](AUDITORIA.md).

## Fontes de dados

| Dado | Provedor | Chave |
|---|---|---|
| Criptomoedas (preço, volume, market cap, histórico) | CoinGecko | não precisa |
| Dólar USD/BRL | AwesomeAPI | não precisa |
| Selic, CDI e IPCA | Banco Central (SGS 432, 4389 e 433) | não precisa |
| Notícias do mercado brasileiro | RSS (InfoMoney, Money Times, E-Investidor, Exame, Seu Dinheiro) | não precisa |
| B3 (ações, FIIs, ETFs, BDRs, Ibovespa) | brapi.dev | `BRAPI_TOKEN` (sem token: só PETR4, VALE3, MGLU3, ITUB4) |
| EUA (ações, ETFs, REITs) | Finnhub | `FINNHUB_TOKEN` |
| Fundos de investimento (cadastro, taxas, cotas diárias) | Dados abertos da CVM, importados para o Supabase | `DATABASE_URL` (veja abaixo) |

Copie `backend/.env.example` para `backend/.env` e preencha as chaves. Elas ficam só no servidor.

Ativos sem provedor conectado mostram **dados fictícios marcados como DEMO**. Cotações reais vêm marcadas como **AO VIVO** ou **ATRASO 15MIN**, com o horário da última atualização.

## Comparador de Ativos

Em `/comparador` (o antigo `/analise` redireciona para lá), até 5 ativos lado a lado contra CDI, Ibovespa e IPCA:

- **Gráfico**: rentabilidade acumulada desde o início comum do período, com tooltip único e legenda que oculta linhas.
- **Indicadores**: rentabilidade no período e anualizada, % do CDI, volatilidade, máximo drawdown, Sharpe e fundamentos. O melhor valor entre os ativos ganha destaque; os benchmarks não concorrem.
- **Frequência comum**: históricos longos chegam semanais, então todas as séries são levadas à mesma frequência antes de calcular volatilidade e Sharpe.
- **Link**: o estado fica na URL (`?ativos=PETR4,VALE3&bench=CDI,IBOV&periodo=1A`), e "Copiar link" compartilha a comparação.
- **Salvos**: as comparações salvas ficam no navegador e, com login, na tabela `saved_comparisons` (migração `002`).
- **Fundos**: fundos da CVM entram pelo CNPJ (`?ativos=57070106000189`), pela página de fundos ("Comparar") ou pela busca de ativos.

## Fundos de investimento (CVM)

A página `/fundos` mostra os fundos em funcionamento e não exclusivos dos [dados abertos da CVM](https://dados.cvm.gov.br/group/fundos-de-investimento) (uns 13 mil): cadastro (gestora, administrador, classificação, público-alvo), extrato anual (taxas, aplicação mínima, prazo de resgate) e informe diário (cota, patrimônio, cotistas). Sem banco configurado, ela mostra os oito fundos de exemplo.

- **Ações da B3**: `npm run stocks:list -w backend` atualiza a lista (dados abertos da CVM e brapi; só entram as que tiveram negócio no último mês). O workflow "Ações da B3" (`.github/workflows/stocks.yml`) roda isso nos dias úteis e publica as novas na `main` depois dos testes; nenhuma ação sai da lista sozinha. As cotações vêm da rota `/api/stocks`, guardada 10 minutos na CDN. Indicador sem fonte real (P/L, ROE…) fica em branco. Código trocado na B3 entra em `frontend/src/data/renamed.ts`.
- **ETFs da B3**: `npm run etfs:list -w backend` atualiza a lista a partir da B3 (novos ETFs e nomes). As cotações vêm da rota `/api/etfs`, guardada 10 minutos na CDN; ETF sem negociação fica em branco, nunca com dado de demonstração. Patrimônio, gestora e administradora vêm do cadastro da CVM (`backend/jobs/etf-info.ts`, no mesmo workflow das taxas).
- **FIIs da B3**: a lista (FIIs, Fiagros, FI-Infras e FIPs com negócio no último mês, a partir do Investidor10) fica em `backend/src/b3-fiis.ts` e `frontend/src/data/b3Fiis.ts` e é atualizada à mão. As cotações e o dividend yield vêm da rota `/api/fiis`, guardada 10 minutos na CDN. P/VP e patrimônio ficam em branco até haver fonte.
- **CDI, Selic e IPCA**: `backend/jobs/bcb-series.ts` guarda uma cópia no banco algumas vezes por dia (`.github/workflows/bcb.yml`), porque a API do Banco Central sai do ar com frequência. O site lê a cópia e só consulta a API ao vivo se ela faltar ou estiver velha.
- **Importação**: `backend/jobs/cvm-funds.ts`, rodada todo dia pelo GitHub Actions (`.github/workflows/funds.yml`, 7h30 de Brasília). Ela cria as tabelas na primeira vez (migração `003_funds.sql`), grava os fundos e as cotas em blocos anuais e remove os fundos encerrados.
- **Leitura**: o site consulta `/api/funds`, `/api/funds/lookup` e `/api/funds/:id/history`; a CDN guarda as respostas por uma hora. As tabelas ficam fora da API pública do Supabase.
- **Limites da fonte**: taxas, aplicação mínima e prazo de resgate só existem para quem entrega o extrato anual (cerca de metade dos fundos); FIDCs, FIIs e FIPs informam por outros relatórios e quase não aparecem; a CVM não dá nota de risco.

Para ligar:

1. No Supabase, em **Connect**, copie a conexão do **Session pooler** e crie o segredo `DATABASE_URL` no GitHub (Settings → Secrets and variables → Actions).
2. Em **Actions → Fundos da CVM → Run workflow**, marque **Carga completa** e rode uma vez (cotas desde 2021, uns 20 minutos). Depois ela roda sozinha todo dia.
3. Na Vercel, crie a variável `DATABASE_URL` com a conexão do **Transaction pooler** (porta 6543) e publique de novo.

### Fundos disponíveis na XP

Os fundos que a XP distribui ganham o selo **XP**, o filtro "Disponíveis na XP" e os dados da XP (risco de 0 a 100, aplicação mínima, cotização e liquidação do resgate). Eles entram mesmo sem cota diária na CVM (FIIs, FIDCs, FIPs e Fiagros), só com cadastro.

A lista vem da planilha exportada do Hub da XP e fica em `backend/data/xp-funds.json`. Para atualizar (uma vez por mês costuma bastar):

```
npm run funds:xp -w backend -- "C:\caminho\lista-de-fundos.xlsx"
```

Depois publique o arquivo; a importação diária seguinte grava os dados no banco. A conversão guarda só nome, CNPJ, risco, aplicação mínima e prazos de resgate: a coluna **ROA** (receita do assessor) e a rentabilidade da planilha ficam de fora, e um teste garante isso.

Para testar sem Supabase: `PGLITE_DIR=.cache/pglite npm run funds:import -w backend` e depois `PGLITE_DIR=.cache/pglite npm run dev:api` (dentro de `backend`), que usam um Postgres local em arquivo.

## Animações

Rolagem com inércia (só mouse), transição entre páginas com menu e barra fixos, painéis que surgem ao rolar, barra de progresso de leitura, odômetro nos preços, sparklines que se desenham e reordenação animada de tabelas. Tudo em [frontend/src/lib/motion.ts](frontend/src/lib/motion.ts) e no fim de `styles.css`, sem bibliotecas. Com "reduzir movimento" ligado no sistema (no Windows: Configurações › Acessibilidade › Efeitos visuais › Efeitos de animação), as animações são desligadas.

## Conta e carteira (opcional)

O site é aberto e funciona sem login. Quem cria uma conta guarda a carteira no Supabase e acessa de qualquer dispositivo; sem conta, a carteira fica no navegador.

- **Login**: e-mail e senha (Supabase Auth). A biblioteca só é baixada por quem usa o login.
- **Banco**: tabelas `portfolio_transactions` e `saved_comparisons` com RLS. Cada pessoa só lê e altera os próprios dados. Esquema em [supabase/migrations](supabase/migrations).
- **Importação da B3**: Extrato de Negociação ou Posição em Excel, da Área do Investidor. O arquivo é lido no navegador e não é enviado ao servidor.
- **Configuração**: copie `frontend/.env.example` para `frontend/.env.local` e informe a URL do projeto e a chave publicável (pública por definição; a proteção vem do RLS). Sem essas variáveis o botão "Entrar" não aparece.

## Estrutura

```
frontend/   React + Vite + TypeScript
  src/data/        catálogo de ativos e gerador de demonstração
  src/services/    cliente da API, store de mercado, notícias, persistência (Repo)
  src/lib/         formatação, indicadores (RSI, MACD, MMs, Bollinger, VWAP, S/R), horários de pregão
  src/components/  componentes reutilizáveis (tabelas, gráficos, cards, busca)
  src/pages/       uma página por seção
backend/    Fastify + TypeScript: /api/status, /quotes, /history, /fundamentals, /news, /logo
  src/app.ts       rotas com validação por esquema, helmet, CORS, rate limit, compressão e arquivos estáticos
  src/server.ts    servidor local/próprio (a Vercel usa o handler exportado por app.ts)
  src/types.ts     tipos compartilhados (Quote, Bar, History, Provider…)
  src/providers/   um adaptador por fonte de dados (cache + normalização)
```

Para adicionar login e banco de dados no futuro: troque `localRepo` em `frontend/src/services/storage.ts` por uma implementação remota e use `setAuthToken` em `services/api.ts`.
