// Everything the Gateway needs to talk to the storage node, in one place.
const STORAGE = process.env.STORAGE_NODE_URL;
const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN;

// file can contain folders, e.g. "hls/360p/seg0.ts": encode each part separately
export function pieceUrl(cloud, video, file) {
  const encodedFile = file.split('/').map(encodeURIComponent).join('/');
  return `${STORAGE}/pieces/${encodeURIComponent(cloud)}/${encodeURIComponent(video)}/${encodedFile}`;
}

export async function putPiece(cloud, video, file, stream, size, sha256) {
  const response = await fetch(pieceUrl(cloud, video, file), {
    method: 'PUT',
    body: stream,
    duplex: 'half',
    headers: { 'content-length': String(size), 'x-checksum-sha256': sha256, 'x-internal-token': INTERNAL_TOKEN },
  });
  return { status: response.status, body: await response.json() };
}

export async function deletePiece(cloud, video, file) {
  await fetch(pieceUrl(cloud, video, file), {
    method: 'DELETE',
    headers: { 'x-internal-token': INTERNAL_TOKEN },
  });
}