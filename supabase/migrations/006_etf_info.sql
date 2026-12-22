-- Dados cadastrais dos ETFs da B3 no cadastro público da CVM, gravados por backend/jobs/etf-info.ts.
-- Pode rodar mais de uma vez.

create table if not exists public.etf_info (
  ticker text primary key,                             -- código na B3 (ex.: BOVA11)
  cnpj text not null,
  net_worth double precision,                          -- patrimônio líquido em reais
  net_worth_date date,
  manager text,                                        -- gestora
  administrator text,
  updated_at timestamptz not null default now()
);

-- Só o backend (conexão direta) lê e escreve. A API pública do Supabase não vê nada.
alter table public.etf_info enable row level security;
revoke all on public.etf_info from anon, authenticated;
