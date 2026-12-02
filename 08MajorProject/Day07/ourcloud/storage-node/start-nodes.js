// Starts storage nodes from ../shared/nodes.json, each as its own process.
//   node start-nodes.js          → all 9 nodes
//   node start-nodes.js B2 C1    → only B2 and C1
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const nodes = JSON.parse(fs.readFileSync(new URL('../shared/nodes.json', import.meta.url), 'utf8'));
const only = process.argv.slice(2);
const selected = only.length ? nodes.filter((n) => only.includes(n.id)) : nodes;

for (const node of selected) {
  spawn(process.execPath, ['--env-file=.env', 'index.js'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ID: node.id,
      ZONE: node.zone,
      PORT: new URL(node.url).port,
      DATA_DIR: `./data/${node.id}`,
    },
  });
}
console.log(`Started ${selected.map((n) => n.id).join(', ')}`);