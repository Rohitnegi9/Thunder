import crypto from 'node:crypto';

// The SAME function is used by Aman's server (to sign) and by our Gateway (to check).
export function createSignature(params, apiSecret) {
  const textToSign = Object.keys(params)
    .sort()
    .map((name) => `${name}=${params[name]}`)
    .join('&');
  return crypto.createHmac('sha256', apiSecret).update(textToSign).digest('hex');
}

// Creates a signed URL that lets a Browser START one upload. Runs on Aman's server only.
export function createUploadUrl({ gatewayUrl, cloudName, apiKey, apiSecret, publicId, maxBytes, expiresInSeconds = 3600 }) {
  const params = {
    cloud: cloudName,
    public_id: publicId,
    api_key: apiKey,
    max_bytes: String(maxBytes),
    expires: String(Math.floor(Date.now() / 1000) + expiresInSeconds),
  };
  const signature = createSignature({ action: 'upload', ...params }, apiSecret);
  const query = new URLSearchParams({ ...params, signature });
  return `${gatewayUrl}/uploads/start?${query}`;   // ← Module 5: the URL now STARTS an upload
}

export function newPublicId(prefix = 'vid') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}