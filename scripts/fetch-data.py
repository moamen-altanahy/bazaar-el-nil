"""Build the Bazaar El-Nil catalog: real receipt prices + real product data.

Stage 1: read price observations from Open Prices (prices typed in from real shop receipts).
Stage 2: pick a balanced catalog per aisle and fetch product details from Open Food Facts
         through scripts/fetch-details.sh (one request at a time; the API rate-limits bursts).
Stage 3: EUR -> EGP reference rate from open.er-api.com.
"""
import json, os, glob, collections, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data")
os.makedirs(OUT, exist_ok=True)

rows = []
for f in sorted(glob.glob("/tmp/bz_p*.json")):
    try:
        rows += (json.load(open(f)) or {}).get("items", [])
    except Exception as e:
        print("skip partial page", os.path.basename(f))
print("price rows:", len(rows))

latest = {}
for r in rows:
    p = r.get("product")
    if not p or r.get("type") != "PRODUCT" or not r.get("date"):
        continue
    if r.get("currency") != "EUR" or not r.get("price") or r["price"] <= 0:
        continue
    if not (p.get("product_name") or "").strip():
        continue
    code = r["product_code"]
    if code not in latest or r["date"] > latest[code]["date"]:
        latest[code] = r
print("distinct EUR products:", len(latest))

CATS = [
    ("مشروبات", ["en:beverages", "en:waters", "en:juices", "en:sodas", "en:coffees", "en:teas"]),
    ("ألبان", ["en:dairies", "en:cheeses", "en:yogurts", "en:milks", "en:butters", "en:creams"]),
    ("سناكس وحلويات", ["en:snacks", "en:biscuits-and-cakes", "en:chocolates", "en:crisps", "en:sweets", "en:desserts"]),
    ("فطار ومخبوزات", ["en:breakfast-cereals", "en:breads", "en:jams", "en:spreads", "en:honeys"]),
    ("بقالة", ["en:pastas", "en:rices", "en:cereals-and-potatoes", "en:oils", "en:legumes", "en:canned-foods",
               "en:sauces", "en:condiments", "en:frozen-foods", "en:seafood", "en:meats"]),
    ("عناية وتنظيف", ["en:hygiene", "en:cleaning-products", "en:cosmetics", "en:shampoos", "en:soaps"]),
]

def classify(tags):
    for name, keys in CATS:
        for t in tags or []:
            if t in keys:
                return name
    return None

pool = collections.defaultdict(list)
for code, r in latest.items():
    cat = classify(r["product"].get("categories_tags"))
    if cat:
        pool[cat].append((r["product"].get("price_count") or 0, r))

chosen = []
for name, _ in CATS:
    chosen += [(name, r) for _, r in sorted(pool.get(name, []), key=lambda x: -x[0])[:12]]
print("candidates:", len(chosen), dict(collections.Counter(c for c, _ in chosen)))

codes = sorted({r["product_code"] for _, r in chosen})
open("/tmp/bz_codes.txt", "w").write("\n".join(codes))
subprocess.run(["bash", os.path.join(HERE, "fetch-details.sh")], check=False)

catalog = []
for cat, r in chosen:
    code = r["product_code"]
    p = r["product"]
    try:
        d = (json.load(open("/tmp/off/%s.json" % code)) or {}).get("product") or {}
    except Exception:
        d = {}
    img = d.get("image_front_url") or d.get("image_url") or p.get("image_url")
    if not img:
        continue
    loc = r.get("location") or {}
    catalog.append({
        "code": code,
        "name": (d.get("product_name") or p.get("product_name") or "").strip(),
        "name_ar": (d.get("product_name_ar") or "").strip() or None,
        "brand": (d.get("brands") or p.get("brands") or "").strip() or None,
        "quantity": (d.get("quantity") or p.get("quantity") or "").strip() or None,
        "image_url": img,
        "category": cat,
        "nutriscore": (d.get("nutriscore_grade") or p.get("nutriscore_grade") or None),
        "price_eur": round(float(r["price"]), 2),
        "price_per": r.get("price_per"),
        "price_date": r["date"],
        "shop": loc.get("osm_name"),
        "city": loc.get("osm_address_city"),
        "country": loc.get("osm_address_country"),
        "observations": p.get("price_count") or 0,
    })
print("catalog:", len(catalog), dict(collections.Counter(c["category"] for c in catalog)))

req = subprocess.run(["curl", "-s", "-m", "20", "https://open.er-api.com/v6/latest/EUR"], capture_output=True, text=True)
rate = json.loads(req.stdout)
rates = {"base": "EUR", "quote": "EGP", "rate": rate["rates"]["EGP"],
         "date": (rate.get("time_last_update_utc") or "")[:16], "source": "open.er-api.com"}
print("rate:", rates["rate"], rates["date"])

json.dump(catalog, open(os.path.join(OUT, "catalog.json"), "w"), ensure_ascii=False, indent=1)
json.dump(rates, open(os.path.join(OUT, "rates.json"), "w"), ensure_ascii=False, indent=1)
print("done")
