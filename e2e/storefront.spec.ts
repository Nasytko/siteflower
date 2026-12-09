/**
 * Phase 3.1 expanded storefront E2E (system Chrome).
 */
import { expect, test } from '@playwright/test';

const webUrl = process.env.PLAYWRIGHT_WEB_URL ?? 'http://127.0.0.1:3000';

test.describe('storefront catalog journey', () => {
  test('home → catalog → filter → product → variant → favorite → favorites', async ({ page }) => {
    await page.goto(webUrl);
    await expect(page.getByRole('img', { name: /BUKET\s*№?\s*1/i }).first()).toBeVisible();
    await expect(page.locator('#main-content')).toBeVisible();

    await page.goto(`${webUrl}/catalog/bouquets`, { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/catalog\/bouquets/);
    await expect(page.getByRole('heading', { name: 'Букеты' })).toBeVisible({ timeout: 15_000 });

    // The money band is a plain chip link: picking it puts the range in the URL.
    const budgetChip = page.getByRole('link', { name: 'До 100 BYN' }).first();
    if (await budgetChip.count()) {
      await budgetChip.click();
      await expect(page).toHaveURL(/[?&]max=9999/);
    }

    // Search from header
    await page.getByRole('button', { name: /Найти букет/i }).click();
    await page.getByPlaceholder('Найти букет или цветы').fill('Амели');
    await expect(page.getByRole('link', { name: /Амели/i }).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press('Escape');

    await page.goto(`${webUrl}/catalog/bouquets?sort=price_asc`);
    await expect(page.getByRole('heading', { name: 'Букеты' })).toBeVisible();

    const productLink = page.locator('main a[href^="/products/"]').first();
    const href = await productLink.getAttribute('href');
    test.skip(!href || href === '/catalog/bouquets', 'No published products — seed required');

    await page.goto(`${webUrl}${href}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const variantOption = page
      .getByRole('listbox', { name: 'Варианты букета' })
      .getByRole('option')
      .nth(1);
    if (await variantOption.count()) {
      await variantOption.click();
      await expect(variantOption).toHaveAttribute('aria-selected', 'true');
    }
    // Packaging is not a commercial order option — only catalog variants are selectable.
    await expect(page.getByRole('listbox', { name: 'Упаковка' })).toHaveCount(0);
    await expect(page.getByTestId('add-to-cart')).toBeVisible();

    const favorite = page.locator('main').first().locator('[data-favorite]').first();
    await favorite.click();
    await expect(favorite).toHaveAttribute('data-favorite', '1', { timeout: 10_000 });

    const stored = await page.evaluate(() =>
      window.localStorage.getItem('bouquet-one:favorites:v1'),
    );
    expect(stored).toBeTruthy();
    expect(JSON.parse(stored!).items.length).toBeGreaterThan(0);

    await page.goto(`${webUrl}/favorites`);
    await expect(page.getByRole('heading', { name: 'Избранное' })).toBeVisible();
    await expect(page.getByText('Здесь пока пусто')).toHaveCount(0);
  });

  test('promotions hub /akcii', async ({ page }) => {
    await page.goto(`${webUrl}/akcii`);
    await expect(page).toHaveURL(/\/akcii/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Seeded PERCENT/FIXED promotions should surface at least one card when catalog is seeded.
    const promoCard = page.locator('main a[href^="/products/"]').first();
    if (await promoCard.count()) {
      await expect(promoCard).toBeVisible();
    }
  });

  test('mobile home → catalog → filters → product', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(webUrl);
    await expect(page.getByRole('img', { name: /BUKET\s*№?\s*1/i }).first()).toBeVisible();

    await page.goto(`${webUrl}/catalog/bouquets`);
    await expect(page.getByRole('heading', { name: 'Букеты' })).toBeVisible();
    // The filter row is inline at every viewport: a band chip is a link, there is no dialog.
    const budgetChip = page.getByRole('link', { name: 'До 100 BYN' }).first();
    await expect(budgetChip).toBeVisible();
    await budgetChip.click();
    await expect(page).toHaveURL(/[?&]max=9999/);
    await expect(page.getByRole('link', { name: 'Сбросить фильтры' })).toBeVisible();

    const productLink = page.locator('main a[href^="/products/"]').first();
    const href = await productLink.getAttribute('href');
    test.skip(!href, 'No products');
    await page.goto(`${webUrl}${href}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
