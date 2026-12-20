import { expect, test } from 'bun:test';
import { handleMcp } from '../src/mcp.js';

test('server/discover offers 2026-07-28 and tools/list gives every tool a title', async () => {
  const discover = await handleMcp({ jsonrpc: '2.0', id: 1, method: 'server/discover' }, {}, {}, {});
  expect(discover.result.supportedVersions).toContain('2026-07-28');
  expect(discover.result.capabilities.tools).toBeTruthy();
  const list = await handleMcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, {}, {}, {});
  for (const tool of list.result.tools) expect(tool.title).toBeTruthy();
});
