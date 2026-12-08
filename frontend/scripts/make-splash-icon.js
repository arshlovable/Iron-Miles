/**
 * One-shot: crop Iron Miles badge from icon.png onto a transparent square
 * for Android 12+ expo-splash-screen (opaque dark bg makes the native icon look tiny).
 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const root = path.join(__dirname, '..');
const srcPath = path.join(root, 'images', 'icon.png');
const outPath = path.join(root, 'images', 'splash-icon.png');

const src = PNG.sync.read(fs.readFileSync(srcPath));
const { width, height, data } = src;
const N = width * height;
const visited = new Uint8Array(N);
const queue = [];

function lum(i) {
  return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
}

function isBg(i) {
  const a = data[i + 3];
  if (a < 10) return true;
  const L = lum(i);
  const r = data[i];
  const g = data[i + 1];
  const b = data[i + 2];
  // Keep gold / bronze badge border and metallic "IRON"
  if (r > 110 && g > 80 && r - b > 18 && L > 70) return false;
  // Keep green "MILES" text
  if (g > r + 12 && g > b + 8 && g > 50) return false;
  // Outer vignette is medium gray (~130–150); badge sits on darker canvas.
  // Flood-fill from edges only, so dark truck pixels inside the hex stay.
  const neutral = Math.abs(r - g) < 30 && Math.abs(g - b) < 30 && Math.abs(r - b) < 30;
  return neutral && L < 165;
}

function enqueue(x, y) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const p = y * width + x;
  if (visited[p]) return;
  if (!isBg(p * 4)) return;
  visited[p] = 1;
  queue.push(p);
}

for (let x = 0; x < width; x++) {
  enqueue(x, 0);
  enqueue(x, height - 1);
}
for (let y = 0; y < height; y++) {
  enqueue(0, y);
  enqueue(width - 1, y);
}

while (queue.length) {
  const p = queue.pop();
  const x = p % width;
  const y = (p / width) | 0;
  enqueue(x + 1, y);
  enqueue(x - 1, y);
  enqueue(x, y + 1);
  enqueue(x, y - 1);
}

let cleared = 0;
let minX = width;
let minY = height;
let maxX = 0;
let maxY = 0;

for (let p = 0; p < N; p++) {
  const i = p * 4;
  if (visited[p]) {
    data[i + 3] = 0;
    cleared += 1;
  } else if (data[i + 3] > 10) {
    const x = p % width;
    const y = (p / width) | 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
}

if (maxX < minX) {
  throw new Error('Failed to find opaque badge pixels after background clear');
}

const pad = Math.floor(Math.max(maxX - minX, maxY - minY) * 0.06);
minX = Math.max(0, minX - pad);
minY = Math.max(0, minY - pad);
maxX = Math.min(width - 1, maxX + pad);
maxY = Math.min(height - 1, maxY + pad);

const cw = maxX - minX + 1;
const ch = maxY - minY + 1;
const side = Math.max(cw, ch);
const out = new PNG({ width: side, height: side, colorType: 6 });
const ox = Math.floor((side - cw) / 2);
const oy = Math.floor((side - ch) / 2);

for (let y = 0; y < ch; y++) {
  for (let x = 0; x < cw; x++) {
    const si = ((minY + y) * width + (minX + x)) * 4;
    const di = ((oy + y) * side + (ox + x)) * 4;
    out.data[di] = data[si];
    out.data[di + 1] = data[si + 1];
    out.data[di + 2] = data[si + 2];
    out.data[di + 3] = data[si + 3];
  }
}

fs.writeFileSync(outPath, PNG.sync.write(out));
console.log(
  JSON.stringify({
    out: outPath,
    cleared,
    side,
    content: [cw, ch],
    bbox: [minX, minY, maxX, maxY],
  }),
);
