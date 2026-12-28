import { test, expect } from '@playwright/test';

// Hata: internet adresinin günlük sınırı dolunca site isteği reddediyor, ama "3 hakkınız kaldı" yazmaya devam ediyordu.
// Sunucunun cevabı burada hazır verilir, hak harcamaz.
test('a refused check shows that nothing is left', async ({ page }) => {
  let refuse = false;
  await page.route('**/functions/v1/fix-text', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    const remaining = { checks: 3, resetAt: '2099-01-01T00:00:00Z' };
    await route.fulfill({
      status: refuse ? 429 : 200, headers, contentType: 'application/json',
      body: JSON.stringify(refuse ? { error: 'Limit reached', limitReason: 'daily', remaining } : { result: 'Здравей, свят!', remaining }),
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await page.locator('#source').fill('Здравей свят!');
  const fix = page.getByRole('button', { name: 'Поправи текста' });
  await fix.click();
  await expect(page.getByText('Остават 3 безплатни проверки за днес.', { exact: false })).toBeVisible();

  refuse = true;
  await page.locator('#source').fill('Здравей пак свят!');
  await fix.click();
  await expect(page.getByRole('dialog', { name: 'Безплатните проверки за днес свършиха' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Остават 3 безплатни проверки за днес.', { exact: false })).toHaveCount(0);
});
