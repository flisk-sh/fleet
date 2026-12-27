import { expect, test } from 'bun:test';
import { cabinetPage } from '../src/console.js';

test('the signed-in cabinet asks for the Flisk side menu', () => {
  expect(cabinetPage({ origin: 'https://fleet.flisk.si', login: 'sample-user', section: 'keys', keys: [], pods: [] })).toContain('window.fliskMenu=');
});
