import fs from 'node:fs';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// The worker is one of OUR services, so it talks to the storage node directly with the internal token.
const STORAGE = process.env.STORAGE_NODE_URL;
const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN;

function pieceUrl(cloud, video, file) {
  const encodedFile = file.split('/').map(encodeURIComponent).join('/');   // e.g. hls/360p/seg0.ts
  return `${STORAGE}/pieces/${encodeURIComponent(cloud)}/${encodeURIComponent(video)}/${encodedFile}`;
}

// Download chunk_0, chunk_1, ... IN ORDER into ONE local file, so FFmpeg can read it normally
// (and jump to the header even when it sits at the end of the file).
export async function downloadOriginal(video, toPath) {
  const out = fs.createWriteStream(toPath);
  for (let n = 0; n < video.totalChunks; n++) {
    const response = await fetch(pieceUrl(video.cloudName, video.publicId, `chunk_${n}`), {
      headers: { 'x-internal-token': INTERNAL_TOKEN },
    });
    if (!response.ok) throw new Error(`Could not read chunk_${n} (status ${response.status})`);
    await pipeline(Readable.fromWeb(response.body), out, { end: false });  // append, keep the file open
  }
  out.end();
  await new Promise((resolve, reject) => { out.on('finish', resolve); out.on('error', reject); });
}

// SHA-256 of a local file, read as a stream (never the whole file in memory)
async function fileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const piece of fs.createReadStream(filePath)) hash.update(piece);
  return hash.digest('hex');
}

// Upload one local file to the storage node (with size + checksum, like every other write)
export async function uploadFile(cloud, video, file, localPath) {
  const { size } = await fs.promises.stat(localPath);
  const response = await fetch(pieceUrl(cloud, video, file), {
    method: 'PUT',
    body: fs.createReadStream(localPath),
    duplex: 'half',
    headers: {
      'content-length': String(size),
      'x-checksum-sha256': await fileSha256(localPath),
      'x-internal-token': INTERNAL_TOKEN,
    },
  });
  if (response.status !== 201) throw new Error(`Upload of ${file} failed: ${response.status} ${await response.text()}`);
}

export async function deletePiece(cloud, video, file) {
  await fetch(pieceUrl(cloud, video, file), { method: 'DELETE', headers: { 'x-internal-token': INTERNAL_TOKEN } });
}