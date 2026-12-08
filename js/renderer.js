// PallaVideo — makes the reel inside the browser.
// Draws each scene on a 1080x1920 canvas (slow zoom, fades, caption), records it with
// MediaRecorder together with the music, and converts to MP4 with ffmpeg.wasm only if needed.

export const W = 1080, H = 1920, FPS = 30;
const CAPTION_FONT = "Poppins";            // has both Latin and Devanagari (Hindi) letters

/* Load a photo the right way up (respects phone EXIF rotation) */
export async function loadImage(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch {
    const url = URL.createObjectURL(file);
    const img = new Image(); img.src = url; await img.decode(); return img;
  }
}

/* Wrap text into lines that fit */
function wrap(ctx, text, maxWidth) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = []; let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (ctx.measureText(t).width > maxWidth && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

/* Draw one frame of one scene. t = seconds into this scene */
export function drawScene(ctx, { img, caption }, t, seconds, index, position = "bottom") {
  const p = Math.min(1, Math.max(0, t / seconds));
  const zoom = index % 2 === 0 ? 1 + 0.12 * p : 1.12 - 0.12 * p;   // zoom in, then out, alternating
  const iw = img.width, ih = img.height;
  const cover = Math.max(W / iw, H / ih) * zoom;
  const dw = iw * cover, dh = ih * cover;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = Math.min(1, t / 0.35, (seconds - t) / 0.35);   // fade in / out
  ctx.globalAlpha = Math.max(0, ctx.globalAlpha);
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);

  if (caption && caption.trim()) {
    const a = Math.min(1, Math.max(0, (t - 0.25) / 0.5));
    ctx.globalAlpha *= a;
    const size = 64;
    ctx.font = `700 ${size}px ${CAPTION_FONT}, sans-serif`;
    const lines = wrap(ctx, caption, W - 200);
    const lh = Math.round(size * 1.3);
    const boxW = Math.min(W - 100, Math.max(...lines.map(l => ctx.measureText(l).width)) + 90);
    const boxH = lines.length * lh + 56;
    const x = (W - boxW) / 2;
    const y = position === "top" ? 220 : position === "middle" ? (H - boxH) / 2 : H - boxH - 330;
    ctx.fillStyle = "rgba(10, 8, 30, 0.62)";
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, boxW, boxH, 36) : ctx.rect(x, y, boxW, boxH);
    ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y + 28 + lh * i + lh / 2));
  }
  ctx.globalAlpha = 1;
}

/* Best recording format. Only real H.264 MP4 counts as MP4 (Instagram-friendly);
   otherwise record WebM and convert it to MP4 afterwards. */
function pickMime() {
  const list = [
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
    "video/mp4;codecs=avc1.4D401F,mp4a.40.2",
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4;codecs=h264,aac",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4"                      // last resort (older Safari records H.264 here)
  ];
  return list.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}

/* Record the whole reel. Returns { blob, type: "mp4"|"webm" } */
export async function recordReel({ scenes, seconds, position, musicUrl, musicBuffer, onProgress = () => {} }) {
  if (!window.MediaRecorder) throw new Error("This browser can't record video. Please use Chrome, Edge, Safari or Firefox.");
  await document.fonts.load(`700 64px ${CAPTION_FONT}`);
  await document.fonts.load(`700 64px ${CAPTION_FONT}`, "गंगा");

  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  drawScene(ctx, scenes[0], 0, seconds, 0, position);

  const total = scenes.length * seconds;
  const stream = canvas.captureStream(FPS);

  // music: a generated AudioBuffer, or an audio file (uploaded / library) that loops to fit
  let audioCtx = null, gain = null, source = null;
  if (musicBuffer || musicUrl) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const buf = musicBuffer || await audioCtx.decodeAudioData(await (await fetch(musicUrl)).arrayBuffer());
      source = audioCtx.createBufferSource(); source.buffer = buf; source.loop = !musicBuffer;
      gain = audioCtx.createGain();
      const dest = audioCtx.createMediaStreamDestination();
      source.connect(gain).connect(dest);
      dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    } catch (e) {
      console.warn("Music could not be loaded:", e);
      audioCtx = null;
    }
  }

  const mime = pickMime();
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });

  if (audioCtx) {
    await audioCtx.resume();
    const now = audioCtx.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + 0.5);
    gain.gain.setValueAtTime(1, now + Math.max(0.5, total - 1.5));
    gain.gain.linearRampToValueAtTime(0, now + total);
    source.start();
  }
  rec.start(250);
  const start = performance.now();

  await new Promise(resolve => {
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      if (t >= total) { resolve(); return; }
      const i = Math.min(scenes.length - 1, Math.floor(t / seconds));
      drawScene(ctx, scenes[i], t - i * seconds, seconds, i, position);
      onProgress(Math.min(0.99, t / total), `Recording scene ${i + 1} of ${scenes.length}`);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  rec.stop();
  await stopped;
  stream.getTracks().forEach(t => t.stop());
  if (source) try { source.stop(); } catch {}
  if (audioCtx) audioCtx.close();

  const used = (rec.mimeType || mime).toLowerCase();
  const type = used.includes("mp4") && (/avc1|h264/.test(used) || mime === "video/mp4") ? "mp4" : "webm";
  return { blob: new Blob(chunks, { type: type === "mp4" ? "video/mp4" : "video/webm" }), type, seconds: total };
}

/* Convert WebM to MP4 inside the browser (only used when the browser can't record MP4) */
let ffmpeg = null;
export async function toMp4(webmBlob, onProgress = () => {}) {
  const base = new URL("./vendor/", document.baseURI).href;
  if (!ffmpeg) {
    onProgress(0, "Loading the MP4 converter (first time only, about 30 MB)");
    const { FFmpeg } = await import(base + "ffmpeg/index.js");
    ffmpeg = new FFmpeg();
    await ffmpeg.load({ coreURL: base + "core/ffmpeg-core.js", wasmURL: base + "core/ffmpeg-core.wasm" });
  }
  const handler = ({ progress }) => onProgress(Math.max(0, Math.min(0.99, progress || 0)), "Converting to MP4");
  ffmpeg.on("progress", handler);
  try {
    await ffmpeg.writeFile("in.webm", new Uint8Array(await webmBlob.arrayBuffer()));
    await ffmpeg.exec(["-i", "in.webm", "-r", "30", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "21",
      "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "out.mp4"]);
    const data = await ffmpeg.readFile("out.mp4");
    await ffmpeg.deleteFile("in.webm"); await ffmpeg.deleteFile("out.mp4");
    return new Blob([data.buffer], { type: "video/mp4" });
  } finally {
    ffmpeg.off("progress", handler);
  }
}
