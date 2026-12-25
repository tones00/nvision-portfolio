// Builds web-ready media from ./media into ./assets.
//   - unzips gallery zips into ./media-src (git-ignored)
//   - writes WebP thumbs + full-size images and assets/data/gallery.json
//   - writes home-page slideshow images and assets/data/home.json
//   - copies videos and makes poster frames
// Run: npm run media   (safe to re-run; it rebuilds everything)

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MEDIA = path.join(ROOT, 'media');
const SRC = path.join(ROOT, 'media-src');
const PUBLIC = path.join(ROOT, 'public');
const OUT_IMG = path.join(PUBLIC, 'assets/img');
const OUT_VID = path.join(PUBLIC, 'assets/video');
const OUT_DATA = path.join(PUBLIC, 'assets/data');

// ---- Config: edit titles / order / sources here -------------------------
// Each source is a zip in media/gallery-zips, a folder in media, or a single file in media.
const GALLERY = [
  { slug: 'portraits', title: 'Portraits', sources: ['zip:portaits.zip'] },
  { slug: 'automotive', title: 'Automotive', sources: ['zip:automotive.zip'] },
  { slug: 'events', title: 'Events', sources: ['zip:events.zip', 'zip:events2.zip'] },
  { slug: 'landscapes', title: 'Landscapes & Cityscapes', sources: ['zip:landscapes&cityscapes.zip'] },
  { slug: 'products', title: 'Products', sources: ['zip:products.zip'] },
];

// Home-page short galleries (max slides each). Non-zip folders/files live only here.
const HOME = [
  // `last`: file names to always put at the end of the slideshow (kept even when `max` cuts).
  {
    slug: 'portraits',
    sources: ['dir:portraits:grad'],
    max: 13,
    last: ['619754773_18055471382373968_6656986504348886254_n.jpg'], // steel wool
  },
  { slug: 'couples', sources: ['dir:couples:proposal:wedding'], max: 12 },
  { slug: 'cars', sources: ['dir:cars'], max: 12 },
  { slug: 'city', sources: ['file:snapgram.io_5qx2c9txhwnu.jpg', 'file:snapgram.io_a2s7ousx2iqu.jpg'], max: 8 },
];

const VIDEOS = [
  { out: 'hero', file: 'nsoohoo-web-landingpage.mp4' },
  { out: 'about', file: 'snapgram.io_yyrxxy6yb0t8.mp4' },
  { out: 'cars', file: 'snapgram.io_2uniootxwppx.mp4' },
];

const THUMB_W = 640;
const FULL_EDGE = 2000;
const HOME_EDGE = 1600;
// --------------------------------------------------------------------------

const IMG_RE = /\.(jpe?g|png|webp)$/i;
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.name.startsWith('.') || e.name === '__MACOSX') return [];
    return e.isDirectory() ? walk(p) : IMG_RE.test(e.name) ? [p] : [];
  });
}

function unzipOnce(zipName) {
  const dest = path.join(SRC, zipName.replace(/\.zip$/i, '').replace(/[^a-z0-9]+/gi, '-'));
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
    execFileSync('unzip', ['-qq', '-o', path.join(MEDIA, 'gallery-zips', zipName), '-d', dest]);
  }
  return dest;
}

// Short content hash, used in output file names so a changed photo gets a new URL
// (browsers cache images for a day; see public/_headers).
const hashOf = (f) => createHash('sha1').update(fs.readFileSync(f)).digest('hex');
const tag = (f) => hashOf(f).slice(0, 8);

function resolveSources(sources) {
  const files = sources.flatMap((s) => {
    const [kind, ...rest] = s.split(':');
    const name = rest.join(':');
    if (kind === 'zip') return walk(unzipOnce(name)).sort(natural);
    if (kind === 'dir') return walk(path.join(MEDIA, name)).sort(natural);
    if (kind === 'file') return [path.join(MEDIA, name)];
    throw new Error(`Unknown source ${s}`);
  });
  // Drop exact duplicates (e.g. "photo (1).jpg").
  const seen = new Set();
  return files.filter((f) => {
    const h = hashOf(f);
    if (seen.has(h)) return false;
    seen.add(h);
    return true;
  });
}

function clean(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

const rel = (p) => path.relative(PUBLIC, p).split(path.sep).join('/');

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k], k);
      }
    }),
  );
  return out;
}

