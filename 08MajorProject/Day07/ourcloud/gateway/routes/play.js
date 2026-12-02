import express from 'express';
import crypto from 'node:crypto';
import { Video, Blob } from '../db.js';
import { cluster } from '../cluster.js';
import { requestCheck } from '../kafka.js';
import { decode } from '../../shared/erasure.js';
import { EC_DATA, SEGMENTS_PER_PART } from '../../shared/settings.js';

export const playRouter = express.Router();

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const M3U8 = 'application/vnd.apple.mpegurl';

// ---------- CORS: players on ANY website may read public videos ----------
playRouter.use('/play', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

// ---------- Which URL means which stored thing? ----------
// Only names our own pipeline creates are allowed (blocks path tricks like ../../).
function resolve(cloud, publicId, file) {
  const base = `${cloud}/${publicId}`;
  if (file === 'master.m3u8') return { kind: 'file', key: `${base}/hls/master.m3u8`, type: M3U8 };
  if (file === 'thumb.jpg') return { kind: 'file', key: `${base}/thumb.jpg`, type: 'image/jpeg' };

  let m = /^(\d{3,4}p)\/index\.m3u8$/.exec(file);
  if (m) return { kind: 'file', key: `${base}/hls/${m[1]}/index.m3u8`, type: M3U8 };

  m = /^(\d{3,4}p)\/seg(\d{1,6})\.ts$/.exec(file);
  if (m) {
    const n = Number(m[2]);
    const part = Math.floor(n / SEGMENTS_PER_PART);           // which part holds this segment
    return { kind: 'segment', key: `${base}/hls/${m[1]}/part_${part}`, name: `seg${n}.ts`, type: 'video/mp2t' };
  }
  return null;
}

// ---------- Read from a REPLICATED blob (Module 8) ----------
// Try the copies in random order (spreads the load). Check every answer's fingerprint (Module 11).
async function readReplica(blob, range, expectedSha) {
  const alive = new Set((await cluster.aliveNodes()).map((n) => n.id));
  const holders = blob.nodes.filter((id) => alive.has(id)).sort(() => Math.random() - 0.5);

  for (const node of holders) {
    try {
      const bytes = await cluster.getBuffer(node, blob.key, range);
      if (sha256(bytes) === expectedSha) return bytes;
      console.log(`Bit rot! ${blob.key} on ${node} does not match its fingerprint`);
    } catch { /* node unreachable: try the next copy */ }
    await requestCheck(blob.key);
  }
  throw new Error('No healthy copy is reachable');
}

// ---------- Read ONE segment from an ERASURE-CODED part (Module 10) ----------
async function readEcSegment(blob, seg) {
  const alive = new Set((await cluster.aliveNodes()).map((n) => n.id));
  const range = [seg.offset, seg.offset + seg.length - 1];
  const own = blob.pieces[seg.piece];

  // Normal read: the segment sits inside ONE data piece → one node, no calculation
  if (own.node && alive.has(own.node)) {
    try {
      const bytes = await cluster.getBuffer(own.node, `${blob.key}/p${seg.piece}`, range);
      if (sha256(bytes) === seg.sha256) return bytes;
      console.log(`Bit rot! ${blob.key}/p${seg.piece} on ${own.node}`);
    } catch { /* fall through to a degraded read */ }
  }
  await requestCheck(blob.key);

  // Degraded read: the SAME byte range from 5 other pieces → rebuild just this segment
  console.log(`Degraded read: ${blob.key} ${seg.name} (piece ${seg.piece} unavailable)`);
  const others = blob.pieces.filter((p) => p.index !== seg.piece && p.node && alive.has(p.node));
  const available = new Map();
  await Promise.all(others.map(async (p) => {
    try { available.set(p.index, await cluster.getBuffer(p.node, `${blob.key}/p${p.index}`, range)); } catch {}
  }));
  if (available.size < EC_DATA) throw new Error(`Only ${available.size} pieces reachable, need ${EC_DATA}`);

  const bytes = decode(available, EC_DATA)[seg.piece];
  if (sha256(bytes) !== seg.sha256) throw new Error('Rebuilt segment failed its fingerprint check');
  return bytes;
}

// ---------- PUBLIC playback: /play/aman-app/vid_1/master.m3u8, .../720p/seg3.ts ----------
playRouter.get('/play/:cloud/:publicId/*file', async (req, res) => {
  const { cloud, publicId } = req.params;
  const target = resolve(cloud, publicId, req.params.file.join('/'));
  if (!target) return res.status(404).json({ error: 'Not found' });

  // Only READY videos can be watched (nobody sees half-processed files)
  const video = await Video.exists({ cloudName: cloud, publicId, status: 'READY' });
  if (!video) return res.status(404).json({ error: 'Video not found or not ready' });

  const blob = await Blob.findOne({ key: target.key }).lean();
  if (!blob) return res.status(404).json({ error: 'Not found' });

  let bytes;
  try {
    if (target.kind === 'file') {
      bytes = await readReplica(blob, null, blob.sha256);
    } else {
      const seg = blob.segments.find((s) => s.name === target.name);
      if (!seg) return res.status(404).json({ error: 'Segment not found' });
      bytes = blob.scheme === 'ec'
        ? await readEcSegment(blob, seg)
        : await readReplica(blob, [seg.offset, seg.offset + seg.length - 1], seg.sha256);
    }
  } catch (error) {
    return res.status(503).json({ error: error.message });
  }

  res.set({
    'Content-Type': target.type,
    'Content-Length': bytes.length,
    // Segments never change → cache for a year. Playlists → short.
    'Cache-Control': target.type === M3U8 ? 'public, max-age=60' : 'public, max-age=31536000, immutable',
  });
  res.end(bytes);
});