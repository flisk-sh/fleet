import { expect, test } from 'bun:test';
import { CSS } from '../src/page.js';

test('phones keep the header menu as its own row', () => {
  const phone = CSS.split('\n').find((l) => l.startsWith('@media (max-width:600px){') && l.includes('.top .swp'));
  expect(phone).not.toContain('.top nav{display:none}');
  expect(phone).toMatch(/\.top nav\{[^}]*width:100%[^}]*overflow-x:auto/);
});

test('tablets give the menu its own row too, so no link is cut off', () => {
  expect(CSS).toMatch(/@media \(max-width:900px\) and \(min-width:601px\)\{[^@]*\.top nav\{order:4;flex:none;width:100%/);
});
