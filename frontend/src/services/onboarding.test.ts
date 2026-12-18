import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionIdOf } from './auth';
import { firstName, hasB3Import, markSeen, wasSeen } from './onboarding';
import type { Transaction } from './storage';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
beforeEach(() => store.clear());

const tx = (over: Partial<Transaction>): Transaction => ({ id: 'x1', symbol: 'PETR4', side: 'buy', qty: 1, price: 1, date: '2026-01-01', source: 'manual', ...over });

describe('firstName', () => {
  it('usa o primeiro nome, ou "Investidor" sem nome', () => {
    expect(firstName('Maria Clara Souza')).toBe('Maria');
    expect(firstName('  João  ')).toBe('João');
    expect([firstName(), firstName(''), firstName('   ')]).toEqual(['Investidor', 'Investidor', 'Investidor']);
  });
});

describe('hasB3Import', () => {
  it('ignora ativos cadastrados à mão', () => {
    expect(hasB3Import([])).toBe(false);
    expect(hasB3Import([tx({})])).toBe(false);
  });
  it('reconhece a importação, inclusive a levada do navegador para a conta', () => {
    expect(hasB3Import([tx({}), tx({ source: 'b3' })])).toBe(true);
    expect(hasB3Import([tx({ id: 'b3-abc', source: 'local' })])).toBe(true);
    expect(hasB3Import([tx({ id: 'b3pos-abc', source: 'local' })])).toBe(true);
  });
});

describe('visto por login', () => {
  it('vale só para a mesma sessão e o mesmo usuário', () => {
    markSeen('u1', 's1');
    expect(wasSeen('u1', 's1')).toBe(true);
    expect(wasSeen('u1', 's2')).toBe(false);
    expect(wasSeen('u2', 's1')).toBe(false);
  });
});

describe('sessionIdOf', () => {
  it('lê a sessão do token, que não muda quando ele é renovado', () => {
    const token = (p: object) => `h.${btoa(JSON.stringify(p)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`;
    expect(sessionIdOf(token({ session_id: 'abc', iat: 1 }), 'reserva')).toBe('abc');
    expect(sessionIdOf(token({ session_id: 'abc', iat: 2 }), 'reserva')).toBe('abc');
    expect(sessionIdOf('token-estranho', 'reserva')).toBe('reserva');
  });
});
