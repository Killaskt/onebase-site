import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const css = readFileSync(path.join(root, 'css/styles.css'), 'utf8');

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function channel(value) {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground, background) {
  const [a, b] = [luminance(foreground), luminance(background)];
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

function parseVars(block) {
  const vars = {};
  for (const match of block.matchAll(/--([a-z-]+)\s*:\s*(#[0-9A-Fa-f]{6})/g)) {
    vars[match[1]] = match[2];
  }
  return vars;
}

function tokens() {
  return parseVars((css.match(/:root\s*\{([^}]+)\}/) || [])[1] || '');
}

// Text/background pairs actually used in css/styles.css (the design is light only).
const pairs = [
  ['body text', 'ink', 'paper'],
  ['muted text on paper', 'muted', 'paper'],
  ['muted text on surface', 'muted', 'surface'],
  ['muted text on white', 'muted', 'white'],
  ['ink on white', 'ink', 'white'],
  ['white on ink (nav CTA, bubbles)', 'white', 'ink'],
  ['paper on ink', 'paper', 'ink'],
  ['dim on ink (form hints, roadmap ideas)', 'dim', 'ink'],
  ['amber on ink (form errors, links)', 'amber', 'ink'],
  ['button label', 'ink', 'amber'],
  ['module sage', 'sage-ink', 'sage'],
  ['module sand', 'sand-ink', 'sand'],
  ['module sky', 'sky-ink', 'sky'],
  ['module lilac', 'lilac-ink', 'lilac'],
  ['module titles on sage', 'ink', 'sage'],
  ['module titles on sand', 'ink', 'sand'],
  ['module titles on sky', 'ink', 'sky'],
  ['module titles on lilac', 'ink', 'lilac'],
  ['ink on surface', 'ink', 'surface'],
];

test('every documented text pair meets WCAG AA (4.5:1)', () => {
  const vars = tokens();
  assert.equal(vars.paper, '#EDEDEA');
  assert.equal(vars.ink, '#1A1A1A');
  assert.equal(vars.amber, '#F5B51B');
  for (const [label, fg, bg] of pairs) {
    const ratio = contrastRatio(vars[fg], vars[bg]);
    assert.ok(
      ratio >= 4.5,
      `${label}: ${vars[fg]} on ${vars[bg]} is ${ratio.toFixed(2)}:1 (need 4.5:1)`,
    );
  }
});

test('dashed outlines on dark surfaces meet the 3:1 non-text contrast', () => {
  const vars = tokens();
  assert.ok(contrastRatio(vars.dash, vars.ink) >= 3);
});

test('amber is only used as text on dark surfaces', () => {
  // Amber text on paper or white fails AA, so only the dark form may use it.
  const amberText = css.match(/[^{}]+\{[^}]*[^-]color:\s*var\(--amber\)[^}]*\}/g) || [];
  for (const rule of amberText) {
    assert.match(rule, /\.signup|\.field-error/, `unexpected amber text: ${rule.trim()}`);
  }
});

test('headings use self-hosted Instrument Sans and .nojekyll is present', () => {
  assert.equal(existsSync(path.join(root, '.nojekyll')), true);
  assert.match(css, /--font-sans:\s*"Instrument Sans"/);
  assert.match(css, /--font-mono:\s*"Geist Mono"/);
  assert.match(css, /body\s*\{[^}]*font-family:\s*var\(--font-sans\)/);
  assert.doesNotMatch(css, /Georgia/);
  assert.match(css, /\.brand\s*\{[^}]*font-weight:\s*700/);
  assert.doesNotMatch(css, /https?:\/\//);
});

test('animation respects prefers-reduced-motion', () => {
  const reduced = css.split('@media (prefers-reduced-motion: reduce)')[1] || '';
  assert.match(reduced, /\.snap-tile\s*\{\s*animation:\s*none/);
});
