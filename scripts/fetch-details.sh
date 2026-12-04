#!/bin/bash
# Fetch Open Food Facts details for the barcode list, one request at a time (the API 429s on bursts).
set -u
mkdir -p /tmp/off
n=0
while read -r code; do
  [ -z "$code" ] && continue
  if [ -s "/tmp/off/$code.json" ] && grep -q '"status"' "/tmp/off/$code.json" 2>/dev/null; then continue; fi
  curl -s -m 20 -A "bazaar-el-nil/1.0 (catalog build)" \
    "https://world.openfoodfacts.org/api/v2/product/$code.json?fields=product_name,product_name_ar,brands,quantity,image_front_url,image_url,nutriscore_grade" \
    -o "/tmp/off/$code.json"
  n=$((n+1))
  sleep 0.8
done < /tmp/bz_codes.txt
echo "fetched $n"
