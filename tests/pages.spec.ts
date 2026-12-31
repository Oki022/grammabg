import { test, expect } from '@playwright/test';

// Sayfalar: diller, kurallar, mektuplar, adresler. Hiçbiri sunucudaki düzelticiyi çağırmaz, hak harcamaz.

const HOMES = [
  ['/', 'bg', 'ltr'], ['/en', 'en', 'ltr'], ['/tr', 'tr', 'ltr'], ['/ru', 'ru', 'ltr'],
  ['/uk', 'uk', 'ltr'], ['/de', 'de', 'ltr'], ['/ar', 'ar', 'rtl'], ['/zh', 'zh', 'ltr'],
] as const;

for (const [address, language, direction] of HOMES) {
  test(`home page in ${language}`, async ({ page }) => {
    await page.goto(address);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('html')).toHaveAttribute('dir', direction);
    await expect(page.locator('h1')).toBeVisible();
    // Üç sekme: belge, metin, mektup
    await expect(page.locator('#editor').getByRole('group').first().getByRole('button')).toHaveCount(3);
  });
}

test('every address of the sitemap opens', async ({ request }) => {
  test.setTimeout(120_000);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const paths = [...sitemap.matchAll(/<loc>https:\/\/grammabg\.com([^<]*)<\/loc>/g)].map(([, path]) => path || '/');
  expect(paths.length).toBeGreaterThanOrEqual(45);
  for (const path of paths) expect((await request.get(path)).status(), path).toBe(200);
});

test('every page links to the home page of each language, and the menu still changes the language in place', async ({ page }) => {
  for (const path of ['/', '/de', '/pricing', '/pravila/predvid', '/tr/bulgarca-dilekce-ornegi']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    for (const [address, language] of HOMES) await expect(page.locator(`header nav a[hreflang="${language}"]`), path).toHaveAttribute('href', address);
  }
  await page.goto('/pricing');
  await page.locator('header button[aria-haspopup="menu"]:visible').click();
  await page.getByRole('menuitem', { name: 'Deutsch' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  // Klavyeyle de çalışıyor
  await page.locator('header button[aria-haspopup="menu"]:visible').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'English' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('questions of rules and letters stand in the page before any script', async ({ page, request }) => {
  for (const [path, question] of [
    ['/pravila/predvid', 'Има ли запетая след „имам предвид“?'],
    ['/en/bulgarian-request-letter', 'Where do I hand the letter in?'],
    ['/ru/pisma-na-bolgarskom', 'Как начать и закончить письмо на болгарском'],
  ]) {
    expect(await (await request.get(path)).text(), path).toContain(question);
    await page.goto(path);
    await expect(page.getByText(question)).toBeVisible();
  }
});

test('rule page opens with its exercise', async ({ page }) => {
  await page.goto('/pravila/ne-znam');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByRole('textbox').first()).toBeVisible();
});

test('letter page copies the Bulgarian text and opens the editor', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/tr/bulgarca-dilekce-ornegi');
  await page.getByRole('button', { name: 'Bulgarcasını kopyala' }).click();
  await expect(page.getByText('Kopyalandı', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Уважаеми господин Кмет,');
  await page.getByRole('button', { name: 'Türkçesini değiştir' }).click();
  await expect(page).toHaveURL(/\/tr#editor$/);
  await expect(page.locator('#source')).toHaveValue(/Sayın Belediye Başkanı/);
});

for (const address of ['/', '/tr', '/ar', '/pricing', '/pravila', '/tr/bulgarca-dilekce-ornegi']) {
  test(`nothing runs over the edge of a phone: ${address}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(address);
    await expect(page.locator('footer')).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('search engines read the profiles and the place of a page', async ({ request }) => {
  const read = async (path: string) => {
    const html = await (await request.get(path)).text();
    return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((found) => JSON.parse(found[1]));
  };
  const [site] = await read('/');
  const owner = site['@graph'].find((part: { '@type': string }) => part['@type'] === 'Organization');
  expect(owner.sameAs).toEqual(['https://www.instagram.com/grammabg.app/', 'https://www.facebook.com/people/Grammabg/61590201665732/']);

  for (const path of ['/pravila/ne-znam', '/tr/bulgarca-dilekce-ornegi']) {
    const trail = (await read(path)).find((part) => part['@type'] === 'BreadcrumbList');
    expect(trail.itemListElement, path).toHaveLength(3);
    expect(trail.itemListElement[2].item).toBe(`https://grammabg.com${path}`);
  }
});

test('the footer links to the profiles', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Instagram', 'Facebook']) await expect(page.locator('footer').getByRole('link', { name })).toHaveAttribute('href', /^https:/);
});

test('every page has one main heading', async ({ page }) => {
  for (const path of ['/', '/pricing', '/contact', '/terms', '/privacy', '/pravila']) {
    await page.goto(path);
    await expect(page.locator('h1'), path).toHaveCount(1);
  }
});
