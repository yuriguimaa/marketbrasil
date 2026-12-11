-- Comparações salvas no Comparador de Ativos. RLS: cada pessoa só lê e altera as próprias.
create table public.saved_comparisons (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  symbols text[] not null check (cardinality(symbols) between 1 and 5),
  benchmarks text[] not null default '{}' check (cardinality(benchmarks) <= 3),
  period text not null check (period in ('1M','3M','6M','1A','2A','5A','MAX')),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.saved_comparisons enable row level security;

create policy "dono lê" on public.saved_comparisons for select to authenticated using ((select auth.uid()) = user_id);
create policy "dono insere" on public.saved_comparisons for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dono apaga" on public.saved_comparisons for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.saved_comparisons from anon;
grant select, insert, delete on public.saved_comparisons to authenticated;
