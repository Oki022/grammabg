import { test, expect } from '@playwright/test';
import { fakeServer, session, signIn } from './signed-in';

// Şifre sıfırlama ve hesap sınırı. E-posta gönderilmez, hesap açılmaz: sunucunun cevapları uydurulur.
test('forgot password asks for a link and does not reveal who has an account', async ({ page }) => {
  let sent = '';
  await fakeServer(page, (url, _method, body) => {
    if (!url.includes('/auth/v1/recover')) return undefined;
    sent = `${url} ${body}`;
    return { body: {} };
  });
  await page.goto('/login');
  await page.getByRole('link', { name: 'Забравена парола?' }).click();
  await page.locator('#email').fill('не е имейл');
  await page.getByRole('button', { name: 'Изпрати връзка' }).click();
  await expect(page.getByText('Невалиден имейл адрес.')).toBeVisible();
  expect(sent).toBe('');

  await page.locator('#email').fill('test@example.com');
  await page.getByRole('button', { name: 'Изпрати връзка' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ако има акаунт' })).toBeVisible();
  expect(sent).toContain('test@example.com');
  expect(decodeURIComponent(sent)).toContain('/new-password');
});

test('too many password mails show a clear message', async ({ page }) => {
  await fakeServer(page, (url) => (url.includes('/auth/v1/recover') ? { status: 429, body: { code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' } } : undefined));
  await page.goto('/forgot-password');
  await page.locator('#email').fill('test@example.com');
  await page.getByRole('button', { name: 'Изпрати връзка' }).click();
  await expect(page.getByText('Твърде много опити.', { exact: false })).toBeVisible();
});

test('the link of the mail leads to a new password', async ({ page }) => {
  let password = '';
  let signedOut = '';
  await signIn(page);
  await fakeServer(page, (url, method, body) => {
    if (url.includes('/logout')) { signedOut = url; return { status: 204, body: null }; }
    if (url.includes('/auth/v1/user') && method === 'PUT') { password = JSON.parse(body!).password; return { body: session().user }; }
    return undefined;
  });
  await page.goto('/new-password');
  await page.locator('#password').fill('abc');
  await page.locator('#again').fill('abc');
  const save = page.getByRole('button', { name: 'Запази паролата' });
  await save.click();
  await expect(page.getByText('Паролата трябва да е поне 6 символа.')).toBeVisible();
  await page.locator('#password').fill('test-parola-1');
  await save.click();
  await expect(page.getByText('Паролите не съвпадат').first()).toBeVisible();
  expect(password).toBe('');

  await page.locator('#again').fill('test-parola-1');
  await save.click();
  await expect(page.getByText('Паролата е сменена.')).toBeVisible();
  expect(password).toBe('test-parola-1');
  // Eski şifreyi bilen kişi diğer cihazlarda çıkmış olur
  expect(signedOut).toContain('scope=others');
});

test('the link of our own mail is opened once and leads to a new password', async ({ page }) => {
  const opened: string[] = [];
  let password = '';
  await fakeServer(page, (url, method, body) => {
    if (url.includes('/auth/v1/verify')) { opened.push(body!); return { body: session() }; }
    if (url.includes('/auth/v1/user') && method === 'PUT') { password = JSON.parse(body!).password; return { body: session().user }; }
    return undefined;
  });
  await page.goto('/new-password?token_hash=test-hash&type=recovery');
  await expect(page.getByText('test@example.com')).toBeVisible();
  await expect(page).toHaveURL(/\/new-password$/);
  expect(opened).toHaveLength(1);
  expect(JSON.parse(opened[0])).toMatchObject({ type: 'recovery', token_hash: 'test-hash' });
  await page.locator('#password').fill('test-parola-1');
  await page.locator('#again').fill('test-parola-1');
  await page.getByRole('button', { name: 'Запази паролата' }).click();
  await expect(page.getByText('Паролата е сменена.')).toBeVisible();
  expect(password).toBe('test-parola-1');
});

test('a used link does not change the password of whoever is signed in', async ({ page }) => {
  await signIn(page);
  await fakeServer(page, (url) => (url.includes('/auth/v1/verify') ? { status: 403, body: { code: 'otp_expired', message: 'Email link is invalid or has expired' } } : undefined));
  await page.goto('/new-password?token_hash=old&type=recovery');
  await expect(page.getByRole('alert').filter({ hasText: 'Връзката е невалидна или изтекла' })).toBeVisible();
  await expect(page.locator('#password')).toHaveCount(0);
});

test('an expired link offers a new one', async ({ page }) => {
  await page.goto('/new-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await expect(page.getByRole('alert').filter({ hasText: 'Връзката е невалидна или изтекла' })).toBeVisible();
  await page.getByRole('link', { name: 'Поискай нова връзка' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
});

test('too many new accounts from one address are refused', async ({ page }) => {
  await fakeServer(page, (url) => (url.includes('/auth/v1/signup') ? { status: 403, body: { code: 'hook_error', message: 'too_many_accounts' } } : undefined));
  await page.goto('/register');
  await page.locator('#name').fill('Тест');
  await page.locator('#email').fill('test@example.com');
  await page.locator('#password').fill('test-parola-1');
  await page.locator('#confirmPassword').fill('test-parola-1');
  await page.getByRole('button', { name: 'Създай акаунт' }).click();
  await expect(page.getByText('вече са създадени няколко акаунта', { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/\/register$/);
});

test('a site that is used too much says so instead of offering Pro', async ({ page }) => {
  await fakeServer(page, (url) => (url.includes('/fix-text') ? { status: 429, body: { error: 'Limit reached', limitReason: 'busy', remaining: { checks: 7, resetAt: '2099-01-01T00:00:00Z' } } } : undefined));
  await page.goto('/');
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await page.locator('#source').fill('Здравей свят!');
  await page.getByRole('button', { name: 'Поправи текста' }).click();
  await expect(page.getByText('Днес сайтът е използван необичайно много.', { exact: false })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('checks used on another device show when somebody comes back to the page', async ({ page }) => {
  let checks = 10;
  await signIn(page);
  await fakeServer(page, (url) => (url.includes('/rpc/get_my_usage') ? { body: { checks, pages: 0, resetAt: '2099-01-01T00:00:00Z' } } : undefined));
  await page.goto('/');
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  const editor = page.locator('#editor');
  await expect(editor.getByText(/10 .*проверки/).first()).toBeVisible();
  checks = 8;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(editor.getByText(/8 .*проверки/).first()).toBeVisible();
});
