// Turns Farside's "Bitcoin ETF Flow – All Data" page into the CSV kept in data/farside-btc-etf-flows.csv.
// Values are US$ millions; "(12.3)" is an outflow and "-" means the fund did not report.

const months: Record<string, string> = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};
const dateCell = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/;

function text(html: string) {
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

function cells(row: string) {
  return [...row.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(([, inner]) => text(inner));
}

function number(cell: string, day: string) {
  if (cell === '' || cell === '-') return '';
  const negative = /^\(.*\)$/.test(cell);
  const digits = cell.replace(/[(),]/g, '');
  if (!/^\d+(?:\.\d+)?$/.test(digits)) throw new Error(`Unexpected Farside value "${cell}" on ${day}`);
  return (negative && Number(digits) !== 0 ? '-' : '') + digits;
}

export function farsideHtmlToCsv(html: string) {
  let best: { header: string[]; rows: string[][] } | undefined;
  for (const table of html.split(/<table\b/i).slice(1)) {
    let header: string[] | undefined;
    const rows: string[][] = [];
    for (const row of table.split(/<\/table>/i)[0].split(/<tr\b/i).slice(1).map(cells)) {
      if (!header && row.at(-1) === 'Total' && row.includes('IBIT') && row.includes('GBTC')) header = row;
      else if (header && dateCell.test(row[0] ?? '')) rows.push(row);
    }
    if (header && rows.length > (best?.rows.length ?? 0)) best = { header, rows };
  }
  if (!best) throw new Error('Farside flow table not found');
  const header = ['Date', ...best.header.slice(1)];
  const lines = [header.join(',')];
  const seen = new Set<string>();
  for (const row of best.rows) {
    if (row.length !== header.length) throw new Error(`Farside row has ${row.length} cells, header has ${header.length}: ${row[0]}`);
    const [, dayOfMonth, month, year] = dateCell.exec(row[0])!;
    if (!months[month]) throw new Error(`Unknown month in ${row[0]}`);
    const day = `${year}-${months[month]}-${dayOfMonth.padStart(2, '0')}`;
    if (seen.has(day)) throw new Error(`Duplicate Farside day ${day}`);
    seen.add(day);
    lines.push([day, ...row.slice(1).map((cell) => number(cell, day))].join(','));
  }
  return lines.join('\n') + '\n';
}

/** Rejects a fresh table that lost history or rewrote much of it, which would mean a parsing fault. */
export function checkFarsideUpdate(previousCsv: string, nextCsv: string, today = new Date().toISOString().slice(0, 10)) {
  const rows = (csv: string) => new Map(csv.split('\n').filter((line) => /^\d{4}-/.test(line))
    .map((line) => [line.slice(0, 10), line] as const));
  const header = (csv: string) => csv.split('\n')[0].split(',');
  const before = rows(previousCsv);
  const after = rows(nextCsv);
  const lost = header(previousCsv).filter((fund) => !header(nextCsv).includes(fund));
  if (lost.length) throw new Error(`Farside dropped columns: ${lost.join(', ')}`);
  const missing = [...before.keys()].filter((day) => !after.has(day));
  if (missing.length) throw new Error(`Farside lost ${missing.length} days, first ${missing[0]}`);
  // Farside fills and corrects the latest days; older rows should stay put unless columns changed.
  const cutoff = new Date(Date.parse(today + 'T00:00:00Z') - 30 * 86_400_000).toISOString().slice(0, 10);
  const sameColumns = header(previousCsv).join() === header(nextCsv).join();
  const rewritten = sameColumns ? [...before].filter(([day, line]) => day < cutoff && after.get(day) !== line).length : 0;
  if (rewritten > 20) throw new Error(`Farside changed ${rewritten} rows older than 30 days`);
  return { added: after.size - before.size, rewritten };
}
