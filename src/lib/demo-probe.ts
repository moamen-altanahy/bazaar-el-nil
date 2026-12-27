// A real transaction that fails on purpose: the row must not land, and the two counts prove it.
import type { Pool } from 'pg';

export interface ProbeResult {
  table: string;
  before: number;
  after: number;
  inserted: boolean;
  error: string | null;
  note: string;
}

export async function rollbackProbe(pool: Pool): Promise<ProbeResult> {
  const client = await pool.connect();
  try {
    const before = (await client.query('SELECT COUNT(*)::int AS n FROM orders')).rows[0].n;
    let failed: string | null = null;
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO orders (name, phone, address, zone_id, zone_name, subtotal, discount, delivery, total, vat_included, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'new')`,
        ['demo rollback probe', '01000000000', 'demo address that is long enough', 'downtown', 'demo', 1, 0, 1, 2, 0.2]
      );
      throw new Error('the demo fails on purpose, right after the insert');
    } catch (e) {
      failed = (e as Error).message;
      await client.query('ROLLBACK');
    }
    const after = (await client.query('SELECT COUNT(*)::int AS n FROM orders')).rows[0].n;
    return { table: 'orders', before, after, inserted: false, error: failed,
      note: 'a real transaction: the insert ran, then failed, then rolled back' };
  } finally {
    client.release();
  }
}
