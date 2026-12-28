import { test, expect } from '@playwright/test';

// ── TEST 1: Ana sayfa yükleniyor mu? ──────────────────────────────────────
test('homepage loads correctly', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });

  // Title kontrol
  await expect(page).toHaveTitle(/GRAMMABG/i, { timeout: 15000 });

  // Hero başlık görünüyor mu
  await expect(page.getByRole('heading', { name: 'Вашият документ, без грешките.' })).toBeVisible({ timeout: 10000 });

  // Editor bölümü görünüyor mu
  await expect(page.locator('#editor')).toBeVisible({ timeout: 10000 });
});

// ── TEST 2: Text fix çalışıyor mu? ────────────────────────────────────────
test('text fix works for anonymous user', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });

  // Metin sekmesine geç ve metin gir
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  const textarea = page.locator('textarea').first();
  await expect(textarea).toBeVisible({ timeout: 10000 });
  await textarea.fill('Здравей свят това е тест.');

  // Fix butonuna bas
  const fixButton = page.getByRole('button', { name: /Поправи текста|Fix My Text/i });
  await expect(fixButton).toBeVisible({ timeout: 10000 });
  await fixButton.click();

  // Günlük ücretsiz hak bittiyse bu bir site hatası değildir, test atlanır
  const result = page.getByTestId('result');
  const limit = page.getByRole('dialog', { name: 'Безплатните проверки за днес свършиха' });
  await expect(result.or(limit)).toBeVisible({ timeout: 30000 });
  test.skip(await limit.isVisible(), 'Günlük ücretsiz hak bitti, düzeltme denenemedi');

  // Sonuç geliyor mu (sayfa açılınca burada örnek metin durur)
  await expect(result).toContainText(/тест/i);
});

// ── TEST 3: Örnek belge açılıp düzeltiliyor mu? (sunucuya gitmez, hak harcamaz) ──
test('sample document opens and shows corrections', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Виж примерен документ' }).first().click();
  await page.getByRole('button', { name: 'Поправи документа' }).first().click();
  await expect(page.getByTestId('change').first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('button', { name: 'Изтегли Word файла' })).toBeVisible();
});

// ── TEST 4: Pricing sayfası doğru mu? ─────────────────────────────────────
test('pricing section shows correct plans', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  
  // Pricing bölümüne scroll et
  await page.evaluate(() => {
    document.getElementById('pricing')?.scrollIntoView();
  });

  // 2 plan görünüyor mu
  await expect(page.getByText('Безплатен план')).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole('heading', { name: 'Pro план', exact: true })).toBeVisible({ timeout: 10000 });

  // Fiyatlar doğru mu
  await expect(page.locator('#pricing').getByText(/2,99\s€/)).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: 'Годишно' }).click();
  await expect(page.locator('#pricing').getByText(/19,99\s€/)).toBeVisible({ timeout: 10000 });
});

// ── TEST 5: Login sayfası çalışıyor mu? ───────────────────────────────────
test('login page renders correctly', async ({ page }) => {
  await page.goto('/login', { waitUntil: 'networkidle' });

  // Email ve şifre alanları var mı
  await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('input[type="password"]')).toBeVisible({ timeout: 10000 });

  // Google butonu var mı
  await expect(page.getByRole('button', { name: /Google/i })).toBeVisible({ timeout: 10000 });

  // Giriş butonu var mı
  await expect(page.getByRole('button', { name: /Вход|Sign in/i })).toBeVisible({ timeout: 10000 });
});
