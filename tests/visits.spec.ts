import { test, expect, type Page } from '@playwright/test';
import { readVisit } from '../supabase/functions/visit/read';
import { fakeServer, signIn } from './signed-in';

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

const report = {
  visits: [
    { id: '1', started_at: '2026-12-30T12:32:00Z', seconds: 190, device: 'phone', language: 'tr', source: 'facebook.com', steps: [{ at: 0, what: '/tr' }, { at: 60, what: 'document' }, { at: 120, what: 'download' }] },
    { id: '2', started_at: '2026-12-30T10:05:00Z', seconds: 8, device: 'computer', language: 'bg', source: null, steps: [{ at: 0, what: '/' }] },
  ],
  accounts: [{ email: 'someone@example.com', created_at: '2026-12-01T10:00:00Z', last_sign_in_at: null, plan: 'pro', last_check: '2026-12-30', checks: 4 }],
};

test('the owner sees who did their work', async ({ page }) => {
  await signIn(page);
  await fakeServer(page, (url) => (url.includes('owner_report') ? { body: report } : undefined));
  await page.goto('/visits');
  await expect(page.getByText('2 ziyaret. 1 tanesi işini yaptı')).toBeVisible();
  await expect(page.getByText('Baktı, çıktı')).toBeVisible();
  await page.getByText('İşini yaptı, sonucu aldı').click();
  await expect(page.getByText('Dosya indirdi')).toBeVisible();
  await expect(page.getByText('someone@example.com')).toBeVisible();
});

test('everybody else sees a page that does not exist', async ({ page }) => {
  await signIn(page);
  await fakeServer(page, (url) => (url.includes('owner_report') ? { status: 403, body: { code: '42501', message: 'not allowed' } } : undefined));
  await page.goto('/visits');
  await expect(page.getByRole('heading', { name: 'Няма такава страница' }).or(page.locator('main h1'))).toBeVisible();
  await expect(page.getByText('Hesabı olanlar')).toHaveCount(0);
});
