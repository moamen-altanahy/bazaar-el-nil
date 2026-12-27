import { Pool, type QueryResult, type QueryResultRow } from 'pg';

let pool: Pool | null = null;

export function getPool(): Pool {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  pool = new Pool({
    connectionString,
    ssl: connectionString.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
    max: 5
  });
  return pool;
}

// The status page asks for `query`, so the module has to provide it: without it every live check on
// that page threw and the row read "health degraded" while the API was fine.
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params as never);
}

// The seam the tests stand in for: anything with a query() that answers rows.
export interface Db {
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>;
}
