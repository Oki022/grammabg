import { test, expect, type Page } from '@playwright/test';
import { fakeServer, signIn } from './signed-in';

// Profildeki liste ve mektup sonu. Sunucu uydurma: hiçbir gerçek metin silinmez.
const openProfile = async (page: Page, count: number, refuses = false) => {
  let rows = Array.from({ length: count }, (_, i) => ({
    id: count - i, created_at: new Date(Date.UTC(2026, 11, 28) - i * 3_600_000).toISOString(), kind: 'document', title: `Файл ${count - i}.docx`,
    original_text: 'Незнам.', fixed_text: 'Не знам.',
  }));
  const deleted: string[] = [];
  await signIn(page);
  await fakeServer(page, (url, method) => {
    if (!url.includes('/rest/v1/history')) return undefined;
    const query = new URL(url).searchParams;
    if (method !== 'DELETE') return { body: rows.slice(0, Number(query.get('limit'))) };
    deleted.push(new URL(url).search);
    // Veritabanı izin vermezse hata değil, boş liste döner
    if (refuses) return { body: [] };
    const id = query.get('id')?.replace('eq.', '');
    const gone = rows.filter((row) => !id || String(row.id) === id);
    rows = rows.filter((row) => !gone.includes(row));
    return { body: gone.map((row) => ({ id: row.id })) };
  });
  await page.goto('/profile');
  return deleted;
};
const texts = (page: Page) => page.locator('#recent-texts').getByRole('button', { name: /^Файл/ });

test('the list of texts opens downwards and loads older ones', async ({ page }) => {
  await openProfile(page, 40);
  await expect(texts(page)).toHaveCount(3);
  await page.getByRole('button', { name: 'Виж всички' }).click();
  await expect(texts(page)).toHaveCount(30);
  // Uzun liste kendi kutusunda kayar, sayfayı uzatmaz
  expect((await page.locator('#recent-texts').boundingBox())!.height).toBeLessThan(430);
  await page.getByRole('button', { name: 'По-стари' }).click();
  await expect(texts(page)).toHaveCount(40);
  await expect(page.getByRole('button', { name: 'По-стари' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Покажи по-малко' }).click();
  await expect(texts(page)).toHaveCount(3);
});

test('one text is deleted only after the question', async ({ page }) => {
  const deleted = await openProfile(page, 5);
  const remove = page.getByRole('button', { name: 'Изтрий: Файл 4.docx' });
  await remove.click();
  await expect(page.getByText('Да изтрием ли текста завинаги?')).toBeVisible();
  await page.getByRole('button', { name: 'Назад' }).click();
  expect(deleted).toHaveLength(0);
  await expect(texts(page).nth(1)).toContainText('Файл 4.docx');

  await remove.click();
  await page.getByRole('button', { name: 'Да, изтрий' }).click();
  await expect(remove).toHaveCount(0);
  await expect(texts(page).nth(1)).toContainText('Файл 3.docx');
  expect(deleted).toHaveLength(1);
  expect(deleted[0]).toContain('id=eq.4');
});

test('a text that the server did not delete stays in the list', async ({ page }) => {
  await openProfile(page, 2, true);
  await page.getByRole('button', { name: 'Изтрий: Файл 2.docx' }).click();
  await page.getByRole('button', { name: 'Да, изтрий' }).click();
  await expect(page.getByText('Нещо се обърка. Моля, опитайте отново.')).toBeVisible();
  await expect(texts(page)).toHaveCount(2);
});

test('all texts can be deleted at once', async ({ page }) => {
  const deleted = await openProfile(page, 5);
  await page.getByRole('button', { name: 'Виж всички' }).click();
  await page.getByRole('button', { name: 'Изтрий всичко' }).click();
  expect(deleted).toHaveLength(0);
  await page.getByRole('button', { name: 'Да, изтрий' }).click();
  await expect(page.locator('#recent-texts')).toHaveCount(0);
  expect(deleted).toHaveLength(1);
});

test('the end of a letter is copied with the name and the date', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openProfile(page, 1);
  await page.getByRole('button', { name: 'Копирай', exact: true }).click();
  await expect(page.getByText('Копирано', { exact: true })).toBeVisible();
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  expect(copied).toMatch(/^\d{2}\.\d{2}\.\d{4} г\.\n\nС уважение,\nТест$/);
});
