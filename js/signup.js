import { CONFIG } from './config.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const errorMessage = (config) =>
  `Could not save right now. Please try again later or email ${config.contactEmail || CONFIG.contactEmail}.`;

/**
 * Return field error messages; an empty message means that field is valid.
 * The idea is optional, but is limited to 500 characters.
 */
export function validateSignup({ email = '', idea = '' } = {}) {
  const cleanEmail = String(email).trim().toLowerCase();
  const rawIdea = String(idea);
  return {
    email: !cleanEmail
      ? 'Please enter your email address.'
      : cleanEmail.length > 254 || !EMAIL_PATTERN.test(cleanEmail)
        ? 'Please enter a valid email address.'
        : '',
    idea: rawIdea.length > 500 ? 'Please keep your idea to 500 characters or fewer.' : '',
  };
}

/**
 * Build a PostgREST insert request using only the public Supabase key.
 * Returns { url, options } for fetch.
 */
export function buildRequest({ email = '', idea = '' }, config = CONFIG) {
  const baseUrl = String(config.supabaseUrl || '').trim().replace(/\/+$/, '');
  const key = String(config.supabasePublishableKey || '').trim();
  if (!baseUrl || !key || key === 'REPLACE_WITH_SUPABASE_PUBLISHABLE_KEY') {
    throw new Error(errorMessage(config));
  }
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error(errorMessage(config));
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error(errorMessage(config));
  }
  return {
    url: `${baseUrl}/rest/v1/waitlist`,
    options: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: key,
        Authorization: 'Bearer' + ' ' + key,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ email: String(email).trim().toLowerCase(), idea: String(idea).trim() || null }),
    },
  };
}

/** Convert a fetch response into a user-facing result without exposing server details. */
export function interpretResponse(response, config = CONFIG) {
  if (!response) return { ok: false, message: errorMessage(config) };
  if (response.status === 201 || response.status === 204) return { ok: true };
  if (response.status === 409) return { ok: true, message: 'You’re already on the list.' };
  return { ok: false, message: errorMessage(config) };
}

/** Submit a signup, or throw a user-facing error. The honeypot is never sent. */
export async function submitSignup({ email = '', idea = '', website = '' }, config = CONFIG) {
  if (String(website).trim()) return { ok: true };
  const errors = validateSignup({ email, idea });
  if (errors.email || errors.idea) throw new Error(errors.email || errors.idea);
  const request = buildRequest({ email, idea }, config);
  let response;
  try {
    response = await fetch(request.url, request.options);
  } catch {
    throw new Error(errorMessage(config));
  }
  const result = interpretResponse(response, config);
  if (!result.ok) throw new Error(result.message);
  return result;
}

/** Attach accessible validation and submission behavior to the signup form. */
export function initSignupForm(form, config = CONFIG) {
  if (!form) return;
  const email = form.elements.namedItem('email');
  const idea = form.elements.namedItem('idea');
  const website = form.elements.namedItem('website');
  const status = form.querySelector('[data-signup-status]');
  const button = form.querySelector('[type="submit"]');
  if (!email || !idea || !status || !button) return;

  let pending = false;
  const setError = (name, message) => {
    const field = name === 'email' ? email : idea;
    const target = form.querySelector(`[data-error="${name}"]`);
    if (target) target.textContent = message;
    if (message) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  };
  form.noValidate = true;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) return;
    status.textContent = '';
    const values = { email: email.value, idea: idea.value, website: website?.value || '' };
    const errors = values.website.trim() ? { email: '', idea: '' } : validateSignup(values);
    setError('email', errors.email);
    setError('idea', errors.idea);
    if (errors.email || errors.idea) {
      (errors.email ? email : idea).focus();
      return;
    }

    pending = true;
    button.disabled = true;
    try {
      const result = await submitSignup(values, config);
      form.reset();
      status.textContent = result.message || 'Thanks! You’re on the list.';
    } catch (error) {
      status.textContent = error.message || errorMessage(config);
    } finally {
      pending = false;
      button.disabled = false;
    }
  });
}
