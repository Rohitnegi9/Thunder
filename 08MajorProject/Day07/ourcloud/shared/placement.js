import { ZONES } from './settings.js';

const randomItem = (list) => list[Math.floor(Math.random() * list.length)];

// "Power of two choices": pick 2 random nodes, use the emptier one.
// Fills empty nodes faster without sending EVERY write to the single emptiest node.
function pickInZone(candidates) {
  if (candidates.length === 1) return candidates[0];
  const a = randomItem(candidates);
  let b = randomItem(candidates);
  while (b === a) b = randomItem(candidates);
  return a.usedBytes <= b.usedBytes ? a : b;
}

// REPLICATION (Module 8): one node in each zone → 3 copies in 3 buildings
export function pickReplicaNodes(aliveNodes, exclude = []) {
  const chosen = [];
  for (const zone of ZONES) {
    const candidates = aliveNodes.filter((n) => n.zone === zone && !exclude.includes(n.id));
    if (candidates.length) chosen.push(pickInZone(candidates));
  }
  return chosen;
}

// ERASURE CODING (Module 10): 9 pieces, 3 per zone. Piece i belongs to zone ZONES[i % 3].
// Inside a zone, spread the 3 pieces over different nodes when possible.
export function pickEcNodes(aliveNodes, totalPieces) {
  const used = new Map(aliveNodes.map((n) => [n.id, 0]));
  const result = [];
  for (let i = 0; i < totalPieces; i++) {
    const zone = ZONES[i % ZONES.length];
    let candidates = aliveNodes.filter((n) => n.zone === zone);
    if (!candidates.length) candidates = aliveNodes;            // a whole zone is down: use any node
    if (!candidates.length) throw new Error('No storage nodes are alive');
    // the node in this zone that holds the fewest pieces of THIS part so far
    candidates.sort((p, q) => used.get(p.id) - used.get(q.id) || p.usedBytes - q.usedBytes);
    const node = candidates[0];
    used.set(node.id, used.get(node.id) + 1);
    result.push(node);
  }
  return result;
}

// A replacement node for a lost piece/copy: same zone, prefer nodes not already holding this blob
export function pickReplacement(aliveNodes, zone, holding = []) {
  const inZone = aliveNodes.filter((n) => n.zone === zone);
  const fresh = inZone.filter((n) => !holding.includes(n.id));
  const pool = fresh.length ? fresh : inZone;
  if (!pool.length) return null;
  return pool.sort((a, b) => a.usedBytes - b.usedBytes)[0];
}