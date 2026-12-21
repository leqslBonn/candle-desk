// Average-cost model of US spot bitcoin ETF holdings, built from Farside daily flows (US$ millions).
// Inflows buy BTC at that UTC day's close. Outflows sell BTC at the fund's running average cost,
// so they change the holding but not the average. Sponsor fees are ignored: they also sell at the average.

export const etfCostKeys = ['etf', 'ibit', 'fbtc', 'gbtc'] as const;
export type EtfCostKey = typeof etfCostKeys[number];

/** [UTC date, average cost in USD, modelled BTC held]. */
export type EtfCostRow = [string, number, number];
export interface EtfCostFile {
  source: string;
  method: string;
  built: string;
  lastFlow: string;
  series: Record<EtfCostKey, EtfCostRow[]>;
}

// GBTC converted to an ETF on 11 Jan 2024 holding about 619,220 BTC. Its pre-ETF holders are given the
// 10 Jan 2024 close as their cost. On the 30 Jul 2024 record date GBTC moved 26,935.83753443 BTC
// (10 %) into the Grayscale Bitcoin Mini Trust (ticker BTC) without any fund flow.
export const gbtcStart = { day: '2024-01-11', btc: 619_220, priceDay: '2024-01-10' };
export const miniSpinOff = { day: '2024-07-31', btc: 26_935.83753443 };

interface Holding { btc: number; cost: number }
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

export interface FlowTable { funds: string[]; days: { day: string; flows: number[] }[] }

export function parseFarsideCsv(text: string): FlowTable {
  const lines = text.split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
  const header = lines.shift()?.split(',');
  if (header?.[0] !== 'Date' || header.at(-1) !== 'Total') throw new Error('Unexpected Farside header');
  const funds = header.slice(1, -1);
  if (!funds.includes('GBTC') || !funds.includes('BTC')) throw new Error('Farside table lacks GBTC or BTC');
  const days: FlowTable['days'] = [];
  for (const line of lines) {
    const cells = line.split(',');
    if (cells.length !== header.length || !isoDay.test(cells[0])) throw new Error(`Bad Farside row: ${line}`);
    if (days.length && cells[0] <= days.at(-1)!.day) throw new Error(`Farside rows out of order at ${cells[0]}`);
    const flows = cells.slice(1, -1).map((cell) => {
      if (cell === '') return 0;
      const value = Number(cell);
      if (!Number.isFinite(value)) throw new Error(`Bad flow ${cell} on ${cells[0]}`);
      return value;
    });
    // A row with every fund blank is a market holiday or a day Farside has not filled yet.
    if (cells.slice(1, -1).every((cell) => cell === '')) continue;
    days.push({ day: cells[0], flows });
  }
  return { funds, days };
}

function apply(holding: Holding, usd: number, close: number) {
  if (usd > 0) {
    holding.btc += usd / close;
    holding.cost += usd;
  } else if (usd < 0 && holding.btc > 0) {
    const sold = Math.min(holding.btc, -usd / close);
    holding.cost -= (holding.cost / holding.btc) * sold;
    holding.btc -= sold;
  }
}

const row = (day: string, holding: Holding): EtfCostRow | undefined => holding.btc > 1e-6
  ? [day, Math.round(holding.cost / holding.btc * 100) / 100, Math.round(holding.btc)]
  : undefined;

/** closes: UTC date → BTCUSD daily close. */
export function buildEtfCosts(table: FlowTable, closes: ReadonlyMap<string, number>): Record<EtfCostKey, EtfCostRow[]> {
  const holdings = new Map(table.funds.map((fund) => [fund, { btc: 0, cost: 0 } as Holding]));
  const series: Record<EtfCostKey, EtfCostRow[]> = { etf: [], ibit: [], fbtc: [], gbtc: [] };
  const startPrice = closes.get(gbtcStart.priceDay);
  if (!startPrice) throw new Error(`Missing BTC close for ${gbtcStart.priceDay}`);
  let seeded = false;
  let spun = false;
  for (const { day, flows } of table.days) {
    const close = closes.get(day);
    if (!close) throw new Error(`Missing BTC close for ${day}`);
    const gbtc = holdings.get('GBTC')!;
    if (!seeded && day >= gbtcStart.day) {
      gbtc.btc += gbtcStart.btc;
      gbtc.cost += gbtcStart.btc * startPrice;
      seeded = true;
    }
    if (!spun && day >= miniSpinOff.day) {
      const average = gbtc.cost / gbtc.btc;
      const mini = holdings.get('BTC')!;
      gbtc.btc -= miniSpinOff.btc;
      gbtc.cost -= miniSpinOff.btc * average;
      mini.btc += miniSpinOff.btc;
      mini.cost += miniSpinOff.btc * average;
      spun = true;
    }
    table.funds.forEach((fund, index) => apply(holdings.get(fund)!, flows[index] * 1e6, close));
    const total = [...holdings.values()].reduce((sum, h) => ({ btc: sum.btc + h.btc, cost: sum.cost + h.cost }), { btc: 0, cost: 0 });
    for (const [key, holding] of [['etf', total], ['ibit', holdings.get('IBIT')], ['fbtc', holdings.get('FBTC')], ['gbtc', gbtc]] as const) {
      const point = holding && row(day, holding);
      if (point) series[key].push(point);
    }
  }
  return series;
}

export function parseEtfCostFile(input: unknown): EtfCostFile {
  const file = input as EtfCostFile;
  if (!file || typeof file !== 'object' || !file.series) throw new Error('Invalid ETF cost file');
  for (const key of etfCostKeys) {
    const rows = file.series[key];
    if (!Array.isArray(rows) || !rows.length) throw new Error(`ETF cost file lacks ${key}`);
    let last = '';
    for (const value of rows) {
      if (!Array.isArray(value) || value.length !== 3 || typeof value[0] !== 'string' || !isoDay.test(value[0])
        || value[0] <= last || !(value[1] > 0) || !Number.isFinite(value[1]) || !(value[2] >= 0)) {
        throw new Error(`Invalid ETF cost row in ${key}`);
      }
      last = value[0];
    }
  }
  return file;
}
