import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, interpretResponse, submitSignup, validateSignup } from '../../js/signup.js';
import { CONFIG } from '../../js/config.js';

const config = {
  supabaseUrl: 'https://example.supabase.co/',
  supabasePublishableKey: 'public-test-anon-key',
};

test('configuration exposes the values needed by the site and signup form', () => {
  for (const key of [
    'brandName', 'tagline', 'demoUrl', 'sourceUrl', 'siteUrl',
    'contactEmail', 'supabaseUrl', 'supabasePublishableKey',
  ]) {
    assert.equal(typeof CONFIG[key], 'string', key);
  }
  assert.equal(CONFIG.tagline, 'Obsidian for apps');
  assert.equal(CONFIG.demoUrl, 'https://killaskt.github.io/onebase-demo/');
  assert.equal(CONFIG.sourceUrl, 'https://github.com/Killaskt/onebase-demo');
  assert.equal(CONFIG.siteUrl, 'https://killaskt.github.io/onebase-site/');
  assert.equal(CONFIG.contactEmail, 'shazambbw@protonmail.com');
});

test('accepts a valid email and an optional idea', () => {
  for (const idea of ['', 'An idea', 'x'.repeat(500)]) {
    const errors = validateSignup({ email: '  person@example.com  ', idea });
    assert.equal(errors.email, '');
    assert.equal(errors.idea, '');
  }
  const maximumEmail = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`;
  assert.equal(maximumEmail.length, 254);
  assert.equal(validateSignup({ email: maximumEmail, idea: '' }).email, '');
});

test('rejects missing, malformed, and excessively long emails', () => {
  for (const email of ['', '   ', 'not-an-email', 'person@', `${'x'.repeat(250)}@example.com`]) {
    const errors = validateSignup({ email, idea: '' });
    assert.ok(errors.email, `expected an error for ${JSON.stringify(email)}`);
  }
});

test('rejects ideas longer than 500 characters', () => {
  const errors = validateSignup({ email: 'person@example.com', idea: 'x'.repeat(501) });
  assert.ok(errors.idea);
  assert.ok(validateSignup({ email: 'person@example.com', idea: ` ${'x'.repeat(500)}` }).idea);
});

test('builds a Supabase request with trimmed signup data', () => {
  const request = buildRequest({ email: '  Person@Example.COM  ', idea: '  A product idea  ' }, config);
  assert.equal(request.url, 'https://example.supabase.co/rest/v1/waitlist');
  assert.equal(request.options.method, 'POST');
  const headers = new Headers(request.options.headers);
  assert.match(headers.get('content-type'), /application\/json/i);
  assert.equal(headers.get('apikey'), config.supabasePublishableKey);
  assert.equal(headers.get('authorization'), ['Bearer', config.supabasePublishableKey].join(' '));
  assert.match(headers.get('prefer'), /return=minimal/i);
  assert.equal(new URL(request.url).searchParams.has('select'), false);
  assert.deepEqual(JSON.parse(request.options.body), {
    email: 'person@example.com',
    idea: 'A product idea',
  });
});

test('interprets successful and unsuccessful API responses', () => {
  for (const status of [201, 204, 409]) {
    assert.equal(interpretResponse({ ok: status !== 409, status }).ok, true);
  }
  assert.match(interpretResponse({ ok: false, status: 409 }).message, /already/i);
  for (const status of [400, 500]) {
    const result = interpretResponse({ ok: false, status });
    assert.equal(result.ok, false);
    assert.ok(result.message);
  }
  const missingResponse = interpretResponse(null);
  assert.equal(missingResponse.ok, false);
  assert.match(missingResponse.message, /could not save/i);
});

test('submission sends normalized data and treats duplicates as success', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: requests.length === 1, status: requests.length === 1 ? 201 : 409 };
  };
  try {
    const values = { email: ' Person@Example.COM ', idea: ' hello ', website: '' };
    assert.equal((await submitSignup(values, config)).ok, true);
    assert.equal(requests.length, 1);
    assert.deepEqual(JSON.parse(requests[0].options.body), {
      email: 'person@example.com',
      idea: 'hello',
    });
    const duplicate = await submitSignup(values, config);
    assert.equal(duplicate.ok, true);
    assert.match(duplicate.message, /already/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('submission rejects unconfigured and invalid data without a request', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; };
  try {
    await assert.rejects(submitSignup({ email: 'invalid', idea: '' }, config));
    await assert.rejects(submitSignup({ email: 'person@example.com', idea: '' }, {
      supabaseUrl: '',
      supabasePublishableKey: '',
    }));
    await assert.rejects(submitSignup({ email: 'person@example.com', idea: '' }, {
      ...config,
      supabasePublishableKey: 'REPLACE_WITH_SUPABASE_PUBLISHABLE_KEY',
    }));
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('network and server failures are reported without exposing details', async () => {
  const originalFetch = globalThis.fetch;
  const values = { email: 'person@example.com', idea: '' };
  try {
    globalThis.fetch = async () => { throw new Error('private network detail'); };
    await assert.rejects(submitSignup(values, config), error =>
      /could not save/i.test(error.message) && !error.message.includes('private network detail'));
    globalThis.fetch = async () => ({ ok: false, status: 500 });
    await assert.rejects(submitSignup(values, config), /could not save/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('honeypot submissions do not send a request', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error('unexpected network request');
  };
  try {
    const result = await submitSignup({
      email: 'person@example.com',
      idea: '',
      website: 'https://spam.example',
    }, config);
    assert.equal(result.ok, true);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
