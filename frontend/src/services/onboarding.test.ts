import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ completeOnboarding: vi.fn(), fetchOnboardingPending: vi.fn(), useAuth: vi.fn() }));
vi.mock('./auth', () => auth);
import { finishWelcome, firstName, shouldWelcome } from './onboarding';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });

beforeEach(() => {
  store.clear();
  auth.completeOnboarding.mockReset().mockResolvedValue(undefined);
  auth.fetchOnboardingPending.mockReset().mockResolvedValue(true);
});

describe('firstName', () => {
  it('usa o primeiro nome, ou "Investidor" sem nome', () => {
    expect(firstName('Maria Clara Souza')).toBe('Maria');
    expect(firstName('  João  ')).toBe('João');
    expect([firstName(), firstName(''), firstName('   ')]).toEqual(['Investidor', 'Investidor', 'Investidor']);
  });
});

describe('boas-vindas', () => {
  it('aparece no primeiro acesso e não volta depois de fechada', async () => {
    expect(await shouldWelcome('u1')).toBe(true);
    await finishWelcome('u1');
    expect(auth.completeOnboarding).toHaveBeenCalledOnce();
    expect(await shouldWelcome('u1')).toBe(false);
  });
  it('não volta se a gravação na conta falhar, e tenta gravar de novo', async () => {
    auth.completeOnboarding.mockRejectedValueOnce(new Error('sem rede'));
    await finishWelcome('u1');
    expect(await shouldWelcome('u1')).toBe(false);
    expect(auth.completeOnboarding).toHaveBeenCalledTimes(2);
  });
  it('respeita o que já foi visto em outro aparelho', async () => {
    auth.fetchOnboardingPending.mockResolvedValue(false);
    expect(await shouldWelcome('u1')).toBe(false);
  });
  it('vale por usuário: outra conta no mesmo navegador ainda vê', async () => {
    await finishWelcome('u1');
    expect(await shouldWelcome('u2')).toBe(true);
  });
  it('não aparece se não der para confirmar com o servidor', async () => {
    auth.fetchOnboardingPending.mockRejectedValue(new Error('sem rede'));
    expect(await shouldWelcome('u1')).toBe(false);
  });
});
