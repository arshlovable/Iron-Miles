// One-shot: writes a clean two-tone rest-completion chime (~1.1s) to assets/sounds/rest-chime.wav.
// Usage (from frontend/): node scripts/make-rest-chime.mjs
import { writeFileSync } from 'node:fs';

const sampleRate = 22050;
const tone = (freq, seconds, amp) => {
  const n = Math.floor(sampleRate * seconds);
  const samples = new Int16Array(n);
  const fade = Math.floor(sampleRate * 0.02);
  for (let i = 0; i < n; i++) {
    let env = 1;
    if (i < fade) env = i / fade;
    else if (i > n - fade) env = (n - i) / fade;
    samples[i] = Math.round(Math.sin((2 * Math.PI * freq * i) / sampleRate) * amp * env * 32767);
  }
  return samples;
};
const silence = (seconds) => new Int16Array(Math.floor(sampleRate * seconds));
const parts = [tone(523.25, 0.46, 0.72), silence(0.08), tone(783.99, 0.55, 0.62)];
const total = parts.reduce((n, p) => n + p.length, 0);
const pcm = Buffer.alloc(total * 2);
let offset = 0;
for (const part of parts) {
  Buffer.from(part.buffer).copy(pcm, offset);
  offset += part.length * 2;
}

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + pcm.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(sampleRate, 24);
header.writeUInt32LE(sampleRate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(pcm.length, 40);

writeFileSync(new URL('../assets/sounds/rest-chime.wav', import.meta.url), Buffer.concat([header, pcm]));
console.log(`wrote rest-chime.wav: ${(pcm.length / sampleRate / 2).toFixed(2)}s, ${44 + pcm.length} bytes`);
