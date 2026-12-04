import json
d = json.load(open("/downloads/work/bazaar/data/catalog.json"))
for x in d:
    print("%-14s | %-38s | %-14s | %-9s | %7.2f | %s | %-12s | %s" % (
        x["category"][:14], (x["name"] or "")[:38], (x["brand"] or "")[:14], (x["quantity"] or "")[:9],
        x["price_eur"], x["price_date"], (x["city"] or "")[:12], (x["shop"] or "")[:18]))
print(len(d))
print(json.load(open("/downloads/work/bazaar/data/rates.json")))
