/** Cálculos da Área de Investimentos: juros compostos, compromissada e comparador de renda fixa. */

export type FlowEvent = { id: number; kind: 'aporte' | 'resgate'; month: number; amount: number; desc: string };

export type ProjectionInput = {
  initial: number;
  monthly: number;
  /** Juros ao mês, em % (0,95 = 0,95% a.m.). */
  rateMonthPct: number;
  months: number;
  events?: FlowEvent[];
};

export type ProjectionPoint = { month: number; base: number; withEvents: number };

export type Projection = {
  points: ProjectionPoint[];
  final: number;
  invested: number;
  interest: number;
};

/** Aportes no fim de cada mês, depois dos juros; eventos entram no mês informado. */
export function projectCompound({ initial, monthly, rateMonthPct, months, events = [] }: ProjectionInput): Projection {
  const r = rateMonthPct / 100;
  const n = Math.max(0, Math.floor(months));
  let base = initial;
  let withEvents = initial;
  let invested = initial;
  let withdrawn = 0;
  const points: ProjectionPoint[] = [{ month: 0, base, withEvents }];
  for (let m = 1; m <= n; m++) {
    base = base * (1 + r) + monthly;
    withEvents = withEvents * (1 + r) + monthly;
    invested += monthly;
    for (const e of events) {
      if (e.month !== m || !(e.amount > 0)) continue;
      if (e.kind === 'aporte') {
        withEvents += e.amount;
        invested += e.amount;
      } else {
        const out = Math.min(e.amount, Math.max(0, withEvents));
        withEvents -= out;
        withdrawn += out;
      }
    }
    points.push({ month: m, base, withEvents });
  }
  return { points, final: withEvents, invested, interest: withEvents - invested + withdrawn };
}

/** Alíquota de IR da tabela regressiva de renda fixa, pelo prazo em dias corridos. */
export function irRate(days: number): number {
  if (days <= 180) return 22.5;
  if (days <= 360) return 20;
  if (days <= 720) return 17.5;
  return 15;
}

/** IOF regressivo sobre o rendimento (% do rendimento) para resgates em até 29 dias. */
const IOF_TABLE = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3, 0];
export const iofRate = (day: number) => (day >= 1 && day <= IOF_TABLE.length ? IOF_TABLE[day - 1] : 0);

/** CDI diário aproximado a partir da Selic: (1 + Selic − 0,10%)^(1/252) − 1. */
export const cdiDaily = (selicPct: number) => Math.pow(1 + (selicPct - 0.1) / 100, 1 / 252) - 1;

export type RepoInput = { amount: number; selicPct: number; days: number; repoPctCdi: number; cdbPctCdi: number; accountPctCdi: number };
export type RepoRow = { day: number; iof: number; account: number; cdb: number; repo: number; repoVsCdb: number; best: 'repo' | 'cdb' | 'account' };

/** Rendimento líquido dia a dia: compromissada sem IOF; CDB e conta com IOF; IR de 22,5% em todos. */
export function simulateRepo({ amount, selicPct, days, repoPctCdi, cdbPctCdi, accountPctCdi }: RepoInput): RepoRow[] {
  const d = cdiDaily(selicPct);
  const gross = (pct: number, n: number) => amount * (Math.pow(1 + d * pct / 100, n) - 1);
  const net = (g: number, iof: number) => g * (1 - iof / 100) * (1 - 0.225);
  const rows: RepoRow[] = [];
  for (let n = 1; n <= Math.max(1, Math.floor(days)); n++) {
    const iof = iofRate(n);
    const repo = net(gross(repoPctCdi, n), 0);
    const cdb = net(gross(cdbPctCdi, n), iof);
    const account = net(gross(accountPctCdi, n), iof);
    const best = repo >= cdb && repo >= account ? 'repo' : cdb >= account ? 'cdb' : 'account';
    rows.push({ day: n, iof, account, cdb, repo, repoVsCdb: cdb > 0 ? (repo / cdb) * 100 : Infinity, best });
  }
  return rows;
}

/** Primeiro dia em que o CDB passa a render mais que a compromissada (null se não acontece no período). */
export const repoCrossover = (rows: RepoRow[]) => rows.find((r) => r.cdb > r.repo)?.day ?? null;

export type FixedKind = 'pos' | 'pre' | 'ipca';
export type FixedTitle = { id: string; name: string; kind: FixedKind; exempt: boolean; rate: number };
export type FixedResult = FixedTitle & {
  annual: number;
  monthly: number;
  gross: number;
  irPct: number;
  irValue: number;
  netGain: number;
  netGainPct: number;
  final: number;
  vsReference: number;
};

/** Compara títulos de renda fixa no mesmo prazo; a referência é um CDB de liquidez a 100% do CDI. */
export function compareFixedIncome(amount: number, cdiPct: number, ipcaPct: number, months: number, titles: FixedTitle[]): { days: number; irPct: number; results: FixedResult[] } {
  const years = months / 12;
  const days = Math.round(months * 30);
  const ir = irRate(days);
  const annualOf = (t: FixedTitle) =>
    t.kind === 'pos' ? cdiPct * t.rate / 100 : t.kind === 'pre' ? t.rate : ((1 + ipcaPct / 100) * (1 + t.rate / 100) - 1) * 100;
  const finalOf = (annual: number, exempt: boolean) => {
    const gross = amount * Math.pow(1 + annual / 100, years);
    const irValue = exempt ? 0 : (gross - amount) * ir / 100;
    return { gross, irValue, final: gross - irValue };
  };
  const reference = finalOf(cdiPct, false).final;
  const results = titles.map((t) => {
    const annual = annualOf(t);
    const { gross, irValue, final } = finalOf(annual, t.exempt);
    return {
      ...t,
      annual,
      monthly: (Math.pow(1 + annual / 100, 1 / 12) - 1) * 100,
      gross,
      irPct: t.exempt ? 0 : ir,
      irValue,
      netGain: final - amount,
      netGainPct: amount > 0 ? ((final - amount) / amount) * 100 : 0,
      final,
      vsReference: final - reference,
    };
  });
  return { days, irPct: ir, results };
}
