import type { Page } from '@playwright/test';

// Uydurma bir hesapla giriş yapılmış gibi davranır. Hiçbir istek gerçek sunucuya gitmez, hak harcamaz.
const KEY = 'sb-qpfrckcumebcvwljdxfw-auth-token';
export const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

const user = {
  id: '00000000-0000-4000-8000-000000000002', aud: 'authenticated', role: 'authenticated', email: 'test@example.com',
  app_metadata: { provider: 'email', plan: 'free' }, user_metadata: { display_name: 'Тест' }, identities: [], created_at: '2026-01-01T00:00:00Z',
};
export const session = (plan = 'free') => ({
  access_token: 'test', refresh_token: 'test', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: withPlan(plan),
});

const withPlan = (plan: string) => ({ ...user, app_metadata: { ...user.app_metadata, plan } });

/** answer: adresin bir parçası ve ona verilecek cevap. Diğer bütün istekler boş liste alır. */
export const fakeServer = async (page: Page, answer: (url: string, method: string, body: string | null) => { status?: number; body: unknown } | undefined, plan = 'free') => {
  await page.route('**/*.supabase.co/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    const own = answer(request.url(), request.method(), request.postData());
    const body = own ? own.body : request.url().includes('/auth/v1/user') ? withPlan(plan) : [];
    await route.fulfill({ status: own?.status ?? 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
  });
};

export const signIn = (page: Page, plan = 'free') =>
  page.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [KEY, JSON.stringify(session(plan))]);
