import { test, expect, type Page } from '@playwright/test';
import { fakeServer, signIn } from './signed-in';

// Geçmişteki her şey yapıldığı yerde açılmalı: Word belge sekmesinde, mektup mektup sekmesinde.
// Sunucunun cevapları burada uydurulur, hak harcamaz.
const row = { user_id: 'u', tone: 'Standard' };
const rows = [
  { ...row, id: 3, created_at: '2026-12-29T10:00:00Z', kind: 'document', title: 'Договор.docx', original_text: 'Договора е подписан.\nБлагодарим Ви.', fixed_text: 'Договорът е подписан.\nБлагодарим Ви.' },
  { ...row, id: 2, created_at: '2026-12-28T10:00:00Z', kind: 'text', title: null, original_text: 'Незнам кога.', fixed_text: 'Не знам кога.' },
];

const letter = 'Община Пример\nДължите 120,50 € за данък.\nЕГН 7523150041\nМоля, платете до 20 декември 2099 г.';
const explanation = {
  from: { text: 'Örnek Belediyesi', quote: 'Община Пример' }, about: '120,50 € vergi borcunuz var.', missing: [], warnings: [], reply: 'Merhaba, ödedim.',
  steps: Array.from({ length: 12 }, () => ({ kind: 'must', text: 'Borcu ödeyin.', quote: 'Моля, платете до 20 декември 2099 г.', date: '2099-12-20', daysFromReceipt: null, sure: true })),
};
const remaining = { checks: 5, resetAt: '2099-01-01T00:00:00Z' };

const editorIsOnTop = (page: Page) => expect.poll(async () => {
  const box = await page.locator('#editor').boundingBox();
  return box!.y > 0 && box!.y < 200;
}).toBe(true);

test('a document from the profile opens as a document', async ({ page }) => {
  let corrections = 0;
  await signIn(page);
  await fakeServer(page, (url) => {
    if (url.includes('/fix-text')) corrections++;
    return url.includes('/rest/v1/history') ? { body: rows } : undefined;
  });
  await page.goto('/profile');
  const item = page.getByRole('button', { name: /^Договор\.docx/ });
  await expect(item).toContainText('Word');
  await expect(page.getByRole('button', { name: /^Не знам кога/ })).toContainText('Текст');

  await item.click();
  const workspace = page.getByTestId('workspace');
  await expect(workspace.getByText('Договор.docx')).toBeVisible();
  await expect(workspace.getByTestId('change')).toHaveCount(1);
  await expect(workspace.getByText('Отворено от историята.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Word и PDF', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await editorIsOnTop(page);
  const download = page.waitForEvent('download');
  await workspace.getByRole('button', { name: /Word/ }).first().click();
  expect((await download).suggestedFilename()).toContain('Договор');
  // Açmak yeni bir düzeltme istemez
  expect(corrections).toBe(0);
});

test('a text from the profile still opens as a text', async ({ page }) => {
  await signIn(page);
  await fakeServer(page, (url) => (url.includes('/rest/v1/history') ? { body: rows } : undefined));
  await page.goto('/profile');
  await page.getByRole('button', { name: /^Не знам кога/ }).click();
  await expect(page.locator('#source')).toHaveValue('Незнам кога.');
  await editorIsOnTop(page);
});

test('a corrected Word file is saved with its name', async ({ page }) => {
  let saved: Record<string, string> | undefined;
  await signIn(page);
  await fakeServer(page, (url, method, body) => {
    if (url.includes('/rest/v1/history') && method === 'POST') { saved = JSON.parse(body!); return { status: 201, body: null }; }
    // Belge değişmeden geri gelir: burada düzeltme değil, kayıt denenir
    if (url.includes('/fix-text')) return { body: { result: 'x', fileResult: JSON.parse(body!).fileBase64, remaining } };
    return undefined;
  });
  await page.goto('/');
  const sample = await page.request.get('/primer.docx');
  await page.locator('#file-input').setInputFiles({ name: 'оферта.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await sample.body() });
  await page.getByTestId('workspace').getByRole('button', { name: 'Поправи документа' }).click();
  await expect.poll(() => saved?.title).toBe('оферта.docx');
  expect(saved!.kind).toBe('document');
});

test('a letter is kept in this browser and opens again without a new request', async ({ page }) => {
  let asked = 0;
  const toServer: string[] = [];
  await signIn(page);
  await fakeServer(page, (url, method, body) => {
    if (url.includes('/fix-text')) { asked++; return { body: { explanation, remaining } }; }
    if (url.includes('/rest/v1/history') && method === 'POST') toServer.push(body!);
    return undefined;
  });
  await page.goto('/tr');
  await page.getByRole('button', { name: 'Mektup', exact: true }).click();
  await page.locator('#received').fill(letter);
  await page.getByRole('button', { name: 'Mektubu açıkla' }).click();
  await expect(page.getByText('Örnek Belediyesi', { exact: false })).toBeVisible();

  // "Başka mektup" boş alana götürür, sayfanın ortasında bırakmaz
  const another = page.getByRole('button', { name: 'Başka mektup' });
  await another.scrollIntoViewIfNeeded();
  await another.click();
  await expect(page.locator('#received')).toBeFocused();
  await expect(page.locator('#received')).toHaveValue('');
  await editorIsOnTop(page);

  await page.goto('/profile');
  const item = page.getByRole('button', { name: /^Örnek Belediyesi/ });
  // Doğrudan açılan profil Bulgarca başlar
  await expect(item).toContainText('Писмо');
  await item.click();
  await expect(page.getByText('120,50 € vergi borcunuz var.')).toBeVisible();
  expect(asked).toBe(1);

  // Mektup hesaba yazılmaz, kimlik numarası tarayıcıda da saklanmaz
  expect(toServer).toEqual([]);
  const kept = await page.evaluate(() => localStorage.getItem('grammabg-history'));
  expect(kept).toContain('Община Пример');
  expect(kept).not.toContain('7523150041');
});
