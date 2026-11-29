import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';

const get = (path) => handle(new Request(`https://fleet.flisk.si${path}`), {}, { providers: [] });

test('an unknown /api/ path is a JSON 404 with an error string', async () => {
  for (const path of ['/api/nope', '/api/v1/pods', '/api/', '/api']) {
    const res = await get(path);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(typeof (await res.json()).error).toBe('string');
  }
});

test('an unknown page path still gets the HTML 404 page', async () => {
  for (const path of ['/nope', '/apiary', '/console/nope']) {
    const res = await get(path);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
  }
});
