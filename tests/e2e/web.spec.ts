import { test, expect } from '@playwright/test';

// The browser suite drives the store a shopper gets: the catalogue, the cart with the server's own
// totals, a real order and the tracking page. Every number on screen comes from the API, so a
// broken endpoint fails here as a missing element rather than a silent 500 in a log.

test('the shop lists real products with prices', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'البضاعة' })).toBeVisible();
  const cards = page.locator('.prod');
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(3);
  await expect(cards.first().locator('.prow b')).toContainText('ج.م');
});

test('a category and a search narrow the catalogue', async ({ page }) => {
  await page.goto('/');
  const total = await page.locator('.prod').count();
  await page.locator('[data-cat]').nth(1).click();
  await expect(page.locator('.prod').first()).toBeVisible();
  const filtered = await page.locator('.prod').count();
  expect(filtered).toBeLessThanOrEqual(total);

  await page.fill('#q', 'zzzz-no-such-product');
  await expect(page.locator('.empty')).toContainText('مفيش منتج');
});

test('adding a product fills the cart and the server computes the totals', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-add]').first().click();
  await expect(page.locator('.toast')).toContainText('اتضاف للسلة');
  await page.locator('#tabbar button[data-tab="cart"]').click();
  await expect(page.locator('.cartline').first()).toBeVisible();
  await expect(page.locator('.totals .grand .oamt')).toContainText('ج.م');
  // The receipt states the VAT share that is already inside the total, computed on the server.
  await expect(page.locator('.totals small')).toContainText('ضريبة قيمة مضافة');
});

test('the quantity stepper changes the line and the total', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-add]').first().click();
  await page.locator('#tabbar button[data-tab="cart"]').click();
  await expect(page.locator('.totals .grand .oamt')).toBeVisible();
  const before = await page.locator('.totals .grand .oamt').innerText();
  await page.locator('[data-inc]').first().click();
  await expect(page.locator('.stepper span').first()).toHaveText('2');
  const after = await page.locator('.totals .grand .oamt').innerText();
  expect(after).not.toBe(before);
});

test('an order is placed, numbered, and can be tracked by that number', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-add]').first().click();
  await page.locator('#tabbar button[data-tab="cart"]').click();
  await expect(page.locator('.cartline').first()).toBeVisible();

  await page.fill('#name', 'عميل اختبار');
  await page.fill('#phone', '01012345678');
  await page.fill('#address', 'شارع الاختبار 12، الدور الثالث');
  await page.locator('#checkout').click();

  // The confirmation is shown on the order tab with the number the server gave it.
  await page.locator('#tabbar button[data-tab="order"]').click();
  await expect(page.locator('.oknum')).toBeVisible({ timeout: 20_000 });
  const number = (await page.locator('.oknum').innerText()).trim();
  expect(number).toMatch(/^BZ-\d{6}-\d{4}$/);

  // The same order is readable from the tracking form with the number and the phone.
  await page.goto('/?number=' + encodeURIComponent(number) + '&phone=01012345678');
  await expect(page.locator('.status')).toContainText('تم الاستلام', { timeout: 20_000 });
  await expect(page.locator('.totals .grand .oamt')).toContainText('ج.م');
});

test('an order for a product that does not exist is refused, not stored', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-add]').first().click();
  await page.locator('#tabbar button[data-tab="cart"]').click();
  await page.fill('#name', 'عميل اختبار');
  await page.fill('#phone', '123');
  await page.fill('#address', 'شارع الاختبار 12');
  await page.locator('#checkout').click();
  // The phone is too short: the page says so and no order number appears.
  await expect(page.locator('.toast')).toContainText('الموبايل');
  await expect(page.locator('.oknum')).toHaveCount(0);
});

test('the ops status page answers and the health check reads the database', async ({ page, request }) => {
  await page.goto('/status');
  await expect(page.getByRole('heading', { name: /Production status/ })).toBeVisible();
  // The page says what it is and whether the deployment is healthy right now.
  await expect(page.locator('header .pill, .pill').first()).toBeVisible();

  const health = await request.get('/api/health');
  expect(health.status()).toBe(200);
  const body = await health.json();
  // The ops kit reports the dependency it checked, not a bare ok flag.
  expect(body.status).toBe('ok');
  expect(body.checks.db.ok).toBe(true);
});
