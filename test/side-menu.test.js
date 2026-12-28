import { expect, test } from 'bun:test';
import { cabinetPage, sideMenu } from '../src/console.js';

test('the signed-in cabinet asks for the Flisk side menu, and keeps its own column for a phone', () => {
  const page = cabinetPage({ origin: 'https://fleet.flisk.si', login: 'sample-user', section: 'keys', keys: [], pods: [] });
  expect(page).toContain('window.fliskMenu=');
  expect(page).toContain('[data-flisk-side=column] .side{display:none}');
  expect(page).toContain('href="/console?section=pods"');
});
test('the menu says what runs now, and names pods that did not start today', () => {
  const started = new Date().toISOString();
  const menu = sideMenu({ section: 'pods', keys: [{}, {}], pods: [{ started }, { started, failedStart: true }], connections: {} });
  const signals = Object.fromEntries(menu.rows.map((r) => [r.label, r.signal]));
  expect(signals.Pods).toBe('1 running');
  expect(signals['API keys']).toBe('2');
  expect(signals.Providers).toBeUndefined();
  expect(menu.alert.title).toBe('A pod did not start today');
  expect(sideMenu({ section: 'pods', keys: [], pods: [], connections: {} }).alert).toBeUndefined();
});
