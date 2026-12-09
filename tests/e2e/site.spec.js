import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { CONFIG } from '../../js/config.js';

const apiUrl = 'https://example.supabase.co';
const configured = {
  ...CONFIG,
  supabaseUrl: apiUrl,
  supabasePublishableKey: 'public-test-anon-key',
};

async function configureSignup(page, status = 201, overrides = {}) {
  await page.route('**/js/config.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export const CONFIG = ${JSON.stringify({ ...configured, ...overrides })};`,
  }));
  const submissions = [];
  const preflights = [];
  await page.route(`${apiUrl}/rest/v1/waitlist`, async route => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      preflights.push({ url: request.url(), headers: request.headers() });
      await route.fulfill({
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer',
        },
      });
      return;
    }
    submissions.push({
      url: request.url(),
      method: request.method(),
      headers: request.headers(),
      body: request.postDataJSON(),
    });
    await route.fulfill({
      status,
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: status === 201 ? '' : '{}',
    });
  });
  return { submissions, preflights };
}

test('validates input and submits a signup', async ({ page }) => {
  const { submissions, preflights } = await configureSignup(page);
  await page.goto('/');
  await page.waitForFunction(() => document.querySelector('#signup-form')?.noValidate);
  const form = page.locator('#signup-form');
  await form.locator('[type="submit"]').click();
  await expect(form.locator('[data-error="email"]')).not.toBeEmpty();
  await expect(form.locator('[name="email"]')).toHaveAttribute('aria-invalid', 'true');
  expect(submissions).toHaveLength(0);

  await form.locator('[name="email"]').fill('bad-email');
  await form.locator('[type="submit"]').click();
  await expect(form.locator('[data-error="email"]')).not.toBeEmpty();
  expect(submissions).toHaveLength(0);

  await form.locator('[name="email"]').fill('Person@Example.COM');
  await form.locator('[name="idea"]').fill('A new idea');
  await form.locator('[type="submit"]').click();
  await expect(form.locator('[data-signup-status]')).toContainText(/thanks/i);
  expect(submissions).toHaveLength(1);
  expect(submissions[0].url).toBe(`${apiUrl}/rest/v1/waitlist`);
  expect(submissions[0].method).toBe('POST');
  expect(submissions[0].headers.apikey).toBe(configured.supabasePublishableKey);
  expect(submissions[0].headers.authorization).toBe(['Bearer', configured.supabasePublishableKey].join(' '));
  expect(submissions[0].headers.prefer).toContain('return=minimal');
  expect(submissions[0].headers['content-type']).toContain('application/json');
  expect(submissions[0].body).toEqual({ email: 'person@example.com', idea: 'A new idea' });
  for (const preflight of preflights) {
    expect(preflight.url).toBe(`${apiUrl}/rest/v1/waitlist`);
    expect(preflight.headers['access-control-request-method']).toBe('POST');
    const requestedHeaders = preflight.headers['access-control-request-headers'];
    for (const header of ['apikey', 'authorization', 'content-type', 'prefer']) {
      expect(requestedHeaders).toContain(header);
    }
  }
  await expect(form.locator('[name="email"]')).toHaveValue('');
});

test('shows a useful message when a signup already exists', async ({ page }) => {
  await configureSignup(page, 409);
  await page.goto('/');
  await page.waitForFunction(() => document.querySelector('#signup-form')?.noValidate);
  const form = page.locator('#signup-form');
  await form.locator('[name="email"]').fill('person@example.com');
  await form.locator('[type="submit"]').click();
  await expect(form.locator('[data-signup-status]')).toContainText(/already/i);
});

test('shows a friendly message after a server error', async ({ page }) => {
  await configureSignup(page, 500);
  await page.goto('/');
  await page.waitForFunction(() => document.querySelector('#signup-form')?.noValidate);
  const form = page.locator('#signup-form');
  await form.locator('[name="email"]').fill('person@example.com');
  await form.locator('[type="submit"]').click();
  await expect(form.locator('[data-signup-status]')).toContainText(/could not save/i);
  await expect(form.locator('[name="email"]')).toHaveValue('person@example.com');
});

