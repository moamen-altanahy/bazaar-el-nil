import json, glob
ok = noimg = fail = empty = 0
for f in glob.glob("/tmp/off/*.json"):
    try:
        d = json.load(open(f))
    except Exception:
        fail += 1
        continue
    if not d:
        empty += 1
    elif d.get("status") != 1:
        fail += 1
    elif (d.get("product") or {}).get("image_front_url"):
        ok += 1
    else:
        noimg += 1
print("files", len(glob.glob("/tmp/off/*.json")), "ok", ok, "noimg", noimg, "fail", fail, "empty", empty)
for f in glob.glob("/tmp/off/*.json")[:2]:
    print(f, open(f).read()[:150])
