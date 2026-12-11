// Turns Lightroom exports in ./photos into web-ready images + data/photos.json.
//
//   photos/
//     01-kyoto-spring/          <- one folder per album; the number sets the order
//       album.json              <- optional: {"title": "kyoto, spring", "note": "...", "camera": "Minolta XD-11"}
//       DSC_0012.jpg ...        <- export straight from Lightroom (any size, sRGB JPEG)
//
// Run:  npm run photos
//
// Exposure (aperture, shutter, ISO, focal length) and captions are read from
// each file's metadata. In Lightroom, type a caption in Metadata > Caption and
// make sure the export's Metadata setting includes it ("All Metadata" or
// "All Except Camera Raw Info"). Photos are shown in capture-time order unless
// you prefix filenames with numbers (01-, 02-, ...), which then wins.

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import exifr from 'exifr';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(ROOT, 'photos');
const OUT = path.join(ROOT, 'img');
const DATA = path.join(ROOT, 'data', 'photos.json');
const SIZES = { full: 2000, thumb: 480, zoom: 3600 };
const QUALITY = { full: 84, thumb: 76, zoom: 80 };
const IMG_EXT = /\.(jpe?g|png|webp|tiff?)$/i;

const slugify = (s) => s.toLowerCase().replace(/^\d+[-_ ]*/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const titleFrom = (dir) => dir.replace(/^\d+[-_ ]*/, '').replace(/[-_]+/g, ' ').trim();

function shutter(t) {
  if (!t) return null;
  if (t >= 1) return `${Math.round(t * 10) / 10}s`;
  return `1/${Math.round(1 / t)}`;
}

function textOf(v) {
  if (!v) return null;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'object') return textOf(v.value ?? v['x-default'] ?? Object.values(v)[0]);
  return String(v);
}

async function readMeta(file) {
  let m = {};
  try {
    // Pass a buffer, not a path: exifr's file reader breaks on newer Node versions.
    m = (await exifr.parse(await fs.readFile(file), { tiff: true, exif: true, iptc: true, xmp: true })) || {};
  } catch (e) {
    console.warn(`  could not read metadata from ${path.basename(file)}: ${e.message}`);
  }
  return {
    aperture: m.FNumber ? `F${Number(m.FNumber).toFixed(1).replace(/\.0$/, '')}` : null,
    shutter: shutter(m.ExposureTime),
    iso: m.ISO ? `ISO ${m.ISO}` : null,
    focal: m.FocalLengthIn35mmFormat ? `${m.FocalLengthIn35mmFormat}MM` : m.FocalLength ? `${Math.round(m.FocalLength)}MM` : null,
    camera: m.Model ? String(m.Model).trim() : null,
    taken: m.DateTimeOriginal ? new Date(m.DateTimeOriginal).toISOString() : null,
    title: textOf(m.title) || textOf(m.ObjectName) || null,
    caption: textOf(m.description) || textOf(m.Caption) || textOf(m.ImageDescription) || null,
  };
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function main() {
  if (!(await exists(SRC))) {
    console.error('No ./photos folder yet. Create photos/01-album-name/ and drop your Lightroom exports in it.');
    process.exit(1);
  }
  const dirs = (await fs.readdir(SRC, { withFileTypes: true }))
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();

  const albums = [];
  const keep = new Set();

  for (const dir of dirs) {
    const albumPath = path.join(SRC, dir);
    let info = {};
    if (await exists(path.join(albumPath, 'album.json'))) {
      info = JSON.parse(await fs.readFile(path.join(albumPath, 'album.json'), 'utf8'));
    }
    const slug = slugify(dir);
    const files = (await fs.readdir(albumPath)).filter((f) => IMG_EXT.test(f) && !f.startsWith('.'));
    if (!files.length) continue;

    const photos = [];
    for (const f of files) {
      const src = path.join(albumPath, f);
      const base = slugify(path.parse(f).name) || 'photo';
      const outDir = path.join(OUT, slug);
      await fs.mkdir(outDir, { recursive: true });
      // full: what the viewer shows. thumb: contact sheet. zoom: a larger copy
      // that the site only downloads when someone zooms in.
      const outs = Object.fromEntries(Object.entries(SIZES).map(([kind, size]) => {
        const name = `${base}-${kind}.jpg`;
        return [kind, { name, path: path.join(outDir, name), size }];
      }));
      for (const o of Object.values(outs)) keep.add(o.path);

      // Only re-encode a copy when it's missing or the export is newer.
      const srcStat = await fs.stat(src);
      const img = sharp(src).rotate();
      for (const [kind, o] of Object.entries(outs)) {
        const fresh = (await exists(o.path)) && (await fs.stat(o.path)).mtimeMs >= srcStat.mtimeMs;
        if (fresh) continue;
        await img.clone().resize({ width: o.size, height: o.size, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: QUALITY[kind], mozjpeg: true }).toFile(o.path);
      }
      const fullPath = outs.full.path;
      const { width, height } = await sharp(fullPath).metadata();
      const meta = await readMeta(src);
      photos.push({
        file: f,
        src: `img/${slug}/${outs.full.name}`,
        thumb: `img/${slug}/${outs.thumb.name}`,
        zoom: `img/${slug}/${outs.zoom.name}`,
        w: width,
        h: height,
        ...meta,
        camera: meta.camera || info.camera || null,
      });
    }

    const numbered = photos.some((p) => /^\d/.test(p.file));
    photos.sort((a, b) =>
      numbered || !a.taken || !b.taken ? a.file.localeCompare(b.file, undefined, { numeric: true }) : a.taken.localeCompare(b.taken));

    albums.push({
      slug,
      title: info.title || titleFrom(dir),
      note: info.note || null,
      place: info.place || null, // optional [lat, lon] for the landing map
      photos: photos.map(({ file, ...p }) => p),
    });
    console.log(`  ${slug}: ${photos.length} photos`);
  }

  // Remove web copies of photos that were deleted from ./photos.
  if (await exists(OUT)) {
    for (const d of await fs.readdir(OUT)) {
      for (const f of await fs.readdir(path.join(OUT, d))) {
        const p = path.join(OUT, d, f);
        if (!keep.has(p)) await fs.rm(p);
      }
      if (!(await fs.readdir(path.join(OUT, d))).length) await fs.rmdir(path.join(OUT, d));
    }
  }

  await fs.mkdir(path.dirname(DATA), { recursive: true });
  await fs.writeFile(DATA, JSON.stringify({ generated: new Date().toISOString(), albums }, null, 2));
  const total = albums.reduce((n, a) => n + a.photos.length, 0);
  console.log(`Done: ${albums.length} albums, ${total} photos -> data/photos.json`);
}

main().catch((e) => { console.error(e); process.exit(1); });
