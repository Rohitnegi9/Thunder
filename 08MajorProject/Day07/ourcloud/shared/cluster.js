import fs from 'node:fs';
import { PassThrough } from 'node:stream';

// The list of all storage nodes (id, zone, url)
export const NODES = JSON.parse(fs.readFileSync(new URL('./nodes.json', import.meta.url), 'utf8'));
export const zoneOf = (nodeId) => NODES.find((n) => n.id === nodeId)?.zone;

// Everything a service needs to talk to the storage nodes.
// redis: a connected node-redis client (heartbeats live there)
export function createCluster({ redis, internalToken }) {
  const nodeUrl = (nodeId) => NODES.find((n) => n.id === nodeId).url;

  // key like "aman-app/vid_1/hls/720p/part_0" → http://localhost:7004/pieces/aman-app/vid_1/hls/720p/part_0
  const pieceUrl = (nodeId, key) => `${nodeUrl(nodeId)}/pieces/${key.split('/').map(encodeURIComponent).join('/')}`;

  // ---------- Which nodes are alive? (Module 9) ----------
  // A node is alive if its heartbeat key exists (refreshed every 3 s, expires after 10 s)
  // and the monitor has not declared it dead.
  async function aliveNodes() {
    const beats = await redis.mGet(NODES.map((n) => `node:${n.id}`));
    const dead = new Set(await redis.sMembers('nodes:dead'));
    return NODES
      .map((n, i) => (beats[i] && !dead.has(n.id) ? { ...n, ...JSON.parse(beats[i]) } : null))
      .filter(Boolean);
  }

  // ---------- Single-node operations ----------
  async function put(nodeId, key, body, size, sha256) {
    const response = await fetch(pieceUrl(nodeId, key), {
      method: 'PUT',
      body,
      duplex: 'half',
      headers: { 'content-length': String(size), 'x-checksum-sha256': sha256, 'x-internal-token': internalToken },
    });
    const result = await response.json().catch(() => ({}));
    if (response.status !== 201) {
      const error = new Error(result.error || `PUT ${key} on ${nodeId} failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return nodeId;
  }

  // Read a whole file, or a byte range [start, end] (inclusive), into memory
  async function getBuffer(nodeId, key, range) {
    const headers = { 'x-internal-token': internalToken };
    if (range) headers.range = `bytes=${range[0]}-${range[1]}`;
    const response = await fetch(pieceUrl(nodeId, key), { headers, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`GET ${key} on ${nodeId}: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }

  async function remove(nodeId, key) {
    await fetch(pieceUrl(nodeId, key), { method: 'DELETE', headers: { 'x-internal-token': internalToken } })
      .catch(() => {});
  }

  // ---------- Replication (Module 8): send the same bytes to several nodes ----------
  // Stream version (for uploads): one incoming stream is copied ("tee") into one stream per node.
  function streamToNodes(nodeIds, key, stream, size, sha256) {
    return nodeIds.map((nodeId) => {
      const copy = new PassThrough();
      stream.pipe(copy);
      return put(nodeId, key, copy, size, sha256).catch((error) => {
        // This node failed: stop feeding it, or it would block the other copies
        stream.unpipe(copy);
        copy.resume();
        error.node = nodeId;
        throw error;
      });
    });
  }

  // Buffer version (for files the worker created): same bytes to several nodes
  function bufferToNodes(nodeIds, key, buffer, sha256) {
    return nodeIds.map((nodeId) => put(nodeId, key, buffer, buffer.length, sha256).catch((error) => {
      error.node = nodeId;
      throw error;
    }));
  }

  return { pieceUrl, aliveNodes, put, getBuffer, remove, streamToNodes, bufferToNodes };
}

// Wait until `need` writes succeeded (the write quorum), without waiting for the slowest one.
// Returns { ok: [nodeIds that confirmed so far], errors, all: Promise of every final result }
export function waitForQuorum(writes, need) {
  const all = Promise.allSettled(writes);
  return new Promise((resolve) => {
    const ok = [];
    const errors = [];
    let finished = false;
    const done = () => { if (!finished) { finished = true; resolve({ ok: [...ok], errors: [...errors], all }); } };

    writes.forEach((w) => w.then(
      (nodeId) => { ok.push(nodeId); if (ok.length >= need) done(); },
      (error) => { errors.push(error); if (errors.length > writes.length - need) done(); },
    ));
    if (writes.length === 0) done();
  });
}