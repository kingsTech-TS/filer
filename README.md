<div align="center">

# Filer

**Every file tool. One place.**

Convert documents, media and spreadsheets, edit, sign and secure PDFs, remove photo backgrounds, add or remove watermarks,<br />
optimize, resize and blur images, make memes, pick colors, build gradients, inspect SVGs safely, zip and unzip files,<br />
generate favicons, and turn links into QR codes, all in the browser.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)

[Live app](https://filer-flame.vercel.app) · [API](https://filer-api.onrender.com/docs)

</div>

<br />

## Contents

- [Features](#features)
- [Pages](#pages)
- [Support (Buy me a coffee)](#support-buy-me-a-coffee)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Project structure](#project-structure)
- [Backend endpoints](#backend-endpoints)
- [Deployment](#deployment)

## Features

| Tool                  | What it does                                                                                     |
| :-------------------- | :----------------------------------------------------------------------------------------------- |
| **Convert**           | Converts 21 input types (PDF, Word, PowerPoint, Excel, CSV, images, audio and video). The output formats offered are loaded live for each file. |
| **PDF Tools**         | 19 PDF tools in one place. **Organize:** merge (drag to order), split by ranges, every page or every N pages, extract, reorder (drag the page thumbnails), delete, and keep odd or even pages. **Optimize:** compress (3 levels) and resize pages to A4, Letter, A3, A5 or Legal. **Edit:** annotate (highlight, underline, strike out, draw, comments and typed text, as real PDF annotations) and sign (draw, type or upload a signature, then drag and resize it on any page). **Document info:** view and edit title, author and other info, or strip all metadata. **Security:** protect with a password (AES-256) and choose what's allowed, unlock, or change the password. **Inspect:** word count with reading time and per-page counts, fonts (embedded or substituted), attachments (download them) and image color spaces. Pages are previewed in the browser with pdf.js; password-protected PDFs ask for the password first. The PDF you open stays open across the tools, and any result can be opened in the next tool ("Keep working on the result"). |
| **Remove background** | Cuts the subject out of a PNG, JPG or WEBP photo and returns a transparent PNG with a preview.   |
| **Watermark**         | **Add:** put text (built-in fonts or your own .ttf/.otf/.woff/.woff2 font, color, bold, shadow) or your logo (PNG, JPG, WebP or SVG) on a photo. Drag it to move it, drag its corner or use the slider to resize it, and set opacity, rotation and one of 9 positions. **Remove:** paint over a watermark, logo, text or date stamp with a brush or a box; the API fills it in by copying real texture from around the mark (patch fill), uploading only that area. Either way, download pastes just the changed pixels into your original file, keeping its compression, color profile and camera info. If the server can't be reached within 45 seconds, the browser does the work and saves the whole image. |
| **Optimize**          | Shrinks images (PNG, JPG, WEBP, GIF, BMP, TIFF) with a quality slider, optional max size (4K, 1920, 1280) and conversion to JPG, PNG or WebP. Removes camera and GPS data unless asked to keep it. Shows how much space was saved and a before/after slider. |
| **Resize**            | Resizes or upscales images by scale (0.25×–4×) or to an exact width and height, with an aspect-ratio lock and crop, fit or stretch options. Enlarged images are sharpened (auto, low, medium or high) to stay crisp. Shows the output size before you start, and a before/after slider. |
| **Blur Image**        | Blurs a whole image for backgrounds and wallpapers, with presets (soft to heavy), a strength slider and optional darkening for text on top. The live preview matches the download: the blur is sized to the picture, and its edges stay solid instead of fading. |
| **Meme Maker**        | Classic outlined top and bottom text, or white caption bars, in Anton, Oswald, Bangers or Comic Neue, with size, colors and ALL CAPS. Long text wraps and shrinks to fit. The preview is drawn with the same measurements as the server, so line breaks match the download. |
| **Color Picker**      | Saturation/brightness square with hue and opacity bars (mouse, touch or keyboard), editable HEX, RGB, HSL and HSV that each update the color (CSS names work too), CMYK, WCAG contrast on white and black, harmonies, tints and shades, a screen eyedropper (Chrome and Edge), and picking from an uploaded photo plus its main colors. |
| **Gradients** ⭐       | Linear, radial and conic gradients with a live preview, a direction dial, a draggable center, a stop bar (click to add, drag to move, any color with opacity), presets, random and reverse. Copy the CSS, or download a PNG, JPG or WebP (HD, 4K, square, story or custom, up to 8000px) that matches the CSS exactly. Featured in the workspace spotlight and on the homepage. |
| **SVG Viewer**        | Upload or paste an SVG. It's cleaned on the server first (scripts, event handlers, embedded HTML and outside links removed; entity attacks refused), then shown as a plain picture with zoom and clear/light/dark backgrounds. Lists what was removed, its size and viewBox, element counts, colors (click to copy), fonts and warnings; shows the clean code; downloads the clean SVG or a PNG at 1×, 2× or 4×. |
| **Zip**               | Bundles up to 50 files of any type into one `.zip` with a custom name.                           |
| **Unzip**             | Lists every file inside a `.zip` or `.rar`, with its folder path, and downloads them one at a time. |
| **Favicon**           | Builds a full favicon pack (ICO, PNG sizes, Apple and Android icons, manifest and `<head>` HTML) from text, an emoji or an image. Text can use any Google Font or an uploaded font file (TTF, OTF, TTC, WOFF, WOFF2). Includes a live light/dark preview. |
| **QR Code**           | Turns a link into a QR code (PNG and SVG), with a live preview. Can shorten the link first with TinyURL, or just make a short link. See [QR code styling](#qr-code-styling) below. |

### QR code styling

| Option           | Choices                                                                                     |
| :--------------- | :------------------------------------------------------------------------------------------ |
| Pattern          | Square, Rounded, Dots, Classy, Diamond, Pixels, Vertical, Horizontal, Lines, Radial, Sketch |
| Corners          | Square, Rounded, Circle, Leaf, Sketch                                                       |
| Background shape | Square or Rounded                                                                           |
| Frame            | None or Brackets (corner brackets around the code)                                         |
| Middle           | Nothing, a **logo** (PNG, JPG, WEBP, GIF or BMP) or **text** (up to 20 characters)               |
| Size of middle   | Small, Medium or Large                                                                      |
| Colors           | Any dot and background color, including a transparent background                          |
| Output           | 256, 512, 1024 or 2048 px, margin, and error correction                                     |

Text in the middle is drawn big and bold across the code, cut into the pattern with an outline in the background color. Text with spaces that's longer than 8 characters splits onto two lines (for example "LOOK / AGAIN").

Codes with a logo or text always use the highest error correction (H) so they still scan. Text is limited to 30% of the code's height and is shrunk if it would cover more than 12% of the code. Those limits were chosen by scan-testing thousands of combinations.

After a code is made, the app warns if the colors have too little contrast, or if the size is too small for a long link.

All tools share:

- **Real upload and download progress.** Uploads report their percentage while sending, and downloads are streamed so their progress can be shown.
- **Animated stages.** Each tool has its own loader and an Upload → Process → Download step tracker.
- **Checks before uploading.** Unsupported file types and files over 25 MB are rejected in the browser, and the backend's own error messages are shown when something fails.
- **Reduced motion.** Animations turn off when the user's system asks for reduced motion.
- **Light and dark themes.** The site starts in light mode. The theme switch changes it and remembers the choice.
- **Phone-friendly navigation.** On phones, a floating dock at the bottom switches tools: tap the arrows, swipe it, or open the full list. On the homepage, a dock appears once you scroll and jumps between sections.

## Pages

| Route          | What's there                                                                                       |
| :------------- | :------------------------------------------------------------------------------------------------- |
| `/`            | Homepage: hero, the tools, how it works, and a call to action                                      |
| `/get-started` | The workspace: tool list, the active tool, recommended tools and supported formats. Open a tool directly with `?tool=` (for example `/get-started?tool=qr`), and a PDF tool with `&pdf=` (for example `/get-started?tool=pdf&pdf=merge`). |
| `/coffee`      | The "Buy me a coffee" page                                                                         |

## Support (Buy me a coffee)

Visitors can support Filer by bank transfer. Clicking any "Buy me a coffee" button opens a pop-up with the account name, bank and account number, plus a button that copies the account number.

The button appears in three places:

- **Get Started:** a round floating button in the bottom-right corner that bounces now and then. On phones it sits just above the tool dock.
- **The `/coffee` page:** the big button in the middle.
- **The homepage:** the header and footer link to the `/coffee` page.

The bank details live in one place, [`lib/support.ts`](lib/support.ts). The cup icon is `public/coffee.png`, a cutout with a transparent background.

## Tech stack

| Area      | Choice                                                             |
| :-------- | :----------------------------------------------------------------- |
| Framework | [Next.js 16](https://nextjs.org) (App Router) with React 19         |
| Language  | TypeScript                                                         |
| Styling   | Tailwind CSS 4, using the [Geist](https://vercel.com/font) font    |
| Icons     | [lucide-react](https://lucide.dev)                                 |
| PDF       | [pdf.js](https://mozilla.github.io/pdf.js/) (`pdfjs-dist`) for page previews; the editing happens in filer-api |
| Backend   | [filer-api](https://filer-api.onrender.com/docs), a FastAPI service that uses CloudConvert and remove.bg |

## Getting started

**Requirements:** Node.js 20 or newer, and npm.

```bash
# 1. Install dependencies
npm install

# 2. Point the app at the API (see below)
echo "NEXT_PUBLIC_API_URL=https://filer-api.onrender.com" > .env

# 3. Start the dev server
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

| Script          | Description                      |
| :-------------- | :------------------------------- |
| `npm run dev`   | Start the development server     |
| `npm run build` | Create a production build        |
| `npm run start` | Serve the production build       |
| `npm run lint`  | Run ESLint                       |

> [!NOTE]
> The API is hosted on Render's free tier, so the first request after a quiet period can take up to a minute while the server starts. The app shows a friendly message if a request fails during that time.

## Environment variables

Create a `.env` file in the project root. Every variable is optional.

| Variable                       | Default                          | Description                                     |
| :----------------------------- | :------------------------------- | :---------------------------------------------- |
| `NEXT_PUBLIC_API_URL`          | `https://filer-api.onrender.com` | Base URL of the backend API                     |
| `NEXT_PUBLIC_MAX_FILE_SIZE_MB` | `25`                             | Per-file upload limit. Keep in sync with the API. |
| `NEXT_PUBLIC_MAX_ZIP_FILES`    | `50`                             | Maximum number of files per zip. Keep in sync with the API. |

> [!TIP]
> To work against a local backend, put `NEXT_PUBLIC_API_URL=http://localhost:8000` in `.env.local`. Next.js reads env files only when it starts, so restart the dev server after changing them.

## Project structure

```text
filer/
├── app/
│   ├── globals.css          # Theme tokens and animation keyframes
│   ├── layout.tsx           # Fonts, metadata and theme provider
│   ├── page.tsx             # Homepage
│   ├── get-started/page.tsx # Workspace with all the tools
│   └── coffee/page.tsx      # "Buy me a coffee" page
├── components/
│   ├── tools/
│   │   ├── convert-tool.tsx # Convert and Remove background
│   │   ├── image-tool.tsx   # Optimize and Resize, with before/after slider
│   │   ├── watermark-tool.tsx # Watermark: switches between Remove and Add
│   │   ├── remove-watermark.tsx # Paint a mask, fill on the API (browser fallback)
│   │   ├── add-watermark.tsx  # Text or logo watermark: drag, resize, rotate, opacity
│   │   ├── pdf-tool.tsx     # PDF Tools: the list of PDF tools, and the open PDF they share
│   │   ├── blur-tool.tsx    # Blur Image, with live preview
│   │   ├── meme-tool.tsx    # Meme Maker, with a canvas preview that matches the server
│   │   ├── color-tool.tsx   # Color Picker: picker, formats, contrast, harmonies, photo colors
│   │   ├── gradient-tool.tsx # Gradients: stops, dial, presets, CSS and image download
│   │   ├── svg-tool.tsx     # SVG Viewer: clean, preview, inspect, export
│   │   ├── zip-tool.tsx
│   │   ├── unzip-tool.tsx
│   │   ├── favicon-tool.tsx
│   │   └── qr-tool.tsx      # QR codes and short links, with live preview
│   ├── pdf/
│   │   ├── shared.tsx       # Opening a PDF (and its password), page thumbnails, results
│   │   ├── page-stage.tsx   # One page, big, with an overlay; page navigation
│   │   ├── organize.tsx     # Merge, split, extract, reorder, delete, odd/even
│   │   ├── optimize.tsx     # Compress and resize pages
│   │   ├── annotate.tsx     # Highlight, underline, strike out, draw, comment, text
│   │   ├── sign.tsx         # Draw, type or upload a signature; place it on pages
│   │   ├── document.tsx     # Metadata, remove metadata, protect, unlock, change password
│   │   └── inspect.tsx      # Word count, fonts, attachments, color spaces
│   ├── workspace.tsx        # Get Started layout: sidebars, tool panel, coffee button
│   ├── tool-dock.tsx        # Phone tool switcher (arrows, swipe, full list)
│   ├── home-dock.tsx        # Phone section dock on the homepage
│   ├── coffee-button.tsx    # Button and pop-up with the bank details
│   ├── coffee-cup.tsx       # Coffee cup icon on a cream tile
│   ├── controls.tsx         # Form controls (segmented, slider, switch, color…)
│   ├── download-button.tsx  # Download buttons with streaming progress
│   ├── dropzone.tsx         # Drag-and-drop file picker
│   ├── job-image.tsx        # Shows a finished image result
│   ├── stage-loader.tsx     # Animated loaders and step tracker
│   └── task-view.tsx        # Shared busy, error and result screen
├── hooks/
│   ├── use-task.ts          # Upload → process → result state, with cancellation
│   └── use-download.ts      # Download with progress
└── lib/
    ├── api.ts               # API client: uploads with progress, polling, errors
    ├── color.ts             # Color parsing and conversion (HEX, RGB, HSL, HSV), contrast
    ├── files.ts             # File types, sizes and validation
    ├── image-edit.ts        # Watermark tools: saving edits via the API, canvas helpers
    ├── pdf.ts               # PDF tool list, pdf.js loading and page rendering, page lists
    ├── signature-fonts.ts   # Script fonts for typed signatures
    ├── meme-fonts.ts        # Meme fonts (same as the server's)
    ├── inpaint.ts           # Smooth fill in the browser, used when the API can't be reached
    ├── qr-shapes.ts         # QR preview drawing: patterns, corners, frames
    ├── support.ts           # Bank details for "Buy me a coffee"
    └── tools.ts             # Tool definitions
```

## Backend endpoints

The frontend talks to [filer-api](https://filer-api.onrender.com/docs):

| Method | Endpoint                          | Used by                                |
| :----- | :-------------------------------- | :------------------------------------- |
| `GET`  | `/formats`                        | Convert: list the accepted input types |
| `GET`  | `/formats?input_format={ext}`     | Convert: list possible output formats  |
| `POST` | `/convert`                        | Convert                                |
| `GET`  | `/progress/{job_id}`              | Convert: poll conversion status        |
| `POST` | `/remove-background`              | Remove background                      |
| `POST` | `/image/optimize`                 | Optimize                               |
| `POST` | `/image/resize`                   | Resize                                 |
| `POST` | `/image/add-watermark`            | Watermark: add text or a logo (API only; the app draws it in the browser) |
| `POST` | `/image/remove-watermark`         | Watermark: fill the marked area (sent as a crop) |
| `POST` | `/image/apply-patch`              | Watermark (add and remove): save the edits into the original file |
| `POST` | `/pdf/merge`, `/pdf/split`, `/pdf/extract`, `/pdf/reorder`, `/pdf/delete`, `/pdf/odd-even` | PDF Tools: organize |
| `POST` | `/pdf/compress`, `/pdf/resize`    | PDF Tools: optimize                    |
| `POST` | `/pdf/annotate`, `/pdf/sign`      | PDF Tools: edit                        |
| `POST` | `/pdf/metadata`, `/pdf/metadata/edit`, `/pdf/metadata/remove` | PDF Tools: document info |
| `POST` | `/pdf/protect`, `/pdf/unlock`, `/pdf/change-password` | PDF Tools: security |
| `POST` | `/pdf/word-count`, `/pdf/fonts`, `/pdf/attachments`, `/pdf/color-spaces` | PDF Tools: inspect |
| `POST` | `/image/blur`                     | Blur Image                             |
| `POST` | `/image/meme`                     | Meme Maker                             |
| `GET`  | `/color/convert?value=`           | Color Picker: name, harmonies, tints, shades, CMYK |
| `POST` | `/color/palette`                  | Color Picker: main colors of a photo   |
| `POST` | `/gradient/render`                | Gradients: download as an image        |
| `POST` | `/svg/inspect`                    | SVG Viewer: clean and describe         |
| `POST` | `/zip`                            | Zip                                    |
| `POST` | `/unzip`                          | Unzip                                  |
| `GET`  | `/favicon/options`                | Favicon: shapes, fonts and limits      |
| `POST` | `/favicon/{text,emoji,image}`     | Favicon                                |
| `GET`  | `/qr/options`                     | QR Code: sizes, styles, frames and limits |
| `POST` | `/qr`                             | QR Code with style, logo or text (optionally shortened first) |
| `POST` | `/shorten`                        | QR Code: short link only               |
| `GET`  | `/download/{job_id}`              | Download a result                      |
| `GET`  | `/download/{job_id}/files/{i}`    | Download one file from an unzip, favicon, QR, PDF split or attachments job |

## Deployment

The app is deployed on [Vercel](https://vercel.com):

1. Import the repository into Vercel.
2. Add `NEXT_PUBLIC_API_URL` under **Project → Settings → Environment Variables**.
3. Add the deployed domain to the API's CORS `allow_origins` list in `filer-api/main.py`. Otherwise the browser will block requests.

<br />

<div align="center">
<sub>Built with Next.js · Powered by CloudConvert, remove.bg and TinyURL</sub>
</div>
