import { test, expect, type Page } from '@playwright/test';
import { readVisit } from '../supabase/functions/visit/read';
import { fakeServer, session } from './signed-in';

// Ziyaret kaydı. Sunucu uydurma: gerçek listeye hiçbir şey yazılmaz.
const collect = async (page: Page) => {
  const sent: string[] = [];
  // Site otomatik tarayıcıları saymaz, bu testler için tarayıcı kendini insan gibi gösterir.
  await page.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));
  await fakeServer(page, (url, _method, body) => {
    if (url.endsWith('/visit')) sent.push(body ?? '');
    if (url.endsWith('/fix-text')) return { body: { result: 'Не знам.', remaining: { checks: 9 } } };
    return undefined;
  });
  return sent;
};
const last = (sent: string[]) => readVisit(sent[sent.length - 1])!;

test('a visit says what was done, but never what was written', async ({ page }) => {
  const sent = await collect(page);
  await page.goto('/tr?fbclid=abc');
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Metin', exact: true }).click();
  await page.locator('textarea').first().fill('Незнам.');
  await page.getByRole('button', { name: 'Doğru Bulgarcasını al' }).click();
  await expect.poll(() => last(sent).steps.map(({ what }) => what)).toEqual(['/tr', 'text']);
  const visit = last(sent);
  expect(visit).toMatchObject({ device: 'computer', language: 'tr', source: 'facebook.com' });
  expect(sent.join()).not.toContain('езнам');
  expect(sent.join()).not.toContain('abc');
  // Her sayfa açılışı yeni bir numara alır, tarayıcıda iz kalmaz
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(visit.id);
});

test('the time is told while the page is open', async ({ page }) => {
  const sent = await collect(page);
  await page.goto('/');
  await expect.poll(() => (sent.length ? last(sent).seconds : 0), { timeout: 9000 }).toBeGreaterThanOrEqual(5);
});

test('nobody is counted who declined, and no automatic browser', async ({ page }) => {
  const sent = await collect(page);
  await page.addInitScript(() => localStorage.setItem('grammabg-cookie-consent', 'declined'));
  await page.goto('/');
  await page.waitForTimeout(2500);
  expect(sent).toHaveLength(0);

  const robot = await page.context().newPage();
  const fromRobot: string[] = [];
  await fakeServer(robot, (url) => { if (url.endsWith('/visit')) fromRobot.push(url); return undefined; });
  await robot.goto('/');
  await robot.waitForTimeout(2500);
  expect(fromRobot).toHaveLength(0);
});

test('the server keeps only what belongs to a visit', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  expect(readVisit('no json')).toBeNull();
  expect(readVisit('null')).toBeNull();
  expect(readVisit(JSON.stringify({ id: 'x', steps: [] }))).toBeNull();
  expect(readVisit(JSON.stringify({
    id, seconds: 1e9, device: 'fridge', language: 'tr', source: '<script>', email: 'a@b.bg',
    steps: [{ at: -5, what: '/pricing' }, { at: 3, what: 'text', text: 'secret' }, { at: 4, what: '<b>' }, null],
  }))).toEqual({ id, seconds: 86_400, device: null, language: 'tr', source: null, steps: [{ at: 0, what: '/pricing' }, { at: 3, what: 'text' }] });
});

test('a ready letter is counted without what was written in it', async ({ page }) => {
  const sent = await collect(page);
  await page.addInitScript((value) => localStorage.setItem('sb-qpfrckcumebcvwljdxfw-auth-token', value), JSON.stringify(session()));
  await page.goto('/profile');
  await page.getByLabel('За какво е писмото?').selectOption({ label: 'Оспорвам сметка' });
  await page.getByLabel('Фирма', { exact: true }).fill('Тайна ЕООД');
  await expect.poll(() => (sent.length ? last(sent).steps.map(({ what }) => what) : [])).toEqual(['/profile', 'ready-bill']);
  expect(sent.join()).not.toContain('Тайна');
});

test('the owner sees which ready letters are used, but not in whose visit', async ({ page }) => {
  const visit = (id: string, ...what: string[]) => ({ id, started_at: '2026-12-30T12:32:00Z', seconds: 60, device: 'computer', language: 'bg', source: null, steps: what.map((step, at) => ({ at, what: step })) });
  await openVisits(page, { body: { ...calm, accounts: [], visits: [visit('1', '/profile', 'ready-rent', 'ready-job', 'download'), visit('2', '/profile', 'ready-job')] } });
  await page.goto('/visits');
  const letters = page.locator('section', { has: page.getByRole('heading', { name: 'Готови писма' }) });
  await expect(letters.locator('dl > div')).toHaveText([/Напускане на работа\s*2/, /Напускане на квартира\s*1/]);
  const stories = page.locator('main li', { has: page.locator('time') });
  await expect(stories.first()).toContainText('Свърши си работата и взе резултата');
  await expect(stories.first()).toContainText('Отвори готово писмо');
  await expect(stories.first()).not.toContainText('квартира');
});

