import { Blob } from './db.js';

// Module 11: bit rot can hit data nobody reads. Slowly re-check EVERY blob, oldest-checked first.
// The actual checking is the same repair job (it verifies every fingerprint).
export function startScrubber({ requestCheck, log }) {
  const everyMinutes = Number(process.env.SCRUB_EVERY_MINUTES || 10);     // real systems: ~2 weeks
  const intervalMs = Number(process.env.SCRUB_INTERVAL_SECONDS || 5) * 1000;

  setInterval(async () => {
    const cutoff = new Date(Date.now() - everyMinutes * 60 * 1000);
    const blob = await Blob.findOne({ $or: [{ lastCheckedAt: null }, { lastCheckedAt: { $lt: cutoff } }] })
      .sort({ lastCheckedAt: 1 })
      .select('key')
      .lean();
    if (blob) {
      log(`scrubbing ${blob.key}`);
      await requestCheck(blob.key);
    }
  }, intervalMs);   // one blob at a time: users' reads always come first
}