/**
 * Boas-vindas: aparecem a cada login, até a pessoa importar a carteira da B3.
 *
 * "Login" é a sessão do Supabase: recarregar a página ou renovar o token mantém a mesma sessão, então
 * o modal fechado só volta quando a pessoa entrar de novo. A última sessão em que ele foi fechado fica
 * no navegador, por usuário.
 */
import { useCallback, useState } from 'react';
import { useAuth } from './auth';
import { portfolioRepo, usePortfolioStatus } from './portfolio';
import { localPortfolioRepo, useRepo, type Transaction } from './storage';

const seenKey = (userId: string) => `mb:boasvindas:${userId}`;
export const wasSeen = (userId: string, sessionId: string) => { try { return localStorage.getItem(seenKey(userId)) === sessionId; } catch { return false; } };
export const markSeen = (userId: string, sessionId: string) => { try { localStorage.setItem(seenKey(userId), sessionId); } catch { /* sem storage */ } };

/** "maria clara souza" → "maria"; sem nome, "Investidor". */
export const firstName = (name?: string) => name?.trim().split(/\s+/)[0] || 'Investidor';

/** Operações levadas do navegador para a conta perdem a origem, mas o id da importação continua. */
export const hasB3Import = (txs: Transaction[]) => txs.some((t) => t.source === 'b3' || /^b3(pos)?-/.test(t.id));

/** Só em desenvolvimento: ?boasvindas=Maria abre o modal sem precisar de conta. */
const previewName = () => (import.meta.env.DEV ? new URLSearchParams(location.search).get('boasvindas') : null);

export function useWelcome() {
  const { user, recovery } = useAuth();
  const pf = usePortfolioStatus();
  const [txs] = useRepo(portfolioRepo);
  const [localTxs] = useRepo(localPortfolioRepo);
  const [preview, setPreview] = useState(previewName);
  const [closed, setClosed] = useState<string | null>(null);

  // só decide com a carteira da conta carregada: antes disso não dá para saber se a B3 foi importada
  const ready = !!user && !recovery && pf.mode === 'cloud' && !pf.loading && !pf.error;
  const due = ready && closed !== user.sessionId && !wasSeen(user.id, user.sessionId) && !hasB3Import(txs) && !hasB3Import(localTxs);

  const close = useCallback(() => {
    setPreview(null);
    if (user) { markSeen(user.id, user.sessionId); setClosed(user.sessionId); }
  }, [user]);

  return { open: preview != null || due, name: firstName(preview ?? user?.name), close };
}
