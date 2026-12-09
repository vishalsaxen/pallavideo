// PallaVideo — draws and records the reel in the browser.
// Scenes crossfade with a gentle zoom-and-glide, captions can be golden 3D lyrics revealed word by word,
// a golden-glow effect adds light rays and sparkles, and scene changes can follow the music's beats.

export const FPS = 30;
export const FORMATS = {
  "9:16": { W: 1080, H: 1920, label: "Reel 9:16" },
  "16:9": { W: 1920, H: 1080, label: "Landscape 16:9" },
  "1:1":  { W: 1080, H: 1080, label: "Square 1:1" }
};
const XF = 0.6;                                   // crossfade length between scenes (s)

/* Load a photo the right way up (respects phone EXIF rotation) */
export async function loadImage(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { const img = new Image(); img.src = URL.createObjectURL(file); await img.decode(); return img; }
}

/* Make sure caption fonts are ready before drawing */
export async function loadFonts() {
  const want = ['800 80px "Playfair Display"', '400 80px "Tiro Devanagari Hindi"', '700 80px Poppins'];
  await Promise.all(want.map(f => document.fonts.load(f, "Aa गंगा").catch(() => {})));
}

const ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const isHindi = s => /[ऀ-ॿ]/.test(s);

/* ---------- timing ---------- */

/* Scene start times. With beats, each cut moves to the nearest beat. */
export function computeCuts(total, n, beats = []) {
  const cuts = [0];
  const even = total / n;
  for (let i = 1; i < n; i++) {
    let t = even * i;
    if (beats.length) {
      const near = beats.reduce((b, x) => Math.abs(x - t) < Math.abs(b - t) ? x : b, beats[0]);
      if (Math.abs(near - t) < even * 0.35) t = near;
    }
    cuts.push(Math.max(cuts[i - 1] + 1, Math.min(total - 1, t)));
  }
  cuts.push(total);
  return cuts;
}

/* When each word of a caption appears (global seconds) */
function wordTimes(words, start, dur, beats) {
  const first = start + 0.3, window = Math.max(0.6, Math.min(dur * 0.6, words.length * 0.45));
  const inScene = beats.filter(b => b >= first && b <= first + window);
  return words.map((_, k) => inScene.length >= words.length ? inScene[k] : first + (words.length > 1 ? window * k / (words.length - 1) : 0) * 0.9);
}

/* ---------- drawing pieces ---------- */

function drawPhoto(ctx, W, H, img, local, dur, index, mv = NO_MOVE) {
  const p = Math.min(1, Math.max(0, local / (dur + XF)));
  const zoomIn = index % 2 === 0;
  const zoom = (zoomIn ? 1.04 + 0.1 * p : 1.14 - 0.1 * p) * (1 + mv.zoom);   // + pulse on the beat
  const panX = (index % 3 - 1) * 0.03 * (p - 0.5);          // gentle sideways glide
  const s = Math.max(W / img.width, H / img.height) * zoom;
  const dw = img.width * s, dh = img.height * s;
  ctx.drawImage(img, (W - dw) / 2 + panX * W, (H - dh) / 2 - mv.lift * H, dw, dh);
}

function wrapWords(ctx, words, maxW) {
  const lines = []; let line = [];
  for (const w of words) {
    const test = [...line, w].join(" ");
    if (ctx.measureText(test).width > maxW && line.length) { lines.push(line); line = [w]; } else line.push(w);
  }
  if (line.length) lines.push(line);
  return lines.slice(0, 4);
}

function captionY(H, boxH, position) {
  return position === "top" ? H * 0.12 : position === "middle" ? (H - boxH) / 2 : H * 0.83 - boxH;
}

