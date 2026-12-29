import { readFileSync } from 'node:fs';
import { test, expect, type Browser, type Download, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { fakeServer } from './signed-in';

// Düzeltilmiş PDF temiz inmeli: yanlış kelime dosyanın içinde kalmamalı, üstüne işaret konmamalı.
// Sunucunun cevabı burada uydurulur, hak harcamaz.
const remaining = { checks: 5, resetAt: '2099-01-01T00:00:00Z' };
const fixes = [['Документа', 'Документът'], ['Обекта', 'Обектът'], ['изпратихте са', 'изпратихте, са'], ['Димитрова', 'Димитрова,']];

/** Gerçek bir PDF: başlık, iki yana yaslı yazı ve sağa yaslı tablo. */
const makePdf = async (browser: Browser) => {
  const page = await browser.newPage();
  await page.setContent(`<body style="font:12pt Arial"><h2>Оферта за ремонт</h2><p>Уважаема госпожо Димитрова</p>
    <p style="text-align:justify">${'Документа съдържа отделна част за всеки обект. Чертежите, които изпратихте са получени и въпросът е решен. '.repeat(4)}</p>
    <table style="width:60%"><tr><td>Обекта<td style="text-align:right">1 240,00 €<tr><td>Общо<td style="text-align:right">2 515,00 €</table>`);
  const pdf = await page.pdf({ format: 'A4', margin: { top: '20mm', left: '20mm', right: '20mm', bottom: '20mm' } });
  await page.close();
  return pdf;
};

const readPdf = async (data: Uint8Array) => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({ data: new Uint8Array(data) }).promise;
  const page = await pdf.getPage(1);
  const { items } = await page.getTextContent();
  const pieces = items.flatMap((item) => ('str' in item && item.str.trim() ? [{ text: item.str, right: item.transform[4] + item.width }] : []));
  return {
    text: items.map((item) => ('str' in item ? item.str + (item.hasEOL ? ' ' : '') : '')).join('').replace(/\s+/g, ' '),
    right: Math.max(...pieces.map((piece) => piece.right)),
    notes: (await page.getAnnotations()).length,
  };
};

const correct = async (page: Page, pdf: Buffer) => {
  await fakeServer(page, () => undefined);
  await page.route('**/fix-text', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    const zip = await JSZip.loadAsync(route.request().postDataJSON().fileBase64, { base64: true });
    let xml = await zip.file('word/document.xml')!.async('string');
    for (const [wrong, right] of fixes) xml = xml.replaceAll(wrong, right);
    zip.file('word/document.xml', xml);
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ result: 'x', fileResult: await zip.generateAsync({ type: 'base64' }), remaining }) });
  });
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'оферта.pdf', mimeType: 'application/pdf', buffer: pdf });
  const workspace = page.getByTestId('workspace');
  await workspace.getByRole('button', { name: 'Поправи документа' }).click();
  // Selamlama 1, uzun paragraf 4 + 4, tablo 1
  await expect(workspace.getByTestId('change')).toHaveCount(10);
  return workspace;
};

const save = async (page: Page, name: string): Promise<{ download: Download; data: Buffer }> => {
  const waiting = page.waitForEvent('download');
  await page.getByTestId('workspace').getByRole('button', { name }).click();
  const download = await waiting;
  return { download, data: readFileSync(await download.path()) };
};

test('the corrected PDF holds the right words and no marks', async ({ page, browser }) => {
  const pdf = await makePdf(browser);
  const before = await readPdf(pdf);
  expect(before.text).toContain('Документа съдържа');
  await correct(page, pdf);

  const { download, data } = await save(page, 'Изтегли поправения PDF');
  expect(download.suggestedFilename()).toBe('оферта (поправен).pdf');
  const after = await readPdf(data);
  const expected = fixes.reduce((text, [wrong, right]) => text.replaceAll(wrong, right), before.text);
  expect(after.text.replace(/\s/g, '')).toBe(expected.replace(/\s/g, ''));
  expect(after.text).toContain('Документът съдържа');
  expect(after.text).not.toMatch(/Документа |Обекта /);
  expect(after.notes).toBe(0);
  // Uzayan satırlar sayfanın kenarını geçmez
  expect(after.right).toBeLessThan(before.right + 1);
});

test('the marked PDF keeps the old words and shows the corrections', async ({ page, browser }) => {
  await correct(page, await makePdf(browser));
  const { download, data } = await save(page, 'Изтегли с отбелязани поправки');
  expect(download.suggestedFilename()).toBe('оферта (с поправки).pdf');
  const marked = await readPdf(data);
  expect(marked.text).toContain('Документа');
  expect(marked.text).toContain('Документът');
  expect(marked.notes).toBe(10);
});
