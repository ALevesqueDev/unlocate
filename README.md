<div align="center">

# Un~~locate~~

### Your photos know where you live.

See what your photos reveal (GPS location, date, device), then download a clean copy.<br>
Lossless. Offline. Nothing is uploaded, and the browser itself enforces it.

**[▶ Open Unlocate](https://alevesquedev.github.io/unlocate/)**

[![CI](https://github.com/ALevesqueDev/unlocate/actions/workflows/ci.yml/badge.svg)](https://github.com/ALevesqueDev/unlocate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-e5484d)](LICENSE)
![Dependencies: 0](https://img.shields.io/badge/dependencies-0-2f9e6e)
![Network access: none](https://img.shields.io/badge/network%20access-none-2f9e6e)

<img src="docs/demo.gif" alt="Unlocate checking a sample photo: a globe points at the GPS location, a red badge says High risk, the findings disappear under black bars, then the Blur option is selected" width="100%">

</div>

## Why it matters

Every photo a phone takes carries hidden data called **EXIF**. It usually includes:

- 📍 the **exact GPS location**, often precise to a few meters;
- 📅 the **date and time** the photo was taken;
- 📱 the **phone model**, and sometimes its serial number.

Post a photo of your new couch on a marketplace, send a picture of your kids' drawing, share a screenshot of your desk: if the file still carries its GPS data, anyone who downloads it can find out where it was taken. Some platforms strip this data, many websites, chats and email attachments don't.

## How to use it

1. Open **[alevesquedev.github.io/unlocate](https://alevesquedev.github.io/unlocate/)** (on your computer or your phone).
2. Drop one or more photos on the page, choose them, or paste them.
3. See what each photo reveals: a risk level, a globe pointing at the place it was taken, and every detail blacked out as it is removed.
4. Click **Download clean copy**, **Share** it straight from your phone, or get every photo at once with **Download all (.zip)**.

No account, no install, no ads. It also works without internet after your first visit.

### Options

| Option | What it does |
| --- | --- |
| **Everything** (default) | Removes all hidden data. Only the rotation is kept, so portrait photos stay upright |
| **Location only** | Removes the location, keeps the date and camera model, so photo apps still sort your pictures by date |
| **Blur location to ~1 km** | Keeps the date and camera model, and rounds the location to about 1 km: enough to tell the city, not the house |
| **Rename files** | Replaces names like `IMG_20260621_194207.jpg`, which reveal the date, with a random name |

"Location only" and "Blur" apply to JPEG photos, the format phones and cameras use. PNG and WebP files are always cleaned completely. Your options are remembered on your device, and changing one updates the photos already on the page.

## Don't trust me, check it

Most "private" tools ask you to believe them. Unlocate lets the browser prove it.

The page sets a [Content Security Policy](https://developer.mozilla.org/docs/Web/HTTP/CSP) with `connect-src 'none'` and `img-src blob: data:`. Your browser then **refuses every network request the page tries to make**: `fetch`, `XMLHttpRequest`, `sendBeacon`, WebSockets, and tracking images to any server. Even if a malicious script were injected into the page, it could not upload your photo.

That is also why the globe is drawn locally instead of using a real map: loading map tiles would send the photo's location to a map server.

To verify it yourself, open the page, press <kbd>F12</kbd>, go to the **Console** tab and type:

```js
fetch('https://example.com')
```

The browser answers with an error saying it refused to connect, because of the Content Security Policy.

## What it removes

Unlocate never re-compresses your picture. It **cuts the metadata blocks out of the file**, so every pixel stays exactly the same.

| Format | Removed | Kept |
| --- | --- | --- |
| **JPEG** | EXIF (GPS, date, device, serial number), XMP, IPTC, comments, maker data, and the **hidden extra images** some phones append after the photo (each with its own EXIF) | The image, its color profile (ICC), Adobe color information, and the rotation flag so portrait photos stay upright |
| **PNG** | Text chunks (`tEXt`, `iTXt`, `zTXt`), EXIF (`eXIf`), timestamp (`tIME`) | The image and its color chunks |
| **WebP** | `EXIF` and `XMP` chunks (and their header flags) | The image, transparency, color profile, animation |

HEIC photos (the iPhone default format) are not supported. On iPhone, choose **Settings › Camera › Formats › Most Compatible**, or share the photo as JPEG.

## How small is it?

| Part | Lines of JavaScript* |
| --- | ---: |
| `src/scrub.js` — lossless cleaner for JPEG, PNG and WebP, with its three modes | 111 |
| `src/exif.js` — EXIF reader and writer | 97 |
| `src/app.js` — the page: drop, options, results, share, downloads | 127 |
| `src/globe.js` — the wireframe globe | 44 |
| `src/zip.js` — ZIP writer for **Download all** | 31 |
| `src/sample.js` — the sample photo | 27 |
| `sw.js` — offline support | 16 |
| **Total** | **453** |

\*Excluding comments and blank lines. **Zero dependencies**: no framework, no npm package, no build step, no external font or script.

## For developers

### The core is one pure function

```js
import { scrub } from './src/scrub.js';

const { bytes, type, removed, kept, found } = scrub(new Uint8Array(fileBuffer), { mode: 'everything' });
// mode    → 'everything' | 'location' | 'blur'
// found   → { location: { lat, lon }, date, device, lens, serial, software, orientation }
// removed → ['EXIF', 'XMP', 'Hidden extra images', ...]
// kept    → what the mode wrote back, e.g. ['make', 'model', 'date']
// bytes   → the cleaned file, same pixels
```

It runs in the browser and in Node.js, never touches the DOM or the network, and throws only errors written for people (for example "This JPEG is truncated and cannot be cleaned safely").

### Details that matter

- **The hidden-image trap.** Many phones store extra pictures (depth maps, previews) after the end of the main JPEG, each with its own GPS data. Tools that only delete the first EXIF block leave those behind. Unlocate stops at the end-of-image marker, so anything appended after it is dropped.
- **Compressed data is copied, never parsed.** Inside the image data, `FF 00` and restart markers are part of the picture. The scanner skips over them, which keeps progressive JPEGs intact.
- **Rotation survives.** Removing EXIF would also remove the rotation flag and turn portrait photos sideways. Unlocate writes back a 36-byte EXIF block that contains the rotation and nothing else.
- **Options never bring secrets back.** "Location only" and "Blur" write a brand-new EXIF block with the date (as `DateTimeOriginal`, where photo apps read it), the camera model and, for Blur, a rounded location. Serial numbers, lens and software names are never written back.
- **Hostile files can't crash it.** The EXIF reader never throws on bad offsets, every loop always moves forward, and truncated files are rejected with a clear message.
- **No `innerHTML`.** Everything shown on the page, including file names, is inserted with `textContent`, so a file named `<img src=x onerror=…>` is displayed as plain text. The page also refuses to load frames.

### Run it locally

**Prerequisites:** [Node.js](https://nodejs.org/) 20 or newer (only for the dev server and the tests). There is no `.env` file; if you ever add one, never commit it (it is already in `.gitignore`).

```bash
git clone https://github.com/ALevesqueDev/unlocate.git
cd unlocate
npm start
```

Expected output:

```
Unlocate running at http://localhost:5173
```

### Tests

```bash
npm test
```

Expected output (end of the report):

```
ℹ tests 24
ℹ suites 0
ℹ pass 24
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

The suites build phone-like JPEG, PNG and WebP files byte by byte (GPS in EXIF and in XMP, comments, a color profile, a progressive scan, an extra image appended after the end) and check that every leak is gone while the picture data is untouched. They check each option, and a **fuzzing test** feeds the cleaner 3,000 corrupted or truncated files to make sure it never crashes, never hangs and only reports readable errors. The ZIP test extracts the archive with a real tool (`unzip`, or `tar.exe` on Windows) and compares the bytes; it is skipped if neither tool is installed.

### Project structure

```
unlocate/
├── index.html          # Page and Content Security Policy
├── sw.js               # Offline support (network first, cache fallback)
├── src/
│   ├── scrub.js        # Lossless metadata removal: JPEG, PNG, WebP, three modes
│   ├── exif.js         # EXIF reader (what the photo reveals) and writer
│   ├── app.js          # Drop, paste, options, results, share, downloads
│   ├── globe.js        # Wireframe globe pointing at the location
│   ├── zip.js          # ZIP writer for Download all
│   ├── sample.js       # Sample photo with a made-up location
│   └── styles.css      # Light and dark themes
├── tests/              # node:test suites, fixtures and fuzzing
├── scripts/serve.js    # Zero-dependency dev server (127.0.0.1 only)
└── .github/workflows/  # CI and GitHub Pages deployment
```

### Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| "HEIC photos are not supported" | Export the photo as JPEG, or set **Settings › Camera › Formats › Most Compatible** on iPhone |
| "This JPEG is truncated" | The file is incomplete (interrupted download or copy). Use the original |
| No **Share** button | Your browser cannot share files. Use **Download clean copy** instead |
| Blank page when opening `index.html` directly | ES modules don't load from `file://`. Run `npm start` and open http://localhost:5173 |
| `Port 5173 is already in use` | Run `PORT=5174 npm start` (PowerShell: `$env:PORT=5174; npm start`) |

### Limits, honestly

- Unlocate removes data **hidden in the file**. It cannot hide what is **visible in the picture** (a street sign, a house number, a reflection).
- Clicking **see it on a map** opens OpenStreetMap with that location. It is your choice; nothing is sent unless you click.
- A Content Security Policy cannot block a page from navigating to another address. Unlocate's code never does that with your data, and you can read all 453 lines to check.
- Tested in Chrome, on desktop and at phone width, with synthetic phone-like files and with JPEG, PNG and WebP images produced by the browser. Not yet tested on Safari.

## More tools

Free and open source, like this one.

| Tool | What it does |
| --- | --- |
| [**hotspots**](https://github.com/ALevesqueDev/hotspots) | Find where the bugs of tomorrow live: a heat map of your code from its git history |
| [**rewind**](https://github.com/ALevesqueDev/rewind) | Watch any file in your git history write itself, then export it as a GIF |
| [**codemetro**](https://github.com/ALevesqueDev/codemetro) | Your codebase as a metro map, interactive or as an SVG poster |
| [**codegraveyard**](https://github.com/ALevesqueDev/codegraveyard) | Find the dead code in your JS/TS project and visit it in a graveyard |
| [**Repopolis**](https://github.com/ALevesqueDev/repopolis) | Fly through any GitHub repository as a 3D city at night |

## License

[MIT](LICENSE) © André Levesque

If Unlocate protected one of your photos, a ⭐ helps other people find it.