/* Golden 3D lyrics, word by word */
function drawGold(ctx, W, H, text, t, times, fade, position, mv = NO_MOVE) {
  const words = text.trim().split(/\s+/);
  const hindi = isHindi(text);
  const size = Math.round(Math.min(W, H) * (W > H ? 0.105 : 0.088));
  ctx.font = hindi ? `400 ${size}px "Tiro Devanagari Hindi", Poppins, serif` : `800 ${size}px "Playfair Display", Georgia, serif`;
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  const lines = wrapWords(ctx, words, W * 0.84);
  const lh = size * 1.18, boxH = lines.length * lh;
  let y0 = captionY(H, boxH, position) + size;
  const depth = Math.max(4, Math.round(size / 11));
  let k = 0;
  for (const line of lines) {
    const space = ctx.measureText(" ").width;
    const widths = line.map(w => ctx.measureText(w).width);
    let x = (W - (widths.reduce((a, b) => a + b, 0) + space * (line.length - 1))) / 2;
    line.forEach((w, j) => {
      const a = ease((t - times[k]) / 0.45) * fade;
      if (a > 0.01) {
        ctx.save();
        const sc = (1 + 0.25 * (1 - ease((t - times[k]) / 0.45))) * (1 + mv.text);
        const cx = x + widths[j] / 2, cy = y0 - size * 0.35;
        ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy + (1 - a) * size * 0.25);
        ctx.globalAlpha = a;
        ctx.shadowColor = "rgba(15, 8, 0, 0.7)"; ctx.shadowBlur = size * 0.35; ctx.shadowOffsetY = size * 0.08;   // soft shadow for contrast
        ctx.fillStyle = "#2e1c04"; ctx.fillText(w, x + depth * 0.55, y0 + depth);
        ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        for (let d = depth - 1; d >= 1; d--) {                  // extrusion (3D depth)
          ctx.fillStyle = d > depth * 0.6 ? "#4a2f08" : "#8a5a16";
          ctx.fillText(w, x + d * 0.55, y0 + d);
        }
        const g = ctx.createLinearGradient(0, y0 - size, 0, y0 + size * 0.15);   // gold face
        g.addColorStop(0, "#fffbe8"); g.addColorStop(0.35, "#ffe08a"); g.addColorStop(0.62, "#e0a634"); g.addColorStop(1, "#fff0b8");
        ctx.shadowColor = "rgba(255, 196, 80, 0.75)"; ctx.shadowBlur = size * (0.35 + 0.45 * mv.glow);
        ctx.fillStyle = g; ctx.fillText(w, x, y0);
        ctx.shadowBlur = 0;
        ctx.lineWidth = Math.max(1, size / 60); ctx.strokeStyle = "rgba(255,255,240,0.55)";
        ctx.strokeText(w, x, y0);
        ctx.restore();
      }
      x += widths[j] + space; k++;
    });
    y0 += lh;
  }
}

/* Bold white words with a soft shadow, popping in */
function drawBold(ctx, W, H, text, t, times, fade, position, mv = NO_MOVE) {
  const words = text.trim().split(/\s+/);
  const size = Math.round(Math.min(W, H) * (W > H ? 0.09 : 0.075));
  ctx.font = `700 ${size}px Poppins, sans-serif`; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  const lines = wrapWords(ctx, words, W * 0.84);
  const lh = size * 1.25; let y0 = captionY(H, lines.length * lh, position) + size; let k = 0;
  for (const line of lines) {
    const space = ctx.measureText(" ").width, widths = line.map(w => ctx.measureText(w).width);
    let x = (W - (widths.reduce((a, b) => a + b, 0) + space * (line.length - 1))) / 2;
    line.forEach((w, j) => {
      const a = ease((t - times[k]) / 0.35) * fade;
      if (a > 0.01) {
        ctx.save(); ctx.globalAlpha = a;
        ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = size * 0.3; ctx.shadowOffsetY = size * 0.06;
        ctx.fillStyle = "#fff"; ctx.fillText(w, x, y0 + (1 - a) * size * 0.3 - mv.text * size * 2);
        ctx.restore();
      }
      x += widths[j] + space; k++;
    });
    y0 += lh;
  }
}

