<img src="img/logo-512.png" alt="PallaVideo logo" width="160">

# PallaVideo

Turn photos, captions and music into vertical reels (1080×1920 MP4) for Instagram and Facebook. **Everything runs in the browser.** There's no server, and photos never leave your device.

**Live app:** https://vishalsaxen.github.io/pallavideo/

## Features

- Upload up to 10 photos. Each one becomes a scene with a slow zoom and smooth fades.
- **AI-drawn scenes:** pleasant styles (Golden luxury, Bright & cheerful, Pastel dream and more), with a ↻ Redraw button on any picture you don't like. Describe each scene in words (or let Claude plan them from a topic) and tap **Draw images**. PallaVideo draws a picture for each, using one of these services:
  - **Auto (recommended):** tries Pollinations, then AI Horde.
  - **[Pollinations.ai](https://pollinations.ai):** free, no signup. About one image every 15 seconds, sometimes with a small watermark.
  - **[AI Horde](https://aihorde.net):** free and run by volunteers, with no signup. Pictures can wait in a queue. A free key in AI settings makes it faster.
  - **[Puter](https://puter.com):** top models (Nano Banana and others). Each user signs in to a free Puter account; free use has a limit.
  - **[Hugging Face](https://huggingface.co):** FLUX.1 schnell. Needs a free token, and free accounts get small monthly credits.
- No photos? The **Open Magnific** button opens the Magnific AI image generator. Download the image and add it, or copy it and press Ctrl+V on the page.
- Captions on each scene: type them, or let AI (Claude) write captions, a post text and hashtags in English, Hindi or Hinglish.
- **Reel length:** 10, 15, 20 or 30 seconds, or **Match my audio** (the reel is exactly as long as your uploaded song, up to 90 seconds). The time is shared evenly across your photos.
- **Music:**
  - **Generated in the browser:** 6 royalty-free styles (Happy pop, Lo-fi chill, Cinematic, Energetic EDM, Romantic piano, Indian devotional). Tap **New tune** for a fresh variation.
  - **AI picks the style:** when Claude writes the captions, it also chooses the music style that fits.
  - **Your own audio:** upload any audio file. It loops or is cut to fit, with a fade at the end.
- **Looks:** golden 3D lyrics revealed word by word (or bold white, or a simple box), a golden glow with soft light rays and sparkles, and smooth crossfades between scenes.
- **Beat sync:** scene changes and caption words follow the music's beat. It works with generated music and with your own uploaded songs.
- **Move with music (Gentle, Strong or Off):** the picture pulses and lifts on each beat, light rays and lyrics glow brighter with the volume, and sparkles burst on the bass.
- **Preview with sound:** Play preview plays the music along with the moving preview.
- **Shapes:** Reel 9:16, Landscape 16:9 or Square 1:1.
- **Live preview:** drawn by the same engine that makes the video, so what you see is what you get.
- Caption position: top, middle or bottom.
- Live preview, then **Create reel** and download the MP4.

## How it works

| File | What it does |
|---|---|
| `index.html` | The page |
| `js/app.js` | Page logic: photos, preview, settings, create |
| `js/renderer.js` | Draws each frame on a canvas, records it with the music (MediaRecorder), and converts to MP4 with ffmpeg.wasm when needed |
| `js/ai.js` | AI captions with Claude, using the user's own API key (Claude also suggests the music style) |
| `js/images.js` | Draws scene pictures from text: Pollinations, AI Horde, Puter or Hugging Face, plus Auto fallback |
| `js/music.js` | Royalty-free music generator (Web Audio): 6 styles, endless variations |
| `music/` | Optional music library, listed in `music/index.json` |
| `vendor/` | ffmpeg.wasm (see `vendor/README.md` for licences) |
| `server/` | Optional older version that renders on a Node.js server (not used by GitHub Pages) |

**About the recording:** the reel is recorded in real time, so a 30-second reel takes about 30 seconds. Keep the tab open and on screen while it records. Browsers that can't record H.264 MP4 directly (for example Firefox and Chromium) record WebM, and PallaVideo converts it to MP4 in the browser. The converter downloads about 30 MB the first time.

## AI captions

Click **AI settings** and paste a Claude API key from [console.anthropic.com](https://console.anthropic.com/settings/keys). The key is saved only in that browser and sent only to Anthropic, and each request costs a small amount on that account. Don't save a key on a shared computer.

## Adding music

You have three choices:

- **Generated:** pick a style and tap **New tune** until you like it. No files are needed, and there's no copyright risk.
- **Upload:** tap **Upload my audio**. The file stays on your device.
- **Library (optional):** put licensed `.mp3` files in a folder such as `music/wedding/song.mp3` and list them in `music/index.json`, for example `"wedding": ["song.mp3"]`. They then appear under "Music library".

Use only music you have the rights to, because popular songs can get reels muted or blocked.

## Run locally

Any static web server works, for example:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` directly from disk won't work, because browsers block modules on `file://`.

## Roadmap

- Publish directly to Instagram and Facebook (Meta Graph API; needs a backend, a professional account and Meta app review)
- Voiceover (text to speech)
- More transitions and caption styles
