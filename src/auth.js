// GitHub sign-in and fleet key helpers. Fleet stores only SHA-256 hashes of fleet keys (see store.js). Never a provider key.

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

export function newFleetKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `fleet_${hex(bytes)}`;
}

export function bearer(request) {
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '');
  return m ? m[1] : '';
}
