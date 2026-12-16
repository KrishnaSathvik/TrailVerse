import { test, expect } from '@playwright/test';

test.describe('Park Detail Pages', () => {
  test('park detail page loads with content', async ({ page }) => {
    await page.goto('/parks/yell');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.getByText(/overview|about/i).first()).toBeVisible();
  });

  test('SEO meta tags present', async ({ page }) => {
    await page.goto('/parks/yell');
    const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
    expect(ogTitle).toBeTruthy();
    const ogDescription = await page.locator('meta[property="og:description"]').getAttribute('content');
    expect(ogDescription).toBeTruthy();
  });

  test('tab switching works', async ({ page }) => {
    await page.goto('/parks/yell');
    // Wait for content to load
    await expect(page.locator('h1')).toBeVisible();

    // Park sections are an ARIA tablist; camping lives under "Where to Stay".
    const campingTab = page.getByRole('tab', { name: 'Where to Stay' });
    await campingTab.click();
    await expect(campingTab).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/[?&]tab=camping\b/);
    await expect(page.getByRole('heading', { level: 2, name: 'Where to Stay' })).toBeVisible();

    const alertsTab = page.getByRole('tab', { name: /^Alerts/ });
    await alertsTab.click();
    await expect(alertsTab).toHaveAttribute('aria-selected', 'true');
    await expect(campingTab).toHaveAttribute('aria-selected', 'false');
    await expect(page).toHaveURL(/[?&]tab=alerts\b/);
    await expect(page.getByRole('heading', { level: 2, name: /^Alerts/ })).toBeVisible();
  });

  test('invalid park code shows 404', async ({ page }) => {
    await page.goto('/parks/invalid-park-xyz-999');
    await expect(page.getByText(/not found/i)).toBeVisible();
  });

  test('structured data JSON-LD present', async ({ page }) => {
    await page.goto('/parks/yell');
    // The root layout adds site-wide JSON-LD; the park page adds its own
    // @graph whose place node is a NationalPark for national parks.
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const nodes = blocks
      .map((text) => JSON.parse(text))
      .flatMap((data) => (Array.isArray(data['@graph']) ? data['@graph'] : [data]));
    const place = nodes.find((node) => node.name === 'Yellowstone National Park' && node.geo);
    expect(place).toBeTruthy();
    expect(place['@type']).toBe('NationalPark');
    expect(place.url).toMatch(/\/parks\/[a-z0-9-]+$/);
  });
});