async function buildGallery() {
  const categories = [];
  for (const cat of GALLERY) {
    const files = resolveSources(cat.sources);
    const thumbDir = path.join(OUT_IMG, 'gallery', cat.slug, 'thumb');
    const fullDir = path.join(OUT_IMG, 'gallery', cat.slug, 'full');
    clean(thumbDir);
    clean(fullDir);
    const photos = await pool(files, 6, async (f, i) => {
      const name = `${String(i + 1).padStart(3, '0')}-${tag(f)}.webp`;
      const img = sharp(f).rotate();
      const full = await img
        .clone()
        .resize({ width: FULL_EDGE, height: FULL_EDGE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(path.join(fullDir, name));
      await img
        .clone()
        .resize({ width: THUMB_W, withoutEnlargement: true })
        .webp({ quality: 72 })
        .toFile(path.join(thumbDir, name));
      return { thumb: rel(path.join(thumbDir, name)), full: rel(path.join(fullDir, name)), w: full.width, h: full.height };
    });
    categories.push({ slug: cat.slug, title: cat.title, count: photos.length, cover: photos[0].thumb, photos });
    console.log(`gallery/${cat.slug}: ${photos.length} photos`);
  }
  fs.writeFileSync(path.join(OUT_DATA, 'gallery.json'), JSON.stringify({ categories }));
}

// Some exports (Instagram squares) have white bars baked in, added evenly on opposite
// sides. A row/column counts as border only if it is near-pure white all the way across
// (mean >= 250 and darkest pixel >= 235), and bars must exist on BOTH opposite sides and
// be > 2% of the side. That leaves bright skies alone. A small inset drops the soft edge.
async function trimWhiteBorder(f) {
  const base = sharp(f).rotate();
  const { data, info } = await base.clone().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const lum = (x, y) => { const i = (y * W + x) * C; return (data[i] + data[i + 1] + data[i + 2]) / 3; };
  const isWhite = (vals) => { let s = 0, mn = 255; for (const v of vals) { s += v; if (v < mn) mn = v; } return s / vals.length >= 250 && mn >= 235; };
  const row = (y) => isWhite(Array.from({ length: W }, (_, x) => lum(x, y)));
  const col = (x) => isWhite(Array.from({ length: H }, (_, y) => lum(x, y)));
  let top = 0, bottom = H - 1, left = 0, right = W - 1;
  while (top < bottom && row(top)) top++;
  while (bottom > top && row(bottom)) bottom--;
  while (left < right && col(left)) left++;
  while (right > left && col(right)) right--;
  const min = 0.02;
  const vBars = top / H > min && (H - 1 - bottom) / H > min;
  const hBars = left / W > min && (W - 1 - right) / W > min;
  if (!vBars && !hBars) return base;
  const inset = 3;
  const box = {
    left: (hBars ? left : 0) + inset,
    top: (vBars ? top : 0) + inset,
    width: (hBars ? right - left + 1 : W) - inset * 2,
    height: (vBars ? bottom - top + 1 : H) - inset * 2,
  };
  console.log(`  trimmed white border: ${path.basename(f)} (${W}x${H} -> ${box.width}x${box.height})`);
  return sharp(data, { raw: { width: W, height: H, channels: C } }).extract(box);
}

async function buildHome() {
  const shows = {};
  for (const show of HOME) {
    const all = resolveSources(show.sources);
    const isLast = (f) => (show.last || []).includes(path.basename(f));
    const tail = all.filter(isLast);
    const files = [...all.filter((f) => !isLast(f)).slice(0, show.max - tail.length), ...tail];
    const dir = path.join(OUT_IMG, 'home', show.slug);
    clean(dir);
    shows[show.slug] = await pool(files, 6, async (f, i) => {
      // Name from the finished output, so any processing change also changes the URL.
      const { data, info } = await (await trimWhiteBorder(f))
        .resize({ width: HOME_EDGE, height: HOME_EDGE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
      const name = `${String(i + 1).padStart(2, '0')}-${createHash('sha1').update(data).digest('hex').slice(0, 8)}.webp`;
      fs.writeFileSync(path.join(dir, name), data);
      return { src: rel(path.join(dir, name)), w: info.width, h: info.height };
    });
    console.log(`home/${show.slug}: ${shows[show.slug].length} slides`);
  }
  fs.writeFileSync(path.join(OUT_DATA, 'home.json'), JSON.stringify(shows));
}

async function buildVideos() {
  clean(OUT_VID);
  const tmp = path.join(SRC, 'posters');
  clean(tmp);
  for (const v of VIDEOS) {
    const src = path.join(MEDIA, 'videos', v.file);
    fs.copyFileSync(src, path.join(OUT_VID, `${v.out}.mp4`));
    // macOS Quick Look renders a frame we can use as the poster.
    try {
      execFileSync('qlmanage', ['-t', '-s', '1280', '-o', tmp, src], { stdio: 'ignore' });
      await sharp(path.join(tmp, `${v.file}.png`)).webp({ quality: 75 }).toFile(path.join(OUT_VID, `${v.out}.webp`));
    } catch {
      console.warn(`No poster for ${v.file} (qlmanage unavailable)`);
    }
  }
  console.log(`videos: ${VIDEOS.length}`);
}

async function buildLogo() {
  // The source PNG has an opaque white background, so trim it and mask it to a circle.
  const trimmed = await sharp(path.join(MEDIA, 'logo.png')).flatten({ background: '#ffffff' }).trim({ threshold: 30 }).toBuffer();
  const { width, height } = await sharp(trimmed).metadata();
  const size = Math.min(width, height);
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}"/></svg>`);
  const round = await sharp(trimmed)
    .resize(size, size, { fit: 'cover' })
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
  await sharp(round).resize(240, 240).png().toFile(path.join(OUT_IMG, 'logo.png'));
  await sharp(round).resize(64, 64).png().toFile(path.join(PUBLIC, 'favicon.png'));
}

fs.mkdirSync(SRC, { recursive: true });
fs.mkdirSync(OUT_IMG, { recursive: true });
fs.mkdirSync(OUT_DATA, { recursive: true });
const only = process.argv[2]; // optional: logo | videos | home | gallery
if (!only || only === 'logo') await buildLogo();
if (!only || only === 'videos') await buildVideos();
if (!only || only === 'home') await buildHome();
if (!only || only === 'gallery') await buildGallery();
console.log('done');
