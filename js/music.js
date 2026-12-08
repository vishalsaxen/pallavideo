// PallaVideo — royalty-free music generated in the browser (Web Audio).
// Every style can make endless variations (the "seed"). Nothing is downloaded and there is no copyright risk.

export const STYLES = {  // bpm is also used for beat sync
  happy:      { label: "Happy pop",         bpm: 118, scale: "major", prog: [0, 4, 5, 3], root: 60, parts: ["pluckArp", "bass", "kick4", "clap", "hat8"] },
  chill:      { label: "Lo-fi chill",       bpm: 80,  scale: "major", prog: [1, 4, 0, 5], root: 57, seventh: true, parts: ["pianoMel", "pad", "bassSoft", "kickLofi", "snareLofi", "hat8soft"] },
  cinematic:  { label: "Cinematic uplifting", bpm: 76, scale: "major", prog: [0, 4, 5, 3], root: 55, parts: ["pad", "pianoArp", "bassSoft", "boom"] },
  energetic:  { label: "Energetic EDM",     bpm: 124, scale: "major", prog: [5, 3, 0, 4], root: 57, parts: ["stab", "bassOff", "kick4", "clap", "hat16"] },
  romantic:   { label: "Romantic piano",    bpm: 84,  scale: "major", prog: [0, 5, 3, 4], root: 60, parts: ["pianoArp", "pad", "bassSoft"] },
  devotional: { label: "Indian devotional", bpm: 72,  scale: "yaman", prog: [0, 0, 4, 0], root: 50, parts: ["tanpura", "sitar", "tabla"] }
};

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  yaman: [0, 2, 4, 6, 7, 9, 11]          // raga Yaman (Kalyan thaat)
};

