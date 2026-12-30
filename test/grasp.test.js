import { test, expect } from 'bun:test';
import { check, core, score, run } from '../scripts/grasp.mjs';
import { fileURLToPath } from 'node:url';

test('core is the first sentence', () => {
  expect(core('Run a pod. It costs little. More text.')).toBe('Run a pod.');
  expect(core('No full stop here')).toBe('No full stop here');
});

test('a short plain description passes', () => {
  expect(check('Stop a pod. The provider bills while it runs.')).toEqual([]);
  expect(score('Stop a pod. The provider bills while it runs.')).toBe(100);
});

test('banned words block, whole words only', () => {
  expect(check('A seamless way to run pods.')[0]).toContain('banned word: seamless');
  expect(check('Seamlessly robust pods.')[0]).toContain('seamlessly');
  expect(check('A robustness test.')).toEqual([]);
});

test('a long first sentence blocks', () => {
  const long = `${Array(30).fill('word').join(' ')}.`;
  expect(check(long).join()).toContain('core too long');
});

test('a long description blocks, a long doc paragraph does not', () => {
  const long = 'Short core. ' + 'More detail here. '.repeat(20);
  expect(check(long).join()).toContain('too long');
  expect(check(long, { kind: 'doc' })).toEqual([]);
});

test('empty text blocks', () => {
  expect(check('')[0]).toContain('empty');
});

test('every text in this repo passes the grasp guard', async () => {
  const r = await run(fileURLToPath(new URL('..', import.meta.url)));
  expect(r.failures).toEqual([]);
  expect(r.checked).toBeGreaterThan(20);
});
