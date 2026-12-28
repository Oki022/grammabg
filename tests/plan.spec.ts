import { test, expect } from '@playwright/test';

// Hata: abonelik Stripe'ta bitince hesap ücretsiz plana dönüyor, ama açık sayfa bir saat kadar "Pro" göstermeye devam ediyordu.
// Giriş ve sunucu cevapları burada uydurulur: gerçek bir hesap ya da ödeme kullanılmaz.
const KEY = 'sb-qpfrckcumebcvwljdxfw-auth-token';

const userWith = (plan: string) => ({
  id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'test@example.com',
  app_metadata: { provider: 'email', plan, canceling: false, stripe_subscription_id: plan === 'free' ? null : 'sub_test', stripe_period_end: plan === 'free' ? null : '2099-01-01T00:00:00.000Z' },
  user_metadata: {}, identities: [], created_at: '2026-01-01T00:00:00Z',
});
const sessionWith = (plan: string) => ({
  access_token: `test-${plan}`, refresh_token: 'test', token_type: 'bearer', expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600, user: userWith(plan),
});

for (const [before, now, shown] of [['pro', 'free', 'Безплатен план'], ['free', 'pro', 'Pro план'], ['pro', 'pro', 'Pro план']] as const) {
  test(`stored plan ${before}, real plan ${now}`, async ({ page }) => {
    let renewed = 0;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    await page.route('**/*.supabase.co/**', async (route) => {
      const url = route.request().url();
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
      let body: unknown = [];
      if (url.includes('/auth/v1/user')) body = userWith(now);
      if (url.includes('/auth/v1/token')) { body = sessionWith(now); renewed++; }
      await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [KEY, JSON.stringify(sessionWith(before))]);

    await page.goto('/profile');
    await expect(page.getByText(shown, { exact: true }).first()).toBeVisible();
    // Plan aynıysa giriş boşuna yenilenmez
    expect(renewed).toBe(before === now ? 0 : 1);
  });
}
