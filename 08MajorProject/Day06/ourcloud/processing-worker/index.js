import fs from 'node:fs/promises';
import path from 'node:path';
import { Kafka } from 'kafkajs';
import { connectDb, Video } from './db.js';
import { probe, planRenditions, encodeRendition, makeThumbnail } from './ffmpeg.js';
import { measureRendition, codecsFor, buildMasterPlaylist } from './hls.js';
import { downloadOriginal, uploadFile, deletePiece } from './storage.js';

const WORK_DIR = path.resolve(process.env.WORK_DIR || './work');
const WORKER_ID = process.env.WORKER_ID || 'worker-1';
const log = (msg) => console.log(`[${WORKER_ID}] ${msg}`);

// ---------- The whole job for ONE video ----------
async function processVideo({ cloudName, publicId }) {
  // 1. CLAIM the job.
  //    UPLOADED   → normal case: nobody has started it.
  //    PROCESSING → a worker started it and crashed, so Kafka gave the job to us again. Take over.
  //    READY      → already done (a duplicate message): skip.
  const video = await Video.findOneAndUpdate(
    { cloudName, publicId, status: { $in: ['UPLOADED', 'PROCESSING'] } },
    { status: 'PROCESSING', error: null },
    { new: true },
  );
  if (!video) return log(`skip ${publicId}: already READY or unknown`);

  const workDir = path.join(WORK_DIR, cloudName, publicId);
  await fs.rm(workDir, { recursive: true, force: true });
  await fs.mkdir(workDir, { recursive: true });

  try {
    // 2. Bring the original to this machine as one file
    const original = path.join(workDir, 'original');
    log(`${publicId}: downloading ${video.totalChunks} chunks`);
    await downloadOriginal(video, original);

    // 3. Look inside it, and make a plan
    const source = await probe(original);
    const plan = planRenditions(source);
    log(`${publicId}: ${source.width}x${source.height}, ${source.duration.toFixed(1)} s → ${plan.map((q) => q.name).join(', ')}`);

    // 4. Encode + segment each quality, then measure the real result
    const renditions = [];
    for (const quality of plan) {
      const dir = path.join(workDir, 'hls', quality.name);
      await fs.mkdir(dir, { recursive: true });
      const started = Date.now();
      await encodeRendition(original, dir, quality, source);

      const measured = await measureRendition(dir);
      renditions.push({
        name: quality.name,
        width: Math.round((source.width * quality.height) / source.height / 2) * 2,
        height: quality.height,
        codecs: await codecsFor(dir, source.hasAudio),
        ...measured,
      });
      log(`${publicId}: ${quality.name} done in ${((Date.now() - started) / 1000).toFixed(1)} s, ${measured.segments} segments`);
    }

    // 5. Thumbnail + master playlist
    await makeThumbnail(original, path.join(workDir, 'thumb.jpg'), source);
    await fs.writeFile(path.join(workDir, 'hls', 'master.m3u8'), buildMasterPlaylist(renditions));

    // 6. Upload in a SAFE ORDER: segments → quality playlists → thumbnail → master LAST
    for (const r of renditions) {
      const dir = path.join(workDir, 'hls', r.name);
      const segments = (await fs.readdir(dir)).filter((f) => f.endsWith('.ts'));
      for (const seg of segments) await uploadFile(cloudName, publicId, `hls/${r.name}/${seg}`, path.join(dir, seg));
      await uploadFile(cloudName, publicId, `hls/${r.name}/index.m3u8`, path.join(dir, 'index.m3u8'));
    }
    await uploadFile(cloudName, publicId, 'thumb.jpg', path.join(workDir, 'thumb.jpg'));
    await uploadFile(cloudName, publicId, 'hls/master.m3u8', path.join(workDir, 'hls', 'master.m3u8'));

    // 7. Only now is the video READY. "status: PROCESSING" in the filter means:
    //    if another worker already finished it, we don't touch it.
    const result = await Video.updateOne(
      { _id: video._id, status: 'PROCESSING' },
      { status: 'READY', source, renditions, readyAt: new Date() },
    );
    if (result.modifiedCount === 0) return log(`${publicId}: another worker already finished it`);
    log(`${publicId}: READY`);

    // 8. Our decision: delete the original chunks once the video is READY
    for (let n = 0; n < video.totalChunks; n++) await deletePiece(cloudName, publicId, `chunk_${n}`);
  } catch (error) {
    log(`${publicId}: FAILED: ${error.message}`);
    // Never turn a READY video into FAILED (another worker may have finished it meanwhile)
    await Video.updateOne({ _id: video._id, status: 'PROCESSING' }, { status: 'FAILED', error: error.message });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });   // clean the worker's local disk
  }
}

// ---------- Kafka: wait for "video.uploaded" messages ----------
await connectDb();

const kafka = new Kafka({ clientId: WORKER_ID, brokers: [process.env.KAFKA_BROKER] });
const consumer = kafka.consumer({ groupId: 'processing-workers', sessionTimeout: 60000 });

await consumer.connect();
await consumer.subscribe({ topic: 'video.uploaded', fromBeginning: true });
log('waiting for videos...');

await consumer.run({
  eachMessage: async ({ message, heartbeat }) => {
    const job = JSON.parse(message.value.toString());
    // Encoding can take minutes: keep telling Kafka "I'm still alive",
    // otherwise it thinks this worker died and gives the job to another one.
    const keepAlive = setInterval(() => heartbeat().catch(() => {}), 5000);
    try {
      await processVideo(job);
    } finally {
      clearInterval(keepAlive);
    }
  },
});