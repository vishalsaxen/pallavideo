// PallaVideo — makes 3 simple starter music loops with FFmpeg so the app works out of the box.
// These are generated tones (no copyright). Replace them with licensed tracks for real posts:
// put .mp3/.m4a/.wav files into music/happy, music/calm or music/energetic.
const path = require("path");
const fs = require("fs");
const { ffmpeg } = require("../lib/render");

const root = path.join(__dirname, "..", "music");
const note = f => `0.18*sin(2*PI*${f}*t)*exp(-3*mod(t,0.5))`;

const tracks = {
  // bright major arpeggio, one note every 0.5s
  happy: `if(lt(mod(t,2),0.5),${note(523.25)},if(lt(mod(t,2),1),${note(659.25)},if(lt(mod(t,2),1.5),${note(783.99)},${note(1046.5)})))+0.06*sin(2*PI*261.63*t)`,
  // soft slow pad
  calm: `0.09*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*0.25*t))+0.07*sin(2*PI*277.18*t)*(0.6+0.4*sin(2*PI*0.2*t))+0.06*sin(2*PI*329.63*t)`,
  // kick drum on every beat + bass pulse
  energetic: `0.5*sin(2*PI*(60+120*exp(-30*mod(t,0.5)))*mod(t,0.5))*exp(-8*mod(t,0.5))+0.12*sin(2*PI*110*t)*exp(-4*mod(t,0.25))`
};

(async () => {
  for (const [mood, expr] of Object.entries(tracks)) {
    const dir = path.join(root, mood);
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `starter-${mood}.m4a`);
    await ffmpeg(["-f", "lavfi", "-i", `aevalsrc='${expr}':s=44100:d=32`,
      "-af", "volume=1.4,aformat=channel_layouts=stereo", "-c:a", "aac", "-b:a", "160k", out]);
    console.log("made", path.relative(process.cwd(), out));
  }
})().catch(e => { console.error(e.message); process.exit(1); });
