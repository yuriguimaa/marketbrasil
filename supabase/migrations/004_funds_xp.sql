-- Fundos disponíveis na XP (lista exportada do Hub da XP, backend/data/xp-funds.json) e fundos sem
-- cota diária na CVM (FIP, FII, FIDC, Fiagro), que entram só com cadastro. Pode rodar mais de uma vez.

alter table public.funds alter column last_date drop not null;
alter table public.funds alter column last_quota drop not null;

alter table public.funds add column if not exists xp_name text;            -- nome do fundo na XP
alter table public.funds add column if not exists xp_risk smallint;        -- nota de risco XP (0 a 100)
alter table public.funds add column if not exists xp_min_investment double precision;
alter table public.funds add column if not exists xp_quotation text;       -- cotização do resgate (ex.: D+30 dias corridos)
alter table public.funds add column if not exists xp_settlement text;      -- liquidação do resgate

create index if not exists funds_xp on public.funds (net_worth desc nulls last) where xp_name is not null;
