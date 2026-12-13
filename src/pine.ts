import { uiText } from './language';
import type { Candle } from './binance';

type Value = number | string | boolean | null;
type Data = Value[];
type Arg = { name?: string; expression: Expression };
type Expression =
  | { type: 'literal'; value: Value }
  | { type: 'name'; value: string }
  | { type: 'call'; value: string; args: Arg[] }
  | { type: 'unary'; operator: string; operand: Expression }
  | { type: 'binary'; operator: string; left: Expression; right: Expression }
  | { type: 'index'; series: Expression; offset: Expression }
  | { type: 'condition'; test: Expression; yes: Expression; no: Expression };
type Token = { text: string; line: number };
type Statement = { line: number; name?: string; expression: Expression };
export interface PinePlot { title: string; width: 1 | 2 | 3 | 4; kind: 'line' | 'histogram'; values: Data; colors?: Data }
export interface PineOutput { title: string; overlay: boolean; plots: PinePlot[] }

const binding: Record<string, number> = {
  or: 1, and: 2, '==': 3, '!=': 3, '<': 4, '<=': 4, '>': 4, '>=': 4,
  '+': 5, '-': 5, '*': 6, '/': 6, '%': 6,
};
const tokenPattern = /\r?\n|[^\S\n]+|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[A-Za-z_]\w*(?:\.\w+)*|[<>=!]=|[+*/%<>=?:,()\[\]-]/iy;
const identifier = /^[a-z_]\w*(?:\.\w+)*$/i;
const palette: Record<string, string> = {
  blue: '#7abaff', teal: '#58d5c2', aqua: '#64d9f3', orange: '#ffac68', green: '#42c987',
  lime: '#a4df65', red: '#f97989', purple: '#c7a5f3', fuchsia: '#e99afa',
  yellow: '#e8c774', gray: '#899ca4', silver: '#bfccd2', white: '#f3f6f7',
};

function tokenize(source: string) {
  const statements: Token[][] = [[]];
  const matcher = new RegExp(tokenPattern);
  let line = 1;
  let depth = 0;
  let offset = 0;
  while (offset < source.length) {
    matcher.lastIndex = offset;
    const match = matcher.exec(source);
    if (!match) throw new Error(uiText(`บรรทัด ${line}: อักขระ ${source[offset]} ยังไม่รองรับ`, `Line ${line}: Character ${source[offset]} is unsupported.`));
    const [text] = match;
    offset = matcher.lastIndex;
    if (text.includes('\n')) {
      line++;
      if (!depth && statements.at(-1)!.length) statements.push([]);
    } else if (!/^\s/.test(text) && !text.startsWith('//')) {
      if (text === '(' || text === '[') depth++;
      if (text === ')' || text === ']') depth--;
      if (depth < 0 || depth > 20) throw new Error(uiText(`บรรทัด ${line}: วงเล็บไม่สมดุล`, `Line ${line}: Unbalanced parentheses.`));
      statements.at(-1)!.push({ text, line });
    }
  }
  if (depth) throw new Error(uiText(`บรรทัด ${line}: วงเล็บปิดไม่ครบ`, `Line ${line}: Missing closing parenthesis.`));
  return statements.filter((statement) => statement.length);
}