test('loads without console errors or third-party requests and links to the demo', async ({ page }) => {
  const errors = [];
  const externalRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:4173') {
      externalRequests.push(request.url());
    }
  });
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === 'http://127.0.0.1:4173'
      ? route.continue()
      : route.abort());
  await page.goto('/');
  const demoLinks = page.locator('[data-demo-link]');
  expect(await demoLinks.count()).toBeGreaterThan(0);
  for (const link of await demoLinks.all()) {
    await expect(link).toHaveAttribute('href', CONFIG.demoUrl);
  }
  for (const selector of ['#hero-title', '#idea', '#how-it-works', '#roadmap', '#faq', '#early-access']) {
    await expect(page.locator(selector)).toBeVisible();
  }
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('brand overrides update visible branding and page metadata', async ({ page }) => {
  await configureSignup(page, 201, { brandName: 'Example Brand' });
  await page.goto('/');
  await expect(page.locator('[data-brand]').first()).toHaveText('Example Brand');
  await expect(page).toHaveTitle(/Example Brand/);
  await expect.poll(() => page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--brand-name')
  )).toContain('Example Brand');
});

for (const colorScheme of ['light', 'dark']) {
  for (const path of ['/', '/privacy.html']) {
    test(`has no serious or critical accessibility violations on ${path} in ${colorScheme} mode`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations.filter(item => ['serious', 'critical'].includes(item.impact))).toEqual([]);
    });
  }
}

test('uses the Modules palette and the self-hosted typeface', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(237, 237, 234)');
  await expect(page.locator('.signup')).toHaveCSS('background-color', 'rgb(26, 26, 26)');
  await expect(page.locator('.btn-amber').first()).toHaveCSS('background-color', 'rgb(245, 181, 27)');
  await expect(page.locator('.btn-amber').first()).toHaveCSS('color', 'rgb(26, 26, 26)');
  for (const selector of ['h1', '#idea h2', '.signup-title', '.mod-name']) {
    await expect(page.locator(selector).first()).toHaveCSS('font-family', /Instrument Sans/);
  }
  await expect(page.locator('.mono').first()).toHaveCSS('font-family', /Geist Mono/);
  await expect(page.locator('.brand').first()).toHaveCSS('font-weight', '700');
});

test('has one h1, landmarks and nav anchors that reach real sections', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  for (const landmark of ['banner', 'main', 'contentinfo']) {
    await expect(page.getByRole(landmark)).toHaveCount(1);
  }
  const hrefs = await page.locator('#site-nav a').evaluateAll(links => links.map(a => a.getAttribute('href')));
  expect(hrefs).toEqual(['#idea', '#how-it-works', '#roadmap', '#faq', '#early-access']);
  for (const href of hrefs) await expect(page.locator(href)).toHaveCount(1);
});

test('the mobile menu opens and closes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Menu' });
  const nav = page.locator('#site-nav');
  await expect(nav).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await nav.getByRole('link', { name: 'Roadmap' }).click();
  await expect(nav).toBeHidden();
  await expect(page).toHaveURL(/#roadmap$/);
  const box = await toggle.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
});

test('the phone hero does not scroll sideways at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('section navigation remains available on mobile without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 812 }, javaScriptEnabled: false });
  const page = await context.newPage();
  for (const path of ['/', '/privacy.html']) {
    await page.goto(path);
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    for (const name of ['The idea', 'How it works', 'Roadmap', 'FAQ']) {
      await expect(nav.getByRole('link', { name })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
    await nav.getByRole('link', { name: 'Roadmap' }).click();
    await expect(page).toHaveURL(/index\.html#roadmap$|\/#roadmap$/);
    await expect(page.locator('#roadmap')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
  await context.close();
});

test('mobile layout does not scroll horizontally', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/', '/privacy.html']) {
    await page.goto(path);
    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      width: document.documentElement.clientWidth,
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('privacy notice remains reachable', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /privacy notice/i }).click();
    await expect(page).toHaveURL(/privacy\.html/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
