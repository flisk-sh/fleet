import { expect, test } from 'bun:test';
import { DOCS_CSS } from '../src/docs.js';

const lum = (hex) => {
  const [r, g, b] = hex.match(/\w\w/g).map((h) => parseInt(h, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('the small method labels can be read on the light page', () => {
  const color = DOCS_CSS.match(/\.mt\{[^}]*color:(#[0-9a-f]{6})/)[1];
  const ratio = (lum('#f7f5e4') + 0.05) / (lum(color) + 0.05);
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});
