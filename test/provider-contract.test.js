// What every provider file must satisfy, so a new provider is one file in src/providers/ and needs no test edits.
// An E2B-compatible provider (e2bLike) is also checked end to end against fake replies. A provider with its own API may add
// src/providers/<id>.test.js next to its file; bun test finds it.
import { describe, expect, test } from 'bun:test';
import { PROVIDERS } from '../src/providers/index.js';
import { ALL } from '../src/providers/registry.generated.js';

const real = Object.entries(PROVIDERS).filter(([, p]) => !p.demo);

test('every provider file is registered', () => {
  expect(Object.keys(PROVIDERS).sort()).toEqual(Object.keys(ALL).sort());
});

describe.each(real)('provider %s', (id, p) => {
  test('has the five things fleet calls', () => {
    expect(typeof p.label).toBe('string');
    expect(p.keyHeader).toMatch(/^X-[A-Za-z0-9-]+-Key$/);
    expect(p.priceSource).toMatch(/^https:\/\//);
    for (const fn of ['price', 'create', 'run', 'stop']) expect(typeof p[fn]).toBe('function');
  });
  test('price is a number (USD per hour) or null when the size is not offered', () => {
    const price = p.price({ cpu: 2, ram: 4 });
    if (price !== null) expect(price).toBeGreaterThanOrEqual(0);
  });
  test('facts say what the pages show', () => {
    const f = p.facts;
    expect(typeof f.blurb).toBe('string');
    expect(Array.isArray(f.regions)).toBe(true);
    expect(typeof f.billing).toBe('string');
    expect(f.source).toMatch(/^https:\/\//);
  });
  test('an optional logo and reference in the file have the shape the pages read', () => {
    if (p.logo) expect(p.logo).toMatch(/^data:image\/(png|svg\+xml|webp|jpeg);base64,/);
    if (p.reference) {
      expect([1, 2, 3]).toContain(p.reference.tier);
      for (const k of ['isolation', 'persistence', 'billing']) expect(typeof p.reference[k]).toBe('string');
    }
  });
  test('working is a date and blocked says why', () => {
    if (p.working) expect(p.working).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    if (p.blocked) {
      expect(['down', 'card', 'invite']).toContain(p.blocked.kind);
      expect(p.blocked.note.length).toBeGreaterThan(20);
      expect(p.working).toBeFalsy();
    }
  });
});

// Providers that had no regions when this test was written. A new provider must say where its pods run; this list only shrinks.
const NO_REGIONS_YET = ['anona', 'sprites', 'morph', 'paperpod', 'fleetpod'];
test('every provider says where it runs, except the ones listed', () => {
  const empty = real.filter(([, p]) => !(p.facts?.regions || []).length).map(([k]) => k).sort();
  expect(empty).toEqual([...NO_REGIONS_YET].sort());
});

describe.each(real.filter(([, p]) => p.e2bDomain))('E2B-compatible provider %s', (id, p) => {
  test('talks to its own domain', async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ sandboxID: 'sb1', envdAccessToken: 't' }), { status: 200 });
    };
    const made = await p.create('k', { cpu: 2, ram: 4 }, { fetchImpl });
    expect(calls[0]).toBe(`https://api.${p.e2bDomain}/v2/sandboxes`);
    expect(made.id).toContain('sb1');
    await p.run('k', made.id, 'ls', { fetchImpl }).catch(() => {});
    expect(calls[1]).toBe(`https://49983-sb1.${p.e2bDomain}/process.Process/Start`);
  });
  test('does not inherit the E2B listing (name, prices, facts, working date)', () => {
    if (id === 'e2b') return;
    expect(p.label).not.toBe('E2B');
    expect(p.priceSource).not.toContain('e2b.dev');
    expect(p.facts.source).not.toContain('e2b.dev');
    expect(p.facts.blurb).not.toBe(PROVIDERS.e2b.facts.blurb);
    expect(p.price({ cpu: 2, ram: 4 })).not.toBe(PROVIDERS.e2b.price({ cpu: 2, ram: 4 }));
  });
  test('price is filled in (a scaffold starts at 0)', () => {
    expect(p.price({ cpu: 2, ram: 4 })).toBeGreaterThan(0);
  });
});
