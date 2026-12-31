// The star schema is exported from the database, and its keys hold.
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Client } from 'pg';

const ROOT = path.resolve(__dirname, '..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'star-'));

const read = (name: string): Record<string, string>[] => {
  const text = fs.readFileSync(path.join(OUT, name + '.csv'), 'utf8').trim();
  const [header, ...rows] = text.split('\n');
  const cols = header.split(',');
  return rows.filter(Boolean).map((r) => {
    const cells = r.split(',');
    return Object.fromEntries(cols.map((c, i) => [c, cells[i]]));
  });
};

describe('the star schema', () => {
  let client: Client;

  beforeAll(async () => {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'export-star.mjs'), OUT], {
      env: { ...process.env },
      stdio: 'pipe',
    });
    client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    fs.rmSync(OUT, { recursive: true, force: true });
  });

  it('writes one row per row in the database', async () => {
    const n = async (sql: string) => Number((await client.query(sql)).rows[0].n);
    expect(read('fact_price').length).toBe(await n('SELECT COUNT(*) AS n FROM products'));
    expect(read('dim_zone').length).toBe(await n('SELECT COUNT(*) AS n FROM zones'));
    expect(read('fact_order').length).toBe(await n('SELECT COUNT(*) AS n FROM orders'));
  });

  it('gives every fact key its dimension row', () => {
    const products = new Set(read('dim_product').map((r) => r.code));
    const dates = new Set(read('dim_date').map((r) => r.date_key));
    const prices = read('fact_price');
    expect(prices.length).toBeGreaterThan(0);
    for (const p of prices) {
      expect(products.has(p.code)).toBe(true);
      expect(dates.has(p.date_key)).toBe(true);
    }
  });

  it('carries the columns a pricing and basket model needs', () => {
    const header = Object.keys(read('fact_price')[0]);
    for (const col of ['code', 'date_key', 'price_egp', 'price_eur', 'stock']) {
      expect(header).toContain(col);
    }
  });
});
