import { Blob } from './db.js';
import { redis } from './cluster.js';
import { NODES } from '../shared/cluster.js';

// Module 9: notice dead nodes from their heartbeats, and queue repairs.
export function startMonitor({ requestCheck, log }) {
  const graceMs = Number(process.env.DEAD_AFTER_SECONDS || 30) * 1000;   // real systems: ~15 minutes
  const missingSince = new Map();

  async function queueEverythingOn(nodeId) {
    const blobs = await Blob.find({ $or: [{ nodes: nodeId }, { 'pieces.node': nodeId }] }).select('key').lean();
    for (const b of blobs) await requestCheck(b.key);
    log(`queued ${blobs.length} repair jobs for ${nodeId}`);
  }

  // Every 3 seconds: which heartbeat keys are missing?
  setInterval(async () => {
    const beats = await redis.mGet(NODES.map((n) => `node:${n.id}`));
    const dead = new Set(await redis.sMembers('nodes:dead'));

    for (const [i, node] of NODES.entries()) {
      const alive = Boolean(beats[i]);

      if (alive) {
        missingSince.delete(node.id);
        if (dead.has(node.id)) {
          await redis.sRem('nodes:dead', node.id);
          log(`${node.id} is back. It rejoins as an empty node (its old data was already rebuilt elsewhere).`);
        }
        continue;
      }
      if (dead.has(node.id)) continue;

      if (!missingSince.has(node.id)) {
        missingSince.set(node.id, Date.now());
        log(`${node.id}: heartbeat missing → no new writes go there. Waiting ${graceMs / 1000} s before repairing.`);
      } else if (Date.now() - missingSince.get(node.id) > graceMs) {
        await redis.sAdd('nodes:dead', node.id);
        log(`${node.id} declared DEAD`);
        await queueEverythingOn(node.id);
      }
    }
  }, 3000);

  // Safety net, every minute: anything with fewer than 3 copies, or a missing piece?
  setInterval(async () => {
    const dead = await redis.sMembers('nodes:dead');
    const weak = await Blob.find({
      $or: [
        { scheme: 'replica', 'nodes.2': { $exists: false } },   // fewer than 3 copies
        { scheme: 'replica', nodes: { $in: dead } },
        { scheme: 'ec', 'pieces.node': null },
        { scheme: 'ec', 'pieces.node': { $in: dead } },
      ],
    }).select('key').lean();
    for (const b of weak) await requestCheck(b.key);
    if (weak.length) log(`safety scan: ${weak.length} blobs need repair`);
  }, 60 * 1000);
}