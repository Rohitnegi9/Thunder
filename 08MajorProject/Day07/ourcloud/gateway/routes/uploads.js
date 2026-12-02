import express from 'express';
import crypto from 'node:crypto';
import { Video, Blob } from '../db.js';
import { safeEqual } from '../crypto.js';
import { checkUploadSignature } from '../signature.js';
import { cluster } from '../cluster.js';
import { publish, requestCheck } from '../kafka.js';
import { waitForQuorum } from '../../shared/cluster.js';
import { pickReplicaNodes } from '../../shared/placement.js';
import { WRITE_QUORUM } from '../../shared/settings.js';

export const uploadsRouter = express.Router();

const CHUNK_SIZE = Number(process.env.CHUNK_SIZE_MB || 10) * 1024 * 1024;

// ---------- CORS: the Browser (on Aman's site) talks to these routes directly ----------
uploadsRouter.use('/uploads', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Upload-Token, X-Checksum-SHA256');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

// ---------- Helpers ----------
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// Size of chunk n: every chunk is CHUNK_SIZE, except the last one (whatever is left)
function expectedChunkSize(video, n) {
  const isLast = n === video.totalChunks - 1;
  return isLast ? video.totalSize - video.chunkSize * (video.totalChunks - 1) : video.chunkSize;
}

// Finds the upload and checks its secret token. Used by every route after START.
async function loadUpload(req, res) {
  const { cloud, publicId } = req.params;
  const video = await Video.findOne({ cloudName: cloud, publicId });
  const token = req.headers['x-upload-token'] || '';

  // Same answer for "no such upload" and "wrong token": don't reveal which uploads exist
  if (!video || !safeEqual(sha256(token), video.uploadTokenHash)) {
    res.status(401).json({ error: 'Unknown upload or wrong upload token' });
    return null;
  }
  return video;
}

// Which chunk numbers are still missing?
function missingChunks(video) {
  const received = new Set(video.chunks.map((c) => c.n));
  const missing = [];
  for (let n = 0; n < video.totalChunks; n++) if (!received.has(n)) missing.push(n);
  return missing;
}

// ---------- 1. START: claim the public_id, get a secret upload token ----------
uploadsRouter.post('/uploads/start', express.json(), async (req, res) => {
  const check = await checkUploadSignature(req.query);
  if (!check.ok) return res.status(check.status).json({ error: check.error });

  const totalSize = Number(req.body?.totalSize);
  if (!totalSize || totalSize < 1) return res.status(400).json({ error: 'totalSize is required' });
  if (totalSize > Number(req.query.max_bytes)) {
    return res.status(413).json({ error: `File is ${totalSize} bytes, this URL allows at most ${req.query.max_bytes}` });
  }

  const uploadToken = crypto.randomBytes(32).toString('base64url');
  const totalChunks = Math.ceil(totalSize / CHUNK_SIZE);

  try {
    await Video.create({
      cloudName: req.query.cloud,
      publicId: req.query.public_id,
      totalSize,
      chunkSize: CHUNK_SIZE,
      totalChunks,
      uploadTokenHash: sha256(uploadToken),
      lastActivityAt: new Date(),
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'This upload was already started' });
    throw error;
  }

  res.status(201).json({
    cloudName: req.query.cloud,
    publicId: req.query.public_id,
    uploadToken,
    chunkSize: CHUNK_SIZE,
    totalChunks,
  });
});

// ---------- 2. CHUNK: upload chunk number n ----------
uploadsRouter.put('/uploads/:cloud/:publicId/chunks/:n', async (req, res) => {
  const video = await loadUpload(req, res);
  if (!video) return;
  if (video.status !== 'UPLOADING') return res.status(409).json({ error: 'This upload is already complete' });

  const n = Number(req.params.n);
  if (!Number.isInteger(n) || n < 0 || n >= video.totalChunks) {
    return res.status(400).json({ error: `Chunk number must be 0 to ${video.totalChunks - 1}` });
  }

  const checksum = req.headers['x-checksum-sha256'];
  if (!checksum) return res.status(400).json({ error: 'X-Checksum-SHA256 header is required' });

  const size = Number(req.headers['content-length']);
  const expected = expectedChunkSize(video, n);
  if (size !== expected) {
    return res.status(400).json({ error: `Chunk ${n} must be ${expected} bytes, got ${size}` });
  }

  // A retry of a chunk we already have: same bytes → fine, different bytes → refuse
  const already = video.chunks.find((c) => c.n === n);
  if (already) {
    if (already.sha256 === checksum) return res.json({ chunk: n, status: 'already received' });
    return res.status(409).json({ error: `Chunk ${n} was already received with different content` });
  }

  // Module 8: choose 3 nodes, one in each zone (power of two choices inside each zone)
  const targets = pickReplicaNodes(await cluster.aliveNodes());
  if (targets.length < WRITE_QUORUM) {
    return res.status(503).json({ error: 'Not enough storage nodes are alive' });
  }

  // Stream the SAME bytes to all of them at once, and reply after 2 of 3 confirm (write quorum)
  const key = `${video.cloudName}/${video.publicId}/chunk_${n}`;
  const writes = cluster.streamToNodes(targets.map((t) => t.id), key, req, size, checksum);
  const { ok, errors, all } = await waitForQuorum(writes, WRITE_QUORUM);

  if (ok.length < WRITE_QUORUM) {
    const rejected = errors.find((e) => e.status === 400);   // a node said: wrong size or checksum
    return res.status(rejected ? 400 : 502).json({ error: rejected ? rejected.message : 'Could not store enough copies' });
  }

  // Record WHERE the chunk really landed (only nodes that confirmed)
  await Blob.updateOne(
    { key },
    {
      $setOnInsert: { cloudName: video.cloudName, publicId: video.publicId, kind: 'chunk', scheme: 'replica', size, sha256: checksum },
      $addToSet: { nodes: { $each: ok } },
    },
    { upsert: true },
  );

  // Record that this chunk arrived, only if no parallel request recorded it first
  await Video.updateOne(
    { _id: video._id, 'chunks.n': { $ne: n } },
    { $push: { chunks: { n, size, sha256: checksum } }, $set: { lastActivityAt: new Date() } },
  );

  // The slowest copy finishes (or fails) AFTER we replied. Record it, or ask for a repair.
  all.then(async (results) => {
    const late = results.filter((r) => r.status === 'fulfilled' && !ok.includes(r.value)).map((r) => r.value);
    if (late.length) await Blob.updateOne({ key }, { $addToSet: { nodes: { $each: late } } });
    if (results.some((r) => r.status === 'rejected') || targets.length < 3) await requestCheck(key);
  }).catch(() => {});

  res.status(201).json({ chunk: n, status: 'received' });
});

// ---------- 3. STATUS: "what do you already have?" (resume) and, later, "is it ready?" ----------
uploadsRouter.get('/uploads/:cloud/:publicId', async (req, res) => {
  const video = await loadUpload(req, res);
  if (!video) return;

  res.json({
    status: video.status,
    totalChunks: video.totalChunks,
    chunkSize: video.chunkSize,
    received: video.chunks.map((c) => c.n).sort((a, b) => a - b),
    missing: video.status === 'UPLOADING' ? missingChunks(video) : [],
    renditions: (video.renditions || []).map((r) => r.name),
    error: video.error,
  });
});

// ---------- 4. COMPLETE: every chunk is here → UPLOADED ----------
uploadsRouter.post('/uploads/:cloud/:publicId/complete', async (req, res) => {
  const video = await loadUpload(req, res);
  if (!video) return;
  if (video.status !== 'UPLOADING') return res.json({ status: video.status });

  const missing = missingChunks(video);
  if (missing.length > 0) {
    return res.status(409).json({ error: 'Some chunks are still missing', missing });
  }

  await Video.updateOne({ _id: video._id }, { status: 'UPLOADED' });
  await publish('video.uploaded', video.publicId, { cloudName: video.cloudName, publicId: video.publicId });

  console.log(`Upload complete: ${video.cloudName}/${video.publicId} → sent to processing`);
  res.json({ status: 'UPLOADED', publicId: video.publicId });
});