// Builds the app icons used by the PWA manifest from public/logo.png.
// Run with: node scripts/generate-pwa-icons.mjs
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const BACKGROUND = '#8c1926'; // crimson-800, the brand colour
const SOURCE = 'public/logo.png';
const OUT = 'public/icons';

await mkdir(OUT, { recursive: true });

/** Square icon with the logo centred; `fill` is how much of the square the logo's height takes. */
async function icon(size, fill, file) {
  const logoHeight = Math.round(size * fill);
  const logo = await sharp(SOURCE)
    .resize({ height: logoHeight, kernel: 'lanczos3' })
    .toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: BACKGROUND } })
    .composite([{ input: logo, gravity: 'centre' }])
    .png()
    .toFile(`${OUT}/${file}`);
  console.log('wrote', `${OUT}/${file}`);
}

await icon(192, 0.62, 'icon-192.png');
await icon(512, 0.62, 'icon-512.png');
// Maskable icons get cropped to a circle or squircle, so keep the logo inside the safe zone.
await icon(512, 0.45, 'maskable-512.png');
await icon(180, 0.6, 'apple-touch-icon.png');
await icon(32, 0.7, 'favicon-32.png');
