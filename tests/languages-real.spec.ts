import { test, expect } from '@playwright/test';

// Aynı mektup, 7 dilde, gerçek yapay zekâyla. Türkçesi letter.spec.ts içinde.
// 7 ücretsiz hak harcar, bu yüzden yalnız istenince çalışır: $env:REAL_LANGUAGES = "1"
// Cevaplar raporda her testin altında durur: anlamı doğru mu, insan okur.
test.skip(!process.env.REAL_LANGUAGES, 'Yalnız REAL_LANGUAGES=1 ile çalışır (7 ücretsiz hak harcar)');

const cyrillic = (text: string) => (text.match(/\p{Script=Cyrillic}/gu) ?? []).length;

// Her dilin kendi işareti: Bulgarcada "ы" ve "і, ї, є" yoktur.
const LANGUAGES: [code: string, address: string, isRight: (text: string) => boolean][] = [
  ['bg', '/', (text) => cyrillic(text) > text.length / 2 && !/[ыіїє]/i.test(text)],
  ['en', '/en', (text) => cyrillic(text) < text.length / 2],
  ['de', '/de', (text) => cyrillic(text) < text.length / 2],
  ['ru', '/ru', (text) => /ы/i.test(text)],
  ['uk', '/uk', (text) => /[іїє]/i.test(text)],
  ['ar', '/ar', (text) => /\p{Script=Arabic}/u.test(text)],
  ['zh', '/zh', (text) => /\p{Script=Han}/u.test(text)],
];

const EXPLAIN: Record<string, string> = {
  bg: 'Обясни писмото',
  en: 'Explain the letter',
  de: 'Brief erklären',
  ru: 'Объяснить письмо',
  uk: 'Пояснити лист',
  ar: 'اشرح الرسالة',
  zh: '解释这封信',
};

for (const [code, address, isRight] of LANGUAGES) {
  test(`real answer in ${code}`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const due = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
    const written = due.split('-').reverse().join('.');

    await page.goto(address);
    const editor = page.locator('#editor');
    await editor.getByRole('group').first().getByRole('button').nth(2).click();
    await page.locator('#received').fill(`Община Пример\nОтдел „Местни данъци“\nИзх. № 731\n\nДо г-жа Анна Петрова\n\nУважаема госпожо Петрова,\n\nУведомяваме Ви, че имате неплатен данък върху недвижим имот в размер на 120,50 евро.\nМоля да платите сумата в касата на общината или по банков път в срок до ${written} г.\nАко не платите в срок, ще бъде начислена лихва.\nМожете да подадете възражение в 14-дневен срок от получаването на това писмо.\n\nС уважение,\nОтдел „Местни данъци“`);

    const answer = page.waitForResponse((response) => response.url().includes('/fix-text') && response.request().method() === 'POST', { timeout: 90_000 });
    await editor.getByRole('button', { name: EXPLAIN[code], exact: true }).click();
    const response = await answer;
    test.skip(response.status() === 429, 'Günlük ücretsiz hak bitti, yapay zekâ denenemedi');
    expect(response.status()).toBe(200);

    const { explanation } = await response.json();
    const { about, steps } = explanation as { about: string; steps: { text: string }[] };
    await testInfo.attach('cevap.json', { body: JSON.stringify(explanation, null, 2), contentType: 'application/json' });

    await expect(editor.locator(`time[datetime="${due}"]`).first()).toBeVisible();
    await testInfo.attach('ekran.png', { body: await editor.screenshot(), contentType: 'image/png' });

    expect(isRight([about, ...steps.map((step) => step.text)].join(' ')), about).toBe(true);
    await expect(editor.getByText(/120[.,]50/).first()).toBeVisible();
    // 14 günlük itiraz süresi, mektubun geldiği günü sorar
    await expect(editor.locator('input[type="date"]').first()).toBeVisible();
    // Gerçek bir vergi mektubu sahte sayılmamalı
    await expect(editor.locator('[role="alert"].border-destructive')).toHaveCount(0);
  });
}
