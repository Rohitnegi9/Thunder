import { Video, Blob } from './db.js';
import { cluster } from './cluster.js';

// Uploads nobody has touched for a while are abandoned: delete their chunks (on every node) and records.
export function startCleanupJob() {
  const idleMinutes = Number(process.env.UPLOAD_IDLE_MINUTES || 75);

  setInterval(async () => {
    const cutoff = new Date(Date.now() - idleMinutes * 60 * 1000);
    const abandoned = await Video.find({ status: 'UPLOADING', lastActivityAt: { $lt: cutoff } });

    for (const video of abandoned) {
      const chunks = await Blob.find({ cloudName: video.cloudName, publicId: video.publicId, kind: 'chunk' });
      for (const blob of chunks) {
        for (const node of blob.nodes) await cluster.remove(node, blob.key);
        await Blob.deleteOne({ _id: blob._id });
      }
      await Video.deleteOne({ _id: video._id });
      console.log(`Cleaned up abandoned upload ${video.cloudName}/${video.publicId}`);
    }
  }, 60 * 1000);
}