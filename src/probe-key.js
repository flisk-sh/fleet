// GEL's probe key (`gelp_` plus 32 hex), from the Worker secret GEL_PROBE_KEY that flisk-sh/secrets sets (mcpProbeKeys).
// It may run the MCP handshake and tools/list, never tools/call: a leak shows the public tool list and nothing else.
// Hashes are compared, not the keys, so the time a compare takes says nothing about the key.
import { bearer, sha256 } from './auth.js';

export async function isProbeKey(env, request) {
  const key = bearer(request);
  if (!/^gelp_[a-f0-9]{32}$/.test(key) || !/^gelp_[a-f0-9]{32}$/.test(env.GEL_PROBE_KEY || '')) return false;
  return (await sha256(key)) === (await sha256(env.GEL_PROBE_KEY));
}
