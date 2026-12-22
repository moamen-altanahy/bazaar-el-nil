const { getPool } = require('../lib/db');

const SQL = `
CREATE TABLE IF NOT EXISTS audit (
  id SERIAL PRIMARY KEY,
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  action TEXT NOT NULL,
  request_id TEXT,
  detail JSONB
);
CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit(ts DESC);
CREATE TABLE IF NOT EXISTS products (
  code text PRIMARY KEY,
  name text NOT NULL,
  name_ar text,
  brand text,
  quantity text,
  image_url text,
  category text NOT NULL,
  nutriscore text,
  price_egp numeric(10,2) NOT NULL,
  price_eur numeric(10,2) NOT NULL,
  price_date date NOT NULL,
  shop text,
  city text,
  country text,
  observations integer DEFAULT 0,
  stock integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS zones (
  id text PRIMARY KEY,
  name text NOT NULL,
  fee numeric(8,2) NOT NULL,
  free_over numeric(8,2)
);
CREATE TABLE IF NOT EXISTS codes (
  code text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('percent','fixed')),
  value numeric(8,2) NOT NULL,
  min_basket numeric(8,2) NOT NULL DEFAULT 0,
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS orders (
  id serial PRIMARY KEY,
  number text UNIQUE,
  name text NOT NULL,
  phone text NOT NULL,
  address text NOT NULL,
  zone_id text NOT NULL,
  zone_name text NOT NULL,
  subtotal numeric(10,2) NOT NULL,
  discount numeric(10,2) NOT NULL DEFAULT 0,
  discount_code text,
  delivery numeric(10,2) NOT NULL,
  total numeric(10,2) NOT NULL,
  vat_included numeric(10,2) NOT NULL,
  status text NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS order_items (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  price numeric(10,2) NOT NULL,
  qty integer NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);
`;

(async () => {
  const db = getPool();
  await db.query(SQL);
  const zones = [
    ['mohandessin', 'المهندسين والدقي', 35, 750],
    ['nasr', 'مدينة نصر', 45, 750],
    ['maadi', 'المعادي', 45, 800],
    ['downtown', 'وسط البلد والزمالك', 40, 750],
    ['giza', 'الجيزة وفيصل', 50, 900]
  ];
  for (const [id, name, fee, free] of zones) {
    await db.query('INSERT INTO zones (id,name,fee,free_over) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, fee=EXCLUDED.fee, free_over=EXCLUDED.free_over', [id, name, fee, free]);
  }
  await db.query("INSERT INTO codes (code,kind,value,min_basket,expires_at,active) VALUES ('BAZAAR10','percent',10,500,'2027-06-30',true) ON CONFLICT (code) DO UPDATE SET active=EXCLUDED.active");
  await db.query("INSERT INTO codes (code,kind,value,min_basket,expires_at,active) VALUES ('WELCOME50','fixed',50,300,'2027-06-30',true) ON CONFLICT (code) DO UPDATE SET active=EXCLUDED.active");
  console.log('schema ready: products, zones, codes, orders, order_items, settings');
  await db.end();
})().catch(e => { console.error(e.message); process.exit(1); });
