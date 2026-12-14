import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const WORK_DIR = '/tmp/valence_film';
const OUT_DIR = path.resolve('public/media');
const OUT_MP4 = path.join(OUT_DIR, 'valence-showcase.mp4');
fs.mkdirSync(OUT_DIR, { recursive: true });

const FPS = 30;
const XFADE = 0.7;

const FONT_SERIF = '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf';
const FONT_SANS = '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf';
const FONT_MONO_LIGHT = '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Light.ttf';
const FONT_MONO_MED = '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Medium.ttf';

interface ManifestItem {
  id: string;
  file: string;
  durationSec: number;
  text: string;
}

const manifest: ManifestItem[] = JSON.parse(
  fs.readFileSync(path.join(WORK_DIR, 'manifest.json'), 'utf8')
);

const clipDurations = [
  7.8,  // 01_open (voice 5.36s)
  14.0, // 02_dashboard (voice 11.64s)
  13.4, // 03_traces (voice 11.09s)
  12.4, // 04_judge (voice 10.15s)
  13.0, // 05_collab (voice 10.61s)
  13.6, // 06_close (voice 10.63s + serene fade out)
];

// Compute exact master timeline start of each scene accounting for XFADE overlaps
const sceneStarts: number[] = [];
let cursor = 0;
for (let i = 0; i < clipDurations.length; i++) {
  sceneStarts.push(Number(cursor.toFixed(3)));
  cursor += clipDurations[i] - (i < clipDurations.length - 1 ? XFADE : 0);
}
const TOTAL_DURATION = Number(cursor.toFixed(3));

console.log('Timeline plan:', { sceneStarts, clipDurations, TOTAL_DURATION });

