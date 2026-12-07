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

function themeVars() {
  const darkSplit = css.split('@media (prefers-color-scheme: dark)');
  const light = parseVars((darkSplit[0].match(/:root\s*\{([^}]+)\}/) || [])[1] || '');
  const dark = { ...light, ...parseVars((darkSplit[1].match(/:root\s*\{([^}]+)\}/) || [])[1] || '') };
  return { light, dark };
}

// Text/background pairs actually used in css/styles.css.
const pairs = [
  ['body text', 'ink', 'paper'],
  ['muted text', 'muted', 'paper'],
  ['muted on pale', 'muted', 'pale'],
  ['muted on card', 'muted', 'card'],
  ['accent text on paper', 'accent-text', 'paper'],
  ['accent text on pale', 'accent-text', 'pale'],
  ['accent text on card', 'accent-text', 'card'],
  ['skip link', 'paper', 'ink'],
  ['button label', 'button-ink', 'orange'],
  ['inverse chrome text', 'inverse-text', 'inverse-bg'],
  ['amber on inverse chrome', 'orange', 'inverse-bg'],
];

test('every documented text pair meets WCAG AA (4.5:1) in light and dark', () => {
  const themes = themeVars();
  assert.equal(themes.light.paper, '#F4F2EC');
  assert.equal(themes.light.ink, '#1B1A17');
  assert.equal(themes.light.orange, '#F5B51B');
  assert.equal(themes.dark.paper, '#1B1A17');
  assert.equal(themes.dark['inverse-bg'], '#1B1A17');
  const report = [];
  for (const [themeName, vars] of Object.entries(themes)) {
    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(vars[fg], vars[bg]);
      report.push({ theme: themeName, label, fg: vars[fg], bg: vars[bg], ratio: Number(ratio.toFixed(2)) });
      assert.ok(
        ratio >= 4.5,
        `${themeName} ${label}: ${vars[fg]} on ${vars[bg]} is ${ratio.toFixed(2)}:1 (need 4.5:1)`,
      );
    }
  }
  console.log(JSON.stringify(report, null, 2));
});

test('amber is not used as text on paper-colored surfaces', () => {
  const headerDot = css.match(/^\.brand-dot\s*\{[^}]+\}/m)[0];
  const footerDot = css.match(/^\.site-footer \.brand-dot\s*\{[^}]+\}/m)[0];
  assert.match(headerDot, /var\(--accent-text\)/);
  assert.doesNotMatch(headerDot, /var\(--orange\)/);
  assert.match(footerDot, /var\(--orange\)/);
  // Ticker and footer marks sit on inverse-bg, where amber passes.
  assert.match(css, /\.ticker-inner span:nth-child\(even\)\s*\{[^}]*color:\s*var\(--orange\)/);
  assert.match(css, /\.footer-bottom > span:last-child span\s*\{[^}]*color:\s*var\(--orange\)/);
});

test('headings use self-hosted Instrument Sans and .nojekyll is present', () => {
  assert.equal(existsSync(path.join(root, '.nojekyll')), true);
  assert.match(css, /h1,\s*h2\s*\{[^}]*font-family:\s*"Instrument Sans"/);
  assert.match(css, /\.art-card strong\s*\{[^}]*font-family:\s*"Instrument Sans"/);
  assert.match(css, /\.form-card h3\s*\{[^}]*font-family:\s*"Instrument Sans"/);
  assert.doesNotMatch(css, /Georgia/);
  assert.match(css, /\.brand\s*\{[^}]*font-weight:\s*700/);
});
