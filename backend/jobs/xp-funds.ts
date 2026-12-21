/**
 * Lista de fundos disponíveis na XP, a partir da planilha exportada do Hub da XP.
 *
 *   npm run funds:xp -w backend -- "C:\caminho\lista-de-fundos.xlsx"
 *
 * Grava backend/data/xp-funds.json, que vai para o repositório. A importação diária da CVM
 * (jobs/cvm-funds.ts) lê esse arquivo e marca esses fundos como "Disponível na XP".
 * Para atualizar, exporte a planilha de novo, rode este comando e publique o arquivo.
 *
 * Só saem da planilha dados que a XP já mostra na página pública de fundos (nome, risco,
 * aplicação mínima, cotização e liquidação do resgate). A coluna ROA, que é a receita do
 * assessor, fica de fora de propósito: ela nunca pode aparecer no site.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface XpFund {
  /** CNPJ (só dígitos) da classe ou do fundo, como o Hub mostra. */
  id: string;
  name: string;
  risk: number | null;
  minInvestment: number | null;
  /** Ex.: "D+30 (Dias Corridos)" ou a regra do fundo fechado. */
  quotation: string | null;
  settlement: string | null;
}

export const XP_FILE = fileURLToPath(new URL('../data/xp-funds.json', import.meta.url));

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Limpa o texto de prazo: quebras do Excel (_x000D_), espaços repetidos e células vazias ("-", "null"). */
export function cleanTerm(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).replace(/_x[0-9A-Fa-f]{4}_|_xND_/g, ' ').replace(/\s+/g, ' ').trim();
  return !s || s === '-' || /^(null|n\/?d)$/i.test(s) ? null : s;
}

const number = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/** Converte as linhas da planilha (primeira linha = cabeçalho). Um item por CNPJ: entre subclasses, fica a de menor aplicação mínima. */
export function parseXpRows(rows: unknown[][]): XpFund[] {
  const [head, ...body] = rows;
  const col = (...names: string[]) => {
    const i = head.findIndex((h) => names.some((n) => norm(String(h ?? '')) === norm(n)));
    if (i < 0) throw new Error(`coluna "${names[0]}" não encontrada na planilha`);
    return i;
  };
  const c = {
    name: col('Ativos', 'Ativo', 'Fundo', 'Nome'), cnpj: col('CNPJ'), min: col('Aplicação Mínima', 'Aplicacao Minima'),
    quotation: col('Cotização de Resgate', 'Cotizacao de Resgate'), settlement: col('Liquidação de Resgate', 'Liquidacao de Resgate'), risk: col('Risco'),
  };
  const out = new Map<string, XpFund>();
  for (const r of body) {
    const id = String(r[c.cnpj] ?? '').replace(/\D/g, '');
    if (!id || id.length > 14) continue;
    const f: XpFund = {
      id: id.padStart(14, '0'),
      name: String(r[c.name] ?? '').replace(/\s+/g, ' ').trim(),
      risk: number(r[c.risk]),
      minInvestment: number(r[c.min]),
      quotation: cleanTerm(r[c.quotation]),
      settlement: cleanTerm(r[c.settlement]),
    };
    const prev = out.get(f.id);
    if (!prev || (f.minInvestment ?? Infinity) < (prev.minInvestment ?? Infinity)) out.set(f.id, f);
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = process.argv[2];
  if (!file) { console.error('uso: npm run funds:xp -w backend -- <planilha.xlsx>'); process.exit(1); }
  const { default: readXlsxFile } = await import('read-excel-file/node'); // só aqui: a importação diária não precisa dele
  const funds = parseXpRows(await readXlsxFile(file) as unknown[][]);
  writeFileSync(XP_FILE, JSON.stringify({ exportedFrom: 'Hub da XP', generatedAt: new Date().toISOString().slice(0, 10), funds }, null, 1) + '\n');
  console.log(`${funds.length} fundos da XP gravados em data/xp-funds.json`);
}

/** Lê a lista gravada (vazia se o arquivo ainda não existir). */
export function loadXpFunds(file = XP_FILE): XpFund[] {
  if (!existsSync(file)) return [];
  return (JSON.parse(readFileSync(file, 'utf8')) as { funds: XpFund[] }).funds;
}
