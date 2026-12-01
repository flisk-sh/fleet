// getrollouts (getrollouts.dev). E2B-compatible: API at https://api.getrollouts.dev, sandboxes at <port>-<id>.getrollouts.dev
// (E2B_DOMAIN=getrollouts.dev with the stock E2B SDK). Same wire protocol as E2B, so this reuses the E2B adapter.
// Prices: getrollouts.dev/#pricing, read 2026-12-01.
import { e2bLike } from './e2b.js';

const CPU_HOUR = 0.04;
const GIB_HOUR = 0.013;

export default e2bLike('getrollouts.dev', {
  label: 'getrollouts',
  keyHeader: 'X-Getrollouts-Key',
  working: '2026-12-01', // real account run with fleet's calls: start, run with env/cwd, exit code, files, timeout (exit 124), info, stop, stop again (404), public pod with autoPause/autoResume and its URL without a token
  priceSource: 'https://getrollouts.dev/#pricing',
  note: 'E2B-compatible; memory is set by the template, not by fleet. Trial accounts: 1 h sessions, 5 sandboxes, 2 vCPU until the first top-up.',
  price: (size) => (size.cpu > 8 || size.ram > 16 ? null : Math.round((size.cpu * CPU_HOUR + size.ram * GIB_HOUR) * 1000) / 1000),
  facts: {
    blurb: 'Firecracker microVMs for AI agents, E2B SDK compatible. Hosted in Switzerland.',
    regions: ['CH'],
    billing: 'per second',
    credit: '$2 trial credit, no card',
    card: false,
    minimum: 10, // smallest card top-up after the trial
    maxCpu: 8,
    maxRam: 16,
    session: 86400, // trial accounts: 1 hour until the first top-up
    concurrent: 50, // trial accounts: 5
    startsPerDay: null,
    badges: ['E2B-compatible', 'No monthly fee', '24 h sessions'],
    source: 'https://getrollouts.dev/#pricing',
  },
});
