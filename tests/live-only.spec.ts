import { test, expect } from '@playwright/test';

// Yalnız yayındaki sitede geçerli: adresleri Vercel yönetir, bilgisayardaki kopya bunu bilmez.
test.skip(({ baseURL }) => baseURL !== 'https://grammabg.com', 'Yalnız canlı sitede');

test('unknown addresses answer 404', async ({ request }) => {
  for (const path of ['/yok', '/pravila/yok', '/tr/yok', '/tr/bulgarian-price-offer']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test('the www address leads to the main address', async ({ request }) => {
  for (const path of ['/', '/tr', '/pravila/ne-znam']) {
    const response = await request.get(`https://www.grammabg.com${path}`, { maxRedirects: 0 });
    expect(response.status(), path).toBe(308);
    expect(response.headers().location, path).toBe(`https://grammabg.com${path}`);
  }
});
