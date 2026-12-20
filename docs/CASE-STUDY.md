# Case study: Bazaar El-Nil, a grocery store where every price has a receipt

**Live store.** https://moamen-altanahy.github.io/bazaar-el-nil/ · **API.** https://bazaar-el-nil.vercel.app/api/catalog ·
**Code.** https://github.com/moamen-altanahy/bazaar-el-nil

Numbers below come from `status.json` (19 December 2026).

## The problem

A small grocery going online has two problems a template store does not solve: prices that nobody can check, and stock
decremented in the browser. The first makes the shop look arbitrary; the second sells the last bottle twice.

## What was built

A store with 31 real products in five aisles, each price carrying the observation behind it (shop, city, receipt date) next to
the number of observations for that barcode. The cart posts codes and quantities and the server prices every line from its own
table. Stock is checked before pricing and decremented in the order transaction under row locks. Five Cairo/Giza delivery zones
each have their own fee and free-delivery threshold; `BAZAAR10` and `WELCOME50` are validated server-side and a code that does
not qualify comes back with the reason. Orders get a number like `BZ-261204-0002`, and tracking requires the number and the
phone it was placed with.

## How it is put together

Node 22 serverless functions on Vercel with Postgres, a static store page on GitHub Pages, and one hardening layer for the
request id, headers, budgets, logs and the error sink. Detail in `docs/ARCHITECTURE.md`; the reasoning in `docs/DECISIONS.md`.

## The hard parts, and what was done about them

**Prices with provenance.** Public receipt data is a set of observations, not a price list. Storing the shop, the city and the
date for each observation, and showing them on the product sheet, is what makes the number checkable instead of decorative.

**Stock that cannot oversell.** The decrement happens inside the order transaction with a row lock, so two orders for the last
unit produce one order and one refusal.

**A discount code that explains itself.** An ineligible code returns its reason instead of vanishing, which is the difference
between a customer retrying and a customer leaving.

**Tracking that is not a directory.** Order numbers are sequential, so the phone number is required to read an order; a wrong
number returns nothing.

## Numbers, measured

| Measure | Number | Where it came from |
| --- | --- | --- |
| Tests | 37 (28 unit, 9 end-to-end), 0 failed | `status.json`, 19 December 2026 |
| Coverage | 81.68% statements, 74.13% branches, 100% functions | the coverage summary of that run |
| Response time | p95 25.1 ms over 200 requests, 0 errors | the load test in that run |

## What is deliberately not there

No payment: an order is placed, not paid. No live price feed: prices are observations and the page says so. A restore drill runs and its report is committed at `docs/restore-drill.json`. Staging is a second deployment of the same code with its own database, at https://bazaar-el-nil-staging.vercel.app.

---

# دراسة حالة: بازار النيل — كل سعر ليه فاتورة وراه

**المتجر الشغال.** https://moamen-altanahy.github.io/bazaar-el-nil/ · **الـAPI.** https://bazaar-el-nil.vercel.app/api/catalog ·
**الكود.** https://github.com/moamen-altanahy/bazaar-el-nil

الأرقام تحت من `status.json` (19 ديسمبر 2026).

## المشكلة

بقالة صغيرة بتنزل أونلاين عندها مشكلتين متجر جاهز مش بيحلهم: أسعار محدش يقدر يتأكد منها، ومخزون بيتنقص في المتصفح. الأولى
بتخلي المحل يبان عشوائي؛ والتانية بتبيع آخر زجاجة مرتين.

## إيه اللي اتبنى

متجر بـ31 منتج حقيقي في خمس أقسام، وكل سعر وراه الملاحظة اللي جابه (المحل، المدينة، تاريخ الفاتورة) جنب عدد الملاحظات
للباركود. والسلة بتبعت أكواد وكميات والسيرفر بيسعّر كل سطر من جدوله. والمخزون بيتشيك قبل التسعير وينقص في transaction الطلب
تحت أقفال صفوف. وخمس مناطق توصيل في القاهرة/الجيزة لكل واحدة رسومها وحد التوصيل المجاني؛ و`BAZAAR10` و`WELCOME50` بيتحققوا
على السيرفر والكود اللي مش مستوفي بيرجع بالسبب. والطلب بياخد رقم زي `BZ-261204-0002`، والتتبع محتاج الرقم والتليفون اللي
اتعمل بيه.

## إزاي مبني

دوال Node 22 serverless على Vercel مع Postgres، وصفحة متجر ثابتة على GitHub Pages، وطبقة hardening واحدة للـrequest id
والهيدرز والحدود واللوجات ومستقبل الأخطاء. التفاصيل في `docs/ARCHITECTURE.md` والقرارات في `docs/DECISIONS.md`.

## أصعب الحاجات، وإيه اللي اتعمل فيها

**أسعار ليها مصدر.** بيانات الفواتير العامة مجموعة ملاحظات مش قائمة أسعار. تخزين المحل والمدينة والتاريخ لكل ملاحظة، وعرضهم
على صفحة المنتج، هو اللي بيخلي الرقم قابل للتأكد مش زينة.

**مخزون مستحيل يبيع زيادة.** النقصان بيحصل جوه transaction الطلب تحت قفل صف، فطلبين على آخر قطعة بيطلعوا طلب واحد ورفض واحد.

**كود خصم بيشرح نفسه.** الكود غير المستوفي بيرجع السبب بدل ما يختفي، وده الفرق بين عميل يعيد المحاولة وعميل يمشي.

**تتبع مش دليل.** أرقام الطلبات متسلسلة، فالتليفون مطلوب لقراءة الطلب؛ ورقم غلط بيرجع مفيش حاجة.

## الأرقام، مقاسة

| المقياس | الرقم | مصدره |
| --- | --- | --- |
| الاختبارات | 37 (28 unit و9 end-to-end)، صفر فاشل | `status.json`، 19 ديسمبر 2026 |
| التغطية | 81.68% statements، 74.13% branches، 100% functions | ملخص التغطية لنفس التشغيل |
| زمن الاستجابة | p95 = 25.1 مللي على 200 طلب، صفر أخطاء | اختبار الضغط في نفس التشغيل |

## اللي مش موجود بالقصد

مفيش دفع: الطلب بيتسجل مش بيتدفع. مفيش سعر لحظي: الأسعار ملاحظات والصفحة بتقول كده. مفيش اختبار استعادة مسجل، ومفيش بيئة
staging بقاعدة بيانات خاصة.
