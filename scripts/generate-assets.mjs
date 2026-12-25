/**
 * Generates PWA icons (from an inline SVG via sharp) and the DukaanOS alert chime.
 * Run: npm run assets --workspace client
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

// ----------------------------------------------------------------- icons
// Storefront glyph (awning + counter + door) on the indigo primary.
const glyph = (scale = 1) => {
  const s = (n) => (n * scale + (512 - 512 * scale) / 2).toFixed(1);
  return `
  <g fill="none" stroke="#fff" stroke-width="${(28 * scale).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round">
    <path d="M${s(128)} ${s(208)} L${s(156)} ${s(136)} H${s(356)} L${s(384)} ${s(208)}"/>
    <path d="M${s(128)} ${s(208)} q${(32*scale).toFixed(1)} ${(48*scale).toFixed(1)} ${(64*scale).toFixed(1)} 0 q${(32*scale).toFixed(1)} ${(48*scale).toFixed(1)} ${(64*scale).toFixed(1)} 0 q${(32*scale).toFixed(1)} ${(48*scale).toFixed(1)} ${(64*scale).toFixed(1)} 0 q${(32*scale).toFixed(1)} ${(48*scale).toFixed(1)} ${(64*scale).toFixed(1)} 0"/>
    <path d="M${s(152)} ${s(250)} V${s(376)} H${s(360)} V${s(250)}"/>
    <path d="M${s(226)} ${s(376)} V${s(306)} H${s(286)} V${s(376)}"/>
  </g>`;
};
const icon = (rounded, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="#4F46E5"/>${glyph(scale)}</svg>`;

const outputs = [
  ['icons/icon-192.png', 192, icon(true, 1)],
  ['icons/icon-512.png', 512, icon(true, 1)],
  ['icons/maskable-512.png', 512, icon(false, 0.72)], // safe zone for adaptive masks
  ['icons/apple-touch-icon.png', 180, icon(false, 0.86)],
  ['icons/shortcut-sale.png', 96, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="24" fill="#4F46E5"/><path d="M48 28v40M28 48h40" stroke="#fff" stroke-width="9" stroke-linecap="round"/></svg>`],
  ['icons/shortcut-khata.png', 96, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="24" fill="#047857"/><path d="M26 30h18a6 6 0 0 1 6 6v32a6 6 0 0 0-6-6H26zM70 30H54a6 6 0 0 0-6 6v32a6 6 0 0 1 6-6h16z" fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round"/></svg>`],
  ['icons/shortcut-close.png', 96, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="24" fill="#B45309"/><rect x="30" y="44" width="36" height="26" rx="5" fill="none" stroke="#fff" stroke-width="6"/><path d="M38 44v-8a10 10 0 0 1 20 0v8" fill="none" stroke="#fff" stroke-width="6"/></svg>`],
];
for (const [file, size, svg] of outputs) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(root, file));
}
writeFileSync(path.join(root, 'favicon.svg'), icon(true, 1));

// ----------------------------------------------------------------- alert chime
// A distinctive rising three-note "counter bell" (G5 → D6 → G6) with a soft shimmer,
// ~0.95 s, 22.05 kHz mono 16-bit PCM WAV.
const rate = 22050;
const dur = 0.95;
const n = Math.floor(rate * dur);
const pcm = new Int16Array(n);
const notes = [
  { f: 783.99, t: 0.0 },
  { f: 1174.66, t: 0.11 },
  { f: 1567.98, t: 0.22 },
];
for (let i = 0; i < n; i++) {
  const t = i / rate;
  let v = 0;
  for (const { f, t: start } of notes) {
    const dt = t - start;
    if (dt < 0) continue;
    const env = Math.min(1, dt / 0.004) * Math.exp(-dt * 5.2);
    v += env * (Math.sin(2 * Math.PI * f * dt) + 0.32 * Math.sin(2 * Math.PI * f * 2.01 * dt) + 0.12 * Math.sin(2 * Math.PI * f * 3.02 * dt));
  }
  pcm[i] = Math.max(-1, Math.min(1, v * 0.28)) * 32767;
}
const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + pcm.byteLength, 4);
header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(rate, 24);
header.writeUInt32LE(rate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(pcm.byteLength, 40);
writeFileSync(path.join(root, 'sounds', 'dukaanos-alert.wav'), Buffer.concat([header, Buffer.from(pcm.buffer)]));
console.log('assets generated');
