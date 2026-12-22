-- Cópia das séries do Banco Central (CDI, Selic e IPCA), gravada por backend/jobs/bcb-series.ts.
-- A API do Banco Central sai do ar com frequência; o site lê daqui. Pode rodar mais de uma vez.

create table if not exists public.bcb_series (
  symbol text primary key,                             -- CDI, SELIC ou IPCA
  days integer[] not null,                             -- dias desde 01/01/1970, em ordem crescente
  rates double precision[] not null,                   -- taxa publicada, na mesma posição
  updated_at timestamptz not null default now(),
  check (cardinality(days) = cardinality(rates))
);

-- Só o backend (conexão direta) lê e escreve. A API pública do Supabase não vê nada.
alter table public.bcb_series enable row level security;
revoke all on public.bcb_series from anon, authenticated;
