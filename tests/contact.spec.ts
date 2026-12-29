import { test, expect, type Page } from '@playwright/test';
import { fakeServer } from './signed-in';

// Mesaj gönderilmez: sunucunun cevapları uydurulur.
const fill = async (page: Page, email = 'test@example.com') => {
  await page.goto('/contact');
  await page.locator('#name').fill('Тест');
  await page.locator('#email').fill(email);
  await page.locator('#message').fill('Здравейте!');
  await page.getByRole('button', { name: 'Изпрати', exact: true }).click();
};

test('a contact message goes to the server and empties the form', async ({ page }) => {
  let sent: unknown;
  await fakeServer(page, (url, _method, body) => {
    if (!url.includes('/functions/v1/contact')) return undefined;
    sent = JSON.parse(body!);
    return { body: { sent: true } };
  });
  await fill(page);
  await expect(page.getByText('Благодарим! Ще се свържем с Вас скоро.')).toBeVisible();
  expect(sent).toEqual({ name: 'Тест', email: 'test@example.com', message: 'Здравейте!' });
  await expect(page.locator('#message')).toHaveValue('');
});

test('a contact message with a wrong address is not sent', async ({ page }) => {
  let asked = 0;
  await fakeServer(page, (url) => { if (url.includes('/functions/v1/contact')) asked++; return undefined; });
  await fill(page, 'не е имейл');
  await expect(page.getByText('Невалиден имейл адрес.')).toBeVisible();
  expect(asked).toBe(0);
});

test('too many contact messages keep the text and say so', async ({ page }) => {
  await fakeServer(page, (url) => (url.includes('/functions/v1/contact') ? { status: 429, body: { error: 'Too many messages' } } : undefined));
  await fill(page);
  await expect(page.getByText('Днес получихме твърде много съобщения.', { exact: false })).toBeVisible();
  await expect(page.locator('#message')).toHaveValue('Здравейте!');
});
