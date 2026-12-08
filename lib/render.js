// PallaVideo — turns photos + captions + music into a 9:16 reel with FFmpeg.
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const { createCanvas, GlobalFonts } = require("@napi-rs/canvas");

const FFMPEG = process.env.FFMPEG_PATH || require("ffmpeg-static") || "ffmpeg";
const W = 1080, H = 1920, FPS = 30;          // Instagram / Facebook Reels size
const FONT = path.join(__dirname, "..", "fonts", "DejaVuSans-Bold.ttf");
GlobalFonts.registerFromPath(FONT, "PallaVideo");
// Hindi / Devanagari captions
GlobalFonts.registerFromPath(path.join(__dirname, "..", "fonts", "NotoSansDevanagari.ttf"), "PallaVideoHindi");

/* Run FFmpeg and reject with its last lines of output on failure */
function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
    let err = "";
    p.stderr.on("data", d => { err += d; });
    p.on("error", reject);
    p.on("close", code => code === 0 ? resolve() : reject(new Error(`FFmpeg failed: ${err.slice(-800)}`)));
  });
}

/* Break caption text into lines that fit the width */
function wrap(ctx, text, maxWidth) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);                   // keep captions short and readable
}

/* Draw one caption as a transparent PNG the size of the video */
function captionPng(text, file, style = {}) {
  const c = createCanvas(W, H);
  const ctx = c.getContext("2d");
  if (text && text.trim()) {
    const size = style.size || 64;
    ctx.font = `bold ${size}px PallaVideo, PallaVideoHindi`;
    const lines = wrap(ctx, text, W - 200);
    const lh = Math.round(size * 1.28);
    const boxW = Math.min(W - 100, Math.max(...lines.map(l => ctx.measureText(l).width)) + 90);
    const boxH = lines.length * lh + 60;
    const x = (W - boxW) / 2;
    const y = style.position === "top" ? 220 : style.position === "middle" ? (H - boxH) / 2 : H - boxH - 330;
    ctx.fillStyle = style.box || "rgba(10, 8, 30, 0.62)";
    ctx.beginPath(); ctx.roundRect(x, y, boxW, boxH, 36); ctx.fill();
    ctx.fillStyle = style.color || "#ffffff";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y + 30 + lh * i + lh / 2));
  }
  fs.writeFileSync(file, c.toBuffer("image/png"));
}

/* One photo -> one short clip with a slow zoom and its caption */
async function renderSlide({ image, caption, seconds, index, dir, style }) {
  const frames = Math.round(seconds * FPS);
  const inc = (0.12 / frames).toFixed(6);
  // alternate zoom in / zoom out for variety
  const zoom = index % 2 === 0
    ? `min(zoom+${inc},1.12)`
    : `if(eq(on,0),1.12,max(zoom-${inc},1))`;
  const cap = path.join(dir, `cap-${index}.png`);
  const out = path.join(dir, `slide-${index}.mp4`);
  captionPng(caption, cap, style);
  const fadeOut = Math.max(0, seconds - 0.35).toFixed(2);
  const filter =
    `[0:v]scale=${W * 1.5}:${H * 1.5}:force_original_aspect_ratio=increase,crop=${W * 1.5}:${H * 1.5},` +
    `zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${FPS},setsar=1[bg];` +
    `[1:v]format=rgba,fade=t=in:st=0.25:d=0.5:alpha=1[cap];` +
    `[bg][cap]overlay=0:0:shortest=1,fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOut}:d=0.35,format=yuv420p[v]`;
  await ffmpeg([
    "-i", image,
    "-loop", "1", "-framerate", String(FPS), "-i", cap,
    "-filter_complex", filter, "-map", "[v]",
    "-frames:v", String(frames),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-r", String(FPS),
    out
  ]);
  return out;
}

/* Pick a music file for the mood: music/<mood>/*.mp3|m4a|wav */
function pickMusic(mood) {
  const dir = path.join(__dirname, "..", "music", mood || "");
  if (!mood || mood === "none" || !fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter(f => /\.(mp3|m4a|aac|wav|ogg)$/i.test(f));
  return files.length ? path.join(dir, files[Math.floor(Math.random() * files.length)]) : null;
}

/* Build the whole reel */
async function renderReel({ slides, mood, seconds = 3, dir, output, style, onProgress = () => {} }) {
  const parts = [];
  for (let i = 0; i < slides.length; i++) {
    onProgress(`Making clip ${i + 1} of ${slides.length}`);
    parts.push(await renderSlide({ ...slides[i], seconds, index: i, dir, style }));
  }
  onProgress("Joining clips");
  const list = path.join(dir, "list.txt");
  fs.writeFileSync(list, parts.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"));
  const silent = path.join(dir, "joined.mp4");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", silent]);

  const total = slides.length * seconds;
  const track = pickMusic(mood);
  if (!track) {
    fs.copyFileSync(silent, output);
  } else {
    onProgress("Adding music");
    await ffmpeg([
      "-i", silent, "-stream_loop", "-1", "-i", track,
      "-map", "0:v", "-map", "1:a", "-t", String(total),
      "-af", `afade=t=in:st=0:d=0.5,afade=t=out:st=${Math.max(0, total - 1.5)}:d=1.5`,
      "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
      output
    ]);
  }
  return { output, seconds: total, music: track ? path.basename(track) : null };
}

module.exports = { renderReel, ffmpeg, FFMPEG };
