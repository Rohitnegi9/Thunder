import { ApiKey } from './db.js';
import { decrypt, safeEqual } from './crypto.js';
import { createSignature } from '../sdk/index.js';

const SAFE_ID = /^[a-zA-Z0-9_-]{1,100}$/;

// Checks a signed upload URL. Returns { error, status } if it's bad, or { ok: true } if it's good.
export async function checkUploadSignature(query) {
  const { cloud, public_id, api_key, max_bytes, expires, signature } = query;

  if (!cloud || !public_id || !api_key || !max_bytes || !expires || !signature) {
    return { status: 400, error: 'This upload URL is incomplete' };
  }
  if (!SAFE_ID.test(public_id)) {
    return { status: 400, error: 'Invalid public_id' };
  }
  if (Date.now() / 1000 > Number(expires)) {
    return { status: 401, error: 'This upload URL has expired' };
  }

  const key = await ApiKey.findOne({ apiKey: api_key });
  if (!key || key.status !== 'active' || key.cloudName !== cloud) {
    return { status: 401, error: 'Invalid upload URL' };
  }
  if (!['admin', 'upload'].includes(key.role)) {
    return { status: 403, error: `A "${key.role}" key cannot sign uploads` };
  }

  const expected = createSignature(
    { action: 'upload', cloud, public_id, api_key, max_bytes, expires },
    decrypt(key.secretEncrypted),
  );
  if (!safeEqual(signature, expected)) {
    return { status: 401, error: 'Invalid signature: the URL was changed' };
  }

  return { ok: true };
}