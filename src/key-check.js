// Tests a pasted provider key with the provider's own cheap read call (checkKey in src/providers/<id>.js) and sorts the answer
// into four: works, wrong key, no credit left, cannot reach the provider.
const TIMEOUT_MS = 8000;
const NO_CREDIT = /credit|balance|billing|payment|quota/i;

// null when the provider has no test call yet: its key is saved untested, as before.
export async function checkKey(provider, key, { fetchImpl = fetch } = {}) {
  if (!provider.checkKey) return null;
  try {
    await provider.checkKey(key, { fetchImpl: (url, init) => fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }) });
    return 'works';
  } catch (e) {
    if (e.status === 402 || (e.status === 403 && NO_CREDIT.test(e.message))) return 'nocredit';
    return e.status === 401 || e.status === 403 ? 'wrong' : 'unreachable';
  }
}

// What the person reads on the provider's card. `saved` says whether fleet keeps the new key: a wrong or untested key never
// replaces a saved one.
export function keyAnswer(result, { label, keyHeader }, replacing) {
  const kept = replacing ? ' Your old key stays.' : '';
  if (result === 'wrong') return { saved: false, text: `Wrong key: ${label} refused it, so it was not saved.${kept}` };
  if (result === 'unreachable') return { saved: false, text: `Cannot reach ${label}, so the key was not saved. Try again in a minute.${kept}` };
  if (result === 'nocredit') return { saved: true, text: `No credit left: ${label} connected, but add credit on their site before you start a pod.` };
  const works = result === 'works' ? 'The key works. ' : '';
  return { saved: true, ok: true, text: `${works}${label} connected. Your agent no longer needs to send ${keyHeader}.` };
}
