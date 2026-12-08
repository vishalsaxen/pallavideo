<img src="img/logo-512.png" alt="PallaVideo logo" width="160">

# PallaVideo

Turn photos, captions and music into vertical reels (1080×1920 MP4) for Instagram and Facebook. **Everything runs in the browser.** There's no server, and photos never leave your device.

**Live app:** https://vishalsaxen.github.io/pallavideo/

## Features

- Upload up to 10 photos. Each one becomes a scene with a slow zoom and smooth fades.
- No photos? The **Open Magnific** button opens the Magnific AI image generator. Download the image and add it, or copy it and press Ctrl+V on the page.
- Captions on each scene: type them, or let AI (Claude) write captions, a post text and hashtags in English, Hindi or Hinglish.
- Music moods (happy, calm, energetic), caption position (top, middle, bottom), and 2–6 seconds per photo.
- Live preview, then **Create reel** and download the MP4.

## How it works

| File | What it does |
|---|---|
| `index.html` | The page |
| `js/app.js` | Page logic: photos, preview, settings, create |
| `js/renderer.js` | Draws each frame on a canvas, records it with the music (MediaRecorder), and converts to MP4 with ffmpeg.wasm when needed |
| `js/ai.js` | AI captions with Claude, using the user's own API key |
| `music/` | Music by mood, listed in `music/index.json` |
| `vendor/` | ffmpeg.wasm (see `vendor/README.md` for licences) |
| `server/` | Optional older version that renders on a Node.js server (not used by GitHub Pages) |

**About the recording:** the reel is recorded in real time, so a 30-second reel takes about 30 seconds. Keep the tab open and on screen while it records. Browsers that can't record H.264 MP4 directly (for example Firefox and Chromium) record WebM, and PallaVideo converts it to MP4 in the browser. The converter downloads about 30 MB the first time.

## AI captions

Click **AI settings** and paste a Claude API key from [console.anthropic.com](https://console.anthropic.com/settings/keys). The key is saved only in that browser and sent only to Anthropic, and each request costs a small amount on that account. Don't save a key on a shared computer.

## Adding music

1. Put licensed `.mp3` files into a mood folder, for example `music/happy/my-track.mp3`. You can also create a new folder for a new mood.
2. Add the file name to `music/index.json`, for example `"happy": ["starter-happy.mp3", "my-track.mp3"]`.

The starter tracks are simple generated tones. Use music you have the rights to, because popular songs can get reels muted or blocked.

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
