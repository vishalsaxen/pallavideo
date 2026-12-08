# Third-party files

These files are included so PallaVideo works on GitHub Pages without a build step.

| Folder | Package | Licence | Source |
|---|---|---|---|
| `ffmpeg/` | @ffmpeg/ffmpeg 0.12.15 (ffmpeg.wasm) | MIT | https://github.com/ffmpegwasm/ffmpeg.wasm |
| `core/` | @ffmpeg/core 0.12.10 (FFmpeg compiled to WebAssembly) | GPL-2.0-or-later (includes x264) | https://github.com/ffmpegwasm/ffmpeg.wasm |

The converter is only loaded in browsers that can't record MP4 directly (for example Firefox and Chromium). It turns the recorded WebM into MP4.
