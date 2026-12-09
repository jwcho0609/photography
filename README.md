# Joe — photographs

A small static site in the "Viewfinder" style: one photo at a time inside viewfinder
corners, the exposure readout underneath, and a hold-to-linger mode that fades
everything away except the photo and its caption.

No framework and no build step for the site itself. It's three files
(`index.html`, `styles.css`, `app.js`) plus your photos.

## One-time setup

1. Install [Node.js](https://nodejs.org) (LTS).
2. In this folder, run `npm install`.

## Adding photos from Lightroom

1. In Lightroom, put a caption on any photo you want a story for:
   **Library › Metadata panel › Caption**. The **Title** field shows up as a
   small amber line above the caption, which is nice for a place or time.
2. Select the photos and **File › Export** with:
   - **Export To:** a folder inside this project, `photos/<number>-<album-name>/`,
     for example `photos/01-kyoto-spring/`. The number sets the album order and
     is hidden on the site.
   - **File Settings:** JPEG, quality 85–90, sRGB.
   - **Image Sizing:** long edge 2400 px or larger (the script resizes for the web).
   - **Metadata:** "All Metadata" or "All Except Camera Raw Info". This keeps the
     aperture, shutter, ISO, focal length and your caption.

   Tip: save that as an export preset, so each new album is two clicks.
3. Run `npm run photos`. It makes web-sized copies in `img/` and writes
   `data/photos.json`. Only new or re-exported photos are re-processed, and
   photos you delete from `photos/` are removed from the site.
4. Run `npm run preview` and open http://localhost:4321 to check it.

Photos are shown in the order they were taken. To set your own order, start
the filenames with numbers (`01-`, `02-`…) using Lightroom's filename template.

### Film scans

Scans from the XD-11 have no exposure data, so the readout shows the camera
name instead. Add an `album.json` in the album folder to set that and more:

```json
{ "title": "people i know", "note": "XD-11 on Portra 400", "camera": "XD-11" }
```

- `title` replaces the folder name in the menu.
- `note` appears next to the title on the contact sheet.
- `camera` is used for photos that don't carry their own camera info.

## Editing your words

- **About** and **contact** text live in `index.html` (search for `view-about`
  and `view-contact`). Put your real email and links there.
- Colors are at the top of `styles.css`. `--accent` is the amber.

## Keys

| Key | Does |
| --- | --- |
| ← → | previous / next |
| hold Space | linger: everything but the photo and caption fades |
| Z, or scroll | zoom into the photo (move the mouse to look around; click or Esc to zoom out) |
| G | contact sheet of the album |
| Esc | step back: photo → album contact sheet → landing page |

On a phone: swipe to move, press and hold to linger, pinch to zoom.

## Publishing

What gets uploaded: `index.html`, `styles.css`, `app.js`, `img/`, `data/`.
The `photos/` folder (your full-size exports) and `node_modules/` stay local.