function parse(tokens: Token[]): Statement {
  const line = tokens[0].line;
  let pos = 0;
  const peek = () => tokens[pos]?.text;
  const take = () => tokens[pos++]?.text;
  const fail = (message: string): never => { throw new Error(uiText(`บรรทัด ${line}: ${message}`, `Line ${line}: ${message}`)); };
  function expect(text: string) { if (take() !== text) fail(uiText(`ต้องการ ${text}`, `Expected ${text}.`)); }

  function read(minimum = 0, depth = 0): Expression {
    if (depth > 35) return fail(uiText('นิพจน์ซ้อนกันมากเกินไป', "The expression is nested too deeply."));
    const token = take();
    let node: Expression;
    if (token === undefined) return fail(uiText('นิพจน์ยังไม่ครบ', "Incomplete expression."));
    if (token === '(') { node = read(0, depth + 1); expect(')'); }
    else if (token === '-' || token === '+' || token === 'not') {
      node = { type: 'unary', operator: token, operand: read(7, depth + 1) };
    } else if (/^["']/.test(token)) {
      node = { type: 'literal', value: token.slice(1, -1).replace(/\\(["'\\])/g, '$1') };
    } else if (Number.isFinite(Number(token))) node = { type: 'literal', value: Number(token) };
    else if (token === 'true' || token === 'false' || (token === 'na' && peek() !== '(')) {
      node = { type: 'literal', value: token === 'na' ? null : token === 'true' };
    } else if (identifier.test(token)) {
      if (peek() !== '(') node = { type: 'name', value: token };
      else {
        take();
        const args: Arg[] = [];
        while (peek() !== ')') {
          const name = identifier.test(peek() ?? '') && tokens[pos + 1]?.text === '=' ? take() : undefined;
          if (name) take();
          args.push({ name, expression: read(0, depth + 1) });
          if (peek() !== ',') break;
          take();
        }
        expect(')');
        node = { type: 'call', value: token, args };
      }
    } else return fail(uiText(`อ่าน ${token} ไม่ได้`, `Could not read ${token}.`));
    while (peek() === '[') { take(); node = { type: 'index', series: node, offset: read(0, depth + 1) }; expect(']'); }
    for (;;) {
      const next = peek();
      const priority = next && Object.hasOwn(binding, next) ? binding[next] : 0;
      if (!next || !priority || priority < minimum) break;
      take();
      node = { type: 'binary', operator: next, left: node, right: read(priority + 1, depth + 1) };
    }
    if (minimum === 0 && peek() === '?') {
      take();
      const yes = read(0, depth + 1);
      expect(':');
      node = { type: 'condition', test: node, yes, no: read(0, depth + 1) };
    }
    return node;
  }
  const name = tokens[1]?.text === '=' && /^[a-z_]\w*$/i.test(tokens[0].text) ? take() : undefined;
  if (name) take();
  const expression = read();
  if (pos < tokens.length) fail(uiText(`คำสั่ง ${peek()} ยังไม่รองรับ`, `Command ${peek()} is unsupported.`));
  return { name, expression, line };
}

export function compilePine(source: string) {
  if (source.length > 8_000) throw new Error(uiText('สคริปต์ยาวเกิน 8,000 ตัวอักษร', "The script exceeds 8,000 characters."));
  const statements = tokenize(source);
  if (statements.length > 40 || statements.some((statement) => statement.length > 240)) {
    throw new Error(uiText('สคริปต์มีคำสั่งมากเกินไป', "The script has too many statements."));
  }
  return statements.map(parse);
}

function numeric(value: Value | undefined): number | null { return typeof value === 'number' ? value : null; }
function finite(value: number) { return Number.isFinite(value) ? value : null; }
function truth(value: Value | undefined) { return value !== null && value !== undefined && Boolean(value); }

function binary(operator: string, a: Value, b: Value): Value {
  if (operator === 'and') return truth(a) && truth(b);
  if (operator === 'or') return truth(a) || truth(b);
  if (a === null || b === null) return null;
  if (operator === '==') return a === b;
  if (operator === '!=') return a !== b;
  const left = numeric(a), right = numeric(b);
  if (left === null || right === null) return null;
  switch (operator) {
    case '<': return left < right;
    case '>': return left > right;
    case '<=': return left <= right;
    case '>=': return left >= right;
    case '+': return finite(left + right);
    case '-': return finite(left - right);
    case '*': return finite(left * right);
    case '/': return finite(left / right);
    case '%': return finite(left % right);
    default: return null;
  }
}

function calculate(kind: string, data: Data, period: number): Data {
  if (kind === 'change') return data.map((value, index) => binary('-', value, data[index - period] ?? null));
  let average: number | undefined;
  let loss = 0, gain = 0, moves = 0, sum = 0;
  let previous: number | null = null;
  let samples = 0;
  let head = 0;
  const window: number[] = [];
  const extremes: { index: number; price: number }[] = [];
  return data.map((value) => {
    const point = numeric(value);
    if (point === null) return null;
    if (kind === 'ema') {
      // Like TradingView's ta.ema: the first value is the simple average of the first `period` values.
      if (average !== undefined) return average += (point - average) * 2 / (period + 1);
      sum += point;
      if (++samples < period) return null;
      return average = sum / period;
    }
    if (kind === 'rsi') {
      const delta = previous === null ? null : point - previous;
      previous = point;
      if (delta === null) return null;
      moves++;
      if (moves <= period) {
        gain += Math.max(0, delta) / period;
        loss += Math.max(0, -delta) / period;
      } else {
        gain = (gain * (period - 1) + Math.max(0, delta)) / period;
        loss = (loss * (period - 1) + Math.max(0, -delta)) / period;
      }
      return moves < period ? null : loss ? 100 - 100 / (1 + gain / loss) : gain ? 100 : 50;
    }
    const index = samples++;
    if (kind === 'highest' || kind === 'lowest') {
      while (head < extremes.length && extremes[head].index <= index - period) head++;
      while (head < extremes.length && (kind === 'highest' ? extremes.at(-1)!.price <= point : extremes.at(-1)!.price >= point)) {
        extremes.pop();
      }
      extremes.push({ index, price: point });
      return samples >= period ? extremes[head].price : null;
    }
    const slot = index % period;
    sum += point - (window[slot] ?? 0);
    window[slot] = point;
    if (samples < period) return null;
    return sum / period;
  });
}

export function evaluatePine(program: Statement[], candles: readonly Candle[], referenceRates = false): PineOutput {
  const output: PineOutput = { title: uiText('สคริปต์กราฟ', "Chart script"), overlay: false, plots: [] };
  const size = candles.length;
  const series = new Map<string, Data>();
  const fill = (value: Value) => Array<Value>(size).fill(value);
  const fields = ['open', 'high', 'low', 'close', 'volume', 'time'] as const;
  for (const name of fields) {
    if (!referenceRates || name === 'close' || name === 'time') {
      series.set(name, candles.map((row) => name === 'time' ? row.time * 1_000 : row[name]));
    }
  }
  if (!referenceRates) {
    series.set('hl2', candles.map(({ high, low }) => (high + low) / 2));
    series.set('hlc3', candles.map(({ high, low, close }) => (high + low + close) / 3));
    series.set('ohlc4', candles.map(({ open, high, low, close }) => (open + high + low + close) / 4));
  }
  series.set('bar_index', candles.map((_, index) => index));
  const lookup = /^(?:ta\.)?(ema|sma|rsi|highest|lowest|change)$/;
  function evaluate(node: Expression): Data {
    switch (node.type) {
      case 'literal': return fill(node.value);
      case 'name': {
        const colorName = node.value.startsWith('color.') ? node.value.slice(6) : '';
        const color = Object.hasOwn(palette, colorName) ? palette[colorName] : undefined;
        if (color) return fill(color);
        if (node.value === 'plot.style_histogram' || node.value === 'plot.style_line') return fill(node.value);
        const values = series.get(node.value);
        if (!values) throw new Error(uiText(`ไม่รู้จักตัวแปร ${node.value}`, `Unknown variable ${node.value}.`));
        return values;
      }
      case 'binary': {
        const left = evaluate(node.left), right = evaluate(node.right);
        return left.map((value, index) => binary(node.operator, value, right[index]));
      }
      case 'unary': return evaluate(node.operand).map((value) => node.operator === 'not' ? !truth(value)
        : numeric(value) === null ? null : (value as number) * (node.operator === '-' ? -1 : 1));
      case 'index': {
        const data = evaluate(node.series), offset = numeric(evaluate(node.offset)[0]);
        if (offset === null || !Number.isInteger(offset) || offset < 0 || offset > 6_000) throw new Error(uiText('ดัชนีแท่งต้องเป็นจำนวนเต็มย้อนหลัง', "The bar offset must be a nonnegative integer."));
        return data.map((_, index) => data[index - offset] ?? null);
      }
      case 'condition': {
        const yes = evaluate(node.yes), no = evaluate(node.no);
        return evaluate(node.test).map((value, index) => truth(value) ? yes[index] : no[index]);
      }
      case 'call': {
        const { value, args } = node;
        const positional = args.filter((arg) => !arg.name);
        const get = (index: number, name?: string) => {
          const arg = (name && args.find((item) => item.name === name)) || positional[index];
          return arg ? evaluate(arg.expression) : fill(null);
        };
        if (['indicator', 'study'].includes(value)) {
          output.title = String(get(0, 'title')[0] ?? output.title);
          output.overlay = get(2, 'overlay')[0] === true;
          return fill(null);
        }
        if (['plot', 'hline'].includes(value)) {
          if (args.some(({ name }) => name && !['series','price','title','color','linewidth','style'].includes(name))) {
            throw new Error(uiText('plot รองรับ series, title, color, linewidth และ style', "plot supports series, title, color, linewidth, and style."));
          }
          if (output.plots.length >= 8) throw new Error(uiText('แสดงได้สูงสุด 8 เส้นต่อสคริปต์', "Each script can show up to eight plots."));
          const values = get(0, value === 'hline' ? 'price' : 'series');
          const colors = get(2, 'color');
          const width = numeric(get(3, 'linewidth')[0]) ?? 1;
          output.plots.push({
            values, colors, width: [1, 2, 3, 4].includes(width) ? width as PinePlot['width'] : 2,
            title: String(get(1, 'title')[0] ?? `Plot ${output.plots.length + 1}`),
            kind: get(4, 'style')[0] === 'plot.style_histogram' ? 'histogram' : 'line',
          });
          return values;
        }
        if (/^input(?:\.(?:int|float|bool|source))?$/.test(value)) return get(0, 'defval');
        const indicator = lookup.exec(value)?.[1];
        if (indicator) {
          const period = numeric(get(1, 'length')[0]) ?? (indicator === 'change' ? 1 : 0);
          if (!Number.isInteger(period) || period < 1 || period > 1_000) throw new Error(uiText(`${value} ต้องมี period 1–1000`, `${value} requires a period from 1 to 1,000.`));
          return calculate(indicator, get(0, 'source'), period);
        }
        if (value === 'ta.crossover' || value === 'ta.crossunder') {
          const a = get(0), b = get(1);
          return a.map((point, index) => {
            if (!index || point === null || b[index] === null || a[index - 1] === null || b[index - 1] === null) return false;
            return value === 'ta.crossover'
              ? binary('>', point, b[index]) === true && binary('<=', a[index - 1], b[index - 1]) === true
              : binary('<', point, b[index]) === true && binary('>=', a[index - 1], b[index - 1]) === true;
          });
        }
        const a = get(0);
        if (value === 'na') return a.map((point) => point === null);
        if (value === 'math.abs') return a.map((point) => numeric(point) === null ? null : Math.abs(point as number));
        if (value === 'math.max' || value === 'math.min') {
          const b = get(1);
          return a.map((point, index) => typeof point === 'number' && typeof b[index] === 'number'
            ? (value === 'math.max' ? Math.max : Math.min)(point, b[index] as number) : null);
        }
        if (value === 'nz') {
          const fallback = get(1, 'replacement');
          return a.map((point, index) => point ?? fallback[index] ?? 0);
        }
        throw new Error(uiText(`ฟังก์ชัน ${value} ยังไม่รองรับ`, `Function ${value} is unsupported.`));
      }
    }
  }
  for (const { expression, name, line } of program) {
    try {
      const data = evaluate(expression);
      if (name) {
        if (series.has(name)) throw new Error(uiText(`ตัวแปร ${name} ถูกประกาศแล้ว`, `Variable ${name} has already been declared.`));
        series.set(name, data);
      }
    } catch (error) {
      throw new Error(uiText(`บรรทัด ${line}: ${error instanceof Error ? error.message : String(error)}`, `Line ${line}: ${error instanceof Error ? error.message : String(error)}`));
    }
  }
  if (!output.plots.length) throw new Error(uiText('เพิ่มคำสั่ง plot หรือ hline อย่างน้อยหนึ่งคำสั่ง', "Add at least one plot or hline."));
  return output;
}
