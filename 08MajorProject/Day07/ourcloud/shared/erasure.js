// Reed-Solomon erasure coding over GF(256), with Cauchy weights (Module 10).
// Works byte position by byte position, exactly like our VIDEO example:
//   parity byte = (weight × data byte 1) XOR (weight × data byte 2) XOR ...

// ---------- Byte arithmetic that always stays 1 byte (fold pattern 285 = 0x11D) ----------
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
let x = 1;
for (let i = 0; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;                       // ×2 = shift left
  if (x & 0x100) x ^= 0x11d;     // overflow → fold back with 285
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

const mul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);
const inverse = (a) => EXP[255 - LOG[a]];

// A ready-made "multiply by c" table (256 entries), so the inner loop is one lookup
const tables = new Map();
function timesTable(c) {
  if (!tables.has(c)) {
    const t = new Uint8Array(256);
    for (let v = 0; v < 256; v++) t[v] = mul(c, v);
    tables.set(c, t);
  }
  return tables.get(c);
}

// ---------- The weights ----------
// Row i of the "generator": data piece i is itself (identity),
// parity j mixes all data with Cauchy weights 1 / (row XOR column).
function generatorRow(index, k) {
  if (index < k) return Array.from({ length: k }, (_, col) => (col === index ? 1 : 0));
  return Array.from({ length: k }, (_, col) => inverse(index ^ col));
}

// out = sum over i of (weights[i] × inputs[i]), byte by byte
function combine(weights, inputs, length) {
  const out = new Uint8Array(length);
  weights.forEach((w, i) => {
    if (w === 0) return;
    const t = timesTable(w);
    const input = inputs[i];
    for (let b = 0; b < length; b++) out[b] ^= t[input[b]];
  });
  return Buffer.from(out.buffer, out.byteOffset, out.length);
}

// ---------- ENCODE: k equal-size data pieces → m parity pieces ----------
export function encode(dataPieces, m) {
  const k = dataPieces.length;
  const length = dataPieces[0].length;
  const parity = [];
  for (let j = 0; j < m; j++) parity.push(combine(generatorRow(k + j, k), dataPieces, length));
  return parity;
}

// ---------- DECODE: any k pieces (by index) → all k data pieces ----------
// available: Map(index → Buffer), all the same length (can be just a byte RANGE of each piece)
export function decode(available, k) {
  const indexes = [...available.keys()].slice(0, k);
  if (indexes.length < k) throw new Error(`Need ${k} pieces, only ${available.size} available`);
  const length = available.get(indexes[0]).length;

  // The k×k system of equations for the pieces we have...
  const matrix = indexes.map((i) => generatorRow(i, k));
  // ...solved once (invert the matrix, Gauss-Jordan in GF(256))
  const inv = invert(matrix);

  const inputs = indexes.map((i) => available.get(i));
  return inv.map((row) => combine(row, inputs, length));
}

function invert(matrix) {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    while (pivot < n && a[pivot][col] === 0) pivot++;
    if (pivot === n) throw new Error('These pieces cannot be decoded together');
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const f = inverse(a[col][col]);
    a[col] = a[col].map((v) => mul(v, f));
    for (let row = 0; row < n; row++) {
      if (row !== col && a[row][col] !== 0) {
        const g = a[row][col];
        a[row] = a[row].map((v, j) => v ^ mul(g, a[col][j]));
      }
    }
  }
  return a.map((row) => row.slice(n));
}

// ---------- Rebuild ONE missing piece (data or parity) from any k others ----------
export function rebuildPiece(available, missingIndex, k, m) {
  const data = decode(available, k);
  if (missingIndex < k) return data[missingIndex];
  return encode(data, m)[missingIndex - k];
}