const NOW = '2026-12-30T16:00:00Z';
const report = {
  visits: [
    { id: '1', started_at: '2026-12-30T12:32:00Z', seconds: 190, device: 'phone', language: 'tr', source: 'l.facebook.com', steps: [{ at: 0, what: '/tr' }, { at: 60, what: 'document' }, { at: 120, what: 'download' }] },
    { id: '2', started_at: '2026-12-30T10:05:00Z', seconds: 8, device: 'computer', language: 'bg', source: null, steps: [{ at: 0, what: '/' }] },
    { id: '3', started_at: '2026-12-28T10:05:00Z', seconds: 30, device: 'computer', language: 'bg', source: 'google.com', steps: [{ at: 0, what: '/pricing' }, { at: 20, what: 'failed' }] },
  ],
  accounts: [
    { email: 'someone@example.com', created_at: '2026-12-01T10:00:00Z', plan: 'pro', last_check: '2026-12-29', checks: 4 },
    { email: 'quiet@example.com', created_at: '2026-12-01T10:00:00Z', plan: 'free', last_check: null, checks: 0 },
  ],
};
const spent = (day: string, kind: string, checks: number, cost: number) => ({ day, kind, checks, calls: checks, input_tokens: checks * 2000, output_tokens: checks * 1000, cost });
const calm = { spending: [], spending_since: null, today: { site: 3, address: 2, accounts: 0 } };
const openVisits = async (page: Page, answer: { status?: number; body: unknown }, isOwner = true) => {
  await page.clock.setFixedTime(new Date(NOW));
  const mine = session();
  if (isOwner) Object.assign(mine.user.app_metadata, { is_owner: true });
  mine.expires_at = Math.floor(Date.parse(NOW) / 1000) + 3600;
  await page.addInitScript((value) => localStorage.setItem('sb-qpfrckcumebcvwljdxfw-auth-token', value), JSON.stringify(mine));
  await fakeServer(page, (url) => (url.includes('owner_report') ? answer : url.includes('/auth/v1/user') ? { body: mine.user } : undefined));
  await page.goto('/profile');
};

test('the owner opens the visits from the menu and reads who did their work', async ({ page }) => {
  await openVisits(page, { body: { ...report, ...calm } });
  await page.getByRole('link', { name: 'Админ' }).click();
  await expect(page.getByRole('heading', { name: 'Посещения', level: 1 })).toBeVisible();
  const best = page.getByRole('listitem').filter({ hasText: 'Свърши си работата и взе резултата' });
  await expect(best).toContainText(/Facebook.*Редактор.*Поправи Word или PDF.*Изтегли файл/s);
  await expect(page.getByText('Последна проверка: вчера')).toBeVisible();
  await expect(page.getByText('quiet@example.com')).toBeHidden();

  // Bir sütuna basınca yalnızca o günün ziyaretleri kalır
  await page.getByRole('button', { name: /^28.*Посещения: 1$/ }).click();
  await expect(best).toHaveCount(0);
  await expect(page.getByText('Получи грешка').first()).toBeVisible();
  await page.getByRole('button', { name: 'Покажи всички' }).click();
  await expect(best).toHaveCount(1);
});

test('the page of the owner speaks the language of the site', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gramma_lang', 'de'));
  await openVisits(page, { body: { visits: [], accounts: [], ...calm } });
  await page.goto('/visits');
  await expect(page.getByText('In diesem Zeitraum war noch niemand da.')).toBeVisible();
});

test('the owner sees the cost of the model and an address that uses it up', async ({ page }) => {
  const spending = [spent('2026-12-30', 'text', 8, 0.006), spent('2026-12-29', 'document', 2, 0.014), spent('2026-12-30', 'refused', 25, 0)];
  await openVisits(page, { body: { ...report, spending, spending_since: '2026-12-29', today: { site: 60, address: 40, accounts: 1 } } });
  await page.goto('/visits');
  // 0.02 долара за 10 проверки
  await expect(page.getByText(/0,020/)).toBeVisible();
  await expect(page.getByText(/0,00200.*на проверка/)).toBeVisible();
  await expect(page.getByText('Необичайно много заявки. Вижте отбелязаното.')).toBeVisible();
  await expect(page.getByText(/^40 \/ 40$/)).toBeVisible();
});

test('everybody else sees no button and a page that does not exist', async ({ page }) => {
  await openVisits(page, { status: 403, body: { code: '42501', message: 'not allowed' } }, false);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Админ' })).toHaveCount(0);
  await page.goto('/visits');
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Посещения' })).toHaveCount(0);
});
