import crypto from 'node:crypto';
import { Blob } from './db.js';
import { cluster } from './cluster.js';
import { zoneOf } from '../shared/cluster.js';
import { pickReplacement } from '../shared/placement.js';
import { rebuildPiece } from '../shared/erasure.js';
import { ZONES, EC_DATA, EC_PARITY } from '../shared/settings.js';

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ONE job for repair AND scrubbing: "check every copy/piece of this blob, and fix what's wrong".
//   - a copy/piece on a dead node        → missing
//   - a copy/piece whose fingerprint fails → corrupt (bit rot) → treated as missing
//   - missing → recreate it on a healthy node in the SAME zone
export async function checkBlob(key, log) {
  const blob = await Blob.findOne({ key });
  if (!blob) return;
  const alive = await cluster.aliveNodes();
  const aliveIds = new Set(alive.map((n) => n.id));

  if (blob.scheme === 'replica') await checkReplica(blob, alive, aliveIds, log);
  else await checkErasureCoded(blob, alive, aliveIds, log);
}

// ---------- 3 copies (Modules 8–9) ----------
async function checkReplica(blob, alive, aliveIds, log) {
  const good = [];
  let source = null;

  for (const node of blob.nodes) {
    if (!aliveIds.has(node)) { log(`${blob.key}: copy on ${node} is gone (node down)`); continue; }
    try {
      const bytes = await cluster.getBuffer(node, blob.key);
      if (sha256(bytes) === blob.sha256) { good.push(node); source ??= bytes; }
      else log(`${blob.key}: copy on ${node} is CORRUPT (bit rot)`);
    } catch { log(`${blob.key}: could not read the copy on ${node}`); }
  }

  if (!source) {
    log(`${blob.key}: NO healthy copy left, data lost`);
    await Blob.updateOne({ _id: blob._id }, { nodes: [], lastCheckedAt: new Date() });
    return;
  }

  // One copy per zone: fill every zone that has no healthy copy
  const nodes = [...good];
  for (const zone of ZONES) {
    if (nodes.some((id) => zoneOf(id) === zone)) continue;
    const target = pickReplacement(alive, zone, nodes);
    if (!target) { log(`${blob.key}: no alive node in zone ${zone}`); continue; }
    try {
      await cluster.put(target.id, blob.key, source, source.length, blob.sha256);
      nodes.push(target.id);
      log(`${blob.key}: new copy on ${target.id} (zone ${zone})`);
    } catch (error) { log(`${blob.key}: copy to ${target.id} failed: ${error.message}`); }
  }
  await Blob.updateOne({ _id: blob._id }, { nodes, lastCheckedAt: new Date() });
}

// ---------- 5 + 4 pieces (Module 10) ----------
async function checkErasureCoded(blob, alive, aliveIds, log) {
  const healthy = new Map();   // piece index → bytes
  const broken = [];

  for (const p of blob.pieces) {
    if (!p.node || !aliveIds.has(p.node)) { broken.push(p.index); continue; }
    try {
      const bytes = await cluster.getBuffer(p.node, `${blob.key}/p${p.index}`);
      if (sha256(bytes) === p.sha256) healthy.set(p.index, bytes);
      else { log(`${blob.key}: piece ${p.index} on ${p.node} is CORRUPT (bit rot)`); broken.push(p.index); }
    } catch { broken.push(p.index); }
  }

  if (broken.length === 0) {
    await Blob.updateOne({ _id: blob._id }, { lastCheckedAt: new Date() });
    return;
  }
  if (healthy.size < EC_DATA) {
    log(`${blob.key}: only ${healthy.size} healthy pieces, need ${EC_DATA}, data lost`);
    return;
  }

  const pieces = blob.pieces.map((p) => ({ index: p.index, node: p.node, sha256: p.sha256 }));
  const holding = pieces.filter((p) => healthy.has(p.index)).map((p) => p.node);

  for (const index of broken) {
    const rebuilt = rebuildPiece(healthy, index, EC_DATA, EC_PARITY);   // read 5 pieces, calculate the 6th
    if (sha256(rebuilt) !== pieces[index].sha256) { log(`${blob.key}: rebuilt piece ${index} is wrong!`); continue; }

    const zone = ZONES[index % ZONES.length];                           // keep 3 pieces per zone
    const target = pickReplacement(alive, zone, holding);
    if (!target) { log(`${blob.key}: no alive node in zone ${zone}`); continue; }
    try {
      await cluster.put(target.id, `${blob.key}/p${index}`, rebuilt, rebuilt.length, pieces[index].sha256);
      log(`${blob.key}: rebuilt piece ${index} from 5 others → ${target.id} (zone ${zone})`);
      pieces[index].node = target.id;
      holding.push(target.id);
    } catch (error) { log(`${blob.key}: writing piece ${index} failed: ${error.message}`); }
  }
  await Blob.updateOne({ _id: blob._id }, { pieces, lastCheckedAt: new Date() });
}