// The pages read a provider's own `reference` and `logo` first, then the older tables. Removing either lookup must fail here.
import { describe, expect, test } from 'bun:test';
import { PROVIDERS } from '../src/providers/index.js';
import { podlyticsData } from '../src/podlytics.js';
import { REFERENCE } from '../src/reference.js';
import { logoSvg } from '../src/logos.js';

const own = { tier: 2, gpu: false, byoc: null, rate: { cpu: 0.1, mem: 0.01, mode: 'wall' }, isolation: 'gVisor', persistence: 'None', billing: 'Wall-clock', cold: 'n/a' };
const row = (providers, id) => podlyticsData(providers).find((r) => r.id === id);

describe('podlytics reference', () => {
  test("a provider's own reference wins over the older table", () => {
    const r = row({ daytona: { ...PROVIDERS.daytona, reference: own } }, 'daytona').ref;
    expect(r.isolation).toBe('gVisor');
    expect(r.tierName).toBe('gVisor');
    expect(r.scen.burst).toBeGreaterThan(0);
  });
  test('without its own reference a provider falls back to the older table', () => {
    expect(PROVIDERS.daytona.reference).toBeUndefined();
    expect(row(PROVIDERS, 'daytona').ref.isolation).toBe(REFERENCE.daytona.isolation);
  });
  test('getrollouts carries its row in its own file', () => {
    expect(REFERENCE.getrollouts).toBeUndefined();
    expect(row(PROVIDERS, 'getrollouts').ref.tierName).toBe('microVM');
  });
  test('a provider with neither has no row', () => {
    expect(row({ x: { ...PROVIDERS.daytona, label: 'X' } }, 'x').ref).toBeNull();
  });
});

describe('provider logo', () => {
  test("a provider's own logo is used, a letter tile otherwise", () => {
    const p = PROVIDERS.getrollouts;
    expect(p.logo).toBeUndefined();
    expect(logoSvg('getrollouts', 'getrollouts', 20)).not.toContain('<img');
    p.logo = 'data:image/png;base64,iVBORw0KGgo=';
    try {
      expect(logoSvg('getrollouts', 'getrollouts', 20)).toContain('src="data:image/png;base64,iVBORw0KGgo="');
    } finally {
      delete p.logo;
    }
  });
});
