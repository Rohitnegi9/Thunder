import express from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { requireApiKey } from '../auth.js';
import { pieceUrl } from '../storageClient.js';

export const filesRouter = express.Router();
const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN;

// DOWNLOAD any stored file, e.g. /videos/aman-app/vid_1/hls/360p/seg0.ts
// (Express 5: "*file" matches the rest of the path, as an array of parts)
filesRouter.get('/videos/:cloud/:video/*file', requireApiKey('read'), async (req, res) => {
  const { cloud, video, file } = req.params;
  const headers = { 'x-internal-token': INTERNAL_TOKEN };
  if (req.headers.range) headers.range = req.headers.range;

  try {
    const response = await fetch(pieceUrl(cloud, video, file.join('/')), { headers });
    res.status(response.status);
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const value = response.headers.get(name);
      if (value) res.setHeader(name, value);
    }
    if (!response.body) return res.end();
    await pipeline(Readable.fromWeb(response.body), res);
  } catch {
    if (!res.headersSent) res.status(502).json({ error: 'Storage node is not reachable' });
  }
});