// ---------------------------------------------------------------------------
// 1. Synthesize Luxury Obsidian Ambient Pad (48kHz Stereo 16-bit PCM WAV)
// ---------------------------------------------------------------------------
function generateAmbientWav(outPath: string, totalSec: number, transitions: number[]) {
  const sampleRate = 48000;
  const numSamples = Math.ceil((totalSec + 0.5) * sampleRate);
  const channels = 2;
  const dataBytes = numSamples * channels * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  // RIFF/WAV header
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * 2, 28);
  buf.writeUInt16LE(channels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  // D minor 9 architectural luxury chord harmonics
  const tones = [
    { freq: 36.708, amp: 0.24, pan: 0.0, lfoRate: 0.07, detune: 0.0 },   // D1 sub
    { freq: 73.416, amp: 0.28, pan: -0.15, lfoRate: 0.09, detune: 0.12 }, // D2 root
    { freq: 110.00, amp: 0.20, pan: 0.18, lfoRate: 0.11, detune: -0.15 }, // A2 fifth
    { freq: 146.83, amp: 0.14, pan: -0.30, lfoRate: 0.08, detune: 0.20 }, // D3 octave
    { freq: 164.81, amp: 0.11, pan: 0.35, lfoRate: 0.13, detune: -0.18 }, // E3 ninth
    { freq: 174.61, amp: 0.09, pan: -0.25, lfoRate: 0.06, detune: 0.14 }, // F3 minor third
    { freq: 220.00, amp: 0.08, pan: 0.28, lfoRate: 0.10, detune: -0.10 }, // A3 upper fifth
    { freq: 293.66, amp: 0.04, pan: -0.40, lfoRate: 0.14, detune: 0.25 }, // D4 air
    { freq: 329.63, amp: 0.03, pan: 0.42, lfoRate: 0.12, detune: -0.22 }, // E4 shimmer
  ];

  // Subtle crystalline harmonic bell pulses at key structural moments
  const chimes = [
    { time: 0.45, freq: 587.33, amp: 0.055, decay: 3.4 }, // D5 opening glisten
    { time: transitions[1] ?? 7.1, freq: 440.0, amp: 0.04, decay: 2.8 }, // A4 workspace reveal
    { time: transitions[2] ?? 20.4, freq: 523.25, amp: 0.035, decay: 2.6 }, // C5 traces
    { time: transitions[3] ?? 33.1, freq: 440.0, amp: 0.035, decay: 2.6 }, // A4 judge
    { time: transitions[4] ?? 44.8, freq: 659.25, amp: 0.038, decay: 2.8 }, // E5 collab
    { time: transitions[5] ?? 57.1, freq: 587.33, amp: 0.05, decay: 3.8 }, // D5 finale
    { time: Math.max(0, totalSec - 5.2), freq: 440.0, amp: 0.045, decay: 4.0 }, // A4 closing resolve
  ];

  // Gentle 1-pole low-pass filter state for velvety analog warmth
  let lpL = 0;
  let lpR = 0;
  const lpAlpha = 0.085; // silky warm cutoff around ~650Hz

  const twoPi = Math.PI * 2;
  let offset = 44;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Master envelope: 2.2s smooth swell in, 3.8s serene fade out
    let masterEnv = 1.0;
    if (t < 2.2) {
      const x = t / 2.2;
      masterEnv = x * x * (3 - 2 * x);
    } else if (t > totalSec - 3.8) {
      const rem = Math.max(0, (totalSec - t) / 3.8);
      masterEnv = rem * rem * (3 - 2 * rem);
    }

    // Subtle swell around chapter transitions
    let swell = 1.0;
    for (let k = 1; k < transitions.length; k++) {
      const dt = t - transitions[k];
      if (Math.abs(dt) < 2.2) {
        swell += 0.22 * Math.exp(-(dt * dt) / 1.1);
      }
    }

    let rawL = 0;
    let rawR = 0;

    for (let j = 0; j < tones.length; j++) {
      const tone = tones[j];
      const breathe = 0.72 + 0.28 * Math.sin(twoPi * tone.lfoRate * t + j * 1.17);
      const valL = Math.sin(twoPi * (tone.freq + tone.detune * 0.5) * t);
      const valR = Math.sin(twoPi * (tone.freq - tone.detune * 0.5) * t + 0.35);
      const gainL = tone.amp * breathe * (0.5 - tone.pan * 0.45);
      const gainR = tone.amp * breathe * (0.5 + tone.pan * 0.45);
      rawL += valL * gainL;
      rawR += valR * gainR;
    }

    // Apply warm low-pass to pad
    lpL += lpAlpha * (rawL - lpL);
    lpR += lpAlpha * (rawR - lpR);

    // Add pure crystalline chimes (unfiltered for luxury glass sparkle)
    let chimeL = 0;
    let chimeR = 0;
    for (let c = 0; c < chimes.length; c++) {
      const ch = chimes[c];
      const dt = t - ch.time;
      if (dt > 0 && dt < ch.decay * 3.5) {
        const attack = Math.min(1, dt / 0.045);
        const env = attack * Math.exp(-dt / ch.decay);
        const sig =
          Math.sin(twoPi * ch.freq * dt) * 0.78 +
          Math.sin(twoPi * ch.freq * 2.0 * dt) * 0.16 * Math.exp(-dt * 1.4);
        const pan = c % 2 === 0 ? -0.22 : 0.22;
        chimeL += sig * env * ch.amp * (0.5 - pan);
        chimeR += sig * env * ch.amp * (0.5 + pan);
      }
    }

    const outL = Math.max(-0.98, Math.min(0.98, (lpL * swell * 1.35 + chimeL) * masterEnv));
    const outR = Math.max(-0.98, Math.min(0.98, (lpR * swell * 1.35 + chimeR) * masterEnv));

    buf.writeInt16LE(Math.round(outL * 32767), offset);
    buf.writeInt16LE(Math.round(outR * 32767), offset + 2);
    offset += 4;
  }

  fs.writeFileSync(outPath, buf);
  console.log(`Generated luxury ambient score: ${outPath} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
}

const ambientPath = path.join(WORK_DIR, 'ambient.wav');
generateAmbientWav(ambientPath, TOTAL_DURATION, sceneStarts);

// ---------------------------------------------------------------------------
// 2. Mix Voiceover + Ambient Score -> Mastered Stereo WAV
// ---------------------------------------------------------------------------
const masterAudioPath = path.join(WORK_DIR, 'master_audio.wav');
{
  const voiceLeadOffsetSec = 1.0;
  const inputs: string[] = ['-i', ambientPath];
  for (const item of manifest) {
    inputs.push('-i', item.file);
  }

  const filterParts: string[] = [];
  // Ambient bed: gentle warm EQ & quiet luxury level beneath baritone voice
  filterParts.push(`[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=0.26[bed]`);

  const voiceLabels: string[] = [];
  for (let i = 0; i < manifest.length; i++) {
    const startMs = Math.round((sceneStarts[i] + voiceLeadOffsetSec) * 1000);
    const inIdx = i + 1;
    const lbl = `v${i}`;
    // Broadcast baritone polish: high-pass 75Hz, warm chest +1.6dB @ 160Hz, silk clarity +1.8dB @ 3.2kHz, gentle compression
    filterParts.push(
      `[${inIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,` +
        `highpass=f=75,` +
        `equalizer=f=160:t=q:w=1.1:g=1.6,` +
        `equalizer=f=3200:t=q:w=1.4:g=1.8,` +
        `acompressor=threshold=-20dB:ratio=2.2:attack=12:release=140:makeup=2.2,` +
        `adelay=${startMs}|${startMs}[${lbl}]`
    );
    voiceLabels.push(`[${lbl}]`);
  }

  // Mix all voice stems cleanly (no normalization attenuation)
  filterParts.push(
    `${voiceLabels.join('')}amix=inputs=${voiceLabels.length}:duration=longest:normalize=0,volume=1.18[vox]`
  );
  // Combine voice + ambient bed, trim to exact video duration, broadcast loudness master
  filterParts.push(
    `[bed][vox]amix=inputs=2:duration=longest:normalize=0,` +
      `atrim=0:${TOTAL_DURATION},afade=t=out:st=${(TOTAL_DURATION - 1.6).toFixed(2)}:d=1.6,` +
      `loudnorm=I=-15:TP=-1.5:LRA=9[aout]`
  );

  execFileSync(
    'ffmpeg',
    [
      '-y',
      ...inputs,
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[aout]',
      '-c:a',
      'pcm_s16le',
      '-ar',
      '48000',
      '-ac',
      '2',
      masterAudioPath,
    ],
    { stdio: 'inherit' }
  );
  console.log('Mastered stereo audio:', masterAudioPath);
}

// ---------------------------------------------------------------------------
// 3. Render 6 Luxury 1080p @ 30fps Chapters
// ---------------------------------------------------------------------------
function runFfmpeg(args: string[]) {
  execFileSync('ffmpeg', ['-y', ...args], { stdio: 'inherit' });
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\\\'")
    .replace(/,/g, '\\,')
    .replace(/%/g, '\\%');
}

function fadeAlpha(inStart: number, inDur: number, outStart: number, outDur: number): string {
  const inEnd = (inStart + inDur).toFixed(2);
  const outEnd = (outStart + outDur).toFixed(2);
  return `if(lt(t\\,${inStart.toFixed(2)})\\,0\\,if(lt(t\\,${inEnd})\\,(t-${inStart.toFixed(2)})/${inDur.toFixed(2)}\\,if(lt(t\\,${outStart.toFixed(2)})\\,1\\,if(lt(t\\,${outEnd})\\,(${outEnd}-t)/${outDur.toFixed(2)}\\,0))))`;
}

const sceneFiles: string[] = [];

// --- SCENE 1: Obsidian Core Opening Title ---
{
  const dur = clipDurations[0];
  const frames = Math.round(dur * FPS);
  const out = path.join(WORK_DIR, 'scene_01.mp4');
  sceneFiles.push(out);

  const a1 = fadeAlpha(0.55, 0.95, dur - 1.15, 0.75);
  const a2 = fadeAlpha(0.85, 1.0, dur - 1.15, 0.75);
  const a3 = fadeAlpha(1.45, 1.0, dur - 1.15, 0.75);

  const vf = [
    `scale=3840:2160:force_original_aspect_ratio=increase,crop=3840:2160`,
    `zoompan=z='1.02+0.075*(on/${frames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${FPS}`,
    `eq=brightness=-0.11:contrast=1.08:saturation=0.90`,
    `vignette=PI/3.4`,
    // Subtle obsidian center vignette band for razor-sharp serif legibility
    `drawbox=x=0:y=0:w=1920:h=1080:color=#07080B@0.38:t=fill`,
    // Architectural gallery hairline frame
    `drawbox=x=38:y=38:w=1844:h=1004:color=#FFFFFF@0.09:t=1`,
    // Emerald precision accent bar centered above title
    `drawbox=x=936:y=394:w=48:h=2:color=#10B981@0.90:t=fill:enable='between(t,0.55,${(dur - 0.35).toFixed(2)})'`,
    // Eyebrow
    `drawtext=fontfile=${FONT_MONO_LIGHT}:text='${escapeDrawtext('A I   A G E N T   A S S U R A N C E   S T U D I O')}':fontsize=17:fontcolor=0xD4D4D8:x=(w-text_w)/2:y=420:alpha='${a1}'`,
    // Hero Serif Wordmark
    `drawtext=fontfile=${FONT_SERIF}:text='Valence':fontsize=116:fontcolor=0xFAFAFA:x=(w-text_w)/2:y=466:alpha='${a2}'`,
    // Subtle silver hairline divider
    `drawbox=x=860:y=612:w=200:h=1:color=#FFFFFF@0.26:t=fill:enable='between(t,1.2,${(dur - 0.35).toFixed(2)})'`,
    // Quiet luxury subtitle
    `drawtext=fontfile=${FONT_SANS}:text='${escapeDrawtext('Evaluate.  Validate.  Deploy with Confidence.')}':fontsize=24:fontcolor=0xC7C7D1:x=(w-text_w)/2:y=638:alpha='${a3}'`,
    `fade=t=in:st=0:d=0.9`,
    `format=yuv420p`,
  ].join(',');

  runFfmpeg([
    '-loop', '1',
    '-i', 'src/assets/images/valence_hero_core_1797230827066.jpg',
    '-t', String(dur),
    '-vf', vf,
    '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    out,
  ]);
}

// --- SCENE 2: REAL VALENCE WORKSPACE SHOWCASE (Asymmetric Luxury Gallery) ---
{
  const dur = clipDurations[1];
  const frames = Math.round(dur * FPS);
  const out = path.join(WORK_DIR, 'scene_02.mp4');
  sceneFiles.push(out);

  const aEye = fadeAlpha(0.55, 0.8, dur - 1.0, 0.7);
  const aHead = fadeAlpha(0.85, 0.85, dur - 1.0, 0.7);
  const aBody = fadeAlpha(1.25, 0.9, dur - 1.0, 0.7);

  // Build composite:
  // [0:v] real dashboard screenshot (1713x1319)
  // Background: deeply blurred obsidian atmospheric glow of the real dashboard
  // Foreground right showcase (1160x893): ultra-crisp gentle zoompan inside an architectural frame
  // Left column (x=92): calm luxury typography explaining what the viewer is seeing
  const filterComplex = [
    `[0:v]split=2[bgsrc][fgsrc]`,
    `[bgsrc]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,gblur=sigma=42,eq=brightness=-0.34:saturation=0.55[bg]`,
    `[fgsrc]scale=2320:1786:flags=lanczos,zoompan=z='1.0+0.048*(on/${frames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1160x893:fps=${FPS}[dash]`,
    // Soft ambient shadow card behind the dashboard frame
    `[bg]drawbox=x=0:y=0:w=1920:h=1080:color=#07080B@0.72:t=fill,` +
      `drawbox=x=38:y=38:w=1844:h=1004:color=#FFFFFF@0.08:t=1,` +
      `drawbox=x=666:y=84:w=1178:h=911:color=#030406@0.88:t=fill,` +
      `drawbox=x=673:y=91:w=1164:h=897:color=#FFFFFF@0.18:t=2[canvas]`,
    `[canvas][dash]overlay=x=675:y=93:shortest=1,` +
      // Left editorial rail typography
      `drawbox=x=96:y=282:w=10:h=10:color=#10B981@0.95:t=fill:enable='between(t,0.5,${(dur - 0.3).toFixed(2)})',` +
      `drawtext=fontfile=${FONT_MONO_MED}:text='${escapeDrawtext('01  /  LIVE WORKSPACE')}':fontsize=16:fontcolor=0x10B981:x=118:y=279:alpha='${aEye}',` +
      `drawtext=fontfile=${FONT_SERIF}:text='Private':fontsize=60:fontcolor=0xFAFAFA:x=94:y=328:alpha='${aHead}',` +
      `drawtext=fontfile=${FONT_SERIF}:text='Command':fontsize=60:fontcolor=0xFAFAFA:x=94:y=398:alpha='${aHead}',` +
      `drawtext=fontfile=${FONT_SERIF}:text='Center':fontsize=60:fontcolor=0xD4D4D8:x=94:y=468:alpha='${aHead}',` +
      `drawbox=x=96:y=556:w=110:h=1:color=#FFFFFF@0.26:t=fill:enable='between(t,1.1,${(dur - 0.3).toFixed(2)})',` +
      `drawtext=fontfile=${FONT_SANS}:text='${escapeDrawtext('Inspect overall quality scores, pass rates,')}':fontsize=21:fontcolor=0xB4B4BE:x=96:y=586:alpha='${aBody}',` +
      `drawtext=fontfile=${FONT_SANS}:text='${escapeDrawtext('category health, and active regressions')}':fontsize=21:fontcolor=0xB4B4BE:x=96:y=618:alpha='${aBody}',` +
      `drawtext=fontfile=${FONT_SANS}:text='${escapeDrawtext('across every AI agent project.')}':fontsize=21:fontcolor=0xB4B4BE:x=96:y=650:alpha='${aBody}',` +
      `drawbox=x=96:y=748:w=490:h=1:color=#FFFFFF@0.10:t=fill:enable='between(t,1.4,${(dur - 0.3).toFixed(2)})',` +
      `drawtext=fontfile=${FONT_MONO_LIGHT}:text='${escapeDrawtext('QUALITY METRICS  ·  CATEGORY HEALTH')}':fontsize=13:fontcolor=0x8E8E9A:x=96:y=772:alpha='${aBody}',` +
      `drawtext=fontfile=${FONT_MONO_LIGHT}:text='${escapeDrawtext('LIVE PRESENCE    ·  FAILURE TRIAGE')}':fontsize=13:fontcolor=0x8E8E9A:x=96:y=798:alpha='${aBody}',` +
      `format=yuv420p[vout]`,
  ].join(';');

  runFfmpeg([
    '-loop', '1',
    '-i', 'public/assets/aistudio/image_3f9cc220.png',
    '-t', String(dur),
    '-filter_complex', filterComplex,
    '-map', '[vout]',
    '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    out,
  ]);
}

// Helper for Luxury Editorial Plate Chapters (Scenes 3, 4, 5)
function renderEditorialScene(opts: {
  imagePath: string;
  outPath: string;
  dur: number;
  eyebrow: string;
  title: string;
  subtitle1: string;
  subtitle2: string;
  zoomDirection: 'in' | 'out';
}) {
  const frames = Math.round(opts.dur * FPS);
  const aEye = fadeAlpha(0.55, 0.8, opts.dur - 1.0, 0.7);
  const aHead = fadeAlpha(0.85, 0.85, opts.dur - 1.0, 0.7);
  const aBody = fadeAlpha(1.2, 0.85, opts.dur - 1.0, 0.7);

  const zoomExpr =
    opts.zoomDirection === 'in'
      ? `1.01+0.075*(on/${frames})`
      : `1.085-0.075*(on/${frames})`;

  const vf = [
    `scale=3840:2160:force_original_aspect_ratio=increase,crop=3840:2160`,
    `zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${FPS}`,
    `eq=brightness=-0.05:contrast=1.06:saturation=0.96`,
    `vignette=PI/3.5`,
    // Layered obsidian lower editorial scrim (feathered look via stacked bands)
    `drawbox=x=0:y=660:w=1920:h=420:color=#07080B@0.35:t=fill`,
    `drawbox=x=0:y=740:w=1920:h=340:color=#07080B@0.52:t=fill`,
    `drawbox=x=0:y=820:w=1920:h=260:color=#07080B@0.68:t=fill`,
    // Subtle gallery hairline frame
    `drawbox=x=38:y=38:w=1844:h=1004:color=#FFFFFF@0.09:t=1`,
    // Top-right quiet brand watermark
    `drawtext=fontfile=${FONT_MONO_LIGHT}:text='VALENCE':fontsize=14:fontcolor=0xFFFFFF@0.42:x=1794:y=64`,
    // Emerald marker + chapter eyebrow
    `drawbox=x=108:y=778:w=36:h=2:color=#10B981@0.92:t=fill:enable='between(t,0.55,${(opts.dur - 0.3).toFixed(2)})'`,
    `drawtext=fontfile=${FONT_MONO_MED}:text='${escapeDrawtext(opts.eyebrow)}':fontsize=16:fontcolor=0x10B981:x=158:y=770:alpha='${aEye}'`,
    // Headline
    `drawtext=fontfile=${FONT_SERIF}:text='${escapeDrawtext(opts.title)}':fontsize=54:fontcolor=0xFAFAFA:x=106:y=808:alpha='${aHead}'`,
    // Subtitle (2 crisp lines)
    `drawtext=fontfile=${FONT_SANS}:text='${escapeDrawtext(opts.subtitle1)}':fontsize=23:fontcolor=0xD4D4D8:x=108:y=886:alpha='${aBody}'`,
    `drawtext=fontfile=${FONT_SANS}:text='${escapeDrawtext(opts.subtitle2)}':fontsize=23:fontcolor=0xA1A1AA:x=108:y=920:alpha='${aBody}'`,
    `format=yuv420p`,
  ].join(',');

  runFfmpeg([
    '-loop', '1',
    '-i', opts.imagePath,
    '-t', String(opts.dur),
    '-vf', vf,
    '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    opts.outPath,
  ]);
}

// --- SCENE 3: Trace Ingestion & Adversarial Synthesis ---
{
  const out = path.join(WORK_DIR, 'scene_03.mp4');
  sceneFiles.push(out);
  renderEditorialScene({
    imagePath: 'src/assets/images/valence_film_traces_1797268226854.jpg',
    outPath: out,
    dur: clipDurations[2],
    eyebrow: '02  /  INGEST & SYNTHESIZE',
    title: 'From Real Traces to Stress Suites',
    subtitle1: 'Import production conversation traces and validate every turn automatically.',
    subtitle2: 'Synthesize golden benchmarks alongside prompt-injection, privacy, and guardrail tests.',
    zoomDirection: 'in',
  });
}

// --- SCENE 4: Deterministic Checks & Isolated AI Judge ---
{
  const out = path.join(WORK_DIR, 'scene_04.mp4');
  sceneFiles.push(out);
  renderEditorialScene({
    imagePath: 'src/assets/images/valence_film_judge_1797268226754.jpg',
    outPath: out,
    dur: clipDurations[3],
    eyebrow: '03  /  SCORE & COMPARE',
    title: 'Isolated AI Judge & Version Diffs',
    subtitle1: 'Pair deterministic assertions with an impartial, rubric-driven AI evaluator.',
    subtitle2: 'Compare candidate agent releases side by side to catch silent regressions early.',
    zoomDirection: 'out',
  });
}

// --- SCENE 5: Live Real-Time Collaboration & 3-Step Revert ---
{
  const out = path.join(WORK_DIR, 'scene_05.mp4');
  sceneFiles.push(out);
  renderEditorialScene({
    imagePath: 'src/assets/images/valence_film_collab_1797268227702.jpg',
    outPath: out,
    dur: clipDurations[4],
    eyebrow: '04  /  COLLABORATE LIVE',
    title: 'Live Presence. Role Access. Instant Revert.',
    subtitle1: 'Work simultaneously as Owners, Editors, and Viewers in one shared workspace.',
    subtitle2: 'Every update syncs in real time with a full activity timeline and three-step revert.',
    zoomDirection: 'in',
  });
}

// --- SCENE 6: Closing Flagship Lockup ---
{
  const dur = clipDurations[5];
  const frames = Math.round(dur * FPS);
  const out = path.join(WORK_DIR, 'scene_06.mp4');
  sceneFiles.push(out);

  const a1 = fadeAlpha(0.65, 0.9, dur - 2.4, 0.9);
  const a2 = fadeAlpha(1.0, 1.0, dur - 2.2, 1.0);
  const a3 = fadeAlpha(1.8, 1.0, dur - 2.2, 1.0);
  const a4 = fadeAlpha(2.6, 1.0, dur - 2.2, 1.0);

  const vf = [
    `scale=3840:2160:force_original_aspect_ratio=increase,crop=3840:2160`,
    `zoompan=z='1.10-0.085*(on/${frames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${FPS}`,
    `eq=brightness=-0.12:contrast=1.08:saturation=0.88`,
    `vignette=PI/3.2`,
    `drawbox=x=0:y=0:w=1920:h=1080:color=#07080B@0.48:t=fill`,
    `drawbox=x=38:y=38:w=1844:h=1004:color=#FFFFFF@0.09:t=1`,
    `drawtext=fontfile=${FONT_MONO_MED}:text='${escapeDrawtext('AUDIT-READY ASSURANCE REPORTS')}':fontsize=16:fontcolor=0x10B981:x=(w-text_w)/2:y=388:alpha='${a1}'`,
    `drawtext=fontfile=${FONT_SERIF}:text='Valence':fontsize=124:fontcolor=0xFAFAFA:x=(w-text_w)/2:y=432:alpha='${a2}'`,
    `drawbox=x=830:y=588:w=260:h=1:color=#FFFFFF@0.32:t=fill:enable='between(t,1.6,${(dur - 1.5).toFixed(2)})'`,
    `drawtext=fontfile=${FONT_SANS}:text='${escapeDrawtext('Evaluate.  Validate.  Deploy with Confidence.')}':fontsize=27:fontcolor=0xE4E4E7:x=(w-text_w)/2:y=616:alpha='${a3}'`,
    `drawtext=fontfile=${FONT_MONO_LIGHT}:text='${escapeDrawtext('REAL-TIME COLLABORATIVE AI AGENT EVALUATION PLATFORM')}':fontsize=14:fontcolor=0x8E8E9A:x=(w-text_w)/2:y=674:alpha='${a4}'`,
    `fade=t=out:st=${(dur - 1.9).toFixed(2)}:d=1.9`,
    `format=yuv420p`,
  ].join(',');

  runFfmpeg([
    '-loop', '1',
    '-i', 'src/assets/images/valence_hero_core_1797230827066.jpg',
    '-t', String(dur),
    '-vf', vf,
    '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    out,
  ]);
}

// ---------------------------------------------------------------------------
// 4. Chain All 6 Scenes with Smooth 0.7s xfade Dissolves + Mux Master Audio
// ---------------------------------------------------------------------------
{
  const inputs: string[] = [];
  for (const sf of sceneFiles) {
    inputs.push('-i', sf);
  }
  inputs.push('-i', masterAudioPath);

  const xfParts: string[] = [];
  let prev = '[0:v]';
  for (let i = 1; i < sceneFiles.length; i++) {
    const offset = sceneStarts[i].toFixed(3);
    const nextLabel = i === sceneFiles.length - 1 ? '[vfinal]' : `[xf${i}]`;
    xfParts.push(
      `${prev}[${i}:v]xfade=transition=fade:duration=${XFADE}:offset=${offset}${nextLabel}`
    );
    prev = nextLabel;
  }

  runFfmpeg([
    ...inputs,
    '-filter_complex',
    xfParts.join(';'),
    '-map', '[vfinal]',
    '-map', `${sceneFiles.length}:a`,
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-level:v', '4.1',
    '-pix_fmt', 'yuv420p',
    '-preset', 'medium',
    '-crf', '20',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-movflags', '+faststart',
    '-shortest',
    OUT_MP4,
  ]);

  console.log('FINAL FILM RENDERED:', OUT_MP4);
}

// ---------------------------------------------------------------------------
// 5. Export 4 QA Preview Frames for Visual Inspection
// ---------------------------------------------------------------------------
const qaSamples = [
  { name: 'qa_s1_open.jpg', ts: 3.5 },
  { name: 'qa_s2_dashboard.jpg', ts: 12.5 },
  { name: 'qa_s3_traces.jpg', ts: 25.5 },
  { name: 'qa_s6_close.jpg', ts: 62.5 },
];
for (const q of qaSamples) {
  runFfmpeg([
    '-ss', String(q.ts),
    '-i', OUT_MP4,
    '-vframes', '1',
    '-q:v', '2',
    path.join(WORK_DIR, q.name),
  ]);
}

// Save chapter metadata for the UI player
const chapterMeta = [
  { label: 'Overview', time: sceneStarts[0] },
  { label: 'Live Workspace', time: sceneStarts[1] },
  { label: 'Trace Synthesis', time: sceneStarts[2] },
  { label: 'AI Judge', time: sceneStarts[3] },
  { label: 'Live Team', time: sceneStarts[4] },
  { label: 'Release', time: sceneStarts[5] },
];
console.log('CHAPTER_META:', JSON.stringify(chapterMeta));
