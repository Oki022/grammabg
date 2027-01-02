import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { SITUATION_IDS, SITUATIONS } from '../src/content/situations';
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
  // Soru açıkken satır zaten listede yok, o yüzden önce isteğin gitmesi beklenir
  await expect.poll(() => deleted.length).toBe(1);
  await expect(texts(page)).toHaveCount(3);
  await expect(texts(page).nth(1)).toContainText('Файл 3.docx');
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

test('the frame of a letter follows the reader and is copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openProfile(page, 1);
  await about(page, 'Свой текст: Институция');
  const copied = async () => {
    await page.getByRole('button', { name: 'Копирай', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Копирано' })).toBeVisible();
    const text = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
    await expect(page.getByRole('button', { name: 'Копирай', exact: true })).toBeVisible();
    return text;
  };
  await page.getByLabel('Телефон').fill('0888 123 456');
  const office = await copied();
  expect(office).toMatch(/^Уважаеми госпожи и господа,\n/);
  expect(office).toMatch(/\n\d{2}\.\d{2}\.\d{4} г\.\n\nС уважение,\nТест\nТел\.: 0888 123 456\nИмейл: /);

  // Tanıdığa kısa son: telefon ve e-posta yok
  await about(page, 'Свой текст: Познат');
  expect(await copied()).toMatch(/^Здравей,\n[\s\S]*\n\nПоздрави,\nТест$/);

  // Telefon bu tarayıcıda kalır
  await page.reload();
  await expect(page.getByLabel('Телефон')).toHaveValue('0888 123 456');
});

test('own words between the lines become a Bulgarian letter for Word', async ({ page }) => {
  const sent: string[] = [];
  await signIn(page);
  await fakeServer(page, (url, method, body) => {
    if (!url.includes('/functions/v1/fix-text') || method !== 'POST') return undefined;
    sent.push(JSON.parse(body!).text);
    return { body: { result: 'Не знам кога да дойда.\n\nС уважение,\nТест' } };
  });
  await page.goto('/profile');
  await about(page, 'Свой текст: Институция');
  const sheet = page.getByLabel('Текст на писмото');
  await expect(page.getByRole('button', { name: 'Направи писмото' })).toBeDisabled();
  await sheet.fill('незнам кога да дойда');
  await page.getByRole('button', { name: 'Направи писмото' }).click();
  // Kendi yazdığı son satır mektupta iki kez durmaz
  await expect(sheet).toHaveValue('Не знам кога да дойда.');
  expect(sent).toEqual(['незнам кога да дойда']);

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Изтегли за Word' }).click()]);
  expect(file.suggestedFilename()).toBe('Писмо.docx');
  const zip = await JSZip.loadAsync(readFileSync(await file.path()));
  expect((await zip.file('word/document.xml')!.async('string')).replace(/<[^>]+>/g, '|')).toMatch(/Уважаеми госпожи и господа,\|+Не знам кога да дойда\.\|+Моля да ми отговорите писмено\./);

  await sheet.fill('Друг текст');
  await expect(page.getByRole('button', { name: 'Направи писмото' })).toBeEnabled();
});

/** Mektubun konusu tek listeden seçilir. */
const about = (page: Page, name: string) => page.getByLabel('За какво е писмото?').selectOption({ label: name });

const wordText = async (page: Page) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Изтегли за Word' }).click()]);
  const zip = await JSZip.loadAsync(readFileSync(await file.path()));
  return (await zip.file('word/document.xml')!.async('string')).replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
};

