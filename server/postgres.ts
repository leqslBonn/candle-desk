import postgres from 'postgres';
import type { Database, Statement } from '../worker/alert-monitor';

type Parameter = string | number | null;

export function postgresQuery(source: string) {
  let index = 0;
  return source
    .replace(/json_extract\(([\w.]+), '\$\.(\w+)'\)/g, "($1::jsonb ->> '$2')")
    .replace(/\binstr\(/g, 'strpos(')
    .replace(/\?/g, () => `$${++index}`);
}

export function postgresDatabase(connection: string): Database {
  const sql = postgres(connection, {
    max: 3,
    prepare: false,
    idle_timeout: 20,
    types: {
      safeInteger: {
        to: 20,
        from: [20],
        serialize: String,
        parse(value: string) {
          const number = Number(value);
          if (!Number.isSafeInteger(number)) throw new Error('Postgres integer exceeds the safe range');
          return number;
        },
      },
    },
  });

  class PostgresStatement implements Statement {
    readonly query: string;
    readonly values: Parameter[];
    constructor(query: string, values: Parameter[] = []) {
      this.query = query;
      this.values = values;
    }
    bind(...values: Parameter[]) { return new PostgresStatement(this.query, values); }
    async all<T>() {
      const rows = await sql.unsafe<T[]>(this.query, this.values);
      return { results: Array.from(rows) };
    }
  }

  return {
    prepare: (query) => new PostgresStatement(postgresQuery(query)),
    async batch(statements) {
      await sql.begin(async (transaction) => {
        for (const statement of statements) {
          if (!(statement instanceof PostgresStatement)) throw new Error('Invalid Postgres statement');
          await transaction.unsafe(statement.query, statement.values);
        }
      });
    },
  };
}
