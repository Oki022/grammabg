import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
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

// Mektup yazma: düzeltici uydurma, gerçek hak harcamaz
const openLetter = async (page: Page, answer: { status?: number; body: unknown }) => {
  const sent: { text: string }[] = [];
  await signIn(page);
  await fakeServer(page, (url, method, body) => {
    if (!url.includes('/functions/v1/fix-text') || method !== 'POST') return undefined;
    sent.push(JSON.parse(body!));
    return answer;
  });
  await page.goto('/profile');
  return sent;
};
const sheet = (page: Page) => page.getByLabel('Текст на писмото');

test('own words become a letter that can be copied and downloaded', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const sent = await openLetter(page, { body: { result: 'Искане за справка\n\nНе знам кога ще е готова справката.' } });
  await expect(page.getByRole('button', { name: 'Направи писмото' })).toBeDisabled();
  await page.getByLabel('До', { exact: true }).fill('Община Пловдив');
  await page.getByLabel('Относно').fill('искане за справка');
  await page.getByLabel('Телефон').fill('0888 123 456');
  await sheet(page).fill('незнам кога ще е готова справката');
  await page.getByRole('button', { name: 'Направи писмото' }).click();
  await expect(sheet(page)).toHaveValue('Не знам кога ще е готова справката.');
  expect(sent.map(({ text }) => text)).toEqual(['искане за справка\n\nнезнам кога ще е готова справката']);

  await page.getByRole('button', { name: 'Копирай', exact: true }).click();
  await expect(page.getByText('Копирано', { exact: true })).toBeVisible();
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  expect(copied).toMatch(/^До: Община Пловдив\n\nОтносно: Искане за справка\n\nУважаеми госпожи и господа,\n\nНе знам кога ще е готова справката\.\n\n/);
  expect(copied).toMatch(/\n\d{2}\.\d{2}\.\d{4} г\.\n\nС уважение,\nТест\nТел\.: 0888 123 456\nИмейл: /);

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Изтегли за Word' }).click()]);
  expect(file.suggestedFilename()).toBe('Писмо.docx');
  const zip = await JSZip.loadAsync(readFileSync(await file.path()));
  expect(await zip.file('word/document.xml')!.async('string')).toContain('Не знам кога ще е готова справката.');

  // Değişen metin yeniden kontrol ister, kendi metni de geri gelir
  await sheet(page).press('End');
  await sheet(page).pressSequentially(' ok');
  await expect(page.getByRole('button', { name: 'Направи писмото' })).toBeVisible();
  await page.getByRole('button', { name: 'Върни моя текст' }).click();
  await expect(sheet(page)).toHaveValue('незнам кога ще е готова справката');
  await expect(page.getByLabel('Относно')).toHaveValue('искане за справка');
});

test('an own greeting and ending do not stand in the letter twice', async ({ page }) => {
  await openLetter(page, { body: { result: 'Добър ден,\n\nНе знам кога да дойда.\n\nС уважение,\nТест' } });
  await expect(page.getByText('Уважаеми госпожи и господа,')).toBeVisible();
  await sheet(page).fill('добър ден');
  await expect(page.getByText('Уважаеми госпожи и господа,')).toHaveCount(0);
  await page.getByRole('button', { name: 'Направи писмото' }).click();
  await expect(sheet(page)).toHaveValue('Добър ден,\n\nНе знам кога да дойда.');
});

test('a letter that is not finished survives a reload and a used up day', async ({ page }) => {
  await openLetter(page, { status: 429, body: { error: 'Limit reached', limitReason: 'daily' } });
  await page.getByRole('button', { name: 'Познат' }).click();
  await expect(page.getByLabel('Относно')).toHaveCount(0);
  await sheet(page).fill('Незнам.');
  await page.getByRole('button', { name: 'Направи писмото' }).click();
  await expect(page.getByText('Безплатните проверки за днес свършиха')).toBeVisible();
  await page.reload();
  await expect(sheet(page)).toHaveValue('Незнам.');
});

test('the pile shows few words, and only words that are visibly wrong', async ({ page }) => {
  await signIn(page);
  await fakeServer(page, (url) => url.includes('/rest/v1/history') ? { body: [{
    id: 1, created_at: new Date().toISOString(), kind: 'text', title: '',
    original_text: 'Моля обадете се. Незнам кога. Материялите са тук. Надявам се че идвате.',
    fixed_text: 'Моля, обадете се. Не знам кога. Материалите са тук. Надявам се, че идвате.',
  }] } : undefined);
  await page.goto('/profile');
  const pile = page.getByRole('group', { name: 'Вашите грешки' });
  await expect(pile.getByRole('button')).toHaveText(['Незнам', 'Материялите'], { useInnerText: true });
});