test('a ready letter fills itself in and costs no check', async ({ page }) => {
  const asked: string[] = [];
  await signIn(page);
  await fakeServer(page, (url) => { if (url.includes('/fix-text')) asked.push(url); return undefined; });
  await page.goto('/profile');
  // Boşluk mektubun içinde doldurulur, Enter sıradaki boş yere geçer
  await page.getByLabel('Адрес').click();
  await expect(page.getByText('Пазят се само в този браузър.')).toBeVisible();
  await page.keyboard.type('София, ул. „Иван Вазов“ 12');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Дата на напускане')).toBeFocused();
  await expect(page.locator('.stamp')).toHaveCount(0);
  await page.getByLabel('Име и фамилия').fill('Иван Петров');
  await page.getByLabel('Дата на напускане').fill('2027-01-31');

  const half = await wordText(page);
  expect(half).toContain('Пиша Ви за жилището на адрес: София, ул. „Иван Вазов“ 12.');
  // Tarihteki "г." ile cümle sonu iki nokta yapmaz, boş yer elle doldurulur
  expect(half).toMatch(/считано от 31\.01\.2027 г\.\n/);
  expect(half).toContain('в размер на ............ евро.');
  expect(half).toMatch(/С уважение,\s*Иван Петров/);

  await page.getByLabel('Депозит (€)').fill('500');
  expect(await wordText(page)).toContain('в размер на 500 евро.');
  // Mühür, mektup tamamlanınca iner
  await expect(page.locator('.stamp')).toBeVisible();

  // Bilgiler bir kez yazılır, öbür mektupta ve yenileyince hazır durur
  await page.reload();
  await about(page, 'Искам документ');
  await page.getByLabel('Община').fill('Пловдив');
  await page.getByLabel('Документ', { exact: true }).selectOption('family');
  const document = await wordText(page);
  expect(document).toMatch(/^До община Пловдив\nУважаеми госпожи и господа,\nЖивея на адрес: София, ул\. „Иван Вазов“ 12\.\nМоля да ми издадете удостоверение за семейно положение\./);
  expect(document).toContain('Иван Петров');
  expect(asked).toEqual([]);
});

test('the ready letters work on a phone and stand under the account', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page);
  await fakeServer(page, () => undefined);
  await page.goto('/profile');
  await about(page, 'Оспорвам сметка');
  await page.getByLabel('Клиентски номер').click();
  await page.keyboard.type('100234');
  expect(await wordText(page)).toContain('Клиентският ми номер е 100234.');
  const top = async (place: Locator) => (await place.boundingBox())!.y;
  expect(await top(page.getByLabel('За какво е писмото?'))).toBeGreaterThan(await top(page.getByRole('button', { name: 'Изтрий акаунта' })));
  // Uzun adres kâğıttan taşmaz
  await page.getByLabel('Адрес').fill('гр. Велико Търново, ул. „Никола Габровски“ 1234, бл. 56, вх. Б, ет. 12, ап. 345');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a ready letter can be changed by hand and taken without a check', async ({ page }) => {
  await signIn(page);
  await fakeServer(page, () => undefined);
  await page.goto('/profile');
  await about(page, 'Напускам работа');
  await page.getByLabel('Работодател').fill('Пример ЕООД');
  await page.getByRole('button', { name: 'Промени текста' }).click();
  const sheet = page.getByLabel('Текст на писмото');
  await expect(sheet).toHaveValue(/^Уважаеми госпожи и господа,\nУведомявам Ви/);
  const letter = await wordText(page);
  expect(letter).toMatch(/^До Пример ЕООД\nУважаеми госпожи и господа,\nУведомявам Ви/);
  expect(letter.match(/Уважаеми/g)).toHaveLength(1);
  // Değişen metin yeniden kontrol ister
  await sheet.fill('Напускам.');
  await expect(page.getByRole('button', { name: 'Направи писмото' })).toBeEnabled();
});

test('the back of the sheet says what the letter means', async ({ page }) => {
  await signIn(page);
  await fakeServer(page, () => undefined);
  await page.addInitScript(() => localStorage.setItem('gramma_lang', 'tr'));
  await page.goto('/profile');
  await page.getByLabel('Depozito (€)').fill('500');
  const turn = page.getByRole('button', { name: 'Mektupta ne yazıyor' });
  const back = page.locator('.sheet > :last-child');
  await expect(back).toHaveAttribute('inert', '');
  await turn.click();
  await expect(turn).toHaveAttribute('aria-pressed', 'true');
  await expect(back).not.toHaveAttribute('inert', '');
  await expect(back).toContainText('500 euro tutarındaki depozitomu geri vermenizi rica ederim.');
  // Başka mektup seçilince ön yüz görünür
  await page.getByLabel('Mektup ne hakkında?').selectOption('job');
  await expect(turn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByLabel('İşveren')).toBeEnabled();
});

test('every language explains every line of the ready letters', async () => {
  for (const code of ['en', 'tr', 'ru', 'uk', 'de', 'ar', 'zh']) {
    const texts = (await import(`../src/i18n/texts/${code}`))[code].profile.letterFrame.situations;
    for (const id of SITUATION_IDS) {
      const { lines, closing } = SITUATIONS[id];
      const gaps = (all: string[]) => all.map((line) => (line.match(/\{\w+\}/g) ?? []).sort());
      expect(gaps(texts[id].lines), `${code} ${id}`).toEqual(gaps([...lines, closing]));
    }
  }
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