/* Classic caption in a rounded box */
function drawBox(ctx, W, H, text, t, start, fade, position) {
  const a = ease((t - start - 0.25) / 0.5) * fade; if (a <= 0.01) return;
  const size = Math.round(Math.min(W, H) * 0.06);
  ctx.font = `700 ${size}px Poppins, sans-serif`;
  const lines = wrapWords(ctx, text.trim().split(/\s+/), W * 0.8).map(l => l.join(" "));
  const lh = size * 1.3, boxW = Math.min(W * 0.9, Math.max(...lines.map(l => ctx.measureText(l).width)) + size * 1.4), boxH = lines.length * lh + size * 0.9;
  const x = (W - boxW) / 2, y = captionY(H, boxH, position);
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = "rgba(10, 8, 30, 0.6)"; ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, boxW, boxH, size * 0.55) : ctx.rect(x, y, boxW, boxH); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y + size * 0.45 + lh * i + lh / 2));
  ctx.restore();
}

/* Warm grade, light rays, floating sparkles, soft vignette */
const SPARKS = Array.from({ length: 46 }, (_, i) => {
  const r = n => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
  return { x: r(1), y: r(2), s: 0.4 + r(3) * 1.2, v: 0.015 + r(4) * 0.03, ph: r(5) * 6.28 };
});
function drawEffects(ctx, W, H, t, effect, mv = NO_MOVE) {
  if (effect === "none") return;
  const m = Math.min(W, H);
  ctx.save();
  if (effect === "golden") {
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = "rgba(255, 190, 90, 0.35)"; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "screen";                  // light rays from the top corner
    const ox = W * 0.18, oy = -H * 0.08;
    for (let k = 0; k < 6; k++) {
      const ang = 0.55 + k * 0.17 + Math.sin(t * 0.35 + k * 1.7) * 0.05;
      const spread = 0.035 + (k % 3) * 0.012, len = Math.hypot(W, H) * 1.1;
      const g = ctx.createLinearGradient(ox, oy, ox + Math.cos(ang) * len, oy + Math.sin(ang) * len);
      const peak = 0.13 + 0.06 * Math.sin(t * 0.8 + k) + 0.12 * mv.glow;
      g.addColorStop(0, `rgba(255, 236, 190, ${peak})`); g.addColorStop(0.7, "rgba(255, 220, 160, 0.03)"); g.addColorStop(1, "rgba(255,220,160,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(ang - spread) * len, oy + Math.sin(ang - spread) * len);
      ctx.lineTo(ox + Math.cos(ang + spread) * len, oy + Math.sin(ang + spread) * len);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalCompositeOperation = "lighter";                   // sparkles drifting upward
  for (const p of SPARKS) {
    const y = ((p.y - t * p.v) % 1 + 1) % 1, x = p.x + Math.sin(t * 0.5 + p.ph) * 0.01;
    const tw = Math.min(1, (0.35 + 0.65 * Math.abs(Math.sin(t * 1.6 + p.ph))) * (1 + 1.4 * mv.spark));
    const r = m * 0.006 * p.s * (1 + 0.6 * mv.spark);
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * 4);
    g.addColorStop(0, `rgba(255, 240, 200, ${0.55 * tw})`); g.addColorStop(1, "rgba(255, 220, 150, 0)");
    ctx.fillStyle = g; ctx.fillRect(x * W - r * 4, y * H - r * 4, r * 8, r * 8);
  }
  ctx.globalCompositeOperation = "source-over";               // vignette
  const v = ctx.createRadialGradient(W / 2, H / 2, m * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, effect === "golden" ? "rgba(40,20,0,0.38)" : "rgba(0,0,0,0.25)");
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/* ---------- movement from the music ---------- */
const NO_MOVE = { zoom: 0, lift: 0, glow: 0, spark: 0, text: 0 };
const STRENGTH = { off: 0, gentle: 1, strong: 2 };

/* Loudness and bass of the music, 30 values per second (0–1) */
export async function analyzeAudio(buffer) {
  const fps = FPS, sr = buffer.sampleRate, hop = Math.round(sr / fps);
  const ch = buffer.getChannelData(0), ch2 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch;
  const n = Math.floor(ch.length / hop), level = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0; const o = f * hop;
    for (let j = 0; j < hop; j += 4) { const v = (ch[o + j] + ch2[o + j]) / 2; s += v * v; }
    level[f] = Math.sqrt(s / (hop / 4));
  }
  // bass: low-pass the music, then measure the same way
  const lsr = 11025, off = new OfflineAudioContext(1, Math.ceil(buffer.duration * lsr), lsr);
  const src = off.createBufferSource(); src.buffer = buffer;
  const lp = off.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 150;
  src.connect(lp).connect(off.destination); src.start();
  const low = (await off.startRendering()).getChannelData(0), lhop = Math.round(lsr / fps), bass = new Float32Array(n);
  for (let f = 0; f < n; f++) { let s = 0; const o = f * lhop; for (let j = 0; j < lhop; j++) { const v = low[o + j] || 0; s += v * v; } bass[f] = Math.sqrt(s / lhop); }
  const norm = arr => { const sorted = Array.from(arr).sort((a, b) => a - b); const top = sorted[Math.floor(sorted.length * 0.95)] || 1; for (let i = 0; i < arr.length; i++) arr[i] = Math.min(1, arr[i] / top); };
  norm(level); norm(bass);
  return { fps, level, bass, duration: buffer.duration };
}

/* How much everything moves at time t */
function musicMove(plan, t) {
  const k = STRENGTH[plan.react] ?? 1, a = plan.audio;
  if (!k || !a || !a.level.length) return NO_MOVE;
  const f = Math.floor(((t % a.duration) + a.duration) % a.duration * a.fps) % a.level.length;
  const level = a.level[f], bass = a.bass[f];
  // pulse that jumps on each beat and fades out quickly
  let since = 99; for (const b of plan.beats || []) { if (b <= t) since = t - b; else break; }
  const pulse = Math.exp(-since * 7);
  return {
    zoom: k * (0.012 * pulse + 0.008 * bass),
    lift: k * 0.004 * pulse,
    glow: Math.min(1, k * (0.35 * level + 0.4 * pulse)),
    spark: Math.min(1.5, k * 0.6 * pulse + k * 0.25 * bass),
    text: k * 0.018 * pulse
  };
}

/* ---------- one complete frame at time t ---------- */
export function drawFrame(ctx, plan, t) {
  const { W, H, scenes, cuts, textStyle = "gold", effect = "golden", position = "bottom", beats = [] } = plan;
  const n = scenes.length;
  let i = 0; while (i < n - 1 && t >= cuts[i + 1]) i++;
  const start = cuts[i], dur = cuts[i + 1] - start, local = t - start;

  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  const mv = musicMove(plan, t);
  ctx.globalAlpha = Math.min(1, t / 0.4);                    // fade in at the very start
  drawPhoto(ctx, W, H, scenes[i].img, local, dur, i, mv);
  const xf = i < n - 1 ? Math.max(0, (local - (dur - XF)) / XF) : 0;   // crossfade into the next scene
  if (xf > 0) { ctx.globalAlpha = ease(xf); drawPhoto(ctx, W, H, scenes[i + 1].img, local - dur, cuts[i + 2] - cuts[i + 1], i + 1, mv); }
  ctx.globalAlpha = 1;
  drawEffects(ctx, W, H, t, effect, mv);

  const end = plan.total;
  const outFade = Math.min(1, Math.max(0, (end - t) / 0.5));
  const cap = scenes[i].caption || "";
  if (cap.trim()) {
    const fade = (i < n - 1 ? 1 - ease(xf * 1.6) : 1) * outFade;
    if (textStyle === "box") drawBox(ctx, W, H, cap, t, start, fade, position);
    else {
      scenes[i]._times = scenes[i]._times || wordTimes(cap.trim().split(/\s+/), start, dur, beats);
      (textStyle === "bold" ? drawBold : drawGold)(ctx, W, H, cap, t, scenes[i]._times, fade, position, mv);
    }
  }
  if (t > end - 0.5) { ctx.globalAlpha = 1 - outFade; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
}

/* Find beats in a piece of music (simple energy-onset detector) */
export async function detectBeats(buffer) {
  const sr = 11025, len = Math.ceil(buffer.duration * sr);
  const off = new OfflineAudioContext(1, len, sr);
  const src = off.createBufferSource(); src.buffer = buffer;
  const lp = off.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 160;
  src.connect(lp).connect(off.destination); src.start();
  const data = (await off.startRendering()).getChannelData(0);
  const hop = 256, env = [];
  for (let i = 0; i + hop < data.length; i += hop) { let s = 0; for (let j = 0; j < hop; j++) s += data[i + j] * data[i + j]; env.push(Math.sqrt(s / hop)); }
  const flux = env.map((v, i) => Math.max(0, v - (env[i - 1] || 0)));
  const beats = [], win = 40, minGap = 0.28;
  for (let i = 1; i < flux.length - 1; i++) {
    const a = Math.max(0, i - win), b = Math.min(flux.length, i + win);
    let mean = 0; for (let j = a; j < b; j++) mean += flux[j]; mean /= (b - a);
    const t = i * hop / sr;
    if (flux[i] > mean * 1.8 && flux[i] > flux[i - 1] && flux[i] >= flux[i + 1] && (!beats.length || t - beats[beats.length - 1] > minGap)) beats.push(t);
  }
  return beats;
}

/* Best recording format. Only real H.264 MP4 counts as MP4 (Instagram-friendly). */
function pickMime() {
  const list = [
    "video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.4D401F,mp4a.40.2",
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=h264,aac",
    "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"
  ];
  return list.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}

/* Record the reel in real time. plan = { W, H, scenes, cuts, total, textStyle, effect, position, beats } */
export async function recordReel(plan, { musicBuffer, onProgress = () => {} } = {}) {
  if (!window.MediaRecorder) throw new Error("This browser can't record video. Please use Chrome, Edge, Safari or Firefox.");
  await loadFonts();
  const canvas = document.createElement("canvas");
  canvas.width = plan.W; canvas.height = plan.H;
  const ctx = canvas.getContext("2d");
  plan.scenes.forEach(s => delete s._times);
  drawFrame(ctx, plan, 0);

  const stream = canvas.captureStream(FPS);
  let audioCtx = null, gain = null, source = null;
  if (musicBuffer) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      source = audioCtx.createBufferSource(); source.buffer = musicBuffer; source.loop = musicBuffer.duration < plan.total;
      gain = audioCtx.createGain();
      const dest = audioCtx.createMediaStreamDestination();
      source.connect(gain).connect(dest);
      dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    } catch (e) { console.warn("Music could not be added:", e); audioCtx = null; }
  }

  const mime = pickMime();
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 192_000 });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });

  const total = plan.total;
  if (audioCtx) {
    await audioCtx.resume();
    const now = audioCtx.currentTime;
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(1, now + 0.4);
    gain.gain.setValueAtTime(1, now + Math.max(0.4, total - 1.5)); gain.gain.linearRampToValueAtTime(0, now + total);
    source.start();
  }
  rec.start(250);
  const t0 = performance.now();
  await new Promise(resolve => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= total) { resolve(); return; }
      drawFrame(ctx, plan, t);
      let i = 0; while (i < plan.scenes.length - 1 && t >= plan.cuts[i + 1]) i++;
      onProgress(Math.min(0.99, t / total), `Recording scene ${i + 1} of ${plan.scenes.length}`);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  rec.stop(); await stopped;
  stream.getTracks().forEach(t => t.stop());
  if (source) try { source.stop(); } catch {}
  if (audioCtx) audioCtx.close();

  const used = (rec.mimeType || mime).toLowerCase();
  const type = used.includes("mp4") && (/avc1|h264/.test(used) || mime === "video/mp4") ? "mp4" : "webm";
  return { blob: new Blob(chunks, { type: type === "mp4" ? "video/mp4" : "video/webm" }), type, seconds: total };
}

/* Convert WebM to MP4 inside the browser (only when the browser can't record MP4) */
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
    await ffmpeg.exec(["-i", "in.webm", "-r", "30", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "20",
      "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "out.mp4"]);
    const data = await ffmpeg.readFile("out.mp4");
    await ffmpeg.deleteFile("in.webm"); await ffmpeg.deleteFile("out.mp4");
    return new Blob([data.buffer], { type: "video/mp4" });
  } finally { ffmpeg.off("progress", handler); }
}
