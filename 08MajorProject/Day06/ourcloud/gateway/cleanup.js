import { Video } from './db.js';
import { deletePiece } from './storageClient.js';

// Uploads nobody has touched for a while are abandoned: delete their chunks and their record.
export function startCleanupJob() {
  const idleMinutes = Number(process.env.UPLOAD_IDLE_MINUTES || 75);

  setInterval(async () => {
    const cutoff = new Date(Date.now() - idleMinutes * 60 * 1000);
    const abandoned = await Video.find({ status: 'UPLOADING', lastActivityAt: { $lt: cutoff } });

    for (const video of abandoned) {
      for (const chunk of video.chunks) {
        await deletePiece(video.cloudName, video.publicId, `chunk_${chunk.n}`).catch(() => {});
      }
      await Video.deleteOne({ _id: video._id });
      console.log(`Cleaned up abandoned upload ${video.cloudName}/${video.publicId}`);
    }
  }, 60 * 1000); // check once a minute
}