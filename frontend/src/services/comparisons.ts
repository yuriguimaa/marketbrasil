/**
 * Comparações salvas. Sem login ficam neste navegador; com login ficam na conta
 * (tabela saved_comparisons no Supabase, com RLS: cada pessoa só vê as próprias).
 * Se a tabela ainda não existir no projeto, a conta cai para o navegador e avisa.
 */
import { useSyncExternalStore } from 'react';
import { getAuth, getClient, onAuth } from './auth';
import { localRepo, uid } from './storage';
import type { ComparePeriod } from '../lib/compareMetrics';

export interface SavedComparison {
  id: string;
  name: string;
  symbols: string[];
  benchmarks: string[];
  period: ComparePeriod;
  createdAt: number;
}

const TABLE = 'saved_comparisons';
const local = localRepo<SavedComparison[]>('comparisons', []);

interface Row { id: string; name: string; symbols: string[]; benchmarks: string[]; period: ComparePeriod; created_at: string }
const fromRow = (r: Row): SavedComparison => ({ id: r.id, name: r.name, symbols: r.symbols, benchmarks: r.benchmarks, period: r.period, createdAt: Date.parse(r.created_at) });

interface State { list: SavedComparison[]; mode: 'local' | 'cloud'; error?: string }
let state: State = { list: local.get(), mode: 'local' };
let userId: string | null = null;
const ls = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; ls.forEach((l) => l()); };

async function load(id: string) {
  try {
    const c = await getClient();
    const { data, error } = await c.from(TABLE).select('id,name,symbols,benchmarks,period,created_at').order('created_at', { ascending: false });
    if (error) throw error;
    if (userId === id) set({ list: (data as Row[]).map(fromRow), mode: 'cloud', error: undefined });
  } catch {
    if (userId === id) set({ list: local.get(), mode: 'local', error: 'Não foi possível abrir as comparações da sua conta. As novas ficam salvas neste navegador.' });
  }
}

onAuth(() => {
  const u = getAuth().user;
  if ((u?.id ?? null) === userId) return;
  userId = u?.id ?? null;
  if (u) void load(u.id);
  else set({ list: local.get(), mode: 'local', error: undefined });
});
local.subscribe(() => { if (state.mode === 'local') set({ list: local.get() }); });

export function useSavedComparisons(): State {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => state);
}

/** Mesma seleção (ativos, benchmarks e período), sem importar a ordem dos ativos. */
export const sameComparison = (a: Pick<SavedComparison, 'symbols' | 'benchmarks' | 'period'>, b: Pick<SavedComparison, 'symbols' | 'benchmarks' | 'period'>) =>
  a.period === b.period && [...a.symbols].sort().join() === [...b.symbols].sort().join() && [...a.benchmarks].sort().join() === [...b.benchmarks].sort().join();

export async function saveComparison(c: Omit<SavedComparison, 'id' | 'createdAt'>): Promise<SavedComparison> {
  const item: SavedComparison = { ...c, id: uid(), createdAt: Date.now() };
  if (state.mode === 'cloud') {
    const client = await getClient();
    const { error } = await client.from(TABLE).insert({ id: item.id, name: item.name, symbols: item.symbols, benchmarks: item.benchmarks, period: item.period });
    if (error) throw new Error('Não foi possível salvar na sua conta. Tente de novo.');
    set({ list: [item, ...state.list] });
  } else {
    local.set([item, ...local.get()].slice(0, 30));
  }
  return item;
}

export async function deleteComparison(id: string) {
  if (state.mode === 'cloud') {
    const client = await getClient();
    const { error } = await client.from(TABLE).delete().eq('id', id);
    if (error) throw new Error('Não foi possível remover. Tente de novo.');
    set({ list: state.list.filter((x) => x.id !== id) });
  } else {
    local.set(local.get().filter((x) => x.id !== id));
  }
}
