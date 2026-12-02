import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { saveFile } from './saveFile.js';
import { startHeartbeat } from './heartbeat.js';

const NODE_ID = process.env.NODE_ID;
const ZONE = process.env.ZONE;
const PORT = process.env.PORT;
const DATA_DIR = path.resolve(process.env.DATA_DIR);
const log = (msg) => console.log(`[${NODE_ID}] ${msg}`);

const FILES_FOLDER = path.join(DATA_DIR, 'files'); // complete files only
const TMP_FOLDER = path.join(DATA_DIR, 'tmp');     // uploads in progress

// When the server starts, no upload can be in progress: anything in tmp/ is junk from a crash.
fs.rmSync(TMP_FOLDER, { recursive: true, force: true });
fs.mkdirSync(TMP_FOLDER, { recursive: true });
fs.mkdirSync(FILES_FOLDER, { recursive: true });

const app = express();

// Only our own services know this token.
app.use('/pieces', (req, res, next) => {
  if (req.headers['x-internal-token'] !== process.env.INTERNAL_TOKEN) {
    return res.status(401).json({ error: 'Internal access only' });
  }
  next();
});

const SAFE_NAME = /^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9]+)?$/;

// /pieces/<cloud>/<video>/<file path>   e.g. /pieces/aman-app/vid_1/hls/720p/part_0/p3
function getFilePath(req) {
  const { cloud, video, file } = req.params;
  const parts = [cloud, video, ...file];
  if (!parts.every((name) => SAFE_NAME.test(name))) return null;
  return path.join(FILES_FOLDER, ...parts);
}

app.put('/pieces/:cloud/:video/*file', async (req, res) => {
  const filePath = getFilePath(req);
  if (!filePath) return res.status(400).json({ error: 'Invalid name' });
  try {
    const result = await saveFile(req, filePath, TMP_FOLDER);
    log(`saved ${req.params.video}/${req.params.file.join('/')} (${result.size} bytes)`);
    res.status(201).json({ node: NODE_ID, ...result });
  } catch (error) {
    log(`rejected ${req.params.file.join('/')}: ${error.message}`);
    res.status(400).json({ error: error.message });
  }
});

app.get('/pieces/:cloud/:video/*file', (req, res) => {
  const filePath = getFilePath(req);
  if (!filePath) return res.status(400).json({ error: 'Invalid name' });
  res.sendFile(filePath, (error) => {
    if (error && !res.headersSent) res.status(404).json({ error: 'File not found' });
  });
});

app.delete('/pieces/:cloud/:video/*file', async (req, res) => {
  const filePath = getFilePath(req);
  if (!filePath) return res.status(400).json({ error: 'Invalid name' });
  try {
    await fs.promises.unlink(filePath);
    res.status(204).end();
  } catch {
    res.status(404).json({ error: 'File not found' });
  }
});

app.get('/health', (req, res) => res.json({ node: NODE_ID, zone: ZONE, status: 'ok' }));

app.listen(PORT, async () => {
  log(`zone ${ZONE}, http://localhost:${PORT}, data in ${DATA_DIR}`);
  await startHeartbeat({ nodeId: NODE_ID, zone: ZONE, filesFolder: FILES_FOLDER });
});