const freq = m => 440 * Math.pow(2, (m - 69) / 12);
function rng(seed) {                     // small seeded random generator (mulberry32)
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* Generate `seconds` of music in a style. Returns an AudioBuffer. */
export async function generateMusic(styleKey, seconds, seed = 1) {
  const st = STYLES[styleKey] || STYLES.happy;
  const sr = 44100, len = Math.ceil(seconds * sr);
  const ctx = new OfflineAudioContext(2, len, sr);
  const R = rng(seed * 7919 + styleKey.length);
  const scale = SCALES[st.scale];
  const root = st.root + Math.floor(R() * 5) - 2;          // small key change per variation
  const beat = 60 / st.bpm, bar = beat * 4;
  const bars = Math.ceil(seconds / bar) + 1;
  const note = i => root + scale[((i % 7) + 7) % 7] + 12 * Math.floor(i / 7);
  const chord = d => [0, 2, 4].concat(st.seventh ? [6] : []).map(k => d + k);

  // master chain with fade in / out
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 4;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0, 0);
  master.gain.linearRampToValueAtTime(0.85, 0.5);
  master.gain.setValueAtTime(0.85, Math.max(0.5, seconds - 1.8));
  master.gain.linearRampToValueAtTime(0, seconds);
  comp.connect(master).connect(ctx.destination);
  const out = comp;

  // noise for drums
  const nb = ctx.createBuffer(1, sr, sr), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  /* ---------- instruments ---------- */
  function tone({ type = "sine", f, t, dur, a = 0.01, d = 0.2, s = 0.6, r = 0.2, gain = 0.2, detune = 0, lp = 0, pan = 0 }) {
    if (t > seconds) return;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + a);
    g.gain.setTargetAtTime(gain * s, t + a, d / 3 + 0.001);
    g.gain.setTargetAtTime(0.0001, t + dur, r / 3 + 0.001);
    let node = o;
    if (lp) { const fl = ctx.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = lp; node.connect(fl); node = fl; }
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan; node.connect(g).connect(p).connect(out); } else node.connect(g).connect(out);
    o.start(t); o.stop(t + dur + r + 0.1);
  }
  function noise({ t, dur = 0.1, gain = 0.3, type = "bandpass", f = 1500, q = 1 }) {
    if (t > seconds) return;
    const s = ctx.createBufferSource(); s.buffer = nb;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(out); s.start(t, R() * 0.5); s.stop(t + dur + 0.05);
  }
  function drum({ t, f0 = 120, f1 = 45, dur = 0.35, gain = 0.9 }) {
    if (t > seconds) return;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.4);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  const piano = (m, t, dur, gain = 0.16, pan = 0) => {
    tone({ type: "sine", f: freq(m), t, dur, a: 0.005, d: 1.4, s: 0.05, r: 0.5, gain, pan });
    tone({ type: "triangle", f: freq(m + 12), t, dur, a: 0.005, d: 0.5, s: 0, r: 0.3, gain: gain * 0.25, pan });
  };
  const melodyNotes = (degree, steps) => {               // a gentle random melody around the chord
    let cur = degree + 7; const res = [];
    for (let i = 0; i < steps; i++) {
      if (i % 2 === 0) { const c = chord(degree).map(x => x + 7); cur = c[Math.floor(R() * c.length)]; }
      else cur += [-1, 1, -2, 2][Math.floor(R() * 4)];
      res.push(R() < 0.18 && i % 2 ? null : cur);
    }
    return res;
  };

  /* ---------- arrange ---------- */
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar, deg = st.prog[b % st.prog.length], ch = chord(deg);
    for (const part of st.parts) {
      switch (part) {
        case "pluckArp":
          for (let i = 0; i < 8; i++) tone({ type: "triangle", f: freq(note(ch[i % ch.length] + 7 + (i >= 4 ? 7 : 0))), t: t0 + i * beat / 2, dur: 0.12, a: 0.004, d: 0.25, s: 0, r: 0.2, gain: 0.14, pan: i % 2 ? 0.3 : -0.3 });
          break;
        case "pianoArp":
          for (let i = 0; i < 8; i++) piano(note([ch[0], ch[1], ch[2], ch[1] + 7][i % 4] + (i >= 4 ? 7 : 0)), t0 + i * beat / 2, beat, 0.13, i % 2 ? 0.25 : -0.25);
          if (b % 2 === 1) melodyNotes(deg, 4).forEach((m, i) => m != null && piano(note(m + 7), t0 + i * beat, beat * 0.9, 0.1));
          break;
        case "pianoMel":
          ch.forEach(d => piano(note(d), t0, bar, 0.08));
          melodyNotes(deg, 8).forEach((m, i) => m != null && piano(note(m), t0 + i * beat / 2 + (i % 2 ? beat * 0.08 : 0), beat / 2, 0.11));
          break;
        case "pianoSlow":
          melodyNotes(deg, 4).forEach((m, i) => m != null && piano(note(m), t0 + i * beat, beat * 1.5, 0.12));
          break;
        case "pad":
          ch.forEach(d => { tone({ type: "sawtooth", f: freq(note(d)), t: t0, dur: bar, a: 0.8, d: 1, s: 0.8, r: 0.9, gain: 0.03, detune: -8, lp: 900, pan: -0.4 });
                            tone({ type: "triangle", f: freq(note(d) + 12), t: t0, dur: bar, a: 0.8, d: 1, s: 0.8, r: 0.9, gain: 0.04, detune: 8, pan: 0.4 }); });
          break;
        case "drone":
          tone({ type: "sawtooth", f: freq(note(deg) - 24), t: t0, dur: bar, a: 1, d: 1, s: 0.9, r: 1, gain: 0.06, lp: 400 });
          break;
        case "bass":
          for (let i = 0; i < 4; i++) tone({ type: "square", f: freq(note(deg) - 24), t: t0 + i * beat, dur: beat * 0.7, a: 0.005, d: 0.2, s: 0.5, r: 0.08, gain: 0.12, lp: 500 });
          break;
        case "bassSoft":
          tone({ type: "sine", f: freq(note(deg) - 24), t: t0, dur: beat * 2.5, a: 0.02, d: 0.6, s: 0.6, r: 0.3, gain: 0.25 });
          tone({ type: "sine", f: freq(note(deg + 4) - 24), t: t0 + beat * 2.5, dur: beat * 1.3, a: 0.02, d: 0.4, s: 0.5, r: 0.2, gain: 0.2 });
          break;
        case "bassOff":
          for (let i = 0; i < 4; i++) tone({ type: "sawtooth", f: freq(note(deg) - 24), t: t0 + i * beat + beat / 2, dur: beat * 0.4, a: 0.004, d: 0.15, s: 0.4, r: 0.05, gain: 0.13, lp: 700 });
          break;
        case "stab":
          [0, 1.5, 3].forEach(x => ch.forEach(d => tone({ type: "sawtooth", f: freq(note(d)), t: t0 + x * beat, dur: 0.15, a: 0.003, d: 0.15, s: 0, r: 0.1, gain: 0.05, lp: 2600, detune: (R() - 0.5) * 14 })));
          break;
        case "kick4":
          for (let i = 0; i < 4; i++) drum({ t: t0 + i * beat });
          break;
        case "kickLofi":
          drum({ t: t0, gain: 0.7 }); drum({ t: t0 + beat * 2.5, gain: 0.6 });
          break;
        case "boom":
          drum({ t: t0, f0: 80, f1: 30, dur: 1.2, gain: 0.9 }); noise({ t: t0, dur: 1.4, gain: 0.08, type: "lowpass", f: 300 });
          break;
        case "clap":
          [1, 3].forEach(i => noise({ t: t0 + i * beat, dur: 0.16, gain: 0.32, f: 1600, q: 0.8 }));
          break;
        case "snareLofi":
          [1, 3].forEach(i => noise({ t: t0 + i * beat, dur: 0.2, gain: 0.18, f: 1200, q: 0.6 }));
          break;
        case "hat8":
          for (let i = 0; i < 8; i++) noise({ t: t0 + i * beat / 2, dur: 0.04, gain: i % 2 ? 0.1 : 0.05, type: "highpass", f: 7500 });
          break;
        case "hat8soft":
          for (let i = 0; i < 8; i++) noise({ t: t0 + i * beat / 2 + (i % 2 ? beat * 0.08 : 0), dur: 0.035, gain: 0.04, type: "highpass", f: 8000 });
          break;
        case "hat16":
          for (let i = 0; i < 16; i++) noise({ t: t0 + i * beat / 4, dur: 0.03, gain: i % 4 === 2 ? 0.11 : 0.05, type: "highpass", f: 8000 });
          break;
        case "tanpura":                                   // Pa – Sa – Sa – Sa (low)
          [note(4) - 12, note(7) - 12, note(7) - 12, note(0) - 12].forEach((m, i) =>
            tone({ type: "sawtooth", f: freq(m), t: t0 + i * beat, dur: beat * 2.6, a: 0.02, d: 1.5, s: 0.4, r: 1.2, gain: 0.045, lp: 900, pan: (i - 1.5) * 0.2 }));
          break;
        case "sitar": {
          let cur = 7 + Math.floor(R() * 5);
          for (let i = 0; i < 8; i++) {
            if (R() < 0.25 && i) continue;
            cur = Math.max(5, Math.min(14, cur + [-1, 1, -2, 1, 2][Math.floor(R() * 5)]));
            tone({ type: "triangle", f: freq(note(cur)), t: t0 + i * beat / 2, dur: beat * 0.45, a: 0.003, d: 0.35, s: 0.1, r: 0.25, gain: 0.11 });
            tone({ type: "sawtooth", f: freq(note(cur)), t: t0 + i * beat / 2, dur: beat * 0.3, a: 0.003, d: 0.2, s: 0, r: 0.15, gain: 0.025, lp: 1600 });
          }
          break;
        }
        case "tabla":                                     // simple theka: dha dhin dhin dha | dha tin tin ta
          ["dha", "na", "na", "dha", "dha", "tin", "tin", "na"].forEach((bol, i) => {
            const t = t0 + i * beat / 2;
            if (bol === "dha") { drum({ t, f0: 110, f1: 70, dur: 0.35, gain: 0.55 }); tone({ type: "sine", f: 520, t, dur: 0.05, a: 0.002, d: 0.12, s: 0, r: 0.1, gain: 0.12 }); }
            else tone({ type: bol === "tin" ? "triangle" : "sine", f: bol === "tin" ? 620 : 540, t, dur: 0.05, a: 0.002, d: 0.14, s: 0, r: 0.1, gain: 0.13 });
          });
          break;
      }
    }
  }
  return ctx.startRendering();
}
