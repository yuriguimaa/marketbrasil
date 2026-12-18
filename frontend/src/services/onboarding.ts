/**
 * Boas-vindas: aparecem uma única vez, no primeiro acesso depois do cadastro.
 *
 * A flag `onboarding_completed` fica nos metadados da conta (Supabase Auth): nasce `false` no
 * cadastro e vira `true` quando a pessoa fecha o modal. Contas antigas não têm a flag e nunca veem
 * o modal. Uma cópia por usuário no navegador garante que ele não volte se a gravação falhar.
 */
import { useCallback, useEffect, useState } from 'react';
import { completeOnboarding, fetchOnboardingPending, useAuth } from './auth';

const seenKey = (userId: string) => `mb:onboarding:${userId}`;
const isSeen = (userId: string) => { try { return localStorage.getItem(seenKey(userId)) === '1'; } catch { return false; } };
const markSeen = (userId: string) => { try { localStorage.setItem(seenKey(userId), '1'); } catch { /* sem storage */ } };

/** "maria clara souza" → "maria"; sem nome, "Investidor". */
export const firstName = (name?: string) => name?.trim().split(/\s+/)[0] || 'Investidor';

/** Decide se o modal aparece. Se já foi visto aqui mas a conta não sabe, tenta gravar de novo. */
export async function shouldWelcome(userId: string): Promise<boolean> {
  if (isSeen(userId)) { await completeOnboarding().catch(() => {}); return false; }
  // a sessão guardada pode estar velha (modal fechado em outro aparelho): confirma no servidor
  return fetchOnboardingPending().catch(() => false);
}

export async function finishWelcome(userId: string): Promise<void> {
  markSeen(userId);
  await completeOnboarding().catch(() => {}); // sem rede: shouldWelcome tenta de novo no próximo acesso
}

/** Só em desenvolvimento: ?boasvindas=Maria abre o modal sem precisar de conta. */
const previewName = () => (import.meta.env.DEV ? new URLSearchParams(location.search).get('boasvindas') : null);

export function useWelcome() {
  const { user, recovery } = useAuth();
  const pendingId = user?.onboardingPending && !recovery ? user.id : null;
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [preview, setPreview] = useState(previewName);

  useEffect(() => {
    if (!pendingId) return;
    let alive = true;
    void shouldWelcome(pendingId).then((show) => { if (alive && show) setOpenFor(pendingId); });
    return () => { alive = false; };
  }, [pendingId]);

  /** A escolha já conta como "visto", antes da animação de saída terminar. */
  const seen = useCallback(() => { if (openFor) void finishWelcome(openFor); }, [openFor]);
  const close = useCallback(() => { setOpenFor(null); setPreview(null); }, []);

  return { open: preview != null || (!!openFor && openFor === user?.id), name: firstName(preview ?? user?.name), seen, close };
}
