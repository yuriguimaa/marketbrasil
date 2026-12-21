-- Fundos de investimento a partir dos dados abertos da CVM (dados.cvm.gov.br).
-- Quem escreve é só a importação diária (backend/jobs/cvm-funds.ts, pela conexão direta ao banco);
-- o site lê pelo backend. Nada aqui fica exposto à API pública do Supabase.

create extension if not exists pg_trgm;

create table public.funds (
  id text primary key check (id ~ '^[0-9]{14}$'),      -- CNPJ da classe, só dígitos
  name text not null,                                  -- nome curto (ex.: Quarter Precatórios FIC FIF)
  legal_name text not null,                            -- denominação social na CVM
  kind text not null,                                  -- FIF, FIDC, FII, FIP, FIAGRO...
  category text not null,                              -- renda-fixa, multimercado, acoes, cambial, fidc, outros
  cvm_class text,
  anbima text,
  benchmark text,
  manager text,
  administrator text,
  audience text,                                       -- geral, qualificado, profissional
  open boolean,                                        -- condomínio aberto (aceita aplicação e resgate)
  admin_fee real,                                      -- % ao ano
  perf_fee real,                                       -- % sobre o que exceder o benchmark
  min_investment double precision,
  redemption_days integer,                             -- dias entre o pedido e o pagamento do resgate
  net_worth double precision,
  holders integer,
  first_date date,
  last_date date not null,
  last_quota double precision not null,
  prev_quota double precision,
  ret_month real,
  ret_year real,
  ret_12m real,
  ret_24m real,
  vol_12m real,
  search text not null,                                -- nome, gestora e CNPJ sem acento, em minúsculas
  updated_at timestamptz not null default now()
);

create index funds_search_trgm on public.funds using gin (search gin_trgm_ops);
create index funds_category on public.funds (category);
create index funds_net_worth on public.funds (net_worth desc nulls last);

-- Cotas diárias, um bloco por fundo e por ano: dia do ano (1 a 366) e cota, na mesma posição.
-- Uma linha por cota passaria de 1 GB em cinco anos; em blocos, cabe no plano gratuito do Supabase.
create table public.fund_quotes (
  fund_id text not null references public.funds(id) on delete cascade,
  year smallint not null,
  days smallint[] not null,
  quotas real[] not null,
  check (cardinality(days) = cardinality(quotas)),
  primary key (fund_id, year)
);

-- Contagem por categoria para as abas da página (evita contar 15 mil linhas a cada visita).
create view public.fund_category_counts with (security_invoker = true) as
  select category, count(*)::int as n from public.funds group by category;

-- Só o backend (conexão direta, papel postgres) lê e escreve. A API pública do Supabase não vê nada.
alter table public.funds enable row level security;
alter table public.fund_quotes enable row level security;
revoke all on public.funds, public.fund_quotes, public.fund_category_counts from anon, authenticated;
