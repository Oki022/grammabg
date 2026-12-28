import { test, expect, type Page } from '@playwright/test';

// "Mektup" sekmesi. Sunucunun cevabı burada hazır verilir: testler hak harcamaz ve her seferinde aynı sonucu alır.

const answerWith = async (page: Page, explanation: object) => {
  const sent: { text: string; explainIn: string }[] = [];
  await page.route('**/functions/v1/fix-text', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200, headers, contentType: 'application/json',
      body: JSON.stringify({ explanation, remaining: { checks: 9, resetAt: '2099-01-01T00:00:00Z' } }),
    });
  });
  return sent;
};

const explain = async (page: Page, letter: string) => {
  await page.goto('/tr');
  await page.getByRole('button', { name: 'Mektup', exact: true }).click();
  await page.locator('#received').fill(letter);
  await page.getByRole('button', { name: 'Mektubu açıkla' }).click();
};

const WARNING = 'Bu mesaj sahte olabilir';

test('example letter shows its deadlines and can go to the calendar', async ({ page }) => {
  await page.goto('/tr');
  await page.getByRole('button', { name: 'Mektup', exact: true }).click();
  await page.getByRole('button', { name: 'Bir örnek deneyin' }).filter({ visible: true }).click();
  await expect(page.locator('.letter-mark')).toHaveCount(4);
  await expect(page.locator('#editor time')).toHaveCount(2);
  await expect(page.getByText(WARNING)).toHaveCount(0);

  await page.getByRole('button', { name: 'Takvime ekle' }).first().click();
  await expect(page.getByRole('menuitem', { name: 'Google Takvim' })).toHaveAttribute('href', /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&.*dates=\d{8}%2F\d{8}/);
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Apple, Outlook veya başka' }).click();
  expect((await download).suggestedFilename()).toBe('GrammaBG.ics');

  await page.getByRole('button', { name: 'Bulgarca cevap yaz' }).click();
  await expect(page.locator('#source')).toHaveValue(/1482/);
});

test('personal number stays in the browser, invented statements are marked', async ({ page }) => {
  const sent = await answerWith(page, {
    from: { text: 'Örnek Belediyesi', quote: 'Община Пример' }, about: '120,50 euro borcunuz var.', missing: [], warnings: [], reply: null,
    steps: [
      { kind: 'must', text: '120,50 euro ödeyin.', quote: 'Моля да платите до 15.01.2099 г.', date: '2099-01-15', daysFromReceipt: null, sure: true },
      { kind: 'know', text: '500 euro ceza gelir.', quote: 'Ще бъдете глобени.', date: '2099-02-01', daysFromReceipt: null, sure: true },
    ],
  });
  await explain(page, 'Община Пример\nДо Анна Петрова, ЕГН 8001014509\nДължите 120,50 евро.\nМоля да платите до 15.01.2099 г.');
  await expect(page.getByText('120,50 euro ödeyin.')).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0].explainIn).toBe('tr');
  expect(sent[0].text).not.toContain('8001014509');
  // Mektupta olmayan söz işaretlenir, tarihi gösterilmez
  await expect(page.getByText('Bunu mektupta bulamadık.', { exact: false })).toHaveCount(1);
  await expect(page.locator('#editor time')).toHaveCount(1);
});

test('fake message gets a warning and no calendar or answer', async ({ page }) => {
  const demand = 'Потвърдете данните на картата си до 72 часа.';
  await answerWith(page, {
    from: { text: 'НАП', quote: 'НАП' }, about: 'Kart bilgilerinizi istiyor.', missing: [], reply: 'taslak',
    warnings: [{ text: 'Kart bilgilerinizi istiyor.', quote: demand }],
    steps: [{ kind: 'must', text: 'Kartınızı onaylamanızı istiyor.', quote: demand, date: null, daysFromReceipt: null, sure: true }],
  });
  await explain(page, `От: НАП <refund@nra-bg.web.app>\n${demand}`);
  const warning = page.getByRole('alert').filter({ hasText: WARNING });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('nra-bg.web.app');
  await expect(warning.getByRole('listitem')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Bulgarca cevap yaz' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Takvime ekle' })).toHaveCount(0);
});

// Gerçek yapay zekâyla iki deneme. Her biri bir ücretsiz hak harcar; hak bittiyse atlanır.
const explainForReal = async (page: Page, letter: string) => {
  const answer = page.waitForResponse((response) => response.url().includes('/fix-text') && response.request().method() === 'POST', { timeout: 60_000 });
  await explain(page, letter);
  const response = await answer;
  test.skip(response.status() === 429, 'Günlük ücretsiz hak bitti, yapay zekâ denenemedi');
  const body = await response.text();
  await test.info().attach('answer.json', { body, contentType: 'application/json' });
  expect(response.status()).toBe(200);
  // Açıklama Türkçe olmalı. Bulgarca kalan yalnız adlar ve alıntılardır.
  const { about, steps } = JSON.parse(body).explanation as { about: string; steps: { text: string }[] };
  for (const text of [about, ...steps.map((step) => step.text)]) {
    expect((text.match(/\p{Script=Cyrillic}/gu) ?? []).length, text).toBeLessThan(text.length / 2);
  }
};

test('real answer: a bill with a deadline', async ({ page }) => {
  test.setTimeout(90_000);
  const due = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  const written = due.split('-').reverse().join('.');
  await explainForReal(page, `Община Пример\nОтдел „Местни данъци“\nИзх. № 731\n\nДо г-жа Анна Петрова\n\nУважаема госпожо Петрова,\n\nУведомяваме Ви, че имате неплатен данък върху недвижим имот в размер на 120,50 евро.\nМоля да платите сумата в касата на общината или по банков път в срок до ${written} г.\nАко не платите в срок, ще бъде начислена лихва.\nМожете да подадете възражение в 14-дневен срок от получаването на това писмо.\n\nС уважение,\nОтдел „Местни данъци“`);
  await expect(page.locator(`#editor time[datetime="${due}"]`).first()).toBeVisible();
  await expect(page.locator('#editor').getByText(/120[.,]50/).first()).toBeVisible();
  await expect(page.locator('#editor input[type="date"]').first()).toBeVisible();
  await expect(page.getByText(WARNING)).toHaveCount(0);
});

test('real answer: a fake refund', async ({ page }) => {
  test.setTimeout(90_000);
  await explainForReal(page, 'Уважаеми клиент,\n\nИмате право на възстановяване на сума в размер на 268,40 евро.\nЗа да получите парите, изпратете номера на банковата си карта и кода от SMS съобщението в срок от 2 часа.\nВ противен случай сумата ще бъде загубена.\n\nОтдел „Възстановяване“');
  await expect(page.getByRole('alert').filter({ hasText: WARNING })).toBeVisible();
});
