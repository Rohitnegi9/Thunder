import express from 'express';
import { createUploadUrl, newPublicId } from '../sdk/index.js';

const app = express();
app.use(express.static('public'));   // serves public/index.html
app.use(express.json());

const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024; // Aman's own rule: 2 GB per video

// The Browser asks: "may I upload a file of this size?"
app.post('/api/upload-url', (req, res) => {
  // In a real app, FIRST check that this teacher is logged in to Aman's app.

  const fileSize = Number(req.body?.fileSize);
  if (!fileSize || fileSize > MAX_FILE_SIZE) {
    return res.status(400).json({ error: 'File size missing or larger than 2 GB' });
  }

  const publicId = newPublicId();
  const uploadUrl = createUploadUrl({
    gatewayUrl: process.env.GATEWAY_URL,
    cloudName: process.env.CLOUD_NAME,
    apiKey: process.env.API_KEY,
    apiSecret: process.env.API_SECRET,   // used here, NEVER sent to the Browser
    publicId,
    maxBytes: fileSize,                  // the URL only works for a file this size or smaller
    expiresInSeconds: 3600,              // valid for 1 hour
  });

  res.json({ publicId, uploadUrl });
});

app.listen(process.env.PORT, () => {
  console.log(`Aman's app running on http://localhost:${process.env.PORT}`);
});