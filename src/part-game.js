/* =====================================================================
   SOUND: things you'd hear for real (cards, dice, a dart, a blade in wood, a bite, a blast, a stamp, glass) are short
   recordings (Kenney, CC0); jingles and UI blips are synthesized with Web Audio. Reverb + compressor for punch.
   Every recorded sound also has a synthesized version, played until the recordings are decoded (or if one can't be)
   ===================================================================== */
const SE_KEY = 'nomige-se';
function impulse(ctx, dur, decay) {
  const len = Math.floor(ctx.sampleRate * dur);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return b;
}
function sendOut(A, g, rv) {
  g.connect(A.o);
  if (rv) { const s = A.c.createGain(); s.gain.value = rv; g.connect(s); s.connect(A.r); }
}
let SOFTSQ = null;
function softSquare(c) {
  if (SOFTSQ && SOFTSQ.c === c) return SOFTSQ.w;
  const N = 24, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
  for (let n = 1; n <= N; n++) im[n] = (n % 2 ? 1 : 0.16) / Math.pow(n, 1.55);
  SOFTSQ = { c, w: c.createPeriodicWave(re, im) };
  return SOFTSQ.w;
}
/* the recordings: short mono MP3s built into the page as base64 (nothing to fetch — works offline and under the CSP).
   Decoded once the audio is unlocked */
const SMP_DATA = __SMP_DATA__;
const SMP = { buf: {}, started: false };
function smpLoad(A) {
  if (SMP.started) return;
  SMP.started = true;
  Object.keys(SMP_DATA).forEach(k => {
    try {
      const bin = atob(SMP_DATA[k]), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const done = b => {
        if (!b || SMP.buf[k]) return;
        /* start where the sound starts (MP3s carry a few ms of silence up front), so hits land on time */
        const d = b.getChannelData(0);
        let pk = 0;
        for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > pk) pk = v; }
        let st = 0;
        while (st < d.length && Math.abs(d[st]) < pk * 0.02) st++;
        SMP.buf[k] = { b, off: Math.max(0, st - 24) / b.sampleRate };
      };
      const pr = A.c.decodeAudioData(u.buffer, done, () => { /* that one stays synthesized */ });
      if (pr && pr.then) pr.then(done, () => { /* ignore */ });
    } catch (_) { /* that one stays synthesized */ }
  });
}
/* play one recording: o = { g, rate, vary (± random pitch, default 4%), lp, hp, drive (grit), rv, d (cut off after d seconds) } */
function smp(A, t, k, o) {
  if (Array.isArray(k)) k = k[Math.floor(Math.random() * k.length)];
  const s = SMP.buf[k];
  if (!s) return false;
  o = o || {};
  const c = A.c, src = c.createBufferSource(), g = c.createGain();
  src.buffer = s.b;
  src.playbackRate.value = (o.rate || 1) * (1 + (o.vary == null ? 0.04 : o.vary) * (Math.random() * 2 - 1));
  let node = src;
  if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; node.connect(f); node = f; }
  if (o.hp) { const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.hp; node.connect(f); node = f; }
  if (o.drive) { const ws = c.createWaveShaper(); ws.curve = distCurve(o.drive); node.connect(ws); node = ws; }
  node.connect(g);
  const gv = o.g == null ? 0.8 : o.g;
  g.gain.setValueAtTime(gv, t);
  if (o.d) { g.gain.setValueAtTime(gv, t + o.d * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + o.d); }
  sendOut(A, g, o.rv);
  src.start(t, s.off);
  if (o.d) src.stop(t + o.d + 0.02);
  return true;
}
function tone(A, t, o) {
  const c = A.c, osc = c.createOscillator(), g = c.createGain();
  /* 'square' is a rounded square (the odd harmonics rolled off, a touch of even ones): warm instead of 8-bit buzz */
  if (o.type === 'square') osc.setPeriodicWave(softSquare(c)); else osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(o.f, t);
  if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.bend || o.d));
  if (o.det) osc.detune.value = o.det;
  let node = osc;
  if (o.lp) {
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = o.q || 1;
    fl.frequency.setValueAtTime(o.lp, t);
    if (o.lp2) fl.frequency.exponentialRampToValueAtTime(o.lp2, t + o.d);
    osc.connect(fl); node = fl;
  }
  const a = o.a || 0.005, peak = o.g || 0.2, d = o.d;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  if (o.sus) { const rel = Math.min(o.rel || 0.15, d - a - 0.01); g.gain.setValueAtTime(peak, t + d - rel); }
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  /* the rounded-square blips (jingles, beeps) get a little room around them unless a sound says otherwise */
  node.connect(g); sendOut(A, g, o.rv == null && o.type === 'square' ? 0.18 : o.rv);
  if (o.vib) {
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.value = o.vibD || 6;
    l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + d + 0.05);
  }
  osc.start(t); osc.stop(t + d + 0.05);
}
function noise(A, t, o) {
  const c = A.c, src = c.createBufferSource();
  src.buffer = A.nb;
  const fl = c.createBiquadFilter(); fl.type = o.type || 'bandpass'; fl.Q.value = o.q || 1;
  fl.frequency.setValueAtTime(o.f || 1000, t);
  if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + o.d);
  const g = c.createGain(), a = o.a || 0.008;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.g || 0.2, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
  src.connect(fl); fl.connect(g); sendOut(A, g, o.rv);
  src.start(t, Math.random() * 1.5); src.stop(t + o.d + 0.05);
}
const kick = (A, t, g) => { tone(A, t, { type: 'sine', f: 165, f2: 42, bend: 0.2, d: 0.38, g: g || 0.9 }); noise(A, t, { d: 0.03, g: (g || 0.9) * 0.35, type: 'highpass', f: 3000 }); };
/* snare: the crack (bright noise), the rattle of the wires, and the drum's body */
const snare = (A, t, g) => { g = g || 0.45; noise(A, t, { d: 0.17, g, type: 'bandpass', f: 2300, q: 0.55, rv: 0.18 }); noise(A, t, { d: 0.05, g: g * 0.45, type: 'highpass', f: 5500 }); tone(A, t, { type: 'sine', f: 200, f2: 165, d: 0.09, g: g * 0.55 }); tone(A, t, { type: 'triangle', f: 330, f2: 260, d: 0.05, g: g * 0.2 }); };
const crash = (A, t, g) => noise(A, t, { d: 1.7, g: g || 0.3, type: 'highpass', f: 4500, rv: 0.5 });
const brass = (A, t, freqs, d, g, o) => { o = o || {}; freqs.forEach(f => [-9, 9].forEach(det => tone(A, t, { type: 'sawtooth', f, det, d, g: g || 0.08, a: 0.02, lp: o.lp || 900, lp2: o.lp2 || 2800, q: 1.3, sus: 1, rel: 0.14, rv: 0.25 }))); };
const sparkle = (A, t, n) => { const P = [2093, 2349.3, 2637, 3136, 3520, 4186, 4698.6]; for (let i = 0; i < n; i++) tone(A, t + i * 0.055 + Math.random() * 0.02, { type: 'triangle', f: P[Math.floor(Math.random() * P.length)], d: 0.35, g: 0.05, rv: 0.6 }); };
const harp = (A, t) => [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5, 1568, 1760, 2093].forEach((f, i) => tone(A, t + i * 0.045, { type: 'triangle', f, d: 0.7, g: 0.07, rv: 0.55 }));
const choir = (A, t, freqs, d, g) => freqs.forEach(f => [-11, 0, 11].forEach(det => tone(A, t, { type: 'sawtooth', f, det, d, g, a: 0.35, sus: 1, rel: 0.5, lp: 1900, lp2: 1100, q: 2, rv: 0.7, vib: 5, vibD: 3 })));
/* orchestral shock hit ("ガーン"): detuned saw + square cluster, driven, bright-to-dark filter sweep, long reverb tail */
function stab(A, t, freqs, d, g, o) {
  o = o || {};
  const c = A.c, fl = c.createBiquadFilter(), gg = c.createGain();
  fl.type = 'lowpass'; fl.Q.value = 1.4;
  fl.frequency.setValueAtTime(o.lp || 5000, t); fl.frequency.exponentialRampToValueAtTime(o.lp2 || 400, t + d);
  gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(g, t + 0.006);
  gg.gain.exponentialRampToValueAtTime(g * 0.4, t + Math.min(0.2, d * 0.5)); gg.gain.exponentialRampToValueAtTime(0.0001, t + d);
  let node = fl;
  if (o.drive) { const ws = c.createWaveShaper(); ws.curve = distCurve(o.drive); fl.connect(ws); node = ws; }
  node.connect(gg); sendOut(A, gg, o.rv == null ? 0.5 : o.rv);
  const per = 1 / (freqs.length * 2.5);
  freqs.forEach(f => [['sawtooth', -14, 1], ['sawtooth', 14, 1], ['square', 7, 0.5]].forEach(([type, det, lv]) => {
    const os = c.createOscillator(), og = c.createGain();
    os.type = type; os.frequency.value = f; os.detune.value = det; og.gain.value = per * lv;
    os.connect(og); og.connect(fl); os.start(t); os.stop(t + d + 0.05);
  }));
}
const timpani = (A, t, f, g) => { tone(A, t, { type: 'sine', f: f * 1.5, f2: f, bend: 0.05, d: 1.3, g: g || 0.9, rv: 0.4 }); noise(A, t, { d: 0.18, g: (g || 0.9) * 0.45, type: 'lowpass', f: 500, rv: 0.3 }); };
const thunder = (A, t) => { noise(A, t, { d: 0.14, g: 0.7, type: 'highpass', f: 1400 }); noise(A, t + 0.02, { d: 2.4, g: 0.6, type: 'lowpass', f: 1400, f2: 70, q: 0.3, rv: 0.4 }); kick(A, t, 1); };
/* demonic "ha-ha-ha": a sawtooth voice through vowel formants, pitched down each syllable, doubled an octave below */
function laugh(A, t) {
  const c = A.c;
  for (let i = 0; i < 5; i++) {
    const tt = t + i * 0.19, f = 190 - i * 14;
    [[1, 1], [0.5, 0.8]].forEach(([mul, lv]) => {
      [[750, 6, 3.8], [1200, 7, 2.5], [2500, 9, 1.0]].forEach(([ff, q, g]) => {
        const o = c.createOscillator(), bp = c.createBiquadFilter(), gg = c.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f * mul * 1.18, tt); o.frequency.exponentialRampToValueAtTime(f * mul, tt + 0.1);
        bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = q;
        gg.gain.setValueAtTime(0.0001, tt); gg.gain.exponentialRampToValueAtTime(g * lv, tt + 0.02); gg.gain.exponentialRampToValueAtTime(0.0001, tt + 0.16);
        o.connect(bp); bp.connect(gg); sendOut(A, gg, 0.45);
        o.start(tt); o.stop(tt + 0.2);
      });
    });
    noise(A, tt, { d: 0.05, g: 0.12, type: 'bandpass', f: 1700, q: 0.8 });
  }
}
const heart = (A, t, g) => { tone(A, t, { type: 'sine', f: 78, f2: 40, bend: 0.09, d: 0.2, g: g || 1 }); tone(A, t + 0.17, { type: 'sine', f: 66, f2: 36, bend: 0.09, d: 0.24, g: (g || 1) * 0.75 }); };
const bellHit = (A, t, f, d, g) => { tone(A, t, { type: 'sine', f, d, g, rv: 0.6 }); tone(A, t, { type: 'sine', f: f * 2.76, d: d * 0.5, g: g * 0.45, rv: 0.6 }); tone(A, t, { type: 'sine', f: f * 5.4, d: d * 0.25, g: g * 0.25, rv: 0.6 }); };
const SOUNDS = {
  /* 負け演出 */
  hanko: (A, t) => { kick(A, t, 1.3); noise(A, t, { d: 0.12, g: 0.6, type: 'lowpass', f: 1400 }); tone(A, t, { type: 'triangle', f: 160, f2: 70, d: 0.3, g: 0.4 }); noise(A, t + 0.01, { d: 0.05, g: 0.35, type: 'highpass', f: 3000 }); crash(A, t, 0.18); },
  mnWarn: (A, t) => [0, 0.14].forEach(dt => tone(A, t + dt, { type: 'square', f: 1480, d: 0.09, g: 0.08 })),
  mnPop: (A, t) => { kick(A, t, 1); noise(A, t, { d: 0.6, g: 0.45, type: 'lowpass', f: 2200, f2: 120, rv: 0.3 }); noise(A, t, { d: 0.05, g: 0.5, type: 'highpass', f: 1500 }); },
  skLaugh: (A, t) => { laugh(A, t); [146.83, 155.56, 207.65].forEach(f => tone(A, t, { type: 'sawtooth', f, d: 1.6, g: 0.06, lp: 2000, lp2: 300, rv: 0.6, vib: 5, vibD: 6 })); kick(A, t, 1.1); },
  corkFly: (A, t) => { tone(A, t, { type: 'sine', f: 1400, f2: 500, bend: 1.1, d: 1.2, g: 0.07, vib: 14, vibD: 30 }); noise(A, t, { d: 1.1, g: 0.08, type: 'bandpass', f: 3500, f2: 900, q: 1.2 }); },
  corkBonk: (A, t) => { tone(A, t, { type: 'sine', f: 520, f2: 260, bend: 0.06, d: 0.18, g: 0.5 }); noise(A, t, { d: 0.05, g: 0.4, type: 'bandpass', f: 1200, q: 2 }); tone(A, t + 0.08, { type: 'triangle', f: 1300, f2: 900, d: 0.25, g: 0.08, vib: 20, vibD: 50 }); },
  dropLand: (A, t) => { tone(A, t, { type: 'sine', f: 1600, f2: 400, bend: 0.5, d: 0.55, g: 0.08 }); kick(A, t + 0.55, 0.8); tone(A, t + 0.55, { type: 'sine', f: 180, f2: 620, bend: 0.2, d: 0.4, g: 0.18, vib: 12, vibD: 25 }); },
  missFall: (A, t) => { tone(A, t, { type: 'sine', f: 1800, f2: 250, bend: 0.55, d: 0.6, g: 0.1 }); kick(A, t + 0.6, 0.9); noise(A, t + 0.6, { d: 0.15, g: 0.3, type: 'lowpass', f: 900 }); },
  sizzle: (A, t) => { noise(A, t, { d: 1.6, g: 0.16, type: 'highpass', f: 3500, a: 0.1, rv: 0.2 }); for (let i = 0; i < 8; i++) noise(A, t + Math.random() * 1.3, { d: 0.03, g: 0.12, type: 'bandpass', f: 2000 + Math.random() * 2500, q: 3 }); },
  /* ミニゲームモード */
  mgStart: (A, t) => { [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => tone(A, t + i * 0.06, { type: 'square', f, d: 0.09, g: 0.07 })); brass(A, t + 0.38, [523.25, 659.25, 783.99, 1046.5], 0.6, 0.06, { lp: 1800, lp2: 4200 }); kick(A, t + 0.38, 0.8); crash(A, t + 0.38, 0.3); sparkle(A, t + 0.4, 10); },
  mgRound: (A, t) => [0, 0.3].forEach(dt => { [1180, 2310, 3540].forEach((f, i) => tone(A, t + dt, { type: 'sine', f, d: 1.1 - i * 0.3, g: 0.17 / (i + 1), rv: 0.4 })); noise(A, t + dt, { d: 0.03, g: 0.3, type: 'highpass', f: 3000 }); }),
  rlTick: (A, t) => { tone(A, t, { type: 'triangle', f: 1350, f2: 900, d: 0.035, g: 0.13 }); noise(A, t, { d: 0.02, g: 0.1, type: 'bandpass', f: 2500, q: 3 }); },
  rlStop: (A, t) => { bellHit(A, t, 1568, 0.6, 0.14); tone(A, t, { type: 'square', f: 784, d: 0.12, g: 0.08 }); },
  rlLand: (A, t) => { [784, 987.77, 1174.7].forEach((f, i) => tone(A, t + i * 0.09, { type: 'square', f, d: 0.1, g: 0.09 })); brass(A, t + 0.3, [587.33, 739.99, 880, 1174.7], 0.7, 0.07, { lp: 2000, lp2: 5000 }); snare(A, t + 0.3, 0.35); kick(A, t + 0.3, 0.9); crash(A, t + 0.3, 0.3); sparkle(A, t + 0.32, 12); },
  mgMark: (A, t) => { kick(A, t, 0.7); noise(A, t, { d: 0.08, g: 0.35, type: 'lowpass', f: 1200 }); tone(A, t + 0.02, { type: 'triangle', f: 330, f2: 220, d: 0.15, g: 0.15 }); },
  mgRewind: (A, t) => { tone(A, t, { type: 'sawtooth', f: 1800, f2: 250, d: 0.4, g: 0.07, lp: 3000 }); noise(A, t, { d: 0.4, g: 0.12, type: 'bandpass', f: 3000, f2: 400, q: 1.5 }); },
  cupIn: (A, t) => { bellHit(A, t, 2637, 0.5, 0.12); bellHit(A, t + 0.07, 3136, 0.5, 0.1); kick(A, t, 1); crash(A, t, 0.35); brass(A, t + 0.05, [392, 493.88, 587.33, 783.99], 0.8, 0.08, { lp: 1600, lp2: 4500 }); noise(A, t + 0.05, { d: 1.3, g: 0.2, type: 'bandpass', f: 1100, q: 0.5, a: 0.12, rv: 0.4 }); sparkle(A, t + 0.1, 14); },
  glug: (A, t) => [0, 0.11, 0.22, 0.33].forEach((dt, i) => { tone(A, t + dt, { type: 'sine', f: 300 - i * 25, f2: 160, d: 0.09, g: 0.22 }); noise(A, t + dt, { d: 0.06, g: 0.08, type: 'bandpass', f: 600, q: 3 }); }),
  /* each game's own "you lost" stinger */
  loseTaru: (A, t) => { tone(A, t, { type: 'sine', f: 300, f2: 900, bend: 0.25, d: 0.5, g: 0.22, vib: 9, vibD: 40 }); brass(A, t + 0.55, [392, 493.88], 0.14, 0.07); brass(A, t + 0.8, [261.63, 329.63, 392], 0.5, 0.07); kick(A, t + 0.55, 0.5); kick(A, t + 0.8, 0.7); },
  loseWani: (A, t) => { noise(A, t, { d: 0.05, g: 0.5, type: 'highpass', f: 2500 }); kick(A, t, 1); [110, 130.81, 155.56].forEach(f => tone(A, t + 0.15, { type: 'triangle', f, d: 1.6, g: 0.22, rv: 0.5 })); tone(A, t + 0.15, { type: 'sawtooth', f: 55, d: 1.4, g: 0.15, lp: 600, lp2: 120 }); },
  loseMine: (A, t) => { tone(A, t, { type: 'sine', f: 1800, f2: 300, bend: 0.7, d: 0.75, g: 0.12 }); kick(A, t + 0.75, 1.2); noise(A, t + 0.75, { d: 1, g: 0.4, type: 'lowpass', f: 1500, f2: 80 }); for (let i = 0; i < 6; i++) noise(A, t + 0.85 + i * 0.09, { d: 0.04, g: 0.15, type: 'bandpass', f: 1200 + i * 300, q: 3 }); },
  loseSkull: (A, t) => { [146.83, 174.61, 220, 277.18].forEach(f => tone(A, t, { type: 'square', f, d: 1.6, g: 0.05, lp: 1400, lp2: 500, sus: 1, rel: 0.5, vib: 6, vibD: 4, rv: 0.6 })); tone(A, t, { type: 'sine', f: 73.42, d: 1.6, g: 0.3, rv: 0.4 }); bellHit(A, t + 0.3, 880, 1.4, 0.06); },
  loseBalloon: (A, t) => { tone(A, t, { type: 'sawtooth', f: 900, f2: 120, bend: 1.1, d: 1.2, g: 0.12, lp: 2500, lp2: 600, vib: 18, vibD: 60 }); noise(A, t, { d: 1.1, g: 0.12, type: 'bandpass', f: 1500, f2: 400, q: 2 }); },
  loseChamp: (A, t) => { tone(A, t, { type: 'square', f: 350, f2: 520, bend: 0.12, d: 0.55, g: 0.1, lp: 2000, vib: 7, vibD: 12 }); noise(A, t, { d: 0.6, g: 0.1, type: 'highpass', f: 5000 }); sparkle(A, t + 0.1, 8); kick(A, t + 0.6, 0.6); brass(A, t + 0.6, [233.08, 293.66], 0.6, 0.06); },
  loseChin: (A, t) => { bellHit(A, t, 1760, 2.2, 0.2); bellHit(A, t, 2637, 1.6, 0.08); kick(A, t + 0.02, 1.1); tone(A, t + 0.02, { type: 'sine', f: 90, f2: 50, d: 0.6, g: 0.6 }); },
  loseDice: (A, t) => [0, 0.2].forEach((dt, i) => { kick(A, t + dt, 0.9); (i ? [98, 146.83] : [116.54, 174.61]).forEach(f => tone(A, t + dt, { type: 'sawtooth', f, d: i ? 1.2 : 0.18, g: 0.12, lp: 1800, lp2: 300, rv: 0.4 })); if (i) crash(A, t + dt, 0.3); }),
  loseCards: (A, t) => { [783.99, 659.25, 523.25, 392].forEach((f, i) => tone(A, t + i * 0.13, { type: 'triangle', f, d: 0.6, g: 0.14, rv: 0.5 })); tone(A, t + 0.55, { type: 'triangle', f: 196, d: 1, g: 0.12, rv: 0.5 }); },
  loseIndian: (A, t) => { stab(A, t, [110, 130.81, 164.81, 220], 1.4, 0.45, { lp: 5000, lp2: 500, drive: 2, rv: 0.6 }); kick(A, t, 1.1); timpani(A, t, 55, 0.8); },
  loseDarts: (A, t) => [0, 0.22].forEach((dt, i) => tone(A, t + dt, { type: 'square', f: i ? 123.47 : 146.83, d: i ? 0.55 : 0.17, g: 0.14, lp: 2200, sus: 1, rel: 0.05 })),
  loseReact: (A, t) => { tone(A, t, { type: 'sine', f: 2000, f2: 350, bend: 0.6, d: 0.65, g: 0.14, vib: 6, vibD: 15 }); kick(A, t + 0.65, 0.6); tone(A, t + 0.65, { type: 'triangle', f: 180, f2: 90, d: 0.3, g: 0.2 }); },
  loseStop: (A, t) => [0, 0.6].forEach(dt => [196, 392, 587.33, 880].forEach((f, i) => tone(A, t + dt, { type: 'sine', f, d: 1.4 - i * 0.25, g: 0.14 / (i + 1) + 0.02, rv: 0.5 }))),
  loseBomb: (A, t) => { noise(A, t, { d: 1.5, g: 0.2, type: 'lowpass', f: 900, f2: 120, rv: 0.4 }); [392, 369.99, 349.23, 329.63].forEach((f, i) => tone(A, t + 0.2 + i * 0.2, { type: 'triangle', f, d: 0.35, g: 0.1 })); },
  /* in-game sounds that used to be shared */
  skLift: (A, t) => { tone(A, t, { type: 'sawtooth', f: 140, f2: 190, d: 0.45, g: 0.06, lp: 900, vib: 23, vibD: 10 }); noise(A, t, { d: 0.45, g: 0.05, type: 'bandpass', f: 700, q: 6 }); },
  skFlip: (A, t) => { noise(A, t, { d: 0.06, g: 0.4, type: 'highpass', f: 2200 }); tone(A, t, { type: 'triangle', f: 600, f2: 1100, d: 0.06, g: 0.08 }); },
  skSafe: (A, t) => { bellHit(A, t, 1046.5, 0.5, 0.12); tone(A, t + 0.08, { type: 'sine', f: 1568, d: 0.4, g: 0.08, rv: 0.3 }); },
  skPlus: (A, t) => { noise(A, t, { d: 0.5, g: 0.35, type: 'bandpass', f: 400, f2: 2600, q: 0.8, a: 0.05 }); tone(A, t, { type: 'sawtooth', f: 110, f2: 220, d: 0.4, g: 0.08, lp: 700 }); },
  skDoom: (A, t) => { [155.56, 164.81, 233.08, 246.94].forEach(f => tone(A, t, { type: 'sawtooth', f, d: 1.2, g: 0.07, lp: 3000, lp2: 400, rv: 0.6 })); noise(A, t, { d: 0.08, g: 0.6, type: 'highpass', f: 2500 }); kick(A, t, 1.2); tone(A, t, { type: 'sine', f: 2600, f2: 2400, d: 1, g: 0.04, vib: 9, vibD: 30 }); },
  mnTick: (A, t) => { tone(A, t, { type: 'sine', f: 1250 + Math.random() * 200, d: 0.05, g: 0.1 }); noise(A, t, { d: 0.03, g: 0.08, type: 'bandpass', f: 900, q: 2 }); },
  mnBoom: (A, t) => { kick(A, t, 1.5); tone(A, t, { type: 'sine', f: 60, f2: 25, bend: 1, d: 1.4, g: 0.9 }); noise(A, t, { d: 1.6, g: 0.7, type: 'lowpass', f: 2500, f2: 60, rv: 0.3 }); noise(A, t + 0.1, { d: 1.2, g: 0.25, type: 'bandpass', f: 300, f2: 900, q: 0.7 }); for (let i = 0; i < 10; i++) noise(A, t + 0.3 + Math.random(), { d: 0.06, g: 0.12 + Math.random() * 0.15, type: 'lowpass', f: 600 + Math.random() * 900 }); },
  cdShuffle: (A, t) => { for (let i = 0; i < 14; i++) noise(A, t + i * 0.03, { d: 0.02, g: 0.12 + 0.1 * i / 14, type: 'highpass', f: 3500 }); },
  cdFlip: (A, t) => { noise(A, t, { d: 0.05, g: 0.5, type: 'bandpass', f: 3200, q: 1.5 }); tone(A, t, { type: 'sine', f: 900, f2: 1700, d: 0.05, g: 0.08 }); bellHit(A, t + 0.04, 1760, 0.4, 0.06); },
  ipDeal: (A, t) => noise(A, t, { d: 0.22, g: 0.22, type: 'bandpass', f: 600, f2: 2500, q: 0.6 }),
  ipPeek: (A, t) => { noise(A, t, { d: 0.2, g: 0.2, type: 'highpass', f: 3000 }); [659.25, 830.61, 987.77].forEach((f, i) => tone(A, t + i * 0.07, { type: 'triangle', f, d: 0.5, g: 0.07, rv: 0.6 })); },
  ipHide: (A, t) => noise(A, t, { d: 0.25, g: 0.18, type: 'bandpass', f: 2500, f2: 600, q: 1 }),
  ipToss: (A, t) => { noise(A, t, { d: 0.3, g: 0.25, type: 'bandpass', f: 1500, f2: 5000, q: 0.8 }); tone(A, t, { type: 'sine', f: 500, f2: 250, d: 0.25, g: 0.06 }); },
  ipDrum: (A, t) => { for (let i = 0; i < 30; i++) snare(A, t + i * 0.036, 0.05 + 0.25 * i / 30); timpani(A, t, 82, 0.5); },
  ipOpen: (A, t) => { kick(A, t, 1); crash(A, t, 0.3); noise(A, t, { d: 0.06, g: 0.4, type: 'highpass', f: 2500 }); },
  ipJoker: (A, t) => { [523.25, 415.3, 523.25, 329.63].forEach((f, i) => tone(A, t + i * 0.12, { type: 'square', f, d: 0.1, g: 0.08 })); tone(A, t + 0.45, { type: 'sawtooth', f: 65.41, d: 1, g: 0.15, lp: 500 }); },
  dcThrow: (A, t) => { for (let i = 0; i < 8; i++) noise(A, t + i * 0.045 + Math.random() * 0.01, { d: 0.03, g: 0.18, type: 'bandpass', f: 2200 + Math.random() * 1500, q: 4 }); },
  dcLand: (A, t) => { noise(A, t, { d: 0.04, g: 0.35, type: 'bandpass', f: 2800, q: 3 }); bellHit(A, t + 0.05, 1174.7, 0.6, 0.1); tone(A, t + 0.05, { type: 'square', f: 587.33, d: 0.1, g: 0.06 }); },
  dcOut: (A, t) => { tone(A, t, { type: 'sawtooth', f: 220, f2: 110, d: 0.4, g: 0.12, lp: 1200 }); noise(A, t, { d: 0.1, g: 0.2, type: 'bandpass', f: 1500, q: 2 }); },
  dcRattle: (A, t) => { for (let i = 0; i < 14; i++) noise(A, t + i * 0.04, { d: 0.025, g: 0.12, type: 'bandpass', f: 2400 + Math.random() * 1800, q: 4 }); },
  ccThrow: (A, t) => { noise(A, t, { d: 0.2, g: 0.2, type: 'bandpass', f: 1800, f2: 800, q: 1 }); bellHit(A, t + 0.1, 2200, 0.3, 0.05); },
  ccRattle: (A, t) => { for (let i = 0; i < 18; i++) bellHit(A, t + i * 0.035, 1800 + Math.random() * 1400, 0.08, 0.04); },
  ccTick: (A, t) => bellHit(A, t, 2400 + Math.random() * 600, 0.12, 0.05),
  ccMenashi: (A, t) => { tone(A, t, { type: 'triangle', f: 330, f2: 220, d: 0.35, g: 0.12 }); noise(A, t, { d: 0.2, g: 0.1, type: 'lowpass', f: 800 }); },
  ccGreat: (A, t) => { [1318.5, 1568, 2093].forEach((f, i) => bellHit(A, t + i * 0.1, f, 1, 0.12)); kick(A, t + 0.2, 0.9); tone(A, t + 0.2, { type: 'sine', f: 110, f2: 60, d: 0.5, g: 0.5 }); sparkle(A, t + 0.25, 12); crash(A, t + 0.2, 0.3); },
  ccBad: (A, t) => { [0, 0.18].forEach(dt => { tone(A, t + dt, { type: 'sine', f: 100, f2: 50, d: 0.5, g: 0.6 }); noise(A, t + dt, { d: 0.12, g: 0.25, type: 'lowpass', f: 700 }); }); tone(A, t + 0.3, { type: 'triangle', f: 220, f2: 110, d: 0.8, g: 0.1, rv: 0.4 }); },
  ccHand: (A, t) => { bellHit(A, t, 1568, 0.6, 0.1); tone(A, t, { type: 'sine', f: 784, d: 0.2, g: 0.05 }); },
  dtThrow: (A, t) => noise(A, t, { d: 0.18, g: 0.3, type: 'bandpass', f: 5000, f2: 1200, q: 1.2 }),
  dtHit: (A, t) => { noise(A, t, { d: 0.05, g: 0.5, type: 'bandpass', f: 900, q: 2 }); tone(A, t, { type: 'triangle', f: 260, f2: 180, d: 0.12, g: 0.25 }); noise(A, t + 0.02, { d: 0.02, g: 0.2, type: 'highpass', f: 4000 }); },
  dtDouble: (A, t) => { snd('dtHit', A, t); [0.1, 0.2].forEach((dt, i) => tone(A, t + dt, { type: 'square', f: 1046.5 * (1 + i * 0.25), d: 0.09, g: 0.08 })); },
  dtTriple: (A, t) => { snd('dtHit', A, t); [1046.5, 1318.5, 1568].forEach((f, i) => tone(A, t + 0.1 + i * 0.08, { type: 'square', f, d: 0.1, g: 0.09 })); sparkle(A, t + 0.3, 8); },
  dtBull: (A, t) => { snd('dtHit', A, t); [784, 987.77, 1174.7, 1568, 1975.5].forEach((f, i) => tone(A, t + 0.1 + i * 0.08, { type: 'square', f, d: 0.12, g: 0.09 })); brass(A, t + 0.55, [783.99, 987.77, 1174.7, 1568], 0.8, 0.07, { lp: 2200, lp2: 5000 }); crash(A, t + 0.55, 0.35); kick(A, t + 0.55, 0.9); sparkle(A, t + 0.6, 14); },
  dtMiss: (A, t) => { tone(A, t, { type: 'sine', f: 500, f2: 180, d: 0.3, g: 0.12 }); noise(A, t + 0.25, { d: 0.08, g: 0.2, type: 'lowpass', f: 600 }); },
  rcReady: (A, t) => { tone(A, t, { type: 'sine', f: 523.25, d: 0.1, g: 0.14 }); tone(A, t + 0.11, { type: 'sine', f: 659.25, d: 0.14, g: 0.14 }); },
  rcGo: (A, t) => { tone(A, t, { type: 'square', f: 1760, d: 0.18, g: 0.14 }); tone(A, t, { type: 'sine', f: 880, d: 0.25, g: 0.18 }); },
  rcFoul: (A, t) => [0, 0.12, 0.24].forEach(dt => tone(A, t + dt, { type: 'sawtooth', f: 180, d: 0.1, g: 0.15, lp: 1500 })),
  rcHit: (A, t) => { tone(A, t, { type: 'triangle', f: 1200, f2: 1800, d: 0.08, g: 0.14 }); bellHit(A, t + 0.06, 2349.3, 0.4, 0.07); },
  swClick: (A, t) => { noise(A, t, { d: 0.02, g: 0.5, type: 'highpass', f: 3500 }); tone(A, t, { type: 'square', f: 2400, d: 0.015, g: 0.08 }); noise(A, t + 0.04, { d: 0.015, g: 0.25, type: 'highpass', f: 5000 }); },
  swClack: (A, t) => { noise(A, t, { d: 0.03, g: 0.5, type: 'bandpass', f: 2000, q: 2 }); tone(A, t, { type: 'square', f: 1600, d: 0.02, g: 0.08 }); },
  swDrum: (A, t) => { for (let i = 0; i < 10; i++) tone(A, t + i * 0.08, { type: 'square', f: i % 2 ? 1400 : 1100, d: 0.02, g: 0.05 + 0.06 * i / 10 }); },
  swShow: (A, t) => bellHit(A, t, 1318.5, 0.4, 0.09),
  /* ワニ: the suspense while it decides, the relief when it doesn't bite */
  wnHmm: (A, t) => { heart(A, t, 0.7); heart(A, t + 0.62, 0.8); heart(A, t + 1.2, 0.95); [0, 0.31, 0.62, 0.93, 1.24, 1.55].forEach((dt, i) => tone(A, t + dt, { type: 'triangle', f: i % 2 ? 392 : 440, d: 0.12, g: 0.05 })); },
  wnSafe: (A, t) => { tone(A, t, { type: 'sine', f: 660, f2: 990, bend: 0.12, d: 0.25, g: 0.14 }); bellHit(A, t + 0.1, 1567.98, 0.6, 0.09); noise(A, t, { d: 0.3, g: 0.08, type: 'bandpass', f: 900, f2: 400, q: 0.8 }); },
  /* パーティーゲーム */
  stab: (A, t) => { tone(A, t, { type: 'sine', f: 2600, f2: 1800, d: 0.07, g: 0.07 }); noise(A, t + 0.03, { d: 0.12, g: 0.55, type: 'bandpass', f: 700, f2: 300, q: 1.2 }); tone(A, t + 0.03, { type: 'triangle', f: 180, f2: 80, bend: 0.1, d: 0.2, g: 0.45 }); },
  boing: (A, t) => { tone(A, t, { type: 'sine', f: 140, f2: 760, bend: 0.28, d: 0.75, g: 0.32, vib: 13, vibD: 35 }); noise(A, t, { d: 0.06, g: 0.5, type: 'highpass', f: 1500 }); kick(A, t, 0.8); sparkle(A, t + 0.2, 6); },
  tooth: (A, t) => { tone(A, t, { type: 'square', f: 760, f2: 520, d: 0.05, g: 0.07 }); noise(A, t, { d: 0.04, g: 0.18, type: 'bandpass', f: 2600, q: 2 }); },
  bite: (A, t) => { noise(A, t, { d: 0.05, g: 0.6, type: 'highpass', f: 2500 }); kick(A, t + 0.01, 1); noise(A, t + 0.01, { d: 0.3, g: 0.6, type: 'lowpass', f: 900, f2: 200 }); tone(A, t + 0.02, { type: 'sawtooth', f: 110, f2: 50, d: 0.35, g: 0.25, lp: 900, lp2: 200 }); },
  dig: (A, t) => { noise(A, t, { d: 0.22, g: 0.45, type: 'lowpass', f: 900, f2: 250 }); noise(A, t + 0.05, { d: 0.12, g: 0.2, type: 'bandpass', f: 1800, q: 1.5 }); },
  pump: (A, t) => { noise(A, t, { d: 0.22, g: 0.32, type: 'bandpass', f: 900, f2: 2600, q: 1.1, a: 0.04 }); tone(A, t, { type: 'sine', f: 180, f2: 260, d: 0.18, g: 0.08 }); },
  squeak: (A, t) => tone(A, t, { type: 'triangle', f: 700 + Math.random() * 300, f2: 1250, d: 0.22, g: 0.06, vib: 30, vibD: 25 }),
  burst: (A, t) => { noise(A, t, { d: 0.08, g: 1, type: 'highpass', f: 1200 }); noise(A, t, { d: 0.5, g: 0.45, type: 'bandpass', f: 700, f2: 200, q: 0.6, rv: 0.4 }); kick(A, t, 1); crash(A, t, 0.25); },
  pour: (A, t) => { noise(A, t, { d: 0.42, g: 0.16, type: 'bandpass', f: 700, f2: 1900, q: 2.2, a: 0.05 }); [0, 0.08, 0.17, 0.27].forEach((dt, i) => tone(A, t + dt, { type: 'sine', f: 420 + i * 90, f2: 640 + i * 110, d: 0.07, g: 0.1 })); },
  slosh: (A, t) => { noise(A, t, { d: 0.26, g: 0.32, type: 'bandpass', f: 450, f2: 1300, q: 0.9 }); noise(A, t + 0.12, { d: 0.2, g: 0.2, type: 'bandpass', f: 1300, f2: 500, q: 0.9 }); tone(A, t, { type: 'sine', f: 300, f2: 420, d: 0.12, g: 0.05 }); },
  cork: (A, t) => { tone(A, t, { type: 'sine', f: 380, f2: 1600, bend: 0.025, d: 0.09, g: 0.7 }); noise(A, t, { d: 0.05, g: 0.6, type: 'highpass', f: 2000 }); noise(A, t + 0.06, { d: 1.8, g: 0.28, type: 'highpass', f: 5000, a: 0.04, rv: 0.3 }); sparkle(A, t + 0.15, 8); },
  tap: (A, t) => tone(A, t, { type: 'sine', f: 520, f2: 1150, bend: 0.06, d: 0.1, g: 0.2 }),
  pop: (A, t) => tone(A, t, { type: 'sine', f: 700, f2: 1500, bend: 0.05, d: 0.08, g: 0.2 }),
  draw: (A, t) => { noise(A, t, { d: 0.32, g: 0.3, type: 'bandpass', f: 400, f2: 5200, q: 0.9 }); kick(A, t + 0.26, 0.7); brass(A, t + 0.26, [392, 523.25, 659.25], 0.32, 0.06, { lp: 1500, lp2: 3800 }); },
  cat_hit: (A, t) => { kick(A, t, 1); tone(A, t, { type: 'sawtooth', f: 98, d: 0.6, g: 0.2, lp: 700, lp2: 160 }); crash(A, t, 0.22); },
  cat_duel: (A, t) => [1, 1.48, 2.02, 2.74, 3.6].forEach((m, i) => tone(A, t, { type: 'sine', f: 175 * m, d: 2.4 - i * 0.3, g: 0.2 / (i + 1) + 0.03, rv: 0.5 })),
  cat_name: (A, t) => { brass(A, t, [293.66, 369.99, 440], 0.16, 0.08); brass(A, t + 0.19, [392, 493.88, 587.33], 0.5, 0.08); kick(A, t, 0.6); kick(A, t + 0.19, 0.8); },
  cat_all: (A, t) => { noise(A, t, { d: 1.4, g: 0.22, type: 'bandpass', f: 950, q: 0.4, a: 0.25, rv: 0.4 }); brass(A, t + 0.05, [261.63, 329.63, 392, 523.25], 0.8, 0.05); crash(A, t, 0.25); },
  cat_topic: (A, t) => { tone(A, t, { type: 'sine', f: 1318.5, d: 0.35, g: 0.28, rv: 0.3 }); tone(A, t + 0.28, { type: 'sine', f: 1046.5, d: 0.8, g: 0.28, rv: 0.3 }); },
  cat_rule: (A, t) => [0, 0.2].forEach(dt => { tone(A, t + dt, { type: 'sine', f: 100, f2: 46, bend: 0.3, d: 0.55, g: 0.9 }); noise(A, t + dt, { d: 0.14, g: 0.3, type: 'lowpass', f: 900 }); }),
  cat_app: (A, t) => [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => tone(A, t + i * 0.055, { type: 'square', f, d: 0.1, g: 0.07 })),
  cat_chal: (A, t) => { [0, 0.07, 0.14].forEach(dt => snare(A, t + dt, 0.28)); kick(A, t + 0.24, 1); crash(A, t + 0.24, 0.3); brass(A, t + 0.24, [523.25, 659.25, 783.99, 1046.5], 0.55, 0.07, { lp: 1600, lp2: 4200 }); },
  cat_safe: (A, t) => { sparkle(A, t, 10); tone(A, t, { type: 'triangle', f: 1568, d: 1, g: 0.12, rv: 0.6 }); tone(A, t + 0.1, { type: 'triangle', f: 2093, d: 1.1, g: 0.1, rv: 0.6 }); },
  tick: (A, t) => { tone(A, t, { type: 'square', f: 1900, d: 0.02, g: 0.11 }); noise(A, t, { d: 0.015, g: 0.14, type: 'highpass', f: 4000 }); },
  /* the roulette's own tick: the original synth one (the 効果音ラボ tick was too quiet under the spin) */
  wheelTick: (A, t) => { tone(A, t, { type: 'square', f: 1900, d: 0.02, g: 0.11 }); noise(A, t, { d: 0.015, g: 0.14, type: 'highpass', f: 4000 }); },
  spin: (A, t) => { noise(A, t, { d: 1.1, g: 0.25, type: 'bandpass', f: 300, f2: 6000, q: 1.2, a: 0.6 }); tone(A, t, { type: 'sawtooth', f: 110, f2: 440, d: 1.1, g: 0.06, lp: 600, lp2: 3000 }); },
  devil: (A, t) => {
    thunder(A, t); brass(A, t + 0.05, [73.42, 77.78, 110, 146.83], 1.7, 0.12, { lp: 260, lp2: 1700 });
    choir(A, t + 0.1, [146.83, 174.61, 207.65], 2.4, 0.035); crash(A, t, 0.4);
    kick(A, t + 0.62, 1.1); kick(A, t + 0.8, 1.1); laugh(A, t + 0.95);
  },
  strike: (A, t) => { noise(A, t, { d: 0.09, g: 0.9, type: 'highpass', f: 2200 }); noise(A, t + 0.01, { d: 1.2, g: 0.45, type: 'lowpass', f: 1800, f2: 90, q: 0.4, rv: 0.3 }); kick(A, t, 0.9); },
  bats: (A, t) => { for (let i = 0; i < 14; i++) noise(A, t + i * 0.045 + Math.random() * 0.015, { d: 0.035, g: 0.1, type: 'bandpass', f: 900 + Math.random() * 900, q: 1.5 }); },
  angel: (A, t) => {
    crash(A, t, 0.3); bellHit(A, t, 1046.5, 2.4, 0.16); bellHit(A, t + 0.12, 1568, 2.2, 0.1);
    choir(A, t, [523.25, 659.25, 783.99, 1046.5], 3, 0.036); choir(A, t, [261.63], 3, 0.05);
    harp(A, t + 0.15); harp(A, t + 0.7); sparkle(A, t + 0.4, 18);
    noise(A, t, { d: 2.2, g: 0.16, type: 'bandpass', f: 600, f2: 5000, q: 0.5, a: 1.2, rv: 0.5 });
  },
  wings: (A, t) => [0, 0.34].forEach(dt => noise(A, t + dt, { d: 0.34, g: 0.2, type: 'bandpass', f: 500, f2: 1900, q: 0.7, a: 0.14, rv: 0.3 })),
  omen: (A, t) => { tone(A, t, { type: 'sawtooth', f: 520, f2: 38, bend: 0.42, d: 0.46, g: 0.2, lp: 2400, lp2: 160 }); noise(A, t, { d: 0.4, g: 0.25, type: 'lowpass', f: 3000, f2: 120 }); heart(A, t + 0.12, 0.9); },
  scratch: (A, t) => { noise(A, t, { d: 0.16, g: 1.2, type: 'bandpass', f: 3500, f2: 350, q: 2.2 }); tone(A, t, { type: 'sawtooth', f: 700, f2: 110, bend: 0.14, d: 0.16, g: 0.3, lp: 3000 }); noise(A, t + 0.18, { d: 0.12, g: 1, type: 'bandpass', f: 400, f2: 2800, q: 2.2 }); },
  twist: (A, t) => { noise(A, t, { d: 0.7, g: 0.35, type: 'lowpass', f: 300, f2: 2400, a: 0.6 }); tone(A, t + 0.6, { type: 'sawtooth', f: 116.5, d: 1.1, g: 0.14, lp: 900, lp2: 200 }); tone(A, t + 0.6, { type: 'sawtooth', f: 123.5, d: 1.1, g: 0.14, lp: 900, lp2: 200 }); kick(A, t + 0.6, 1); },
  heart: (A, t) => heart(A, t, 1),
  heaven: (A, t) => {
    brass(A, t, [523.25, 659.25, 783.99], 0.18, 0.08, { lp: 1800, lp2: 4000 }); brass(A, t + 0.2, [698.46, 880, 1046.5], 0.9, 0.08, { lp: 1800, lp2: 4000 });
    choir(A, t + 0.2, [698.46, 880, 1046.5], 1.4, 0.022); bellHit(A, t + 0.2, 2093, 1.4, 0.07); sparkle(A, t + 0.15, 14); kick(A, t + 0.2, 0.8); crash(A, t + 0.2, 0.25);
  },
  bigheaven: (A, t) => { SOUNDS.heaven(A, t); crash(A, t + 0.2, 0.4); noise(A, t + 0.2, { d: 1.6, g: 0.22, type: 'bandpass', f: 1200, q: 0.4, a: 0.1, rv: 0.4 }); harp(A, t + 0.5); SOUNDS.fanfare(A, t + 1.1); },
  /* 地獄「ガガーン！」: short hit, then the full hit 0.2 s later */
  hell: (A, t) => {
    const CH = [65.41, 98, 130.81, 155.56, 185, 261.63];
    stab(A, t, CH.slice(0, 5), 0.17, 0.55, { lp: 4500, lp2: 1400, drive: 3, rv: 0.3 });
    kick(A, t, 1); noise(A, t, { d: 0.1, g: 0.5, type: 'highpass', f: 1800 });
    const t2 = t + 0.2;
    stab(A, t2, CH, 2, 0.7, { lp: 6500, lp2: 280, drive: 3, rv: 0.75 });
    kick(A, t2, 1.3); timpani(A, t2, 55, 1); crash(A, t2, 0.5);
    noise(A, t2, { d: 0.3, g: 0.55, type: 'bandpass', f: 900, q: 0.6 });
    [32.7, 34.65, 49, 51.91].forEach(f => tone(A, t2, { type: 'triangle', f, d: 2.2, g: 0.22, rv: 0.5 }));
  },
  /* 大地獄「ガ・ガ・ガーーン！！」: two short hits, then a lower, heavier hit with thunder rumble */
  bighell: (A, t) => {
    const CH = [41.2, 55, 77.78, 110, 130.81, 155.56, 233.08];
    [0, 0.17].forEach(dt => { stab(A, t + dt, CH.slice(1, 6), 0.15, 0.55, { lp: 4200, lp2: 1200, drive: 4, rv: 0.3 }); kick(A, t + dt, 1.1); });
    const t2 = t + 0.36;
    stab(A, t2, CH, 3.2, 0.75, { lp: 7000, lp2: 170, drive: 5, rv: 0.85 });
    kick(A, t2, 1.4); timpani(A, t2, 41, 1.1); timpani(A, t2 + 0.5, 41, 0.6);
    tone(A, t2, { type: 'sine', f: 72, f2: 30, bend: 1.6, d: 2.6, g: 0.9 });
    crash(A, t2, 0.6); crash(A, t2 + 0.03, 0.4);
    noise(A, t2, { d: 3, g: 0.45, type: 'lowpass', f: 1600, f2: 60, q: 0.4, rv: 0.4 });
    [27.5, 29.14, 41.2, 43.65].forEach(f => tone(A, t2, { type: 'triangle', f, d: 3, g: 0.26, rv: 0.6 }));
    laugh(A, t + 2.9);
  },
  gulp: (A, t) => { [0, 0.13, 0.26].forEach((dt, i) => tone(A, t + dt, { type: 'sine', f: 480 - i * 40, f2: 170, d: 0.12, g: 0.3 })); tone(A, t + 0.45, { type: 'sine', f: 600, f2: 1300, bend: 0.05, d: 0.1, g: 0.22 }); },
  double: (A, t) => { kick(A, t, 1); snare(A, t, 0.5); crash(A, t, 0.3); brass(A, t, [196, 392, 587.33], 0.5, 0.09, { lp: 1200, lp2: 3500 }); },
  coin: (A, t) => { tone(A, t, { type: 'square', f: 988, d: 0.08, g: 0.12 }); tone(A, t + 0.08, { type: 'square', f: 1319, d: 0.4, g: 0.12, rv: 0.2 }); },
  ticket: (A, t) => { tone(A, t, { type: 'sine', f: 600, f2: 2000, bend: 0.3, d: 0.4, g: 0.15, rv: 0.4 }); sparkle(A, t + 0.2, 7); },
  poof: (A, t) => { noise(A, t, { d: 0.35, g: 0.25, type: 'bandpass', f: 2500, f2: 300, q: 0.8 }); tone(A, t, { type: 'sine', f: 900, f2: 300, d: 0.25, g: 0.12 }); },
  turn: (A, t) => { noise(A, t, { d: 0.3, g: 0.18, type: 'bandpass', f: 600, f2: 4000, q: 1 }); tone(A, t + 0.18, { type: 'sine', f: 880, d: 0.3, g: 0.18, rv: 0.35 }); tone(A, t + 0.32, { type: 'sine', f: 1318.5, d: 0.6, g: 0.18, rv: 0.35 }); snare(A, t + 0.18, 0.2); },
  select: (A, t) => { tone(A, t, { type: 'square', f: 660, d: 0.06, g: 0.08 }); tone(A, t + 0.07, { type: 'square', f: 990, d: 0.08, g: 0.08 }); },
  beep: (A, t) => tone(A, t, { type: 'sine', f: 880, d: 0.14, g: 0.28 }),
  go: (A, t) => { tone(A, t, { type: 'square', f: 1320, d: 0.35, g: 0.16 }); crash(A, t, 0.25); },
  buzz: (A, t) => tone(A, t, { type: 'sawtooth', f: 110, d: 0.6, g: 0.2, lp: 1200 }),
  drumroll: (A, t) => { const n = 44; for (let i = 0; i < n; i++) snare(A, t + i * 0.034, 0.08 + 0.32 * i / n); crash(A, t + n * 0.034, 0.4); kick(A, t + n * 0.034, 1); },
  fanfare: (A, t) => {
    [0, 0.13, 0.26].forEach(dt => brass(A, t + dt, [261.63, 329.63, 392], 0.11, 0.07, { lp: 1400, lp2: 3500 }));
    brass(A, t + 0.42, [349.23, 440, 523.25], 0.3, 0.07, { lp: 1400, lp2: 3500 });
    brass(A, t + 0.74, [392, 493.88, 587.33], 0.3, 0.07, { lp: 1400, lp2: 3500 });
    brass(A, t + 1.06, [523.25, 659.25, 783.99, 1046.5], 1.4, 0.07, { lp: 1600, lp2: 4200 });
    kick(A, t, 0.8); snare(A, t + 0.42, 0.4); snare(A, t + 0.74, 0.4); kick(A, t + 1.06, 1); crash(A, t + 1.06, 0.4); sparkle(A, t + 1.1, 12);
  },
  start: (A, t) => { SOUNDS.fanfare(A, t); },
  swoosh: (A, t) => noise(A, t, { d: 0.24, g: 0.22, type: 'bandpass', f: 3200, f2: 450, q: 0.9 }),
  bubuu: (A, t) => [0, 0.2].forEach((dt, i) => [196, 207.65].forEach(f => tone(A, t + dt, { type: 'square', f, d: i ? 0.6 : 0.16, g: 0.14, lp: 2400, sus: 1, rel: 0.05 }))),
  /* 大喜利グランプリ: one point into the IPPON meter, and the IPPON itself */
  ogPt: (A, t) => { bellHit(A, t, 1568, 0.28, 0.1); tone(A, t, { type: 'square', f: 988, f2: 1480, bend: 0.05, d: 0.09, g: 0.05, lp: 3200 }); },
  /* ogPt1 … ogPt9: the IPPON meter filling, one step up the scale per point (ド → レ(上のオクターブ)); the 10th is the IPPON itself */
  ...Object.fromEntries([0, 2, 4, 5, 7, 9, 11, 12, 14].map((s, i) => {
    const f = 1046.5 * 2 ** (s / 12);
    return ['ogPt' + (i + 1), (A, t) => { bellHit(A, t, f, 0.3, 0.1); tone(A, t, { type: 'square', f: f / 2, f2: f * 0.75, bend: 0.04, d: 0.08, g: 0.045, lp: 3600 }); }];
  })),
  ippon: (A, t) => {
    kick(A, t, 1.4); crash(A, t, 0.5); timpani(A, t, 65.41, 0.9);
    brass(A, t, [261.63, 329.63, 392, 523.25], 0.16, 0.08, { lp: 1800, lp2: 4500 });
    brass(A, t + 0.2, [349.23, 440, 523.25, 698.46], 0.16, 0.08, { lp: 1800, lp2: 4500 });
    brass(A, t + 0.42, [392, 493.88, 587.33, 783.99, 1046.5], 1.7, 0.08, { lp: 1900, lp2: 5000 });
    kick(A, t + 0.42, 1.2); crash(A, t + 0.42, 0.5); bellHit(A, t + 0.42, 2093, 1.6, 0.1); sparkle(A, t + 0.48, 18);
  },
  /* hi-lo */
  flip: (A, t) => { noise(A, t, { d: 0.09, g: 0.35, type: 'bandpass', f: 2200, f2: 6000, q: 0.9 }); noise(A, t + 0.07, { d: 0.04, g: 0.35, type: 'highpass', f: 2500 }); },
  deal: (A, t) => noise(A, t, { d: 0.18, g: 0.25, type: 'bandpass', f: 900, f2: 4200, q: 0.8 }),
  ding: (A, t) => { bellHit(A, t, 1318.5, 1.1, 0.16); bellHit(A, t + 0.09, 1975.5, 1.1, 0.12); sparkle(A, t + 0.05, 6); },
  clink: (A, t) => { const f = 2300 + Math.random() * 1500; bellHit(A, t, f, 0.16, 0.09); noise(A, t, { d: 0.025, g: 0.12, type: 'highpass', f: 3500 }); },
  clinks: (A, t) => { const f = 2600 + Math.random() * 1600; bellHit(A, t, f, 0.1, 0.04); noise(A, t, { d: 0.018, g: 0.06, type: 'highpass', f: 4000 }); },
  roll: (A, t) => { for (let i = 0; i < 22; i++) snare(A, t + i * 0.034, 0.05 + 0.22 * i / 22); },
  /* bomb */
  tick2: (A, t) => { tone(A, t, { type: 'square', f: 2200, d: 0.03, g: 0.09 }); noise(A, t, { d: 0.03, g: 0.14, type: 'bandpass', f: 3000, q: 2 }); },
  tock: (A, t) => { tone(A, t, { type: 'square', f: 1500, d: 0.035, g: 0.09 }); noise(A, t, { d: 0.03, g: 0.12, type: 'bandpass', f: 1800, q: 2 }); },
  hiss: (A, t) => { noise(A, t, { d: 0.5, g: 0.4, type: 'highpass', f: 4000, a: 0.03 }); noise(A, t, { d: 0.35, g: 0.25, type: 'bandpass', f: 2500, q: 3 }); },
  ignite: (A, t) => { noise(A, t, { d: 0.1, g: 0.55, type: 'bandpass', f: 3500, q: 1.5 }); noise(A, t + 0.08, { d: 0.9, g: 0.32, type: 'highpass', f: 3000, a: 0.15 }); tone(A, t + 0.05, { type: 'sine', f: 200, f2: 900, d: 0.4, g: 0.14 }); },
  pass: (A, t) => { noise(A, t, { d: 0.18, g: 0.25, type: 'bandpass', f: 800, f2: 4000, q: 1 }); tone(A, t + 0.06, { type: 'sine', f: 660, f2: 1320, bend: 0.08, d: 0.12, g: 0.16 }); },
  /* card timer */
  hurry: (A, t) => { tone(A, t, { type: 'square', f: 1568, d: 0.08, g: 0.1 }); tone(A, t, { type: 'sine', f: 784, d: 0.14, g: 0.12 }); },
  timeup: (A, t) => {
    [0, 0.15, 0.3].forEach(dt => tone(A, t + dt, { type: 'square', f: 988, d: 0.1, g: 0.1 }));
    const t2 = t + 0.48;
    [196, 207.65, 98].forEach(f => tone(A, t2, { type: 'sawtooth', f, d: 1.1, g: 0.14, lp: 1600, lp2: 420, sus: 1, rel: 0.2 }));
    kick(A, t2, 1.1); snare(A, t2, 0.45); crash(A, t2, 0.45);
  },
  boom: (A, t) => SOUNDS.mnBoom(A, t),
};
/* the recorded versions: [the recordings they need, how they play]. A sound plays this way once all of its recordings
   are decoded, and its synthesized version (SOUNDS) until then */
const FLIP = ['cFlip1', 'cFlip2', 'cFlip3'], SLIDE = ['cSlide1', 'cSlide2'], WOODL = ['woodL1', 'woodL2'], GLASSL = ['glassL1', 'glassL2'];
/* game feel over realism: the recording is only the texture; on top go a whip of air on it, a deep drop under it,
   a ring or a shimmer after it and a room around it, so every hit lands big */
const swish = (A, t, d, g, f1, f2, ar) => noise(A, t, { d, g, type: 'bandpass', f: f1 || 500, f2: f2 || 5000, q: 0.8, a: d * (ar || 0.3) });
const drop = (A, t, g, f1, f2, d) => tone(A, t, { type: 'sine', f: f1 || 120, f2: f2 || 32, bend: (d || 0.55) * 0.75, d: d || 0.55, g: g || 0.8 });
const tail = (A, t, g, d) => noise(A, t, { d: d || 1.2, g, type: 'lowpass', f: 1600, f2: 70, q: 0.4, rv: 0.5 });
/* every explosion in the app is this one (it was the マインスイーパー blast); s scales it down for the small ones */
const BOOM = ['boomL', 'rumble', 'boomS'];
function bigBoom(A, t, s) {
  const big = s >= 1, L = big ? 1 : 0.55 + 0.45 * s;
  smp(A, t, 'boomL', { g: s, rate: 0.85, vary: big ? 0.03 : 0.1, drive: 2, rv: 0.3, d: big ? 0 : 1.1 });
  smp(A, t, 'rumble', { g: s, rate: 0.8, d: big ? 0 : 0.8 });
  smp(A, t + 0.05, 'boomS', { g: 0.6 * s, rate: 0.7 });
  kick(A, t, 1.6 * s); drop(A, t, s, 80, 20, 1.8 * L); crash(A, t, 0.5 * s); tail(A, t, 0.55 * s, 2.4 * L);
}
const REAL = {
  /* 負け演出 */
  hanko: [['softH', 'paper', 'woodH'], (A, t) => {
    swish(A, t, 0.14, 0.18, 300, 2400);
    smp(A, t, 'softH', { g: 1, rate: 0.72, vary: 0.02, drive: 2 }); smp(A, t, 'paper', { g: 0.9, rate: 0.9 }); smp(A, t, 'woodH', { g: 0.8, rate: 0.7 });
    kick(A, t, 1.3); drop(A, t, 0.9, 95, 28, 0.8); snare(A, t, 0.4); crash(A, t, 0.32); tail(A, t, 0.25, 0.9);
  }],
  /* the other mines going up one after another: the same blast, smaller and shorter */
  mnPop: [BOOM, (A, t) => bigBoom(A, t, 0.5)],
  /* マインスイーパー's "you lost": the falling whistle, then the blast once more (smaller) */
  loseMine: [BOOM, (A, t) => { tone(A, t, { type: 'sine', f: 1800, f2: 300, bend: 0.7, d: 0.75, g: 0.12 }); bigBoom(A, t + 0.75, 0.6); }],
  corkBonk: [WOODL, (A, t) => { smp(A, t, WOODL, { g: 1, rate: 1.6, drive: 1 }); tone(A, t, { type: 'sine', f: 700, f2: 300, bend: 0.07, d: 0.2, g: 0.3 }); kick(A, t, 0.5); bellHit(A, t + 0.02, 2349.3, 0.4, 0.05); }],
  dropLand: [['softM', 'woodM'], (A, t) => {
    tone(A, t, { type: 'sine', f: 1700, f2: 380, bend: 0.5, d: 0.55, g: 0.09 });
    const h = t + 0.55; smp(A, h, 'softM', { g: 1, rate: 0.8 }); smp(A, h, 'woodM', { g: 0.8, rate: 0.75, drive: 1.5 }); kick(A, h, 1.1); drop(A, h, 0.6, 110, 40, 0.4); crash(A, h, 0.16);
  }],
  missFall: [['thud', 'softM'], (A, t) => {
    tone(A, t, { type: 'sine', f: 1900, f2: 240, bend: 0.55, d: 0.6, g: 0.1 });
    const h = t + 0.6; smp(A, h, 'softM', { g: 1, rate: 0.75 }); smp(A, h, 'thud', { g: 0.7, rate: 0.8 }); kick(A, h, 1); drop(A, h, 0.5, 100, 36, 0.4);
  }],
  mgMark: [GLASSL.concat('softM'), (A, t) => { smp(A, t, GLASSL, { g: 0.7, rate: 1.15, rv: 0.3 }); smp(A, t, 'softM', { g: 0.5 }); kick(A, t, 0.5); bellHit(A, t + 0.01, 2637, 0.6, 0.06); }],
  cupIn: [['glassM', 'glassL2'], (A, t) => { smp(A, t, 'glassM', { g: 0.85, rv: 0.4 }); smp(A, t + 0.06, 'glassL2', { g: 0.6, rate: 1.3, rv: 0.4 }); SOUNDS.cupIn(A, t + 0.02); drop(A, t, 0.5, 110, 40, 0.5); }],
  /* ミニゲーム・パーティーゲーム */
  skFlip: [FLIP, (A, t) => { swish(A, t, 0.08, 0.14, 1500, 6000); smp(A, t, FLIP, { g: 0.9, drive: 1 }); tone(A, t, { type: 'sine', f: 700, f2: 1300, bend: 0.05, d: 0.08, g: 0.1 }); }],
  mnBoom: [BOOM, (A, t) => bigBoom(A, t, 1)],
  cdShuffle: [['cFan'], (A, t) => { smp(A, t, 'cFan', { g: 0.75 }); swish(A, t, 0.55, 0.12, 800, 6000); }],
  cdFlip: [FLIP, (A, t) => {
    swish(A, t, 0.09, 0.15, 1200, 6000); smp(A, t, FLIP, { g: 0.85, drive: 1.2 });
    kick(A, t, 0.35); tone(A, t, { type: 'sine', f: 800, f2: 1600, bend: 0.05, d: 0.08, g: 0.12 }); bellHit(A, t + 0.03, 2093, 0.6, 0.06);
  }],
  ipDeal: [SLIDE, (A, t) => { smp(A, t, SLIDE, { g: 0.8 }); swish(A, t, 0.2, 0.12, 900, 5000); }],
  ipPeek: [FLIP, (A, t) => { smp(A, t, FLIP, { g: 0.9 }); [659.25, 830.61, 987.77, 1318.5].forEach((f, i) => tone(A, t + 0.05 + i * 0.06, { type: 'triangle', f, d: 0.35, g: 0.07, rv: 0.4 })); }],
  ipHide: [SLIDE, (A, t) => smp(A, t, SLIDE, { g: 0.6, rate: 1.1, d: 0.4 })],
  ipToss: [SLIDE, (A, t) => { smp(A, t, SLIDE, { g: 0.9, rate: 1.3 }); swish(A, t, 0.3, 0.18, 1500, 7000); }],
  ipOpen: [FLIP, (A, t) => { smp(A, t, FLIP, { g: 1, drive: 1.5 }); kick(A, t, 1.2); drop(A, t, 0.7, 110, 35, 0.6); snare(A, t, 0.35); crash(A, t, 0.4); }],
  dcThrow: [['dThrow1', 'dThrow2'], (A, t) => {
    swish(A, t, 0.14, 0.16, 500, 4000); smp(A, t, ['dThrow1', 'dThrow2'], { g: 0.9, rate: 0.9, drive: 1 });
    [0, 0.13, 0.24].forEach((dt, i) => kick(A, t + dt, 0.55 - i * 0.15));
  }],
  dcLand: [['dDie1', 'dDie2'], (A, t) => { smp(A, t, ['dDie1', 'dDie2'], { g: 0.9, rate: 0.9 }); kick(A, t, 0.7); bellHit(A, t + 0.04, 1568, 0.7, 0.07); }],
  dcOut: [['dDie1'], (A, t) => { smp(A, t, 'dDie1', { g: 0.8, rate: 0.85 }); tone(A, t + 0.05, { type: 'sawtooth', f: 220, f2: 90, d: 0.5, g: 0.1, lp: 1200 }); kick(A, t, 0.6); }],
  dcRattle: [['dShake'], (A, t) => smp(A, t, 'dShake', { g: 0.85, d: 0.6 })],
  ccThrow: [['dThrow2', 'plateL'], (A, t) => {
    swish(A, t, 0.14, 0.16, 500, 4000); smp(A, t, 'dThrow2', { g: 0.8 }); smp(A, t + 0.06, 'plateL', { g: 0.55, rate: 1.15, rv: 0.3 });
    kick(A, t + 0.06, 0.6); bellHit(A, t + 0.08, 2637, 0.8, 0.06);
  }],
  ccRattle: [['chip2', 'plateL'], (A, t) => { for (let i = 0; i < 6; i++) smp(A, t + i * 0.06 + Math.random() * 0.02, 'chip2', { g: 0.3, rate: 1.5, vary: 0.2 }); smp(A, t, 'plateL', { g: 0.4, rate: 1.25, rv: 0.3 }); }],
  ccTick: [['plateL'], (A, t) => { smp(A, t, 'plateL', { g: 0.28, rate: 1.5, vary: 0.15, d: 0.25 }); bellHit(A, t, 2600 + Math.random() * 900, 0.25, 0.03); }],
  /* dice hitting the bowl: the china's ring with a bright チン on top (チンチロリン) */
  clink: [['plateL', 'chip2'], (A, t) => { smp(A, t, 'plateL', { g: 0.45, rate: 1.25, vary: 0.15, d: 0.35, rv: 0.25 }); smp(A, t, 'chip2', { g: 0.3 }); bellHit(A, t, 2400 + Math.random() * 1400, 0.3, 0.05); }],
  clinks: [['plateL', 'chip2'], (A, t) => { smp(A, t, 'plateL', { g: 0.22, rate: 1.6, vary: 0.15, d: 0.2 }); smp(A, t, 'chip2', { g: 0.18, rate: 1.25 }); bellHit(A, t, 2800 + Math.random() * 1500, 0.15, 0.025); }],
  dtHit: [['plank', 'woodL1', 'woodH'], (A, t) => {
    smp(A, t, 'plank', { g: 0.8, rate: 0.9, d: 0.4, drive: 1.5 }); smp(A, t, 'woodL1', { g: 0.6 }); smp(A, t, 'woodH', { g: 0.6, rate: 0.8 });
    kick(A, t, 1.1); drop(A, t, 0.6, 120, 40, 0.4); tone(A, t + 0.01, { type: 'triangle', f: 1400, f2: 900, d: 0.25, g: 0.04, vib: 30, vibD: 40 });
  }],
  dtMiss: [['thud'], (A, t) => { tone(A, t, { type: 'sine', f: 520, f2: 160, d: 0.32, g: 0.12 }); smp(A, t + 0.25, 'thud', { g: 0.8, rate: 0.75 }); kick(A, t + 0.25, 0.6); }],
  swClick: [['click'], (A, t) => { smp(A, t, 'click', { g: 1, rate: 1.05, drive: 1 }); kick(A, t, 0.35); tone(A, t, { type: 'square', f: 1760, d: 0.05, g: 0.06 }); }],
  swClack: [['latch'], (A, t) => { smp(A, t, 'latch', { g: 0.6 }); tone(A, t, { type: 'square', f: 1320, d: 0.05, g: 0.05 }); }],
  stab: [['shing', 'woodM', 'knife', 'woodH'], (A, t) => {
    smp(A, t, 'shing', { g: 0.8, rate: 1.05, rv: 0.25 }); swish(A, t, 0.07, 0.16, 2000, 7000);
    const h = t + 0.06; smp(A, h, 'woodM', { g: 1, rate: 0.8, drive: 1.5 }); smp(A, h, 'woodH', { g: 0.7, rate: 0.75 }); smp(A, h, 'knife', { g: 0.3, rate: 1.3, d: 0.2 });
    kick(A, h, 1); drop(A, h, 0.5, 110, 40, 0.35); bellHit(A, h, 1975.5, 0.5, 0.05);
  }],
  tooth: [['latch'], (A, t) => { smp(A, t, 'latch', { g: 0.45, rate: 1.4 }); tone(A, t, { type: 'sine', f: 520, f2: 760, bend: 0.05, d: 0.08, g: 0.12 }); }],
  bite: [['chop', 'punch', 'softH'], (A, t) => {
    swish(A, t, 0.1, 0.18, 400, 3000);
    smp(A, t, 'chop', { g: 1, rate: 0.85, drive: 2.5 }); smp(A, t, 'punch', { g: 0.9, rate: 0.8 }); smp(A, t + 0.01, 'softH', { g: 0.8, rate: 0.85 });
    kick(A, t, 1.4); drop(A, t, 0.9, 120, 30, 0.7); snare(A, t, 0.5); crash(A, t, 0.3); tail(A, t, 0.2, 0.8);
  }],
  dig: [['grass', 'snow', 'softM'], (A, t) => { smp(A, t, 'grass', { g: 0.6, rate: 0.85 }); smp(A, t, 'snow', { g: 0.25, rate: 0.85 }); smp(A, t, 'softM', { g: 0.45, rate: 0.75 }); kick(A, t, 0.5); }],
  draw: [['cTake', 'cFlip3'], (A, t) => {
    swish(A, t, 0.28, 0.2, 400, 6000); smp(A, t, 'cTake', { g: 0.9 }); smp(A, t + 0.24, 'cFlip3', { g: 0.9, drive: 1.2 });
    kick(A, t + 0.26, 0.9); drop(A, t + 0.26, 0.5, 110, 40, 0.4); brass(A, t + 0.26, [392, 523.25, 659.25], 0.32, 0.07, { lp: 1600, lp2: 4000 }); crash(A, t + 0.26, 0.18);
  }],
  wings: [['flap'], (A, t) => [0, 0.34].forEach(dt => smp(A, t + dt, 'flap', { g: 0.55, rate: 0.85, rv: 0.4 }))],
  bats: [['flap'], (A, t) => { for (let i = 0; i < 6; i++) smp(A, t + i * 0.09 + Math.random() * 0.03, 'flap', { g: 0.26, rate: 1.7, vary: 0.15, d: 0.2 }); }],
  poof: [['flap'], (A, t) => { smp(A, t, 'flap', { g: 0.5, rate: 1.4 }); tone(A, t, { type: 'sine', f: 900, f2: 300, d: 0.25, g: 0.1 }); swish(A, t, 0.25, 0.14, 3000, 500); }],
  flip: [FLIP, (A, t) => { swish(A, t, 0.08, 0.14, 1500, 6000); smp(A, t, FLIP, { g: 0.8, drive: 1 }); kick(A, t, 0.35); }],
  deal: [SLIDE, (A, t) => { smp(A, t, SLIDE, { g: 0.7, d: 0.4 }); swish(A, t, 0.18, 0.1, 900, 5000); }],
  strike: [['rumble'], (A, t) => { SOUNDS.strike(A, t); smp(A, t + 0.02, 'rumble', { g: 0.9, rate: 0.75 }); drop(A, t, 0.7, 90, 25, 1.2); }],
  /* 爆弾パス回し: the same blast as マインスイーパー */
  boom: [BOOM, (A, t) => bigBoom(A, t, 1)],
};
/* a sound by name: recorded when its recordings are ready, synthesized otherwise */
function snd(name, A, t) {
  /* 効果音ラボ（https://soundeffect-lab.info/）の音に差し替えたもの: snd/lab_<name>.mp3, already cut and leveled to fit here */
  if (SMP.buf['lab_' + name] && smp(A, t, 'lab_' + name, { g: 1, vary: 0 })) return;
  const r = REAL[name];
  if (r && r[0].every(k => SMP.buf[k])) r[1](A, t);
  else if (SOUNDS[name]) SOUNDS[name](A, t);
}
const NO_DUCK = new Set(['clink', 'clinks', 'tick', 'wheelTick', 'tap', 'pop', 'select', 'beep', 'heart', 'swoosh', 'coin', 'tick2', 'tock', 'deal', 'flip', 'pass', 'hiss', 'hurry']);
/* volumes, 0–100 each: master (everything), se (sound effects), ui (the button sounds, part of se). 100 = the level the app was mixed for.
   BGM keeps its own (BGM.vol, 70 = as mixed) */
const VOL_KEYS = { master: 'nomige-vol-master', se: 'nomige-vol-se', ui: 'nomige-vol-ui' };
const UI_SOUNDS = new Set(['tap', 'pop', 'select']);
const volGain = v => (v / 100) * (v / 100);
const SE = {
  on: true, A: null, vol: { master: 100, se: 100, ui: 100 },
  init() {
    try { if (localStorage.getItem(SE_KEY) === '0') this.on = false; } catch (_) { /* ignore */ }
    Object.keys(VOL_KEYS).forEach(k => { try { const raw = localStorage.getItem(VOL_KEYS[k]), v = Number(raw); if (raw != null && v >= 0 && v <= 100) this.vol[k] = v; } catch (_) { /* ignore */ } });
  },
  setVol(k, v) {
    this.vol[k] = Math.max(0, Math.min(100, Math.round(v)));
    try { localStorage.setItem(VOL_KEYS[k], String(this.vol[k])); } catch (_) { /* ignore */ }
    const A = this.A; if (!A) return;
    const node = k === 'master' ? A.m : k === 'se' ? A.o : A.ui, t = A.c.currentTime;
    node.gain.setTargetAtTime(volGain(this.vol[k]) * (k === 'master' ? 0.95 : 1), t, 0.03);
  },
  ensure() {
    audioSessionSync();
    if (!this.A) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        const c = new AC();
        const comp = c.createDynamicsCompressor();
        comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18;
        const lim = c.createDynamicsCompressor();
        lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.1;
        /* m: everything (master) → compressor → limiter; o: the sound effects; ui: the button sounds, inside o; BGM goes to m */
        const m = c.createGain(); m.gain.value = 0.95 * volGain(this.vol.master); m.connect(comp); comp.connect(lim); lim.connect(c.destination);
        const o = c.createGain(); o.gain.value = volGain(this.vol.se); o.connect(m);
        const ui = c.createGain(); ui.gain.value = volGain(this.vol.ui); ui.connect(o);
        const r = c.createConvolver(); r.buffer = impulse(c, 2.2, 2.8);
        const rg = c.createGain(); rg.gain.value = 0.32; r.connect(rg); rg.connect(o);
        const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this.A = { c, o, r, nb, m, ui };
        this.Aui = Object.assign({}, this.A, { o: ui });
      } catch (_) { this.A = null; return null; }
      smpLoad(this.A);
      BGM.sync();
    }
    if (this.A.c.state === 'suspended' && document.visibilityState !== 'hidden') { try { this.A.c.resume(); } catch (_) { /* ignore */ } }
    return this.A;
  },
  play(name, delay) {
    if (!this.on) return;
    const A = this.ensure(); if (!A) return;
    if (!SOUNDS[name]) return;
    try { snd(name, UI_SOUNDS.has(name) ? this.Aui : A, A.c.currentTime + 0.01 + (delay || 0)); } catch (_) { /* ignore */ }
    if (!NO_DUCK.has(name)) BGM.duck(delay || 0);
  },
  toggle() {
    this.on = !this.on;
    try { localStorage.setItem(SE_KEY, this.on ? '1' : '0'); } catch (_) { /* ignore */ }
    audioSessionSync();
    if (this.on) this.play('coin');
  },
};
/* iPhone (Safari 16.4+): play even with the ring/silent switch on silent — at a party most phones are on silent.
   With both sound and music off, the phone's audio is handed back to whatever else wants it */
function audioSessionSync() {
  try { if (navigator.audioSession) navigator.audioSession.type = (SE.on || BGM.on) ? 'playback' : 'auto'; } catch (_) { /* ignore */ }
}
function renderSE() {
  $('seBtn').setAttribute('aria-pressed', String(SE.on));
  $('seLabel').textContent = SE.on ? '効果音 ON' : '効果音 OFF';
  $('bgmBtn').setAttribute('aria-pressed', String(BGM.on));
  $('bgmLabel').textContent = BGM.on ? 'BGM ON' : 'BGM OFF';
  $('bgmBtn').setAttribute('aria-expanded', String(!$('bgmPop').hidden));
  $('bgmOnOff').setAttribute('aria-pressed', String(BGM.on));
  $('bgmVol').value = String(BGM.vol);
  $('bgmVolN').textContent = String(BGM.vol);
  $('bgmVolRow').classList.toggle('off', !BGM.on);
  $('seBtn').setAttribute('aria-expanded', String(!$('bgmPop').hidden));
  $('seOnOff').setAttribute('aria-pressed', String(SE.on));
  [['volMaster', 'master'], ['volSe', 'se'], ['volUi', 'ui']].forEach(([id, k]) => { $(id).value = String(SE.vol[k]); $(id + 'N').textContent = String(SE.vol[k]); });
  $('seVolRow').classList.toggle('off', !SE.on);
  $('uiVolRow').classList.toggle('off', !SE.on);
}
function bgmPop(open) {
  const p = $('bgmPop');
  p.hidden = open == null ? !p.hidden : !open;
  renderSE();
}

/* =====================================================================
   BGM: a small step sequencer (16th-note steps, scheduled ~0.3 s ahead).
   Tracks: party (table), tension (roulette / tap duel), devil, angel. Crossfades on switch, ducks under loud SE.
   ===================================================================== */
const BGM_KEY = 'nomige-bgm';
const mf = m => 440 * Math.pow(2, (m - 69) / 12);
/* an odd number of points, so silence maps to exactly 0 (an even curve leaves a small DC offset that adds up) */
function distCurve(k) { const n = 1025, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * 2 / (n - 1) - 1; cv[i] = (1 + k) * x / (1 + k * Math.abs(x)); } return cv; }
const BI = {
  kick: (B, t, g) => tone(B, t, { type: 'sine', f: 150, f2: 44, bend: 0.11, d: 0.26, g }),
  hat: (B, t, g, open) => noise(B, t, { d: open ? 0.13 : 0.035, g, type: 'highpass', f: 7600 }),
  clap: (B, t, g) => { [0, 0.011, 0.022].forEach(dt => noise(B, t + dt, { d: 0.018, g: g * 0.7, type: 'bandpass', f: 1300, q: 0.9 })); noise(B, t + 0.03, { d: 0.14, g, type: 'bandpass', f: 1250, q: 0.7, rv: 0.25 }); },
  snare: (B, t, g) => { noise(B, t, { d: 0.14, g, type: 'bandpass', f: 1900, q: 0.6, rv: 0.12 }); tone(B, t, { type: 'triangle', f: 200, f2: 140, d: 0.08, g: g * 0.5 }); },
  bass: (B, t, m, d, g) => { tone(B, t, { type: 'sawtooth', f: mf(m), d, g, lp: 1100, lp2: 240, q: 4 }); tone(B, t, { type: 'sine', f: mf(m), d, g: g * 0.9 }); },
  pluck: (B, t, m, d, g) => tone(B, t, { type: 'square', f: mf(m), d, g, lp: 3400, lp2: 520, q: 1.2 }),
  lead: (B, t, m, d, g) => { tone(B, t, { type: 'square', f: mf(m), d, g, a: 0.01, lp: 4200, lp2: 1800, sus: 1, rel: 0.06, vib: 5.5, vibD: 5, rv: 0.22 }); tone(B, t, { type: 'triangle', f: mf(m + 12), d, g: g * 0.4, a: 0.01, sus: 1, rel: 0.06, rv: 0.22 }); },
  arp: (B, t, m, d, g) => tone(B, t, { type: 'triangle', f: mf(m), d, g, rv: 0.35 }),
  pad: (B, t, ms, d, g) => ms.forEach(m => [-9, 9].forEach(det => tone(B, t, { type: 'sawtooth', f: mf(m), det, d, g, a: Math.min(0.6, d * 0.3), sus: 1, rel: d * 0.25, lp: 1700, lp2: 900, q: 1, rv: 0.55 }))),
  bell: (B, t, m, d, g) => bellHit(B, t, mf(m), d, g),
  mallet: (B, t, m, g) => { tone(B, t, { type: 'sine', f: mf(m), d: 0.5, g, rv: 0.3 }); tone(B, t, { type: 'triangle', f: mf(m) * 2, d: 0.16, g: g * 0.3 }); tone(B, t, { type: 'sine', f: mf(m) * 4, d: 0.05, g: g * 0.3 }); },
  shaker: (B, t, g) => noise(B, t, { d: 0.05, g, type: 'bandpass', f: 9000, q: 1.2 }),
};
const PARTY_CH = [[41, [57, 60, 64]], [43, [55, 59, 62]], [40, [55, 59, 64]], [45, [57, 60, 64]]]; /* 王道進行 F-G-Em-Am */
const PARTY_MEL = [
  [[0, 72, 2], [2, 69, 2], [4, 72, 2], [6, 74, 2], [8, 76, 4], [12, 74, 2], [14, 72, 2]],
  [[0, 74, 2], [2, 71, 2], [4, 74, 2], [6, 76, 2], [8, 77, 4], [12, 76, 2], [14, 74, 2]],
  [[0, 76, 3], [4, 71, 2], [6, 67, 2], [8, 71, 2], [10, 74, 2], [12, 76, 4]],
  [[0, 72, 2], [2, 76, 2], [4, 81, 4], [8, 79, 2], [10, 76, 2], [12, 74, 2], [14, 76, 2]],
];
const DEVIL_ROOT = [38, 39, 38, 37];
const DEVIL_PAD = [[50, 53, 57], [51, 55, 58], [50, 53, 57], [49, 52, 55]];
const ANGEL_CH = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
/* menu (title / setup / editor): G-D-Em-C, bouncy marimba hook */
const MENU_CH = [[43, [59, 62, 67]], [38, [57, 62, 66]], [40, [59, 64, 67]], [36, [60, 64, 67]]];
const MENU_MEL = [
  [[0, 74], [2, 79], [4, 74], [6, 71], [8, 74], [10, 76], [12, 74]],
  [[0, 69], [2, 74], [4, 78], [6, 76], [8, 74], [12, 69]],
  [[0, 71], [2, 76], [4, 79], [6, 78], [8, 76], [10, 74], [12, 71]],
  [[0, 72], [2, 76], [4, 79], [6, 81], [8, 79], [10, 76], [12, 74], [14, 71]],
];
const TRACKS = {
  party: { bpm: 128, steps: 128, vol: 0.85, fn(B, t, s, sd) {
    const bar = (s >> 4) & 3, st = s & 15, sec = (s >> 6) & 1, [root, ch] = PARTY_CH[bar];
    if (st % 4 === 0) BI.kick(B, t, 0.62);
    if (st === 4 || st === 12) BI.clap(B, t, 0.3);
    BI.hat(B, t, st % 4 === 2 ? 0.1 : 0.035, st % 4 === 2);
    if (st % 2 === 0) BI.bass(B, t, root + (st % 4 === 2 ? 12 : 0), sd * 1.7, 0.12);
    if (st === 2 || st === 6 || st === 10 || st === 14 || (st === 15 && bar === 3)) ch.forEach(m => BI.pluck(B, t, m, sd * 1.4, 0.034));
    if (sec === 0) { const n = PARTY_MEL[bar].find(x => x[0] === st); if (n) BI.lead(B, t, n[1], n[2] * sd * 0.9, 0.06); }
    else if (st % 2 === 0) BI.arp(B, t, ch[(st >> 1) % 3] + 12 + (st >= 8 ? 12 : 0), sd * 2.4, 0.05);
    if (s % 64 === 0) crash(B, t, 0.1);
  } },
  tension: { bpm: 150, steps: 32, vol: 0.85, fn(B, t, s, sd) {
    const bar = (s >> 4) & 1, st = s & 15;
    BI.bass(B, t, (bar ? 34 : 33) + (st % 4 === 0 ? 0 : 12), sd * 0.9, st % 4 === 0 ? 0.13 : 0.07);
    if (st % 4 === 0) BI.kick(B, t, 0.6);
    BI.hat(B, t, st % 2 ? 0.025 : 0.05, false);
    if (st === 4 || st === 12) BI.snare(B, t, 0.2);
    if (bar === 1 && st >= 12) BI.snare(B, t, 0.08 + (st - 12) * 0.05);
    if (st === 0 || st === 6 || st === 12) (bar ? [70, 74, 77] : [69, 72, 76]).forEach(m => BI.pluck(B, t, m, sd * 1.2, 0.028));
    if (s === 0) noise(B, t, { d: 32 * sd, g: 0.07, type: 'bandpass', f: 300, f2: 5000, q: 2, a: 30 * sd });
  } },
  devil: { bpm: 140, steps: 64, vol: 0.72, dist: 6, fn(B, t, s, sd) {
    const bar = (s >> 4) & 3, st = s & 15, r = DEVIL_ROOT[bar];
    if ([0, 3, 6, 8, 10, 11, 14].includes(st)) BI.bass(B.d, t, r + (st === 14 ? 12 : 0), sd * 1.4, 0.2);
    if ([0, 3, 8, 11].includes(st) || (bar === 3 && st >= 12)) BI.kick(B, t, 0.8);
    if (st === 4 || st === 12) BI.snare(B, t, 0.32);
    BI.hat(B, t, st % 2 ? 0.02 : 0.05, false);
    if (st === 0) { BI.pad(B, t, DEVIL_PAD[bar], sd * 16, 0.022); BI.bell(B, t, 74, 1.4, 0.05); BI.bell(B, t, 80, 1.4, 0.04); }
    if (st === 8 && bar % 2) BI.bell(B, t, 75, 0.9, 0.04);
  } },
  menu: { bpm: 116, steps: 128, vol: 0.8, fn(B, t, s, sd) {
    const bar = (s >> 4) & 3, st = s & 15, sec = (s >> 6) & 1, [root, ch] = MENU_CH[bar];
    if (st === 0 || st === 8 || (bar === 3 && st === 14)) BI.kick(B, t, 0.55);
    if (st === 4 || st === 12) BI.clap(B, t, 0.22);
    BI.shaker(B, t, st % 2 ? 0.03 : 0.05);
    if (st % 4 === 2) BI.hat(B, t, 0.06, true);
    if (st === 0 || st === 10) BI.bass(B, t, root + 12, sd * 3, 0.12);
    if (st === 6 || st === 14) BI.bass(B, t, root + 24, sd * 1.5, 0.09);
    if (st === 3 || st === 6 || st === 11 || st === 14) ch.forEach(m => BI.pluck(B, t, m, sd * 1.2, 0.026));
    if (sec === 0) { const n = MENU_MEL[bar].find(x => x[0] === st); if (n) BI.mallet(B, t, n[1], 0.09); }
    else if (st % 2 === 0) BI.mallet(B, t, ch[(st >> 1) % 3] + 12 + (st >= 8 ? 12 : 0), 0.06);
    if (s % 64 === 0) crash(B, t, 0.08);
  } },
  angel: { bpm: 84, steps: 64, vol: 0.9, fn(B, t, s, sd) {
    const bar = (s >> 4) & 3, st = s & 15, ch = ANGEL_CH[bar];
    if (st === 0) { BI.pad(B, t, ch, sd * 16.5, 0.024); BI.bell(B, t, ch[0] + 24, 2.2, 0.05); tone(B, t, { type: 'sine', f: mf(ch[0] - 24), d: sd * 16, g: 0.16, a: 0.3, sus: 1, rel: 0.6 }); }
    const seq = ch.concat(ch.map(m => m + 12), [ch[0] + 24]);
    BI.arp(B, t, seq[st % seq.length] + 12, sd * 3, 0.04);
    if (st % 4 === 2) BI.hat(B, t, 0.015, false);
  } },
};
/* the main music is a recording: 「そんなバカな！」 (BGMer, https://bgmer.net — free incl. commercial use, credit optional).
   bgm/main.mp3 holds one pass of it plus a little; the song repeats every 176 s, so it loops loopStart → loopEnd.
   It plays only at the table during a game (party on the game screen); menus, results, tension, devil and angel keep the synth tracks.
   onset: where the sound starts in the file, to correct the loop points for the decoder's own padding */
const BGM_FILE = { url: 'bgm/main.mp3', onset: 0.565, loopStart: 2, loopEnd: 178, gain: 0.17 };
const bgmAlias = want => (want === 'party' && screen === 'game' ? 'main' : null);
TRACKS.main = { file: true, vol: 1 };
/* the player's music volume, 0–100 (70 = the level it was made for) */
const BGM_VOL_KEY = 'nomige-bgm-vol';
const BGM = {
  on: true, want: null, cur: null, timer: 0, bus: null, busR: null, base: 1, vol: 70, out: null, outR: null,
  buf: null, bufOff: 0, loading: false, pos: 0,
  init() {
    try { if (localStorage.getItem(BGM_KEY) === '0') this.on = false; } catch (_) { /* ignore */ }
    try { const v = Number(localStorage.getItem(BGM_VOL_KEY)); if (localStorage.getItem(BGM_VOL_KEY) != null && v >= 0 && v <= 100) this.vol = v; } catch (_) { /* ignore */ }
  },
  play(name, delay) { this.want = name; this.delay = delay || 0; this.sync(); },
  stop() { this.want = null; this.sync(); },
  /* the recording is fetched and decoded once, the first time music is wanted; until then (or offline on the very first visit) the synth track plays */
  load() {
    const A = SE.A; if (!A || this.buf || this.loading) return;
    this.loading = true;
    fetch(BGM_FILE.url).then(r => { if (!r.ok) throw new Error('bgm ' + r.status); return r.arrayBuffer(); })
      .then(ab => new Promise((ok, ng) => A.c.decodeAudioData(ab, ok, ng)))
      .then(b => {
        const d = b.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
        let i = 0; while (i < d.length && Math.abs(d[i]) < pk * 0.01) i++;
        this.bufOff = Math.max(-0.2, Math.min(0.2, i / b.sampleRate - BGM_FILE.onset));
        this.buf = b; this.loading = false;
        if (this.cur && bgmAlias(this.want)) { this.cur.name = '-'; this.sync(); }   /* swap the synth stand-in for the recording */
      })
      .catch(() => { this.loading = false; this.failed = true; });
  },
  /* 0–100 → gain: 70 is the level it was made for, 100 is a bit louder */
  volGain() { const v = this.vol / 70; return v * v; },
  setVol(v) {
    this.vol = Math.max(0, Math.min(100, Math.round(v)));
    try { localStorage.setItem(BGM_VOL_KEY, String(this.vol)); } catch (_) { /* ignore */ }
    if (this.out) { const t = SE.A.c.currentTime; [this.out, this.outR].forEach(n => n.gain.setTargetAtTime(this.volGain(), t, 0.05)); }
  },
  sync() {
    const A = SE.A; if (!A) return;
    const al = bgmAlias(this.want);
    if (this.on && al && !this.buf && !this.failed) this.load();
    const name = !this.on || !TRACKS[this.want] ? null : al && this.buf ? al : this.want;
    if ((this.cur ? this.cur.name : null) === name) return;
    if (this.cur) this.fade(this.cur);
    this.cur = null;
    if (!name) { clearInterval(this.timer); this.timer = 0; return; }
    const c = A.c, tr = TRACKS[name], now = c.currentTime;
    if (!this.bus) {
      this.out = c.createGain(); this.out.gain.value = this.volGain(); this.out.connect(A.m);
      this.outR = c.createGain(); this.outR.gain.value = this.volGain(); this.outR.connect(A.r);
      this.bus = c.createGain(); this.bus.connect(this.out);
      this.busR = c.createGain(); this.busR.connect(this.outR);
    }
    const g = c.createGain(), rg = c.createGain();
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(tr.file ? BGM_FILE.gain : tr.vol * 0.62, now + 0.3);
    g.connect(this.bus); rg.connect(this.busR);
    if (tr.file) {
      /* the recording: one looping source, picking up where it left off (after a roulette, back to the same spot) */
      const src = c.createBufferSource(), at = now + 0.05 + (this.delay || 0);
      src.buffer = this.buf; src.loop = true;
      src.loopStart = BGM_FILE.loopStart + this.bufOff; src.loopEnd = BGM_FILE.loopEnd + this.bufOff;
      src.connect(g);
      src.start(at, this.pos || 0);
      this.cur = { name, tr, g, rg, src, at, from: this.pos || 0 };
      this.delay = 0;
      return;
    }
    const B = { c, o: g, r: rg, nb: A.nb };
    B.d = B;
    if (tr.dist) {
      const ws = c.createWaveShaper(), post = c.createGain();
      ws.curve = distCurve(tr.dist); ws.oversample = '2x'; post.gain.value = 0.42;
      ws.connect(post); post.connect(g);
      B.d = { c, o: ws, r: rg, nb: A.nb };
    }
    this.cur = { name, tr, B, g, rg, step: 0, next: now + 0.05 + (this.delay || 0), sd: 60 / tr.bpm / 4 };
    this.delay = 0;
    if (!this.timer) this.timer = setInterval(() => this.pump(), 50);
    this.pump();
  },
  fade(cur) {
    const t = SE.A.c.currentTime;
    if (cur.src) {
      /* remember where the recording was, inside the loop */
      const ls = cur.src.loopStart, le = cur.src.loopEnd;
      let p = cur.from + Math.max(0, t - cur.at);
      if (p >= le) p = ls + (p - ls) % (le - ls);
      this.pos = p;
      try { cur.src.stop(t + 0.5); } catch (_) { /* ignore */ }
    }
    try {
      cur.g.gain.cancelScheduledValues(t); cur.g.gain.setValueAtTime(cur.g.gain.value, t); cur.g.gain.linearRampToValueAtTime(0, t + 0.45);
      cur.rg.gain.setTargetAtTime(0, t + 0.3, 0.3);
    } catch (_) { /* ignore */ }
    setTimeout(() => { try { cur.g.disconnect(); cur.rg.disconnect(); } catch (_) { /* ignore */ } }, 3500);
  },
  pump() {
    const cur = this.cur, A = SE.A;
    if (!cur || cur.src || !A || A.c.state !== 'running') return;
    const now = A.c.currentTime;
    if (cur.next < now - 0.1) cur.next = now + 0.03;
    while (cur.next < now + 0.3) {
      try { cur.tr.fn(cur.B, cur.next, cur.step % cur.tr.steps, cur.sd); } catch (_) { /* ignore */ }
      cur.next += cur.sd; cur.step++;
    }
  },
  level(v, tc) {
    this.base = v;
    if (!this.bus) return;
    const t = SE.A.c.currentTime;
    [this.bus, this.busR].forEach(n => { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(v, t, tc || 0.08); });
  },
  duck(delay) {
    if (!this.bus || !this.cur) return;
    const t = SE.A.c.currentTime + (delay || 0), n = this.bus.gain;
    n.cancelScheduledValues(t); n.setTargetAtTime(this.base * 0.38, t, 0.03); n.setTargetAtTime(this.base, t + 0.9, 0.4);
  },
  toggle() {
    this.on = !this.on;
    try { localStorage.setItem(BGM_KEY, this.on ? '1' : '0'); } catch (_) { /* ignore */ }
    audioSessionSync();
    if (this.on) SE.ensure();
    this.sync();
  },
};
let bgmDelay = 0, resultIntro = false;
/* every screen has music: menu on title / setup / editor, party at the table, results start silent under the drumroll (party after the fanfare) */
function sceneBGM() {
  BGM.level(1);
  if (screen === 'game') BGM.play(wheel ? BGM.want : tap ? 'tension' : 'party', bgmDelay);
  else if (screen === 'result') { if (resultIntro) BGM.stop(); else BGM.play('party'); }
  else BGM.play('menu', bgmDelay);
  bgmDelay = 0; resultIntro = false;
}

/* =====================================================================
   FX: confetti, telop, flash, shake
   ===================================================================== */
const CONF = ['#ff4fa3', '#35e0ff', '#ffd83d', '#a8f03a', '#ff8b2b', '#b17cff', '#ffffff'];
const GOLD = ['#ffd83d', '#fff3b8', '#ffffff', '#ffb627'];
const FXC = {
  cv: null, cx: null, parts: [], raf: 0, w: 0, h: 0, dpr: 1,
  size() {
    if (!this.cv) { this.cv = $('fxCanvas'); this.cx = this.cv.getContext('2d'); }
    const r = $('shell').getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1); this.w = r.width; this.h = r.height;
    this.cv.width = Math.round(r.width * this.dpr); this.cv.height = Math.round(r.height * this.dpr);
  },
  add(p) { this.parts.push(p); if (!this.raf) this.raf = requestAnimationFrame(() => this.loop()); },
  burst(x, y, n, o) {
    o = o || {}; if (!this.w) this.size();
    if (reduceMotion) n = Math.min(n, 10);
    const cols = o.colors || CONF;
    for (let i = 0; i < n; i++) {
      const a = (o.angle == null ? -Math.PI / 2 : o.angle) + (Math.random() - 0.5) * (o.spread == null ? Math.PI * 1.7 : o.spread);
      const v = (o.speed || 10) * (0.4 + Math.random() * 0.8);
      this.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: o.g == null ? 0.3 : o.g, w: 6 + Math.random() * 7, h: 4 + Math.random() * 6,
        r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.45, c: cols[i % cols.length], life: 1, decay: 0.006 + Math.random() * 0.008, star: !!o.star && Math.random() < 0.6 });
    }
  },
  rain(n, cols) {
    if (!this.w) this.size();
    if (reduceMotion) n = Math.min(n, 16);
    for (let i = 0; i < n; i++) this.add({ x: Math.random() * this.w, y: -20 - Math.random() * this.h * 0.5, vx: (Math.random() - 0.5) * 2.5, vy: 2 + Math.random() * 3, g: 0.07,
      w: 6 + Math.random() * 7, h: 4 + Math.random() * 6, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3, c: (cols || CONF)[i % (cols || CONF).length], life: 1, decay: 0.003, star: false });
  },
  loop() {
    const cx = this.cx, P = this.parts;
    cx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    cx.clearRect(0, 0, this.w, this.h);
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.vx *= 0.985; p.vy = p.vy * 0.985 + p.g; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= p.decay;
      if (p.life <= 0 || p.y > this.h + 40) { P.splice(i, 1); continue; }
      cx.save(); cx.globalAlpha = Math.min(1, p.life * 1.6); cx.translate(p.x, p.y); cx.rotate(p.r); cx.fillStyle = p.c;
      if (p.star) {
        cx.beginPath();
        for (let k = 0; k < 10; k++) { const rr = k % 2 ? p.w * 0.45 : p.w; const a = k * Math.PI / 5; cx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        cx.closePath(); cx.fill();
      } else cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 1.3)) + 1);
      cx.restore();
    }
    if (P.length) this.raf = requestAnimationFrame(() => this.loop());
    else { this.raf = 0; cx.clearRect(0, 0, this.w, this.h); }
  },
};
function relPos(el) {
  const a = $('shell').getBoundingClientRect(), r = el.getBoundingClientRect();
  return { x: r.left - a.left + r.width / 2, y: r.top - a.top + r.height / 2, w: r.width, h: r.height };
}
function telop(html, cls, ms) {
  const el = document.createElement('div');
  el.className = 'telop ' + (cls || '');
  el.innerHTML = html;
  if (ms) el.style.setProperty('--t', ms + 'ms');
  $('telopLayer').appendChild(el);
  setTimeout(() => el.remove(), (ms || 1500) + 60);
}
function flash(color) {
  if (reduceMotion) return;
  const f = $('flash'); f.style.setProperty('--fl', color || '#ffffff');
  f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
}
function shake(big) {
  if (reduceMotion) return;
  const a = $('shell');
  a.classList.remove('shake', 'shake-big'); void a.offsetWidth; a.classList.add(big ? 'shake-big' : 'shake');
  setTimeout(() => a.classList.remove('shake', 'shake-big'), big ? 1050 : 500);
}
function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) { /* ignore */ } }

/* =====================================================================
   GAME
   ===================================================================== */
const GAME_KEY = 'nomige-game', NAMES_KEY = 'nomige-names', RETURN_KEY = 'nomige-return';
const ROLE_ORDER = ['引いた人', 'ランダム', '左隣', '右隣'];
const ROUND_OPTS = [3, 5, 10, 0];
const SCREENS = ['title', 'setup', 'game', 'result', 'editor', 'guest'];
const CAT_SOUND = { hit: 'cat_hit', duel: 'cat_duel', name: 'cat_name', all: 'cat_all', topic: 'cat_topic', rule: 'cat_rule', app: 'cat_app', safe: 'cat_safe', chal: 'cat_chal' };
let screen = 'title';
let G = null;
const setup = { count: 4, names: [], rounds: 3, mix: 'even', unit: 'cup', loaded: false, coach: null, mode: 'card' };
/* 1杯の量: what one 「杯」 in the game means. Only a guide shown during the game and on the results — the counting stays the same */
const UNITS = { one: { btn: '一口', short: '一口', long: '一口' }, half: { btn: '半分', short: '半分', long: 'グラス半分' }, cup: { btn: '1杯', short: '1杯', long: 'グラス1杯' }, none: { btn: 'お酒なし', short: 'ソフドリ一口', long: 'ソフトドリンク一口' } };
const UNIT_KEYS = ['one', 'half', 'cup', 'none'];
const unitOf = g => (g && UNITS[g.unit] && g.unit) || 'cup';
const unitNote = g => (unitOf(g) === 'cup' ? '' : '1杯＝' + UNITS[unitOf(g)].long);
const unitBadge = g => (unitOf(g) === 'cup' ? '' : '<span class="g-unit">1杯＝' + UNITS[unitOf(g)].short + '</span>');
/* カードの出かた: バランス = every card equally likely; にぎやか = these categories come up more often */
const MIX_KEYS = ['app', 'rule', 'chal', 'c1'], MIX_WEIGHT = 2.5;
const cardWeight = (c, mix) => (mix === 'lively' && MIX_KEYS.includes(c.cat) ? MIX_WEIGHT : 1);
function pickWeighted(list, mix) {
  const total = list.reduce((a, c) => a + cardWeight(c, mix), 0);
  let r = Math.random() * total;
  for (const c of list) { r -= cardWeight(c, mix); if (r < 0) return c; }
  return list[list.length - 1];
}
/* the deck for a set number of rounds (drawn from the end). にぎやか: a weighted order (each card's key is random^(1/weight)),
   so the heavier cards tend to come first while still no card repeats until the deck runs out */
function pileOf(pool, mix) {
  if (mix !== 'lively') return shuffle(pool.map(c => c.id));
  return pool.map(c => ({ id: c.id, k: Math.pow(Math.random(), 1 / cardWeight(c, mix)) })).sort((a, b) => a.k - b.k).map(x => x.id);
}
let sheet = null, decide = null, wheel = null, tap = null, picking = null, zoom = null;
let wakeLock = null, lastFocus = null, spotRot = 0;

const pc = i => 'var(--p' + ((i % 8) + 1) + ')';
const fmtAmt = x => String(Math.round(x * 10) / 10);
const halfOf = x => (x <= 0.5 ? x : Math.ceil(x) / 2);
const freshPending = () => ({ mult: 1, half: false, from: null, src: '' });
const pname = i => G.players[i].name;
const hasDur = (p, fx) => G.players[p].hand.some(h => h.kind === 'dur' && h.fx === fx);
const ticketsOf = (p, fx) => G.players[p].hand.filter(h => h.kind === 'ticket' && (!fx || h.fx === fx));
/* NEXT ×2 / 半分: P is a pending effect (normally G.pending; a re-record of an auto entry passes the one that entry used) */
const pendOn = P => !!P && (P.mult !== 1 || !!P.half);
const immuneP = (P, p) => !!P && P.from != null && hasDur(p, 'nodouble');
const pendHits = (P, p) => pendOn(P) && P.from !== p && !immuneP(P, p);
const pendFor = s => (s.pend !== undefined ? s.pend : G.pending);
const pendingActive = () => pendOn(G.pending);
const immuneTo = p => immuneP(G.pending, p);
const pendingApplies = p => pendHits(G.pending, p);
const anyDur = () => G.players.some(pl => pl.hand.some(h => h.kind === 'dur'));

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function eligibleCards(n) { return deck.cards.filter(c => { const cat = catOf(c.cat); return c.on && cat && cat.on && c.min <= n && c.text.trim(); }); }
/* the game in progress is kept on the phone (not just in the tab), so closing the app, a dead battery or the phone
   killing the tab doesn't lose the night's game — 「続きから再開」 brings it back. Forgotten after 12 hours */
const GAME_AT_KEY = 'nomige-game-at', GAME_TTL = 12 * 3600 * 1000;
function saveGame() {
  if (G && (G.practice || G.demo)) return;   /* おためし・試験版: nothing is kept */
  try {
    if (G && !G.done) { localStorage.setItem(GAME_KEY, JSON.stringify(G)); localStorage.setItem(GAME_AT_KEY, String(Date.now())); }
    else { localStorage.removeItem(GAME_KEY); localStorage.removeItem(GAME_AT_KEY); }
  } catch (_) { /* ignore */ }
}
function loadGame() {
  try {
    sessionStorage.removeItem(GAME_KEY);   /* from before: the game used to live in the tab only */
    const s = localStorage.getItem(GAME_KEY), at = Number(localStorage.getItem(GAME_AT_KEY)) || 0;
    if (!s) return null;
    if (Date.now() - at > GAME_TTL) { localStorage.removeItem(GAME_KEY); localStorage.removeItem(GAME_AT_KEY); return null; }
    return JSON.parse(s);
  } catch (_) { return null; }
}
const validGame = g => !!(g && Array.isArray(g.players) && g.players.length >= 2 && g.cur && typeof g.turn === 'number' && g.pending);
function normalizeGame(g) {
  if (!validGame(g)) return null;
  if (g.mode === 'king') return null;   /* 王様ゲームはやめた: 遊びかけのゲームは捨てる */
  g.players.forEach(p => { p.hand = Array.isArray(p.hand) ? p.hand : []; p.hand.forEach(h => { delete h.fresh; }); ['total', 'times', 'dbl', 'hh', 'cospa'].forEach(k => { p[k] = Number(p[k]) || 0; }); });
  g.uid = g.uid || 1;
  g.gid = Number(g.gid) || Date.now();
  g.stats = Object.assign({ cards: 0, devil: 0, angel: 0, hh: 0 }, g.stats || {});
  const c = g.cur;
  c.select = null;
  c.used = Array.isArray(c.used) ? c.used : [];
  c.drinks = Array.isArray(c.drinks) && c.drinks.every(e => typeof e.snap === 'string' && e.kind) ? c.drinks : [];
  if (c.pickDone === undefined) c.pickDone = null;
  if (c.autoDone === undefined) c.autoDone = c.phase === 'drawn';   /* saved before auto-recording existed: never record that card again */
  c.decided = !!c.decided;
  g.hist = Array.isArray(g.hist) ? g.hist.filter(h => typeof h === 'string').slice(-HIST_MAX) : [];
  g.pile = Array.isArray(g.pile) ? g.pile : [];
  g.mix = g.mix === 'lively' ? 'lively' : 'even';
  g.unit = UNITS[g.unit] ? g.unit : 'cup';
  g.recent = Array.isArray(g.recent) ? g.recent : [];
  delete g.rules;
  /* the play-count record: dropped if it isn't what statStart made (the collector checks everything again anyway) */
  const st = g.st;
  if (st && (typeof st !== 'object' || typeof st.sid !== 'string' || !['cards', 'fx', 'mini', 'sp'].every(k => st[k] && typeof st[k] === 'object' && !Array.isArray(st[k])))) delete g.st;
  else if (st) ['seq', 'players', 'rounds', 'nth', 'turns', 'ms', 'last', 'cups', 'own', 'done'].forEach(k => { st[k] = Number(st[k]) || 0; });
  if (g.mode === 'mini') normalizeMini(g);
  else if (PM_MODES.includes(g.mode)) normalizePM(g);
  return g;
}
async function requestWake() {
  try {
    if (navigator.wakeLock && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      if (wakeLock && wakeLock.addEventListener) wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (_) { wakeLock = null; }
}
function releaseWake() { try { if (wakeLock) wakeLock.release(); } catch (_) { /* ignore */ } wakeLock = null; }

/* opaque full-screen overlays: while one is up, the screen and the spinning background under it stop being drawn (see .app.covered) */
const FULL_OV = ['ageOv', 'wheelOv', 'chalOv', 'bombOv', 'tapOv', 'timerOv', 'toolOv', 'howOv', 'statsOv'];
let coverTimer = 0;
function syncCover() {
  const on = FULL_OV.some(id => !$(id).hidden);
  clearTimeout(coverTimer);
  if (on) coverTimer = setTimeout(() => { if (FULL_OV.some(id => !$(id).hidden)) $('shell').classList.add('covered'); }, 260);
  else $('shell').classList.remove('covered');
}
/* a dialog or sheet never scrolls: when its contents are taller than the screen (many players, a long card), they are
   zoomed out a little (not below 70%) until they fit. Watched on every change of the dialog and on resize */
function fitBox(d) {
  if (!d || !d.offsetParent) return;
  d.style.removeProperty('--fz');
  const over = () => d.scrollHeight > d.clientHeight + 1;
  if (!over()) return;
  let lo = 0.7, hi = 1;
  for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; d.style.setProperty('--fz', m); if (!over()) lo = m; else hi = m; }
  d.style.setProperty('--fz', lo);
}
const fitBoxQ = new Set();
let fitBoxRaf = 0;
function fitBoxSoon(d) { fitBoxQ.add(d); if (!fitBoxRaf) fitBoxRaf = requestAnimationFrame(() => { fitBoxRaf = 0; fitBoxQ.forEach(fitBox); fitBoxQ.clear(); }); }
document.querySelectorAll('.ov .dialog, .ov .sheet').forEach(d => {
  if (window.MutationObserver) new MutationObserver(() => fitBoxSoon(d)).observe(d, { childList: true, subtree: true, characterData: true });
});
window.addEventListener('resize', () => document.querySelectorAll('.ov:not([hidden]) .dialog, .ov:not([hidden]) .sheet').forEach(fitBoxSoon));
function openOv(id) {
  if (!document.querySelector('.ov:not([hidden])')) lastFocus = document.activeElement;
  $(id).hidden = false;
  $(id).querySelectorAll('.dialog, .sheet').forEach(fitBoxSoon);
  syncCover();
  coachQueue();
}
function closeOv(id) {
  $(id).hidden = true;
  syncCover();
  coachQueue();
  if (!document.querySelector('.ov:not([hidden])') && lastFocus && document.contains(lastFocus)) { try { lastFocus.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
}
/* 20歳以上の確認: asked once on this phone, before anything else; 「いいえ」 keeps the game closed */
const AGE_KEY = 'sakego-age';
function ageOk() { try { return localStorage.getItem(AGE_KEY) === '1'; } catch (_) { return false; } }
function ageAsk(no) {
  $('ageTitle').textContent = no ? '20歳になったら遊んでね' : '20歳以上ですか？';
  $('ageText').innerHTML = no ? 'お酒は20歳になってから。それまでは、ジュースで遊べるゲームで楽しもう！'
    : APP_NAME + 'は、お酒の席で遊ぶパーティーゲームです。<br>20歳未満の飲酒は法律で禁止されています。<br><small class="age-terms">「はい」で、<a href="' + TERMS_URL + '" target="_blank" rel="noopener">利用規約</a>に同意したものとみなします</small>';
  $('ageActs').innerHTML = no ? '<button type="button" class="pbtn white small" data-age="back">もどる</button>'
    : '<button type="button" class="pbtn" data-age="yes">はい、20歳以上です</button><button type="button" class="pbtn white small" data-age="no">いいえ</button>';
  $('ageOv').hidden = false;
  syncCover();
}
function closeAllOverlays() {
  if (picking) { clearTimeout(picking.timer); picking = null; }
  if (tap) { tap.timers.forEach(clearTimeout); tap = null; }
  if (wheel) { if (wheel.raf) cancelAnimationFrame(wheel.raf); (wheel.timers || []).forEach(clearTimeout); }
  if (chal) { if (chal.raf) cancelAnimationFrame(chal.raf); chal.timers.forEach(clearTimeout); }
  if (bomb) { if (bomb.raf) cancelAnimationFrame(bomb.raf); bomb.timers.forEach(clearTimeout); }
  if (timer) stopTimerWork(timer);
  if (tool) { tool.timers.forEach(clearTimeout); if (tool.raf) cancelAnimationFrame(tool.raf); if (tool.bowl) tool.bowl.dispose(); }
  wheel = null; sheet = null; decide = null; zoom = null; chal = null; bomb = null; timer = null; tool = null; ask = null;
  document.querySelectorAll('.ov:not(#ageOv)').forEach(o => { o.hidden = true; });
  syncCover();
}
function showScreen(name) {
  name = SCREENS.includes(name) ? name : 'title';
  if (ogd && name !== 'game') ogdOff();
  if (G && G.demo && name !== 'game' && name !== 'result') G = normalizeGame(loadGame());   /* the 試験版 is over: back to the real game (if any) */
  screen = name;
  for (const s of SCREENS) $('scr-' + s).hidden = s !== screen;
  if (ogd && screen === 'game') ogdShow();
  if (screen === 'title') renderTitle();
  else if (screen === 'setup') renderSetup(true);
  else if (screen === 'game') { renderGame(); resumeDraw(); }
  else if (screen === 'result') { renderResult(); fitResults(); }
  else if (screen === 'editor') renderAll(true);
  else if (screen === 'guest') renderGuest();
  if (screen !== 'guest' && guest && !guest.demo) { const ws = guest.ws; guest = null; if (ws) try { ws.close(); } catch (_) { /* ignore */ } }
  roomBadge(); roomSync();
  if (coach.on) coachQueue();
  sceneBGM();
  fitScreen();
}
/* The title and the setup are laid out to fit any screen without scrolling (sizes follow the screen height in the CSS).
   As a last resort for odd shapes (a browser's toolbars eating the height, a very small phone) the screen is zoomed out just
   enough that nothing scrolls. Not while a name is being typed: the on-screen keyboard shrinks the window, and the layout
   should not jump under the user's fingers. */
const FIT_SCREENS = ['title', 'setup', 'guest'];
let fitQueued = 0;
function fitScreen() {
  if (fitQueued) return;
  fitQueued = requestAnimationFrame(() => {
    fitQueued = 0;
    const nm = ogd && screen === 'game' && ogd.view === 'guest' ? 'guest' : screen;   /* the 試験版 shows the guest's phone inside the game */
    if (!FIT_SCREENS.includes(nm)) return;
    const el = $('scr-' + nm), a = document.activeElement;
    if (!el || el.hidden || (a && el.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))) return;
    const prev = el.style.zoom;
    const over = z => { el.style.zoom = z === 1 ? '' : String(z); return el.scrollHeight > el.clientHeight + 1; };
    let z = 1;
    if (over(1)) {
      let lo = .6, hi = 1;
      for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (over(m)) hi = m; else lo = m; }
      z = Math.floor(lo * 1000) / 1000;
    }
    el.style.zoom = z === 1 ? '' : String(z);
    if (el.style.zoom !== prev && nm === 'setup') fitInfo();
  });
}
if (window.ResizeObserver) {
  const ro = new ResizeObserver(() => fitScreen());
  FIT_SCREENS.forEach(k => { const el = $('scr-' + k); ro.observe(el); [...el.children].forEach(c => ro.observe(c)); });
  ['nameList', 'setupInfo', 'roundGrid', 'mixGrid'].forEach(id => ro.observe($(id)));
}
document.addEventListener('focusout', () => setTimeout(fitScreen, 300));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitScreen());

/* ---------- title & setup ---------- */
function renderTitle() {
  $('resumeBtn').hidden = !(validGame(G) && !G.done);
  $('howBtn').classList.toggle('first', !lsGet(GUIDE_SEEN_KEY));
  titleModes();
}
function loadSetup() {
  if (setup.loaded) return;
  setup.loaded = true;
  try {
    const s = JSON.parse(localStorage.getItem(NAMES_KEY) || 'null');
    if (s && Array.isArray(s.names)) {
      setup.names = s.names.slice(0, 8).map(String);
      if (s.count >= 2 && s.count <= 8) setup.count = s.count;
      if (ROUND_OPTS.includes(s.rounds)) setup.rounds = s.rounds;
      if (s.mix === 'lively' || s.mix === 'even') setup.mix = s.mix;
      if (UNITS[s.unit]) setup.unit = s.unit;
      PM_MODES.forEach(m => { if (typeof s[m] === 'string') setup[m] = s[m]; });
    }
  } catch (_) { /* ignore */ }
}
function renderSetup(full) {
  let h = '';
  const pm = PM_MODES.includes(setup.mode) ? setup.mode : null, minN = pm ? PM[pm].min : 2;
  for (let n = 2; n <= 8; n++) h += '<button type="button" id="cnt-' + n + '" data-cnt="' + n + '" aria-pressed="' + (setup.count === n) + '" aria-label="' + n + '人"' + (n < minN ? ' disabled' : '') + '>' + n + '</button>';
  $('countGrid').innerHTML = h;
  $('roundGrid').innerHTML = ROUND_OPTS.map(r => '<button type="button" id="rnd-' + r + '" data-rnd="' + r + '" aria-pressed="' + (setup.rounds === r) + '">' + (r ? r + (pm && PM[pm].flat ? '回' : '周') : '∞') + '</button>').join('');
  $('mixGrid').classList.toggle('three', !!pm && PM[pm].opts.length === 3);
  $('mixGrid').classList.toggle('four', !!pm && PM[pm].opts.length === 4);
  $('mixGrid').setAttribute('aria-label', pm ? PM[pm].optHead : 'カードの出かた');
  $('mixGrid').innerHTML = pm ? pmSetupOpts(pm) :
    '<button type="button" id="mix-even" data-mix="even" aria-pressed="' + (setup.mix !== 'lively') + '"><b>バランス</b><small>全カードが均等に出る</small></button>' +
    '<button type="button" id="mix-lively" data-mix="lively" aria-pressed="' + (setup.mix === 'lively') + '"><b>にぎやか</b><small>ゲーム・ルール系が多め</small></button>';
  if (full) {
    $('nameList').innerHTML = Array.from({ length: setup.count }, (_, i) =>
      '<label class="nm-row" style="--p:' + pc(i) + '"><span class="nm-idx" aria-hidden="true">' + (i + 1) + '</span>' +
      '<input class="nm-in" id="pname-' + i + '" data-i="' + i + '" maxlength="8" autocomplete="off" enterkeyhint="next" placeholder="プレイヤー' + (i + 1) + '" value="' + esc(setup.names[i] || '') + '" aria-label="' + (i + 1) + '人目の名前"></label>').join('');
  }
  if (setup.coach == null) setup.coach = lsGet(COACH_KEY) !== 'done';
  $('coachOpt').checked = !!setup.coach;
  const mini = setup.mode === 'mini';
  $('setupTitle').textContent = mini ? 'ミニゲームモード' : pm ? PM[pm].title : 'メンバー登録';
  $('roundHead').textContent = pm && PM[pm].flat ? '何回あそぶ？' : '何周あそぶ？';
  $('unitSel').innerHTML = UNIT_KEYS.map(k => '<option value="' + k + '"' + (setup.unit === k ? ' selected' : '') + '>' + UNITS[k].btn + '</option>').join('');
  $('roundPanel').hidden = mini; $('mixGrid').hidden = mini; $('coachRow').hidden = mini || !!pm;
  $('mixNum').textContent = mini ? '3' : '4'; $('mixHead').textContent = mini ? 'お酒の量' : pm ? PM[pm].optHead : 'カードの出かた';
  $('mixHead').parentElement.classList.toggle('long', $('mixHead').textContent.length > 8);   /* a long heading: on a narrow phone the 1杯の量 label gives way to it */
  if (pm) { pmSetupInfo(pm); return; }
  if (mini) {
    $('setupInfo').classList.remove('bad', 'one', 'marquee');
    $('setupInfo').innerHTML = '全<b>8</b>戦、毎回ちがうミニゲームで勝負！ 負けた人は <b>+2</b>、グラスのメモリ3つで <b>1杯</b>' + (setup.unit !== 'cup' ? '（1杯＝' + UNITS[setup.unit].long + '）' : '');
    $('startGame').disabled = false;
    return;
  }
  const pool = eligibleCards(setup.count).length;
  const info = $('setupInfo');
  info.classList.toggle('bad', pool === 0);
  const live = MIX_KEYS.map(k => catOf(k)).filter(c => c && c.on);
  const liveOff = setup.mix === 'lively' && pool > 0 && !eligibleCards(setup.count).some(c => MIX_KEYS.includes(c.cat));
  /* one line, always the same height (so the name list never shrinks); when it doesn't fit it scrolls right to left */
  info.classList.add('one');
  info.innerHTML = '<span class="si-run">' + (pool
    ? '使えるカード <b>' + pool + '</b> 枚 ・ ' + (setup.rounds ? setup.rounds + '周で <b>' + setup.rounds * setup.count + '</b> ターン' : '「終了」を押すまで続く（カードは毎回ランダム）') +
      (setup.unit !== 'cup' ? ' ・ 1杯＝' + UNITS[setup.unit].long : '') +
      (setup.mix !== 'lively' ? '' : liveOff ? ' ・ にぎやか向けのカードがOFFなので、どのカードも同じくらい出ます'
        : ' ・ にぎやか：' + live.map(c => '「' + esc(c.name) + '」').join('') + 'が出やすい')
    : 'この人数で使えるカードがありません。カード編集でONにしてね') + '</span>';
  $('startGame').disabled = pool === 0;
  fitInfo();
}
function fitInfo() {
  const info = $('setupInfo'), run = info.querySelector('.si-run');
  info.classList.remove('marquee');
  if (!run || !info.classList.contains('one') || screen !== 'setup') return;
  const w = run.getBoundingClientRect().width, box = info.clientWidth;
  if (w > box + 1 && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    info.style.setProperty('--si-dur', Math.max(7, (w + box) / 55).toFixed(1) + 's');
    info.classList.add('marquee');
  }
}
function saveNames() {
  try { localStorage.setItem(NAMES_KEY, JSON.stringify({ count: setup.count, names: setup.names.slice(0, 8), rounds: setup.rounds, mix: setup.mix, unit: setup.unit, ...Object.fromEntries(PM_MODES.map(m => [m, setup[m]])) })); } catch (_) { /* ignore */ }
}
function beginGame() {
  if (setup.mode === 'mini') { beginMini(); return; }
  if (PM_MODES.includes(setup.mode)) { beginPM(setup.mode); return; }
  const n = setup.count;
  if (!eligibleCards(n).length) { renderSetup(false); return; }
  const names = Array.from({ length: n }, (_, i) => String(setup.names[i] || '').trim() || 'プレイヤー' + (i + 1));
  saveNames();
  G = {
    v: 2, plusRun: plusOn(), gid: Date.now(), rounds: setup.rounds, mix: setup.mix === 'lively' ? 'lively' : 'even', unit: UNITS[setup.unit] ? setup.unit : 'cup', turn: 0, pile: [], cur: null, pending: freshPending(), last: null, done: false, uid: 1, hist: [],
    stats: { cards: 0, devil: 0, angel: 0, hh: 0 },
    players: names.map(name => ({ name, total: 0, times: 0, dbl: 0, hh: 0, cospa: 0, hand: [] })),
  };
  startTurn();
  saveGame();
  useTrack('game_start', { players: n, rounds: setup.rounds || 0 });
  if (setup.coach) coachStart(); else coachEnd(false);
  startIntro('start', 'ゲームスタート！', () => turnFx());
}
/* the opening fanfare plays to its end before the game starts: until then the table waits under a clear cover
   (taps do nothing), the music holds off, and `go` runs once the last note has rung out.
   ms: [the recording (snd/lab_<name>.mp3), the synth stand-in]; with sound off it is a short beat */
const INTRO_MS = { start: [0, 2400], mgStart: [3400, 1100] };
let introGate = null;
function startIntro(sound, html, go) {
  const r = INTRO_MS[sound], ms = !SE.on ? 1500 : SMP.buf['lab_' + sound] ? r[0] : r[1];
  bgmDelay = ms / 1000 + 0.2;
  showScreen('game');
  SE.play(sound);
  telop(html, '', ms);
  FXC.rain(90);
  requestWake();
  if (introGate) introGate.remove();
  const g = introGate = document.createElement('div');
  g.className = 'start-gate';
  $('shell').appendChild(g);
  setTimeout(() => {
    g.remove(); if (introGate === g) introGate = null;
    if (screen === 'game' && go) go();
  }, ms);
}

/* ---------- turn flow ---------- */
function startTurn() {
  const n = G.players.length;
  G.cur = { drawer: G.turn % n, phase: 'before', card: null, names: null, cospa: false, used: [], drinks: [], hhFreeDone: false, swapDone: false, giveDone: false, pickDone: null, chalDone: false, bombDone: false, select: null,
    autoDone: false, decided: false };
}
function turnFx() {
  const d = G.cur.drawer;
  telop('<span style="color:' + pc(d) + '">' + esc(pname(d)) + '</span>のターン！', 'white sm', 1300);
  SE.play('turn');
}
/* a continuing rule lasts a random 4–10 turns, which nobody can see: it vanishes out of the blue,
   and whoever is about to draw at that moment drinks 1 cup (per rule that vanished) */
const RULE_LIFE = [4, 10];
const ruleLife = () => RULE_LIFE[0] + Math.floor(Math.random() * (RULE_LIFE[1] - RULE_LIFE[0] + 1));
const ruleAge = h => Math.max(1, G.turn - (Number(h.turn) || 0) + 1);
const fillGame = text => esc(text).replace(TAG_RE, (_, k) => { const i = G.cur.names[k]; return '<span class="pn" style="--p:' + pc(i) + '">' + esc(pname(i)) + '</span>'; });
const plainFill = text => text.replace(TAG_RE, (_, k) => pname(G.cur.names[k]));
function snap() {
  const c = G.cur;
  return JSON.stringify({ players: G.players, pending: G.pending, last: G.last, stats: G.stats, uid: G.uid,
    cur: { used: c.used, cospa: c.cospa, hhFreeDone: c.hhFreeDone, swapDone: c.swapDone, giveDone: c.giveDone, pickDone: c.pickDone, chalDone: !!c.chalDone, bombDone: !!c.bombDone, decided: !!c.decided } });
}
function restoreSnap(s) { const o = JSON.parse(s); G.players = o.players; G.pending = o.pending; G.last = o.last; G.stats = o.stats; G.uid = o.uid; Object.assign(G.cur, o.cur); }
function giveItem(p, item) { item.uid = G.uid++; item.fresh = true; G.players[p].hand.push(item); return item; }
function ticket(fx, label, extra) { return Object.assign({ kind: 'ticket', fx, label, text: label, left: 0, mark: label.slice(0, 1), color: 11 }, extra || {}); }

function drawCard() {
  const cur = G.cur;
  if (cur.phase !== 'before' || picking || vanishCur === cur) return;
  const n = G.players.length;
  const pool = eligibleCards(n);
  if (!pool.length) return;
  let card = null;
  if (!G.rounds) {
    /* ∞: every card goes back into the deck, so each draw is random from the whole deck —
       only the last few cards drawn are kept out, so the same card never comes twice in a row */
    const recent = Array.isArray(G.recent) ? G.recent : [];
    const keep = Math.min(3, Math.floor((pool.length - 1) / 2));
    const out = new Set(keep ? recent.slice(-keep) : []);
    const cand = pool.filter(c => !out.has(c.id));
    const from = cand.length ? cand : pool;
    card = pickWeighted(from, G.mix);
    G.recent = recent.concat(card.id).slice(-3);
  } else {
    /* a set number of rounds: go through a shuffled deck, so no card repeats until it runs out */
    const byId = new Map(pool.map(c => [c.id, c]));
    while (!card && G.pile.length) card = byId.get(G.pile.pop()) || null;
    if (!card) { G.pile = pileOf(pool, G.mix); card = byId.get(G.pile.pop()); }
  }
  const d = cur.drawer;
  let r = Math.floor(Math.random() * (n - 1)); if (r >= d) r++;
  const cat = catOf(card.cat);
  cur.card = { id: card.id, cat: card.cat, text: card.text, cups: card.cups.slice(), dur: card.dur, note: card.note, fx: card.fx || null, catName: catName(cat), mark: catMark(cat), color: cat ? cat.color : 6 };
  cur.names = { '引いた人': d, '左隣': (d + 1) % n, '右隣': (d - 1 + n) % n, 'ランダム': r };
  cur.phase = 'drawn';
  G.stats.cards++;
  useTrack('card_draw', { card_id: card.id, cat: card.cat, kind: cardKind(card), own: !builtinCard(card) });
  const fx = card.fx, gifts = [];
  if (fx === 'x2next') { G.pending.mult = Math.min(64, G.pending.mult * 2); G.pending.from = null; G.pending.src = 'カードの効果'; }
  if (fx === 'halfnext') { G.pending.half = true; if (!G.pending.src) G.pending.src = 'カードの効果'; }
  if (card.dur) {
    /* a continuing card goes to the drawer's hand and shows in the 「継続中」 strip; cups = what breaking the rule costs */
    const item = { kind: 'dur', fx: fx === 'half' || fx === 'nodouble' ? fx : null, label: '継続', text: plainFill(card.text), left: ruleLife(), mark: cur.card.mark, color: cur.card.color,
      cups: card.cups.slice(), turn: G.turn };
    if (durPickCard(card)) Object.assign(item, { pick: true, who: null, title: ruleTitle(card.text) || '指名', mate: mateCard(card) });
    else {
      G.players.forEach(pl => { pl.hand = pl.hand.filter(h => !(h.kind === 'dur' && !h.pick && h.text === item.text)); });   /* the same rule again = it starts over */
      const tg = card.text.match(/\{(引いた人|ランダム|左隣|右隣)\}は/), badge = tg && ruleBadge(card.text, fx);
      if (badge) Object.assign(item, { tgt: cur.names[tg[1]], badge });   /* 「王様」「クエスチョンマスター」… worn on that person's seat */
    }
    gifts.push([d, giveItem(d, item)]);
  }
  if (fx === 'safe') gifts.push([d, giveItem(d, ticket('avoid', 'セーフ券'))]);
  if (fx === 'push') gifts.push([d, giveItem(d, ticket('push', '押し付け券'))]);
  if (fx === 'heavenpass') gifts.push([d, giveItem(d, ticket('heavenpass', '天国パス'))]);
  if (fx === 'freecospa') gifts.push([d, giveItem(d, ticket('freecospa', 'コスパ無料券'))]);
  let restNote = '';
  if (fx === 'rest') {
    const vals = G.players.map(p => p.total), mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals);
    if (mx > mn) G.players.forEach((p, i) => { if (p.total === mx) gifts.push([i, giveItem(i, ticket('avoid', '休憩券'))]); });
    else restNote = '全員同じ杯数なので該当なし';
  }
  saveGame();
  renderGame();
  openZoom(true);
  SE.play('draw');
  SE.play(CAT_SOUND[card.cat] || 'cat_name', 0.42);
  vibrate(40);
  const cCol = getComputedStyle($('zoomOv')).getPropertyValue('--cc').trim() || '#ffd83d';
  setTimeout(() => {
    if (!zoom) return;
    const p = relPos($('zCard'));
    if (card.cat === 'safe') FXC.burst(p.x, p.y, 80, { colors: GOLD, star: true, speed: 14 });
    else FXC.burst(p.x, p.y - p.h * 0.2, 46, { colors: [cCol, '#ffffff', '#ffd83d', cCol], speed: 12 });
  }, 420);
  if (gifts.length) afterZoom(() => setTimeout(() => flyGifts(gifts), 120));
  if (restNote) afterZoom(() => setTimeout(() => telop(restNote, 'white sm', 1400), 200));
  afterZoom(afterDraw);
}

/* ---------- card zoom (full-screen view of the drawn card) ---------- */
function cardInner(c) {
  return '<div class="gc-band"><span class="gc-mark">' + esc(c.mark) + '</span><span class="gc-cat">' + esc(c.catName) + '</span><span class="gc-no">' + fmtNo(c.id) + '</span></div>' +
    '<div class="gc-body"><p class="gc-text">' + fillGame(c.text) + '</p>' + (c.note ? '<p class="gc-note">' + fillGame(c.note) + '</p>' : '') + '</div>' +
    '<div class="gc-foot"><span>' + (c.dur ? '<span class="gc-dur">継続 いつ消える？</span>' : isChal(c.fx) ? '<span class="gc-dur ch">チャレンジ</span>' : timerTag(c)) + '</span>' + gameCups(c) + '</div>';
}
function cardActs() {
  const cur = G.cur, fx = cur.card && cur.card.fx, acts = [];
  if (fx === 'bomb' && !cur.bombDone) acts.push(['bomb', '爆弾パス回しスタート！', 'pink']);
  if (isChal(fx) && !cur.chalDone) acts.push(['chal', CHAL[fx] ? CHAL[fx].title + 'に挑戦！' : 'チャレンジ抽選！', 'cyan']);
  if (isChal(fx) && !cur.chalDone && cur.card.cups.length > 1) acts.push(['plain', '素直に' + cur.card.cups[0] + '杯飲む', 'white']);
  if (fx === 'pick' && cur.pickDone == null) acts.push(['pick', 'ルーレットで決める！', 'cyan']);
  if (fx === 'tap') acts.push(['tap', '早押し対決スタート！', 'cyan']);
  if (fx === 'hh' && !cur.hhFreeDone) acts.push(['hhfree', '天国と地獄を回す！', 'cyan']);
  if (fx === 'swap' && !cur.swapDone) acts.push(['swap', '入れ替える相手を選ぶ', 'cyan']);
  if (fx === 'givesafe' && !cur.giveDone) acts.push(['give', 'セーフ券を渡す', 'lime']);
  if (fx === 'endrule' && anyDur()) acts.push(['endrule', 'ルールを終わらせる', 'lime']);
  const tk = cur.phase === 'drawn' ? toolOf(cur.card) : null;
  if (tk && !recordedThisTurn()) acts.push(['tool', TOOL_INFO[tk].act, TOOL_INFO[tk].btn || 'cyan']);
  const tm = timerOf(cur.card);
  if (tm) acts.push(['timer', tm.stop ? fmtSec(tm.sec) + 'ストップ対決！' : fmtSec(tm.sec) + 'タイマー スタート！', 'cyan']);
  return acts;
}
function afterZoom(fn) { if (zoom) zoom.after.push(fn); else fn(); }
function openZoom(entry) {
  if (!G || G.cur.phase !== 'drawn' || !G.cur.card || zoom) return;
  const c = G.cur.card, ov = $('zoomOv'), card = $('zCard');
  zoom = { after: [] };
  ov.style.setProperty('--c', colorVar(c.color));
  ov.style.setProperty('--cc', getComputedStyle(document.documentElement).getPropertyValue('--c' + (Number(c.color) || 6)).trim());
  ov.classList.remove('closing');
  ov.classList.toggle('entry', !!entry);
  $('zStamp').innerHTML = '<span class="z-mark">' + esc(c.mark) + '</span>' + esc(c.catName) + (entry ? '！' : '');
  card.innerHTML = cardInner(c);
  card.className = 'gcard zcard' + (entry && !reduceMotion ? ' zin' : '');
  const zh = zoomHint();
  $('zHint').className = 'z-hint' + (zh.auto ? ' auto' : '');
  $('zHint').innerHTML = zh.html;
  zoomWords(c);
  const acts = cardActs();
  $('zActs').innerHTML = acts.map(a => '<button type="button" class="pbtn ' + a[2] + ' small" data-z="' + a[0] + '">' + a[1] + '</button>').join('') +
    '<button type="button" class="pbtn ' + (acts.length ? 'white small' : 'big') + ' z-ok" data-z="ok">OK！ テーブルへ</button>';
  openOv('zoomOv');
  sizeZoom();
  if (!entry && !reduceMotion) {
    const from = document.querySelector('#center .gcard');
    if (from) {
      const a = card.getBoundingClientRect(), b = from.getBoundingClientRect();
      card.animate([{ transform: 'translate(' + ((b.left + b.width / 2) - (a.left + a.width / 2)) + 'px,' + ((b.top + b.height / 2) - (a.top + a.height / 2)) + 'px) scale(' + (b.width / a.width) + ')' }, { transform: 'none' }],
        { duration: 300, easing: 'cubic-bezier(.2,1.3,.4,1)' });
    }
    SE.play('swoosh');
  }
  const ok = ov.querySelector('.z-ok'); if (ok) ok.focus({ preventScroll: true });
}
function sizeZoom() {
  if (!zoom) return;
  const ov = $('zoomOv'), card = $('zCard');
  const W = ov.clientWidth, H = ov.clientHeight;
  if (!W || !H) return;
  const gl = $('zGloss'), glH = gl && !gl.hidden ? gl.offsetHeight + 12 : 0;
  const avail = H - $('zStamp').offsetHeight - $('zActs').offsetHeight - $('zHint').offsetHeight - glH - 58;
  const cw = Math.max(140, Math.min(W - 36, avail * 0.72, 560));
  card.style.setProperty('--cw', cw.toFixed(1) + 'px');
  card.style.setProperty('--ch', (cw / 0.72).toFixed(1) + 'px');
  fitText(card.querySelector('.gc-body'), cw, Math.min(46, cw * 0.105));
}
function closeZoom(then) {
  if (!zoom) return;
  const z = zoom; zoom = null;
  if (G && G.cur && G.cur.card) wordsMark(wordsIn(G.cur.card).map(x => x.k));   /* asked once: next time only the small button */
  if (then) z.after.unshift(then);
  const ov = $('zoomOv'), card = $('zCard');
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    closeOv('zoomOv'); ov.classList.remove('closing');
    z.after.forEach(f => { try { f(); } catch (_) { /* ignore */ } });
  };
  const to = document.querySelector('#center .gcard');
  if (reduceMotion || !to) { done(); return; }
  const a = card.getBoundingClientRect(), b = to.getBoundingClientRect();
  card.classList.remove('zin');
  ov.classList.add('closing');
  SE.play('swoosh');
  const an = card.animate([{ transform: 'none' }, { transform: 'translate(' + ((b.left + b.width / 2) - (a.left + a.width / 2)) + 'px,' + ((b.top + b.height / 2) - (a.top + a.height / 2)) + 'px) scale(' + (b.width / a.width) + ')' }],
    { duration: 300, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
  an.onfinish = () => { done(); an.cancel(); };
  setTimeout(() => { if (!finished) { try { an.cancel(); } catch (_) { /* ignore */ } done(); } }, 700);
}
function flyGifts(gifts) {
  const gc = document.querySelector('#center .gcard') || $('center');
  const from = relPos(gc);
  gifts.forEach(([p, item], k) => {
    const seat = document.querySelector('.seat[data-seat="' + p + '"]');
    if (!seat) { delete item.fresh; return; }
    const to = relPos(seat);
    const el = document.createElement('div');
    el.className = 'flyer';
    el.style.setProperty('--c', item.kind === 'ticket' ? 'var(--yellow)' : colorVar(item.color));
    el.textContent = item.mark;
    el.style.left = (from.x - 17) + 'px'; el.style.top = (from.y - 23) + 'px';
    $('shell').appendChild(el);
    const dx = to.x - from.x + 20, dy = to.y - from.y - 20;
    const anim = el.animate([
      { transform: 'translate(0,0) scale(1.6) rotate(0deg)', opacity: 1 },
      { transform: 'translate(' + dx * 0.5 + 'px,' + (dy * 0.5 - 70) + 'px) scale(1.3) rotate(200deg)', opacity: 1, offset: 0.5 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.5) rotate(380deg)', opacity: 1 },
    ], { duration: reduceMotion ? 200 : 750, delay: k * 150, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    SE.play('pop', k * 0.15);
    anim.onfinish = () => {
      el.remove();
      delete item.fresh;
      saveGame();
      renderSeats();
      layoutTable();
      const s2 = document.querySelector('.seat[data-seat="' + p + '"]');
      if (s2) { s2.classList.add('bump'); const q = relPos(s2); FXC.burst(q.x, q.y, 18, { colors: GOLD, speed: 6, star: true }); }
      SE.play('ticket');
      if (k === gifts.length - 1) telop(item.kind === 'ticket' ? esc(item.label) + ' GET！' : item.kind === 'dur' ? (item.pick ? '指名カード！' : ruleCups(item) ? 'ルール追加！' : '効果スタート！') : '手札に追加！', 'lime sm', 1100);
    };
  });
}
function useCospa() {
  const cur = G.cur, d = cur.drawer;
  if (cur.phase !== 'before' || cur.cospa || picking) return;
  const s = snap();
  const free = ticketsOf(d, 'freecospa')[0];
  cur.cospa = true;
  if (!cur.used.includes(d)) cur.used.push(d);
  G.players[d].cospa++;
  let amt = 1;
  if (free) { G.players[d].hand = G.players[d].hand.filter(h => h !== free); amt = 0; }
  addDrink(d, amt);
  const mx = mateExtras([{ p: d, amt }]);
  mx.forEach(x => addDrink(x.p, x.amt));
  cur.drinks.push({ kind: 'cospa', snap: s, items: [{ p: d, amt }].concat(mx), note: free ? 'コスパ無料券' : 'コスパ前払い' });
  saveGame();
  renderGame();
  if (mx.length) mateFx(mx, 900);
  useTrack('special_rule', { type: 'cospa' });
  SE.play(free ? 'ticket' : 'coin');
  telop((free ? 'コスパ無料！' : 'コスパ発動！') + '<small>このターン、' + esc(pname(d)) + 'が飲む量は半分</small>', 'lime', 1700);
  floatAt(d, amt ? '+1杯' : 'FREE', !amt);
}
function nextTurn(force) {
  if (!G || G.cur.phase !== 'drawn' || picking) return;
  useTick();
  /* 「次へ」 with nobody recorded on a card that needs a choice (or a mini game not played yet) asks first */
  if (!force) { const t = turnTask(); if (t) { openNextAsk(t); return; } }
  const n = G.players.length;
  pushHist();
  G.turn++;
  /* the last tip (where help lives) comes once a turn has been finished with a record, or after 3 turns at the latest */
  if (coach.on) { coach.turns = (coach.turns || 0) + 1; if (coach.seen.has('next') || coach.cur === 'next' || coach.turns >= 3) coach.moved = true; }
  const expired = [];
  G.players.forEach((pl, i) => { pl.hand = pl.hand.filter(h => { if (h.kind !== 'dur') return true; h.left--; if (h.left <= 0) { expired.push(ruleLabel(i, h)); return false; } return true; }); });
  if (G.rounds && G.turn >= G.rounds * n) { finishGame(); return; }
  startTurn();
  saveGame();
  renderGame();
  if (expired.length) ruleVanish(expired); else turnFx();
  waterCheck();
}
/* お水の声かけ: every 40 minutes of a game (from its start, and from the last reminder), as a turn begins */
const WATER_EVERY = 40 * 60 * 1000;
function waterCheck() {
  if (!G) return;
  const now = Date.now();
  if (!G.water) G.water = G.gid || now;
  if (now - G.water < WATER_EVERY) return;
  G.water = now;
  saveGame();
  setTimeout(() => {
    if (screen === 'game' && !document.querySelector('.ov:not([hidden])')) { telop('ひと休み！<small>お水も一杯どうぞ</small>', 'cyan', 2600); SE.play('ding'); }
    else G.water = now - WATER_EVERY + 60 * 1000;   /* busy right now: try again in a minute */
  }, 1800);
}
/* rules vanished as this turn began: say so at once, then the person about to draw drinks 1 cup per rule
   (recorded like any other drink, so 倍倍FIGHT！/天国と地獄 can follow). Drawing waits the moment this takes */
let vanishCur = null;
function ruleVanish(expired) {
  const cur = G.cur;
  vanishCur = cur;
  const one = expired[0].length > 15 ? expired[0].slice(0, 14) + '…' : expired[0];
  telop((expired.length > 1 ? expired.length + 'つのルールが消滅！' : 'ルール消滅！') + '<small>' + esc(expired.length > 1 ? one + ' など' : one) + '</small>', 'cyan', 1400);
  SE.play('poof'); flash('#35e0ff');
  setTimeout(() => {
    if (vanishCur === cur) vanishCur = null;
    if (!G || G.cur !== cur || screen !== 'game') return;
    autoRecord([cur.drawer], expired.length, { src: 'vanish', from: $('gRules').hidden ? '#gRound' : '#gRules' });
  }, 900);
}
/* ---------- going back: 「取り消す」 undoes the last record in this turn; 「◀ 前のターンに戻る」 restores the game exactly as it was
   when 「次へ」 was pressed (card, records, special rules used, hands, NEXT ×2 …), so a forgotten record can still be made ---------- */
const HIST_MAX = 8;
function pushHist() {
  const copy = Object.assign({}, G, { cur: Object.assign({}, G.cur, { select: null }) });
  delete copy.hist; delete copy.st;
  G.hist = (G.hist || []).concat(JSON.stringify(copy)).slice(-HIST_MAX);
}
function canBack() { return !!(G && Array.isArray(G.hist) && G.hist.length); }
function openBack() {
  if (!canBack()) return;
  const prev = JSON.parse(G.hist[G.hist.length - 1]), pc0 = prev.cur, cur = G.cur;
  const who = prev.players[pc0.drawer] ? prev.players[pc0.drawer].name : '';
  const cardText = pc0.card ? String(pc0.card.text).replace(TAG_RE, (_, k) => (prev.players[pc0.names[k]] || {}).name || k) : '';
  const lost = [];
  if (!G.done && cur.phase === 'drawn' && cur.card) lost.push('いま引いたカードは山札に戻ります');
  if (!G.done && cur.drinks.length) lost.push('このターンの記録は消えます');
  $('backBox').innerHTML = '<h2 id="backTitle">前のターンに戻る？</h2>' +
    '<p><span class="sh-name" style="--p:' + pc(pc0.drawer) + '">' + esc(who) + '</span> のターンに戻ります。</p>' +
    (cardText ? '<p class="back-card">' + esc(cardText) + '</p>' : '') +
    '<p class="note-s">記録の続きや、特殊ルールの使い直しができます。' + (lost.length ? lost.join('。') + '。' : '') + '</p>' +
    '<div class="dialog-acts"><button type="button" class="pbtn white small" data-back="no">やめる</button><button type="button" class="pbtn small" data-back="yes">戻る</button></div>';
  openOv('backOv');
  SE.play('pop');
  const b = $('backBox').querySelector('[data-back="yes"]'); if (b) b.focus({ preventScroll: true });
}
function goBack() {
  if (!canBack()) return;
  const hist = G.hist.slice(), prev = JSON.parse(hist.pop());
  prev.hist = hist;
  if (G.st) prev.st = G.st;
  const fromResult = screen === 'result';
  closeAllOverlays();
  G = normalizeGame(prev);
  if (!G) return;
  G.done = false;
  saveGame();
  if (fromResult) { showScreen('game'); requestWake(); } else renderGame();
  SE.play('poof');
  telop('◀ 前のターンに戻った', 'white sm', 1300);
}
function finishGame() {
  if (coach.on) coachEnd(true);
  closeAllOverlays();
  G.done = true;
  saveGame();
  useTrack('game_end', { turns: G.turn, players: G.players.length, cups: Math.round(G.players.reduce((a, p) => a + p.total, 0) * 10) / 10 });
  releaseWake();
  resultIntro = true;
  showScreen('result');
  playResultFx();
}

/* ---------- drinks ---------- */
function addDrink(p, amt) { if (!amt) return; G.players[p].total += amt; G.players[p].times++; G.last = p; }
function floatAt(p, text, safe) {
  const seat = (isMini() || isPM() ? $('mgBoard') : $('seats')).querySelector('[data-seat="' + p + '"]');
  if (!seat) return;
  const pos = relPos(seat);
  const el = document.createElement('div');
  el.className = 'floaty ol' + (safe ? ' safe' : '');
  el.textContent = text;
  el.style.left = pos.x + 'px'; el.style.top = (pos.y - 10) + 'px';
  $('shell').appendChild(el);
  setTimeout(() => el.remove(), 1300);
  seat.classList.remove('bump'); void seat.offsetWidth; seat.classList.add('bump');
}
/* 大天国 / 押し付け券: who it goes to is picked on the record sheet (s.to); until then the left neighbour
   (or, for a push ticket saved before the choice existed, the person written on it) */
function computeAmount(s) {
  const p = s.p, cur = G.cur, n = G.players.length, P = pendFor(s);
  const pushTo = d => (s.to != null && s.to !== p && G.players[s.to] ? s.to : d);
  let a = s.base; const steps = [s.base + '杯'], pushes = [];
  if (pendHits(P, p)) {
    if (P.mult !== 1) { a *= P.mult; steps.push('×' + P.mult + '（' + P.src + '）'); }
    if (P.half) { a = halfOf(a); steps.push('半分（カードの効果）'); }
  } else if (pendOn(P) && P.from !== p && immuneP(P, p)) steps.push('倍倍を無効化（手札）');
  if (s.dbl) { a *= 2; steps.push('×2（倍倍FIGHT！）'); }
  if (s.hh === 'heaven') { a = 0; steps.push(s.pass ? '天国パスで回避' : '天国で回避'); }
  else if (s.hh === 'hell') { a *= 2; steps.push('×2（地獄）'); }
  else if (s.hh === 'bighell') { a *= 3; steps.push('×3（大地獄）'); }
  else if (s.hh === 'bigheaven') { const to = pushTo((p + 1) % n); pushes.push({ to, amt: a }); a = 0; steps.push('大天国で' + pname(to) + 'に押し付け'); }
  if (cur.cospa && p === cur.drawer && a > 0) { a = halfOf(a); steps.push('半分（コスパ）'); }
  if (hasDur(p, 'half') && a > 0) { a = halfOf(a); steps.push('半分（手札）'); }
  let ticketUsed = false;
  if (s.ticket) {
    const t = G.players[p].hand.find(h => h.uid === s.ticket);
    if (t && a > 0) {
      ticketUsed = true;
      if (t.fx === 'avoid') { steps.push(t.label + 'で回避'); a = 0; }
      else if (t.fx === 'push') { const to = pushTo(t.target != null && t.target !== p && G.players[t.target] ? t.target : (p + 1) % n); pushes.push({ to, amt: a }); steps.push(t.label + 'で' + pname(to) + 'に押し付け'); a = 0; }
    }
  }
  return { amt: Math.min(99, a), pushes: pushes.map(x => ({ to: x.to, amt: Math.min(99, x.amt) })), steps, ticketUsed };
}
/* opts.replace: index of an auto entry — re-record that person's drink with a special rule / ticket (やめる = keep the auto record)
   opts.batch: opened from 「誰が飲む？」 — {others, back}: the others are recorded together, やめる goes back to the choosing screen
   opts.owed: a mini game's loser — やめる (「使わずに記録」) records the drink as it is */
function openSheet(p, opts) {
  makeSheet(p, opts);
  renderSheet();
  openOv('sheetOv');
  SE.play('pop');
  const b = $('sheetRecord'); if (b) b.focus({ preventScroll: true });
}
function makeSheet(p, opts) {
  opts = opts || {};
  const cur = G.cur, c = cur.card;
  const def = cardDef(c, p);
  sheet = { p, base: Math.max(1, Math.min(99, opts.base || def)), dbl: false, hh: null, hhFree: false, mode: null, locked: false, ticket: null, pass: null, to: null,
    replace: null, batch: opts.batch || null, owed: !!opts.owed, src: opts.src || '' };
  const e = opts.replace != null ? cur.drinks[opts.replace] : null;
  if (e && e.kind === 'auto') {
    const it = e.items.find(x => x.p === p && x.mf == null) || e.items.find(x => x.p === p);
    sheet.replace = opts.replace; sheet.base = Math.max(1, Math.min(99, (e.bases && e.bases[p]) || e.base || def)); sheet.pend = e.pend || null; sheet.was = it ? it.amt : 0;
    /* an インシュメイト partner: their own drink is the amount they were given, with nothing from the NEXT effect on top */
    if (it && it.mf != null) { sheet.base = Math.max(1, Math.min(99, it.amt)); sheet.pend = null; sheet.mate = true; }
  }
}
function renderSheet() {
  const s = sheet, p = s.p, cur = G.cur, n = G.players.length, pl = G.players[p];
  const used = cur.used.includes(p);
  const c = cur.card;
  const freeAvail = c && c.fx === 'hh' && p === cur.drawer && !cur.hhFreeDone && !s.hh;
  const calc = computeAmount(s);
  const cardAmt = c && c.cups.length ? (c.cups.length > 1 ? c.cups[0] + '–' + c.cups[1] + '杯' : c.cups[0] + '杯') : 'なし';
  const mods = [], P = pendFor(s);
  if (pendHits(P, p)) mods.push((P.mult !== 1 ? '×' + P.mult : '') + (P.half ? (P.mult !== 1 ? '・' : '') + '半分' : '') + '（' + P.src + '）');
  if (cur.cospa && p === cur.drawer) mods.push('コスパ中：この人が飲む量は半分');
  if (hasDur(p, 'half')) mods.push('手札：飲む量半分');
  if (immuneP(P, p) && pendOn(P)) mods.push('手札：倍倍無効');
  const withOthers = s.batch && s.batch.others ? s.batch.others : [];
  const ctx = s.replace != null ? '<p class="sh-ctx">自動で記録した <b>' + fmtAmt(s.was) + '杯</b> を、特殊ルール・券を使って記録し直します' +
      '<button type="button" class="sh-link" data-s="asnew">別の記録として追加する</button></p>'
    : withOthers.length ? '<p class="sh-ctx">' + withOthers.map(q => '<span class="sh-mini" style="--p:' + pc(q) + '">' + esc(pname(q)) + '</span>').join('') + 'も「記録する！」で一緒に記録します</p>'
    : s.owed ? '<p class="sh-ctx">特殊ルール・券を使わないなら「使わずに記録」</p>' : '';
  const cancel = s.owed ? '使わずに記録' : s.batch ? 'もどる' : 'やめる';
  const hhLabel = { heaven: '天国！ 回避', hell: '地獄… 2倍', bigheaven: '大天国！ 好きな人に押し付け', bighell: '大地獄…… 3倍' };
  const modeLabel = s.mode === 'devil' ? '（デビルモード）' : s.mode === 'angel' ? '（大天使降臨）' : '';
  const dblDis = used || (s.hh && !s.hhFree);
  const hhDis = used || s.dbl || !!s.hh;
  const usable = pl.hand.filter(h => h.kind === 'ticket' && (h.fx === 'avoid' || h.fx === 'push'));
  const others = pl.hand.filter(h => !(h.kind === 'ticket' && (h.fx === 'avoid' || h.fx === 'push')));
  $('sheetBox').innerHTML =
    '<div class="sh-head"><h2 id="sheetTitle"><span class="sh-name" style="--p:' + pc(p) + '">' + esc(pl.name) + '</span>が飲む</h2><span class="sh-card">カード：' + cardAmt + '</span></div>' + ctx +
    '<div class="amt-row"><button type="button" class="stepper" data-s="minus" aria-label="1杯減らす"' + (s.locked || s.base <= 1 ? ' disabled' : '') + '>−</button>' +
      '<span class="amt-base"><b>' + s.base + '</b><small>もとの杯数</small></span>' +
      '<button type="button" class="stepper" data-s="plus" aria-label="1杯増やす"' + (s.locked || s.base >= 99 ? ' disabled' : '') + '>＋</button></div>' +
    sheetHint(c, s) +
    (mods.length ? '<ul class="mods">' + mods.map(m => '<li>' + esc(m) + '</li>').join('') + '</ul>' : '') +
    '<p class="sp-h">特殊ルール ' + (used ? '<span class="used">このターンは使用済み</span>' : '<span>1ターンに1つまで</span>') + '<button type="button" class="sp-help" data-s="help">？ 特殊ルールって？</button></p>' +
    '<div class="specials">' +
      '<button type="button" class="sp sp-dbl" data-s="dbl" aria-pressed="' + s.dbl + '"' + (dblDis ? ' disabled' : '') + '><span class="sp-t">倍倍FIGHT！</span><span class="sp-d">自分×2、次に飲む人も×2</span></button>' +
      '<button type="button" class="sp sp-hh" data-s="hh"' + (hhDis ? ' disabled' : '') + '><span class="sp-t">天国と地獄</span><span class="sp-d">回避か2倍か。回したら戻せない</span></button>' +
      (freeAvail ? '<button type="button" class="sp sp-free" data-s="hhfree"><span class="sp-t">天国と地獄（カードの効果）</span><span class="sp-d">特殊ルールの回数には数えない</span></button>' : '') +
    '</div>' +
    (s.hh ? '<p class="hh-res ' + s.hh + '">' + hhLabel[s.hh] + modeLabel + (s.pass ? '（天国パス）' : '') + '</p>' : '') +
    (usable.length ? '<div class="pick-players" role="group" aria-label="券を使う">' + usable.map(h =>
      '<button type="button" class="tk" data-s="ticket" data-uid="' + h.uid + '" aria-pressed="' + (s.ticket === h.uid) + '">' + esc(h.text) + 'を使う</button>').join('') + '</div>' : '') +
    (others.length ? '<div class="hand-list">' + others.map(h => handRow(h)).join('') + '</div>' : '') +
    (calc.pushes.length ? '<p class="sp-h push-h">押し付ける相手<span>タップで選ぶ</span></p><div class="pick-players push-to" role="group" aria-label="押し付ける相手">' +
      G.players.map((q, i) => i === p ? '' : '<button type="button" data-s="to" data-to="' + i + '" style="--p:' + pc(i) + '" aria-pressed="' + (calc.pushes[0].to === i) + '"><span class="dot"></span>' + esc(q.name) + '</button>').join('') + '</div>' : '') +
    '<div class="final"><span class="final-l">飲む量</span><span class="final-v' + (calc.amt ? '' : ' zero') + '">' + (calc.amt ? fmtAmt(calc.amt) + '<small>杯</small>' : 'SAFE') + '</span>' +
      calc.pushes.map(x => '<span class="push">' + esc(pname(x.to)) + 'に' + fmtAmt(x.amt) + '杯を押し付け！</span>').join('') +
      '<span class="steps">' + esc(calc.steps.join(' → ')) + '</span></div>' +
    '<div class="sh-actions"><button type="button" class="pbtn white small" data-s="close"' + (s.locked ? ' disabled' : '') + '>' + cancel + '</button>' +
      '<button type="button" class="pbtn main" id="sheetRecord" data-s="record">記録する！</button></div>';
}
/* a line under the cups: always for range cards ("1〜3杯"), and for the first few records otherwise */
function sheetHint(c, s) {
  if (s.locked || s.replace != null || s.batch || s.owed) return '';
  if (c && c.cups.length > 1) return '<p class="sh-hint">このカードは<b>' + c.cups[0] + '〜' + c.cups[1] + '杯</b>。−／＋で実際の杯数に合わせてね</p>';
  if ((Number(lsGet(RECS_KEY)) || 0) < 5) return '<p class="sh-hint">' + (c && c.cups.length ? 'カードの杯数が入っています。' : '') + 'ちがうときは −／＋ で直してから「記録する！」</p>';
  return '';
}
function handRow(h) {
  const detail = h.kind === 'dur' ? ruleAge(h) + 'ターン目'
    : h.fx === 'heavenpass' ? 'ルーレットで地獄のとき使える'
    : h.fx === 'freecospa' ? 'コスパを使うと自動で使う'
    : '記録のときに使える';
  return '<div class="hand-item"><span class="mini' + (h.kind === 'ticket' ? ' ticket' : '') + '" style="--c:' + colorVar(h.color) + '">' + esc(h.mark) + '</span>' +
    '<span class="hi-t">' + esc(h.text) + '</span><span class="hi-left">' + detail + '</span></div>';
}
function closeSheet() {
  if (sheet && sheet.locked) return;
  const s = sheet;
  sheet = null; closeOv('sheetOv');
  if (!s || !G) return;
  if (s.askAfter && ask) { renderAsk(); openOv('askOv'); return; }   /* back to 「特殊ルール・券を使う？」 */
  if (s.owed) autoRecord([s.p], s.base, { src: s.src || 'game', ask: false });
  else if (s.batch && s.batch.back) reopenDecide(s.batch.back);
}
function recordSheet() {
  const s = sheet, p = s.p, cur = G.cur;
  /* from 「誰が飲む？」 with several people: the others drink the plain amount, recorded first (NEXT ×2 hits them too) */
  let extra = [], fix = null;
  if (s.batch && s.batch.others && s.batch.others.length) {
    const bs = s.batch.bases;
    const r = autoRecord(s.batch.others, bs ? (q => bs[q] || s.base) : s.base, { src: s.batch.src || 'decide', quiet: true, keepPending: true, mateSkip: [p] });
    extra = r.e.items; s.batchUsed = r.used;
  }
  const sn = snap();
  /* re-recording an auto record: take that person out of it (undo puts them back) */
  if (s.replace != null && cur.drinks[s.replace]) {
    const e = cur.drinks[s.replace];
    fix = { i: s.replace, items: e.items.map(x => Object.assign({}, x)) };
    /* that person's drink only: an インシュメイト partner's drink was fixed when this one was decided, and stays */
    e.items.filter(x => x.p === p).forEach(x => { if (x.amt) { G.players[x.p].total = Math.max(0, G.players[x.p].total - x.amt); G.players[x.p].times = Math.max(0, G.players[x.p].times - 1); } });
    e.items = e.items.filter(x => x.p !== p);
    s.together = e.items.map(x => x.p);
  }
  const calc = computeAmount(s);
  lsSet(RECS_KEY, String((Number(lsGet(RECS_KEY)) || 0) + 1));
  const P = pendFor(s);
  const applied = pendHits(P, p);
  const incoming = applied ? P.mult : 1;
  if ((applied && s.pend === undefined) || s.batchUsed) G.pending = freshPending();
  if (s.dbl) { G.pending = { mult: Math.min(64, 2 * Math.max(1, incoming)), half: false, from: p, src: pname(p) + 'の倍倍FIGHT！' }; G.players[p].dbl++; }
  const hhCounted = !!(s.hh && !s.hhFree);
  if ((s.dbl || hhCounted) && !cur.used.includes(p)) cur.used.push(p);
  if (hhCounted) G.players[p].hh++;
  if (s.hh) G.stats.hh++;
  if (s.hh && s.hhFree) cur.hhFreeDone = true;
  if (s.mode === 'devil') G.stats.devil++;
  if (s.mode === 'angel') G.stats.angel++;
  const hand = G.players[p].hand;
  if (calc.ticketUsed) G.players[p].hand = hand.filter(h => h.uid !== s.ticket);
  if (s.pass) G.players[p].hand = G.players[p].hand.filter(h => h.uid !== s.pass);
  addDrink(p, calc.amt);
  calc.pushes.forEach(x => addDrink(x.to, x.amt));
  const own = [{ p, amt: calc.amt }].concat(calc.pushes.map(x => ({ p: x.to, amt: x.amt })));
  /* a re-record (a special rule in the 「使う？」 flow): the partner already has their drink, so only a 押し付け sets off a new one */
  const trig = fix ? calc.pushes.map(x => ({ p: x.to, amt: x.amt })) : own;
  const mx = mateExtras(trig, (s.together || []).concat(s.batch && s.batch.others ? s.batch.others : [], fix ? [p] : []));
  mx.forEach(x => addDrink(x.p, x.amt));
  const items = own.concat(mx);
  const entry = { kind: 'drink', snap: sn, items, note: calc.steps.slice(1).join(' → ') };
  if (fix) entry.fix = fix;
  if (s.batch && s.batch.src) entry.src = s.batch.src; else if (s.owed && s.src) entry.src = s.src;
  cur.drinks.push(entry);
  if (s.batch) cur.decided = true;
  if (s.dbl) useTrack('special_rule', { type: 'double' });
  if (s.hh) useTrack('special_rule', { type: 'heaven_hell' });
  if (calc.ticketUsed || s.pass) useTrack('special_rule', { type: 'ticket' });
  sheet = null;
  closeOv('sheetOv');
  saveGame();
  renderGame();
  own.concat(extra).forEach((it, k) => setTimeout(() => floatAt(it.p, !it.amt ? 'SAFE!' : fix && it.p === p ? fmtAmt(it.amt) + '杯に！' : '+' + fmtAmt(it.amt) + '杯', !it.amt), k * 250));
  if (mx.length) mateFx(mx, 700);
  if (s.dbl) {
    SE.play('double'); flash('#ff8b2b'); shake(false);
    telop('倍倍FIGHT！<small>次の人は×' + G.pending.mult + '</small>', 'pink', 1600);
  } else if (calc.pushes.length) { SE.play('ticket'); telop('押し付け！', 'cyan', 1200); }
  else if (!calc.amt) SE.play('ticket');
  else if (calc.amt >= 5) { SE.play('hell'); shake(true); telop(fmtAmt(calc.amt) + '杯！！', 'red', 1500); vibrate([80, 40, 120]); }
  else SE.play('gulp');
}
function undoLast() {
  const cur = G.cur, e = cur.drinks[cur.drinks.length - 1];
  if (!e || (e.kind === 'cospa' && cur.phase === 'drawn')) return;
  cur.drinks.pop();
  restoreSnap(e.snap);
  if (e.fix && cur.drinks[e.fix.i]) cur.drinks[e.fix.i].items = e.fix.items;
  saveGame();
  renderGame();
  SE.play('poof');
}
/* ---------- auto-record: the app records whoever the card names, and asks only when it can't know ----------
   drinkOf(card) (part-head) says how: auto / all / others / least / last = recorded when the card is closed;
   pick / judge = the 「誰を指名する？」「誰が飲む？」 screen; app = the mini game's result; none = nothing now */
const AUTO_MODES = ['auto', 'all', 'others', 'least', 'last'];
const BEER = ['#ffd83d', '#ffb627', '#fff3b8', '#ffffff'];
const pcHex = i => getComputedStyle(document.documentElement).getPropertyValue('--p' + ((i % 8) + 1)).trim() || '#ffd83d';
function cardPeople(c) {
  const out = [];
  (String(c.text).match(TAG_RE) || []).forEach(t => { const i = G.cur.names[t.slice(1, -1)]; if (i != null && !out.includes(i)) out.push(i); });
  return out;
}
function drinkPlan() {
  const cur = G.cur, c = cur.card;
  if (!c) return { mode: 'none' };
  const mode = drinkOf(c), base = c.cups.length ? c.cups[0] : 1, all = G.players.map((_, i) => i);
  if (mode === 'auto') { const ps = cardPeople(c); return { mode, ps: ps.length ? ps : [cur.drawer], base }; }
  if (mode === 'all') return { mode, ps: all, base };
  if (mode === 'others') return { mode, ps: all.filter(i => i !== cur.drawer), base };
  if (mode === 'least') { const v = G.players.map(p => p.total), mn = Math.min.apply(null, v); return { mode, ps: all.filter(i => v[i] === mn), base }; }
  if (mode === 'last') return { mode, ps: G.last != null && G.players[G.last] ? [G.last] : [], base };
  if (mode === 'pick') { const pi = pickInfo(c); return { mode, by: cur.names[pi.by], n: Math.min(pi.n, G.players.length - (pi.self ? 1 : 0)), self: pi.self, base }; }
  if (mode === 'judge') return { mode, cands: cardPeople(c), base };
  return { mode };
}
/* the line under the card zoom: what the app will do when it is closed */
function zoomHint() {
  const cur = G.cur, c = cur.card, n = G.players.length;
  const plain = { html: 'どこをタップしてもテーブルに戻ります' };
  if (!c || cur.autoDone) return plain;
  if (c.dur) return { auto: true, html: durPickCard(c) ? '閉じると、指名する人を選びます' : '閉じると、上の<b>「継続中」</b>に表示されます（いつ消えるかはお楽しみ）' };
  const pl = drinkPlan();
  if (AUTO_MODES.includes(pl.mode)) {
    if (!pl.ps.length) return { auto: true, html: '該当する人がいないので、今回はセーフ' };
    const who = pl.ps.length === n && n > 2 ? '<b>全員</b>' : pl.mode === 'others' ? '<b>' + esc(pname(cur.drawer)) + '以外の全員</b>'
      : pl.ps.length > 2 ? '<b>' + pl.ps.length + '人</b>' : pl.ps.map(p => '<b>' + esc(pname(p)) + '</b>').join('と');
    return { auto: true, html: '閉じると ' + who + ' に' + pl.base + '杯' + (pl.ps.length > 1 ? 'ずつ' : '') + '、自動で記録します' };
  }
  if (pl.mode === 'pick') return { auto: true, html: '閉じると「誰を指名する？」画面になります' };
  if (pl.mode === 'judge' && toolOf(c)) return { auto: true, html: '下のボタンならアプリで遊んで、負けた人を自動で記録。<br>本物の道具で遊ぶなら、閉じると「誰が飲む？」画面' };
  if (pl.mode === 'judge') return { auto: true, html: timerOf(c) ? 'タイマーのあと「誰が飲む？」画面になります' : '閉じると「誰が飲む？」画面になります' };
  if (pl.mode === 'app') {
    const fx = c.fx || '';
    if (fx === 'hh') return { auto: true, html: '下のボタンから天国と地獄を回そう' };
    if (fx === 'pick') return { auto: true, html: 'ルーレットで当たった人を、自動で記録します' };
    return { auto: true, html: '下のボタンからスタート！ ' + (isChal(fx) ? '失敗したら' : fx === 'bomb' ? '爆発した人を' : '負けた人を') + '自動で記録します' };
  }
  return plain;
}
/* runs once per drawn card, when its zoom closes */
function afterDraw() {
  if (!G || screen !== 'game') return;
  const cur = G.cur;
  if (cur.phase !== 'drawn' || cur.autoDone) return;
  cur.autoDone = true;
  const pl = drinkPlan();
  if (AUTO_MODES.includes(pl.mode)) {
    if (pl.ps.length) { autoRecord(pl.ps, pl.base, { src: 'card' }); return; }
    saveGame(); renderGame();
    telop('該当者なし！<small>今回はセーフ</small>', 'lime sm', 1400); SE.play('ticket');
    return;
  }
  saveGame();
  renderGame();
  if (durWaiting(true)) { setTimeout(() => { if (screen === 'game' && G && G.cur === cur && durWaiting(true) && noOv()) openDecide('durpick'); }, 380); return; }
  if (durNew()) ruleHint();
  if ((pl.mode === 'pick' || pl.mode === 'judge') && !timerOf(cur.card) && !timer && !chal && !bomb && !tap && !tool) {
    setTimeout(() => { if (screen === 'game' && G && G.cur === cur && needsPick() && noOv()) openDecide(); }, 380);
  }
}
/* the app was closed while a fresh card was up: show it again, and record when it's closed */
function resumeDraw() {
  if (isMini()) return;
  const cur = G && G.cur;
  if (!cur || cur.phase !== 'drawn' || cur.autoDone || zoom) return;
  setTimeout(() => { if (screen === 'game' && G && G.cur === cur && !cur.autoDone && !zoom && noOv()) { openZoom(false); afterZoom(afterDraw); } }, 400);
}
/* record the same base amount for several people at once (NEXT ×2 / コスパ / 手札の半分 are worked out per person) */
function autoRecord(ps, base, o) {
  o = o || {};
  const cur = G.cur, sn = snap();
  if (o.mark) cur[o.mark] = true;
  const P0 = o.pend !== undefined ? o.pend : G.pending;
  const used0 = pendOn(P0) ? Object.assign({}, P0) : null;
  const bOf = typeof base === 'function' ? base : () => base;   /* one amount for everyone, or each person's own */
  const main = ps.map(p => ({ p, amt: computeAmount({ p, base: bOf(p), pend: o.pend }).amt }));
  const items = main.concat(mateExtras(main, o.mateSkip));
  const before = items.map(it => G.players[it.p].total);
  let used = false;
  items.forEach(it => { if (it.mf == null && pendHits(P0, it.p)) used = true; addDrink(it.p, it.amt); });
  if (used && !o.keepPending && o.pend === undefined) G.pending = freshPending();
  const e = { kind: 'auto', snap: sn, items, base: typeof base === 'function' ? bOf(ps[0]) : base, src: o.src || 'card', pend: used ? used0 : null };
  if (typeof base === 'function') e.bases = Object.fromEntries(ps.map(p => [p, bOf(p)]));
  cur.drinks.push(e);
  if (o.decided) cur.decided = true;
  if (!o.quiet) {
    saveGame(); renderGame(); drinkFx(items, before, o);
    if (o.ask !== false) {
      const m = main.length, mates = items.length - m;
      scheduleAsk(e, reduceMotion ? 400 : 1000 + Math.min(m - 1, 4) * 150 + (mates ? 1800 : 500));
    }
  }
  return { e, used };
}
/* "+1杯" tokens fly from the card to each seat; the seat's total counts up as each one lands.
   Drinks that follow an インシュメイト fly afterwards, from the partner's seat */
function flyDrink(it, src, delay, from0, cls) {
  const seatOf = p => document.querySelector('.seat[data-seat="' + p + '"]');
  const seat = seatOf(it.p);
  if (!seat) return;
  const tot = seat.querySelector('.seat-total');
  if (tot && !reduceMotion) tot.innerHTML = fmtAmt(from0) + '<small>杯</small>';
  let landed = false;
  const land = () => {
    if (landed) return;
    landed = true;
    const s2 = seatOf(it.p);
    if (!s2) return;
    countUp(s2, from0, from0 + it.amt);
    s2.classList.remove('bump'); void s2.offsetWidth; s2.classList.add('bump');
    const q = relPos(s2);
    if (!reduceMotion) {
      const r = document.createElement('div');
      r.className = 'gulp-ring';
      r.style.left = q.x + 'px'; r.style.top = q.y + 'px'; r.style.width = (q.w + 10) + 'px'; r.style.height = (q.h + 10) + 'px';
      r.style.borderColor = cls === 'mate' ? 'var(--pink)' : it.amt ? 'var(--yellow)' : 'var(--mint)';
      $('shell').appendChild(r);
      setTimeout(() => r.remove(), 700);
    }
    FXC.burst(q.x, q.y - 4, it.amt ? 26 : 18, { colors: cls === 'mate' ? ['#ff4fa3', '#ff7cbd', '#ffffff'] : it.amt ? BEER : ['#3df5b5', '#ffffff', '#a8f03a'], speed: 7, star: !it.amt || cls === 'mate' });
    SE.play(it.amt ? 'coin' : 'ticket');
    vibrate(it.amt >= 5 ? [80, 40, 120] : 30);
  };
  if (reduceMotion) { setTimeout(land, 80 + delay / 10); return; }
  const to = relPos(seat);
  const el = document.createElement('div');
  el.className = 'gulp-tok' + (it.amt ? '' : ' safe') + (cls ? ' ' + cls : '');
  el.innerHTML = it.amt ? '+' + fmtAmt(it.amt) + '<small>杯</small>' : 'SAFE';
  el.style.opacity = '0';
  $('shell').appendChild(el);
  const w = el.offsetWidth, h = el.offsetHeight, x0 = src.x - w / 2, y0 = src.y - h / 2;
  const dx = to.x - src.x, dy = to.y - src.y, lift = Math.min(130, 50 + Math.hypot(dx, dy) * 0.3);
  const T = (x, y, sc) => 'translate(' + (x0 + x).toFixed(1) + 'px,' + (y0 + y).toFixed(1) + 'px) scale(' + sc + ')';
  el.style.transform = T(0, 0, 0.3);
  const an = el.animate([
    { transform: T(0, 0, 0.3), opacity: 0 },
    { transform: T(0, -12, 1.35), opacity: 1, offset: 0.2 },
    { transform: T(dx * 0.5, dy * 0.5 - lift, 1.12), opacity: 1, offset: 0.6 },
    { transform: T(dx, dy, 0.6), opacity: 1 },
  ], { duration: 880, delay, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' });
  const done = () => { el.remove(); land(); };
  an.onfinish = done;
  setTimeout(() => { if (!landed) done(); }, delay + 880 + 600);
}
function drinkFx(items, before, o) {
  o = o || {};
  const fromEl = (o.from && document.querySelector(o.from)) || document.querySelector('#center .gcard') || $('center');
  const src = relPos(fromEl);
  const main = [], mates = [];
  items.forEach((it, k) => (it.mf != null ? mates : main).push([it, before[k]]));
  main.forEach(([it, b], k) => flyDrink(it, src, 120 + k * 150, b, ''));
  if (!reduceMotion) SE.play('swoosh');
  const t1 = reduceMotion ? 120 : 1000 + Math.min(main.length - 1, 4) * 150;
  setTimeout(() => { if (screen === 'game') autoTelop(main.map(x => x[0]), o); }, t1);
  if (mates.length) mateFx(mates.map(x => x[0]), t1 + 500, mates.map(x => x[1]));
}
function mateFx(extra, delay, befores) {
  if (!extra.length) return;
  extra.forEach((it, k) => {
    const from = document.querySelector('.seat[data-seat="' + it.from + '"]');
    flyDrink(it, relPos(from || $('center')), delay + k * 150, befores ? befores[k] : G.players[it.p].total - it.amt, 'mate');
  });
  const names = extra.map(it => pname(it.p)).join('・'), amts = extra.map(it => it.amt);
  setTimeout(() => {
    if (screen !== 'game') return;
    telop('インシュメイト！<small>' + esc(names) + 'も' + (amts.every(a => a === amts[0]) ? fmtAmt(amts[0]) + '杯' : '一緒に') + '</small>', 'pink sm', 1400);
    SE.play('double');
  }, (reduceMotion ? 200 : delay + 900));
}
function countUp(seat, from, to) {
  const t = seat.querySelector('.seat-total');
  if (!t) return;
  const show = v => { t.innerHTML = fmtAmt(v) + '<small>杯</small>'; };
  if (reduceMotion || to <= from) { show(to); return; }
  const unit = Number.isInteger(to - from) ? 1 : 0.5;
  const steps = Math.min(12, Math.max(1, Math.round((to - from) / unit)));
  for (let i = 1; i <= steps; i++) setTimeout(() => { if (t.isConnected) show(i === steps ? to : from + unit * Math.round((to - from) * i / steps / unit)); }, i * Math.min(110, 480 / steps));
}
function autoTelop(items, o) {
  const head = o && o.src === 'rule' ? '違反！ ' : o && o.src === 'vanish' ? 'ルール消滅！ ' : '';
  const n = G.players.length, drink = items.filter(it => it.amt > 0);
  if (!drink.length) { telop('SAFE！', 'lime sm', 1200); return; }
  const amts = drink.map(it => it.amt), same = amts.every(a => a === amts[0]), max = Math.max.apply(null, amts);
  const nm = p => '<span style="color:' + pc(p) + '">' + esc(pname(p)) + '</span>';
  let html;
  if (drink.length === n && n > 2) { html = '全員' + (same ? fmtAmt(amts[0]) + '杯！' : 'グイ！') + '<small>カンパーイ！</small>'; FXC.rain(70); SE.play('cat_all', 0.05); }
  else if (drink.length === 1) html = '<small>' + head + nm(drink[0].p) + '</small>' + fmtAmt(amts[0]) + '杯！';
  else html = '<small>' + head + (drink.length <= 3 ? drink.map(it => nm(it.p)).join('・') : drink.length + '人') + '</small>' + (same ? fmtAmt(amts[0]) + '杯ずつ！' : 'グイ！');
  if (max >= 5) { SE.play('hell'); shake(true); telop(html, 'red sm', 1500); }
  else { SE.play('gulp'); telop(html, 'sm', 1300); }
}
/* people recorded automatically this turn who can still re-record with a special rule (latest record per person) */
function replaceList() {
  const out = [], es = G.cur.drinks;
  for (let k = es.length - 1; k >= 0; k--) {
    const e = es[k];
    if (e.kind === 'auto') e.items.forEach(it => { if (it.amt > 0 && it.mf == null && !out.some(x => x.p === it.p)) out.push({ p: it.p, i: k }); });
  }
  return out.sort((a, b) => a.p - b.p);
}
function openSpecial() {
  const list = replaceList();
  if (!list.length) return;
  if (list.length === 1) openSheet(list[0].p, { replace: list[0].i });
  else openDecide('who', { list });
}
/* a drink for the card itself (not コスパ, not naming someone, not a rule break) */
const recordedThisTurn = () => G.cur.drinks.some(e => e.kind !== 'cospa' && e.kind !== 'name' && e.src !== 'rule' && e.src !== 'vanish');
/* the card's drinkers still have to be chosen */
function needsPick() {
  const cur = G && G.cur;
  if (!cur || cur.phase !== 'drawn' || !cur.card || cur.decided || recordedThisTurn()) return false;
  const m = drinkOf(cur.card);
  return m === 'pick' || m === 'judge';
}
/* 「次へ」 check: nobody chosen yet, or the card's mini game not played */
const GAME_NAMES = { chal: 'チャレンジ', bomb: '爆弾パス回し', pick: 'ルーレット', tap: '早押し対決', hhfree: '天国と地獄', timer: 'ストップ対決' };  /* 道具ゲーム are optional, so not asked for */
function turnTask() {
  const cur = G.cur;
  const dw = durWaiting(true);
  if (dw) return { title: 'まだ「' + (dw[1].title || '指名') + '」を指名していません', text: '指名しないで次の人へ進む？（あとで上の帯からも選べます）', go: 'durpick', goLabel: '指名する', skip: '指名しないで次へ' };
  if (!cur.card || recordedThisTurn()) return null;
  if (needsPick()) return { title: 'まだ飲む人を記録していません', text: 'このカードで飲んだ人は、いなかった？', go: 'decide', goLabel: '飲む人を選ぶ', skip: '誰も飲まなかった' };
  if (drinkOf(cur.card) === 'app') {
    const a = cardActs().find(x => GAME_NAMES[x[0]] || (x[0] === 'tool' && PARTY_FX.includes(cur.card.fx)));
    if (a) return { title: 'まだ「' + (a[0] === 'chal' && CHAL[cur.card.fx] ? CHAL[cur.card.fx].title : a[0] === 'tool' ? TOOL_INFO[cur.card.fx].title : GAME_NAMES[a[0]]) + '」をやっていません', text: 'やらずに次の人へ進む？', go: a[0], goLabel: 'やる！', skip: 'やらずに次へ' };
  }
  return null;
}
function openNextAsk(t) {
  $('nextBox').innerHTML = '<h2 id="nextTitle">' + esc(t.title) + '</h2><p>' + esc(t.text) + '</p>' +
    '<div class="dialog-acts"><button type="button" class="pbtn white small" data-nx="skip">' + esc(t.skip) + '</button>' +
    '<button type="button" class="pbtn small" data-nx="go" data-go="' + t.go + '">' + esc(t.goLabel) + '</button></div>';
  openOv('nextOv');
  SE.play('pop');
  const b = $('nextBox').querySelector('[data-nx="go"]'); if (b) b.focus({ preventScroll: true });
}

/* ---------- 「誰を指名する？」「誰が飲む？」: choose people, then [飲む！] or [特殊ルール・券] ----------
   kind pick: exactly N people (the namer is shown; 「一緒に」 cards keep the namer in). judge: anyone, or 誰も飲まなかった.
   free: 追加で記録 (rule breaks …). who: one person out of a list, for 特殊ルール・券 */
/* built-in cards where people drink different amounts. The 「誰が飲む？」 screen starts each person at the right amount
   (only while the card is exactly as shipped — a rewritten card falls back to tapping to set each amount).
   split: 1人なら多い方、2人以上なら少ない方ずつ ・ role: 引いた人とそれ以外で量がちがう ・ pre: はじめから選んでおく（目をそらした方はもう1回タップで +1杯） */
const AMT_RULES = {
  13: { text: '{引いた人}は2杯。{左隣}が肩代わりを申し出たら、2人で1杯ずつに分けられる', split: true },
  14: { text: '{引いた人}と{ランダム}は目を合わせたまま1杯グイ。先に目をそらした方はもう1杯', pre: true },
  30: { text: '{引いた人}が{左隣}、{右隣}の順にジャンケン。2連勝なら2人が1杯ずつ、1回でも負けたら{引いた人}が2杯', role: { drawer: 2, other: 1 } },
  40: { text: '{引いた人}が1人を指名してジャンケン。勝てば相手が2杯、負ければ自分が1杯', role: { drawer: 1, other: 2 } },
};
const amtRule = c => { const r = c && AMT_RULES[c.id]; return r && r.text === c.text ? r : null; };
/* the amount a seat's own record sheet starts at for this card (No.13: the drawer alone drinks 2杯 …) */
function cardDef(c, p) {
  if (!c || !c.cups.length) return 1;
  const r = amtRule(c);
  if (r && r.split) return p === G.cur.drawer ? c.cups[c.cups.length - 1] : c.cups[0];
  if (r && r.role) return p === G.cur.drawer ? r.role.drawer : r.role.other;
  return c.cups[0];
}
function openDecide(kind, o) {
  if (!G) return;
  o = o || {};
  const cur = G.cur, c = cur.card, pl = drinkPlan();
  kind = kind || (pl.mode === 'pick' ? 'pick' : pl.mode === 'judge' ? 'judge' : 'free');
  const d = { kind, base: c && c.cups.length ? c.cups[0] : 1, sel: [], lock: [], step: null };
  if (kind === 'pick') Object.assign(d, { by: pl.by, need: Math.max(1, pl.n || 1), self: !!pl.self, sel: pl.self ? [pl.by] : [], lock: pl.self ? [pl.by] : [] });
  if (kind === 'judge') {
    d.cands = pl.cands || [];
    d.per = {};
    if (c && c.cups.length > 1) { d.lo = c.cups[0]; d.hi = c.cups[c.cups.length - 1]; d.rule = amtRule(c); }
    if (d.rule && d.rule.pre) d.sel = d.cands.slice();
  }
  if (kind === 'free' && Array.isArray(o.sel)) d.sel = o.sel.slice();
  if (kind === 'who') { d.list = o.list || []; d.step = 'who'; }
  if (kind === 'rule' || kind === 'durpick') {
    const row = o.uid != null ? durRows().find(([, h]) => h.uid === o.uid) : durWaiting(false);
    if (!row) return;
    d.owner = row[0]; d.item = row[1];
    if (kind === 'rule') { d.base = ruleCups(d.item) || 1; d.cands = d.item.who != null ? [d.item.who] : []; }
    else { d.need = 1; d.by = row[0]; }
  }
  decide = d;
  renderDecide();
  if ($('decideOv').hidden) openOv('decideOv');
  SE.play('pop');
}
function reopenDecide(st) {
  if (!G || G.cur.phase !== 'drawn') return;
  decide = st; decide.step = null;
  renderDecide();
  openOv('decideOv');
}
function closeDecide() {
  decide = null;
  closeOv('decideOv');
  if (G && screen === 'game') { renderDock(); renderLog(); }
}
const decidePicks = d => d.sel.filter(p => !d.lock.includes(p)).length;
/* each person's amount in 「誰が飲む？」: set by tapping (range cards), else the card's rule, else the one amount for everyone */
function decideBase(d, p) {
  if (d.per && d.per[p] != null) return d.per[p];
  const r = d.rule;
  if (r && r.split) return d.sel.length <= 1 ? d.hi : d.lo;
  if (r && r.role) return p === G.cur.drawer ? r.role.drawer : r.role.other;
  return d.base;
}
const decideRange = d => d.kind === 'judge' && d.hi != null && d.hi > d.lo;
const decideBases = d => Object.fromEntries(d.sel.map(p => [p, decideBase(d, p)]));
const decideReady = d => (d.kind === 'pick' || d.kind === 'durpick' ? decidePicks(d) === d.need : d.sel.length > 0);
function renderDecide() {
  const d = decide, cur = G.cur, c = cur.card;
  const who = d.step === 'who';
  const list = who ? (d.kind === 'who' ? d.list.map(x => x.p) : d.sel.slice().sort((a, b) => a - b)) : G.players.map((_, i) => i);
  const ready = decideReady(d), picks = decidePicks(d);
  let title, sub;
  if (who) { title = '特殊ルール・券を使うのは？'; sub = d.kind === 'who' ? 'タップすると、その人の記録画面が開きます' : 'ほかの人は、そのまま一緒に記録されます'; }
  else if (d.kind === 'pick') {
    title = '誰を指名する？';
    sub = '<b>' + esc(pname(d.by)) + '</b> が指名した人をタップ' + (d.need > 1 ? '（' + d.need + '人）' : '') + (d.self ? '<br>' + esc(pname(d.by)) + 'も一緒に飲みます' : '');
  } else if (d.kind === 'judge') { title = '誰が飲む？'; sub = '負けた人・当てはまった人をタップ（何人でもOK）'; }
  else if (d.kind === 'rule') { title = '違反したのは？'; sub = '違反した人をタップ（何人でもOK） ・ このルールはあと<b>' + d.item.left + '</b>ターン'; }
  else if (d.kind === 'durpick') { title = '誰を指名する？'; sub = '<b>' + esc(pname(d.by)) + '</b> が「' + esc(d.item.title || '指名') + '」に指名した人をタップ'; }
  else { title = '追加で記録'; sub = 'ルール違反などで飲む人をタップ（何人でもOK）'; }
  const roleOf = i => (c && cur.names ? ROLE_ORDER.filter(k => cur.names[k] === i) : []);
  const btn = i => {
    const on = !who && d.sel.includes(i), r = roleOf(i);
    const isBy = !who && (d.kind === 'pick' || d.kind === 'durpick') && i === d.by;
    const off = d.kind === 'durpick' && i === d.by;
    const tag = isBy ? '<span class="dc-role by">指名する人</span>' : r.length ? '<span class="dc-role">' + r.join('・') + '</span>' : '';
    const amt = on ? computeAmount({ p: i, base: decideBase(d, i) }).amt : null;
    const tk = ticketsOf(i).some(h => h.fx === 'avoid' || h.fx === 'push') ? '<span class="dc-tk">券あり</span>' : '';
    const cand = !who && (d.kind === 'judge' || d.kind === 'rule') && (d.cands || []).includes(i);
    return '<button type="button" class="dc-p' + (cand ? ' cand' : '') + (d.lock.includes(i) ? ' locked' : '') + '" data-d="' + (who ? 'who' : 'sel') + '" data-i="' + i + '" aria-pressed="' + on + '" style="--p:' + pc(i) + '"' + (off ? ' disabled' : '') + '>' + tag +
      '<span class="dot"></span><span class="dc-nm">' + esc(pname(i)) + '</span>' + tk +
      (on && d.kind !== 'durpick' ? '<span class="dc-amt">' + (amt ? fmtAmt(amt) + '<small>杯</small>' : 'SAFE') + '</span>' : '') +
      (on && (d.kind === 'pick' || d.kind === 'durpick') && !d.lock.includes(i) ? '<span class="dc-stamp">指名！</span>' : on && d.kind === 'rule' ? '<span class="dc-stamp">違反！</span>' : '') + '</button>';
  };
  const pend = !who && pendingActive() ? '<p class="dc-note">NEXT ' + (G.pending.mult !== 1 ? '×' + G.pending.mult : '') + (G.pending.half ? (G.pending.mult !== 1 ? '・' : '') + '半分' : '') + ' は、選んだ人全員にかかります</p>' : '';
  const naming = d.kind === 'durpick';
  const amtRow = who || naming || decideRange(d) ? '' : '<div class="amt-row"><button type="button" class="stepper" data-d="minus" aria-label="1杯減らす"' + (d.base <= 1 ? ' disabled' : '') + '>−</button>' +
    '<span class="amt-base"><b>' + d.base + '</b><small>1人あたりの杯数</small></span>' +
    '<button type="button" class="stepper" data-d="plus" aria-label="1杯増やす"' + (d.base >= 99 ? ' disabled' : '') + '>＋</button></div>';
  const r = d.rule;
  const lead = !r ? 'このカードは<b>' + d.lo + '〜' + d.hi + '杯</b>。' : r.split ? '1人なら<b>' + d.hi + '杯</b>、2人で分けたら<b>' + d.lo + '杯ずつ</b>。'
    : r.pre ? '2人とも<b>' + d.lo + '杯</b>。目をそらした方は、もう一度タップで<b>' + d.hi + '杯</b>。'
    : r.role ? '<b>' + esc(pname(cur.drawer)) + 'は' + r.role.drawer + '杯</b>、相手は<b>' + r.role.other + '杯</b>。' : '';
  const range = who ? '' : decideRange(d) ? '<p class="sh-hint">' + lead + (r && r.pre ? '' : (r ? 'ちがうときは、' : '') + '選んだ人をもう一度タップすると<b>+1杯</b>') + '（' + d.hi + '杯の次は外れる）</p>'
    : c && c.cups.length > 1 && d.kind === 'pick' ? '<p class="sh-hint">このカードは<b>' + c.cups[0] + '〜' + c.cups[1] + '杯</b>。−／＋で合わせてね</p>' : '';
  const names = d.sel.slice().sort((a, b) => a - b).map(i => pname(i)).join('・');
  const acts = who ? '<div class="dc-acts"><button type="button" class="pbtn white small" data-d="back">' + (d.kind === 'who' ? 'とじる' : 'もどる') + '</button></div>'
    : naming ? '<div class="dc-acts"><button type="button" class="pbtn main" id="decideGo" data-d="go"' + (ready ? '' : ' disabled') + '>' + (ready ? '決定！<span class="sub">' + esc(names) + '</span>' : '指名してね') + '</button></div>'
    : '<div class="dc-acts">' +
      '<button type="button" class="pbtn main" id="decideGo" data-d="go"' + (ready ? '' : ' disabled') + '>' + (ready ? '飲む！<span class="sub">' + esc(names) + '</span>' : d.kind === 'pick' ? '指名してね' : '飲む人をタップ') + '</button></div>';
  const none = !who && d.kind === 'judge' ? '<button type="button" class="dc-none" data-d="none">誰も飲まなかった</button>' : '';
  $('decideBox').innerHTML = '<div class="dc-head"><h2 id="decideTitle">' + title + '</h2><button type="button" class="dc-later" data-d="later">' + (who && d.kind !== 'who' ? 'もどる' : who ? 'とじる' : 'あとで') + '</button></div>' +
    (d.item && !who ? '<p class="dc-card">' + esc(d.item.text) + '</p>' + wordsBtn(d.item.text) : c && !who && d.kind !== 'free' ? '<p class="dc-card">' + fillGame(c.text) + '</p>' + wordsBtn(c.text) : '') +
    '<p class="dc-sub">' + sub + '</p><div class="dc-players">' + list.map(btn).join('') + '</div>' + pend + amtRow + range + acts + none;
}
function decideSel(i) {
  const d = decide;
  if (d.lock.includes(i)) { SE.play('tap'); return; }
  const k = d.sel.indexOf(i);
  /* range cards: another tap on someone chosen adds 1杯, up to the most the card says; then they come off */
  if (k >= 0 && decideRange(d) && decideBase(d, i) < d.hi) {
    d.per[i] = decideBase(d, i) + 1;
    renderDecide(); SE.play('pop');
    const x = $('decideBox').querySelector('[data-d="sel"][data-i="' + i + '"]'); if (x) { x.focus({ preventScroll: true }); if (!reduceMotion) x.classList.add('pop'); }
    return;
  }
  if (k >= 0 && d.per) delete d.per[i];
  if (k >= 0) { d.sel.splice(k, 1); SE.play('tap'); renderDecide(); const x = $('decideBox').querySelector('[data-d="sel"][data-i="' + i + '"]'); if (x) x.focus({ preventScroll: true }); return; }
  if (d.kind === 'pick' || d.kind === 'durpick') {
    const picks = d.sel.filter(p => !d.lock.includes(p));
    if (picks.length >= d.need) d.sel.splice(d.sel.indexOf(picks[0]), 1);
  }
  d.sel.push(i);
  renderDecide();
  const el = $('decideBox').querySelector('[data-d="sel"][data-i="' + i + '"]');
  if (el) {
    el.focus({ preventScroll: true });
    const big = d.kind === 'pick' || d.kind === 'durpick';
    if (!reduceMotion) { el.classList.add('pop'); const q = relPos(el); FXC.burst(q.x, q.y - 6, big ? 34 : 14, { colors: [pcHex(i), '#ffffff', '#ffd83d'], speed: big ? 10 : 6, star: big }); }
  }
  const naming = d.kind === 'pick' || d.kind === 'durpick';
  SE.play(naming ? 'select' : 'pop');
  if (naming && decideReady(d)) { SE.play('ding', 0.12); vibrate(40); } else vibrate(15);
}
function decideGo() {
  const d = decide;
  if (!d || !decideReady(d)) return;
  const ps = d.sel.slice().sort((a, b) => a - b);
  decide = null;
  closeOv('decideOv');
  if (d.kind === 'durpick') { setDurPick(d.owner, d.item, ps[0]); return; }
  if (d.kind === 'rule') { const ch = $('gRules').querySelector('.gr-grid > [data-rule="' + d.item.uid + '"]'); autoRecord(ps, d.base, { src: 'rule', from: ch ? '#gRules .gr-grid > [data-rule="' + d.item.uid + '"]' : '#gRules' }); return; }
  const bases = decideBases(d);
  autoRecord(ps, p => bases[p], { src: d.kind === 'free' ? 'add' : d.kind, decided: d.kind !== 'free' });
}
function decideSpecial() {
  const d = decide;
  if (!d || !decideReady(d)) return;
  if (d.sel.length === 1) { decide = null; closeOv('decideOv'); openSheet(d.sel[0], { base: decideBase(d, d.sel[0]), batch: { others: [], back: d, src: d.kind } }); return; }
  d.step = 'who';
  renderDecide();
  SE.play('pop');
}
function decideWho(p) {
  const d = decide;
  if (!d) return;
  decide = null;
  closeOv('decideOv');
  if (d.kind === 'who') { const x = d.list.find(y => y.p === p); if (x) openSheet(p, { replace: x.i }); return; }
  d.step = null;
  openSheet(p, { base: decideBase(d, p), batch: { others: d.sel.filter(q => q !== p), back: d, src: d.kind, bases: decideBases(d) } });
}
function decideNone() {
  const cur = G.cur, sn = snap();
  cur.decided = true;
  cur.drinks.push({ kind: 'safe', snap: sn, items: [] });
  decide = null;
  closeOv('decideOv');
  saveGame();
  renderGame();
  SE.play('ticket');
  telop('セーフ！<small>誰も飲まなかった</small>', 'lime sm', 1300);
}

/* ---------- 「特殊ルールを使う？」: right after a drink is counted, the drinker chooses 倍倍FIGHT！ / 天国と地獄 / a ticket, or just drinks.
   Several drinkers: first pick who uses one; two or more go in a random order, and a 倍倍FIGHT！ hits the next one in line ---------- */
let ask = null, askWait = 0;   /* askWait: prompts scheduled but not shown yet (the coach waits for them) */
const usableTickets = p => G.players[p].hand.filter(h => h.kind === 'ticket' && (h.fx === 'avoid' || h.fx === 'push'));
const canSpecial = p => !G.cur.used.includes(p) || usableTickets(p).length > 0;
function scheduleAsk(e, delay) {
  const cur = G.cur;
  /* everyone with a drink here, the インシュメイト partner too: each decides on their own */
  const ps = [...new Set(e.items.filter(it => it.amt > 0).map(it => it.p))].filter(canSpecial);
  if (!ps.length) return;
  let tries = 0, waiting = true;
  askWait++;
  const done = () => { if (waiting) { waiting = false; askWait = Math.max(0, askWait - 1); coachQueue(); } };
  const go = () => {
    if (!G || G.cur !== cur || screen !== 'game' || !cur.drinks.includes(e)) { done(); return; }
    if (!noOv() || picking || ask || zoom) { if (++tries < 20) setTimeout(go, 400); else done(); return; }
    const live = ps.filter(p => e.items.some(it => it.p === p && it.amt > 0) && canSpecial(p));
    done();
    if (!live.length) return;
    ask = { e, ps: live, sel: [], order: live.length > 1 ? null : live.slice(), k: 0, step: live.length > 1 ? 'choose' : 'person' };
    renderAsk();
    openOv('askOv');
    SE.play('pop');
  };
  setTimeout(go, delay);
}
const askAmt = p => { const it = ask.e.items.find(x => x.p === p && x.mf == null) || ask.e.items.find(x => x.p === p); return it ? it.amt : 0; };
/* the NEXT effect for the k-th person in line: a 倍倍FIGHT！ by someone earlier in line (undefined = use G.pending), else the one the record used */
function askPend(k) {
  if (pendOn(G.pending) && ask.order.slice(0, k).includes(G.pending.from)) return undefined;
  return ask.e.pend || null;
}
const askChained = (k, p) => askPend(k) === undefined && pendHits(G.pending, p);
function renderAsk() {
  const A = ask, box = $('askBox');
  if (A.step === 'choose') {
    const btn = p => {
      const on = A.sel.includes(p);
      return '<button type="button" class="dc-p" data-a="sel" data-i="' + p + '" aria-pressed="' + on + '" style="--p:' + pc(p) + '"><span class="dot"></span><span class="dc-nm">' + esc(pname(p)) + '</span>' +
        (usableTickets(p).length ? '<span class="dc-tk">券あり</span>' : '') + '<span class="dc-amt">' + fmtAmt(askAmt(p)) + '<small>杯</small></span>' +
        (on ? '<span class="dc-stamp">使う！</span>' : '') + '</button>';
    };
    box.innerHTML = '<div class="dc-head"><h2 id="askTitle">特殊ルールを使う人はいる？</h2></div>' +
      '<p class="dc-sub">倍倍FIGHT！・天国と地獄・券を使う人をタップ<br>2人以上なら、使う順番はランダムで決めます</p>' +
      '<div class="dc-players">' + A.ps.map(btn).join('') + '</div>' +
      (A.sel.length
        ? '<div class="dc-acts"><button type="button" class="pbtn white small" data-a="none">いない！<span class="sub">全員素直に飲む</span></button><button type="button" class="pbtn main" data-a="use">' + A.sel.length + '人が使う！</button></div>'
        : '<div class="dc-acts"><button type="button" class="pbtn main" data-a="none">いない！ 全員素直に飲む</button></div>');
    return;
  }
  if (A.step === 'order') {
    box.innerHTML = '<div class="dc-head"><h2 id="askTitle">順番をランダムで決定！</h2></div><p class="dc-sub">倍倍FIGHT！は、次の順番の人に×2がかかります</p><div class="ask-order" id="askOrder"></div>';
    return;
  }
  const p = A.order[A.k], used = G.cur.used.includes(p), amt = askAmt(p), P = askPend(A.k);
  const calc = o => computeAmount(Object.assign({ p, base: A.e.base, pend: P }, o)).amt;
  const chained = askChained(A.k, p), plain = chained ? calc({}) : amt;
  const tks = usableTickets(p);
  box.innerHTML = '<div class="dc-head"><h2 id="askTitle">特殊ルールを使う？</h2>' + (A.order.length > 1 ? '<span class="ask-step">' + (A.k + 1) + ' / ' + A.order.length + '人目</span>' : '') + '</div>' +
    '<p class="ask-who"><span class="sh-name" style="--p:' + pc(p) + '">' + esc(pname(p)) + '</span>は<b>' + fmtAmt(amt) + '<small>杯</small></b></p>' +
    (chained ? '<p class="dc-note">' + esc(pname(G.pending.from)) + 'の倍倍FIGHT！で ×' + G.pending.mult + ' がかかります</p>' : '') +
    '<div class="specials ask-sp">' +
      '<button type="button" class="sp sp-dbl" data-a="dbl"' + (used ? ' disabled' : '') + '><span class="sp-t">倍倍FIGHT！</span><span class="sp-d">自分は ' + fmtAmt(calc({ dbl: true })) + '杯、次に飲む人も×2</span></button>' +
      '<button type="button" class="sp sp-hh" data-a="hh"' + (used ? ' disabled' : '') + '><span class="sp-t">天国と地獄</span><span class="sp-d">回避か2倍か、ルーレットで勝負</span></button></div>' +
    (used ? '<p class="note-s">このターンは特殊ルールを使用済み（券は使えます）</p>' : '') +
    (tks.length ? '<div class="pick-players ask-tk">' + tks.map(h => '<button type="button" class="tk" data-a="tk" data-uid="' + h.uid + '">' + esc(h.text) + 'を使う</button>').join('') + '</div>' : '') +
    '<button type="button" class="pbtn big main ask-none" data-a="none">使わない！ 素直に' + fmtAmt(plain) + '杯</button>';
  const b = box.querySelector('.ask-none'); if (b) b.focus({ preventScroll: true });
}
function askShuffle() {
  const A = ask;
  A.step = 'order';
  A.order = shuffle(A.sel.slice());
  renderAsk();
  const box = $('askOrder');
  const show = (arr, fin) => { box.innerHTML = arr.map((p, j) => '<span class="ask-o' + (fin ? ' fin' : '') + '" style="--p:' + pc(p) + (fin ? ';--d:' + (j * 0.12) + 's' : '') + '"><b>' + (j + 1) + '</b>' + esc(pname(p)) + '</span>').join(''); };
  let n = 0;
  const N = reduceMotion ? 1 : 14;
  const step = () => {
    if (ask !== A) return;
    if (++n < N) { show(shuffle(A.sel.slice()), false); SE.play('tick'); setTimeout(step, 60 + n * 12); return; }
    show(A.order, true);
    SE.play('ding'); vibrate(40);
    setTimeout(() => { if (ask !== A) return; A.step = 'person'; A.k = 0; renderAsk(); SE.play('pop'); }, 1500);
  };
  step();
}
/* 大天国 / 押し付け券 with 3 or more players: who it goes to is picked on the record sheet, so that sheet is shown
   even in the 「特殊ルール・券を使う？」 flow (with 2 players it can only go to the other one) */
function pushPick(s) {
  if (!s || !G || G.players.length < 3) return false;
  if (s.hh === 'bigheaven') return true;
  const t = s.ticket != null && G.players[s.p] ? G.players[s.p].hand.find(h => h.uid === s.ticket) : null;
  return !!(t && t.fx === 'push');
}
/* re-record the person's drink straight away (no sheet on screen), with 倍倍FIGHT！ / a ticket / the chained ×2 */
function specialRecord(p, o) {
  const A = ask, idx = G.cur.drinks.indexOf(A.e);
  if (idx < 0) return false;
  makeSheet(p, { replace: idx });
  if (sheet.replace == null) { sheet = null; return false; }
  if (askPend(A.k) === undefined) delete sheet.pend;
  sheet.direct = true;
  Object.assign(sheet, o || {});
  if (pushPick(sheet)) { sheet.direct = false; sheet.askAfter = true; renderSheet(); openOv('sheetOv'); SE.play('pop'); return 'sheet'; }
  recordSheet();
  return true;
}
function askNext() {
  const A = ask;
  if (!A) return;
  A.k++;
  if (A.k >= A.order.length) { endAsk(); return; }
  renderAsk();
  if ($('askOv').hidden) openOv('askOv');
  SE.play('pop');
  telop('次は <span style="color:' + pc(A.order[A.k]) + '">' + esc(pname(A.order[A.k])) + '</span>！', 'white sm', 1000);
}
function askNextLater(ms) { const A = ask; setTimeout(() => { if (ask === A) askNext(); }, ms); }
function endAsk() { ask = null; if (!$('askOv').hidden) closeOv('askOv'); }
function askAct(a, el) {
  const A = ask;
  if (!A) return;
  if (A.step === 'choose') {
    if (a === 'sel') {
      const p = Number(el.dataset.i), k = A.sel.indexOf(p);
      if (k >= 0) A.sel.splice(k, 1); else A.sel.push(p);
      renderAsk();
      const x = $('askBox').querySelector('[data-a="sel"][data-i="' + p + '"]');
      if (x && k < 0 && !reduceMotion) { x.classList.add('pop'); const q = relPos(x); FXC.burst(q.x, q.y - 6, 20, { colors: [pcHex(p), '#ffffff', '#ffd83d'], speed: 7 }); }
      SE.play(k >= 0 ? 'tap' : 'select');
    } else if (a === 'none') { SE.play('gulp'); endAsk(); }
    else if (a === 'use' && A.sel.length) {
      if (A.sel.length === 1) { A.order = A.sel.slice(); A.k = 0; A.step = 'person'; renderAsk(); SE.play('pop'); }
      else askShuffle();
    }
    return;
  }
  if (A.step !== 'person') return;
  const p = A.order[A.k];
  if (a === 'none') {
    if (askChained(A.k, p)) { closeOv('askOv'); specialRecord(p, {}); askNextLater(1300); }
    else { SE.play('gulp'); askNext(); }
  } else if (a === 'dbl') { closeOv('askOv'); specialRecord(p, { dbl: true }); askNextLater(1700); }
  else if (a === 'tk') { closeOv('askOv'); if (specialRecord(p, { ticket: Number(el.dataset.uid) }) !== 'sheet') askNextLater(1300); }
  else if (a === 'hh') {
    const idx = G.cur.drinks.indexOf(A.e);
    if (idx < 0) return;
    closeOv('askOv');
    makeSheet(p, { replace: idx });
    if (askPend(A.k) === undefined) delete sheet.pend;
    sheet.direct = true;
    openWheel(false);
  }
}

/* ---------- 継続中: continuing cards in a strip under the top bar. Tap one to record who broke it (「違反したのは？」),
   or to see what it does. Cards that name someone (インシュメイト・執事) ask for that person first ---------- */
const RULE_HINT_KEY = 'sakego-rule-hint';
const rulesShown = new Set();
function durRows() {
  const rows = [];
  if (G) G.players.forEach((pl, i) => pl.hand.forEach(h => { if (h.kind === 'dur') rows.push([i, h]); }));
  return rows;
}
const ruleCups = h => (Array.isArray(h.cups) && h.cups.length ? h.cups[0] : 0);
/* a rule about one person ({引いた人}は… / {ランダム}は…) gets a short role name for their seat:
   the quoted name if there is one (「王様」→王様, 語尾に「にゃん」→語尾にゃん), else a short form of what it says */
function ruleBadge(text, fx) {
  const m = String(text).match(/\{(?:引いた人|ランダム|左隣|右隣)\}は([^。]*)/);
  if (!m) return null;
  const ph = m[1].trim(), q = ph.match(/^(.*?)「([^」]+)」/);
  if (q) return (q[1].replace(/[にをがはで]$/, '').slice(-3)) + q[2];
  if (fx === 'half') return '飲む量半分';
  if (fx === 'nodouble') return '倍倍なし';
  if (/ソフトドリンク/.test(ph)) return 'ソフドリ';
  return ph.length <= 8 ? ph : ph.slice(0, 7) + '…';
}
const seatBadgeText = b => { const t = b.replace('クエスチョン', 'Q'); return t.length > 7 ? t.slice(0, 6) + '…' : t; };
/* the roles each seat is wearing right now: [label, color] */
function seatBadges(p) {
  const out = [];
  durRows().forEach(([i, h]) => {
    if (h.pick) { if (h.who != null && (h.who === p || (h.mate && i === p))) out.push([h.title || '指名', h.color]); }
    else if (h.badge && h.tgt === p) out.push([h.badge, h.color]);
  });
  return out;
}
/* the strip's own text (HTML): role rules as 「role / who」 on two lines, else the rule's first sentence */
function chipLabel(i, h) {
  const two = (a, b) => '<b class="gr-r">' + esc(a) + '</b><small class="gr-w">' + esc(b) + '</small>';
  if (h.pick) return h.who == null ? two(h.title || '指名', 'まだ選んでいません') : two(h.title || '指名', h.mate ? pname(i) + '⇄' + pname(h.who) : pname(h.who));
  if (h.badge && h.tgt != null && G.players[h.tgt]) return two(h.badge, pname(h.tgt));
  return esc(ruleLabel(i, h));
}
function ruleLabel(i, h) {
  if (h.pick) {
    if (h.who == null) return (h.title || '指名') + '：まだ選んでいません';
    return (h.title || '指名') + '：' + (h.mate ? pname(i) + '⇄' + pname(h.who) : pname(h.who));
  }
  return String(h.text).split('。')[0].trim() || String(h.text);
}
/* a naming card that still needs its person (thisTurn: only the one drawn this turn) */
function durWaiting(thisTurn) {
  const r = durRows().find(([, h]) => h.pick && h.who == null && (!thisTurn || h.turn === G.turn));
  return r || null;
}
const durNew = () => durRows().some(([, h]) => h.turn === G.turn);
function ruleHint() {
  if (coach.on || (Number(lsGet(RULE_HINT_KEY)) || 0) >= 3) return;
  lsSet(RULE_HINT_KEY, String((Number(lsGet(RULE_HINT_KEY)) || 0) + 1));
  setTimeout(() => { if (screen === 'game') telop('続くルールは<b>上の帯</b>に表示！<br>違反した人がいたら、帯をタップ', 'hint', 3000); }, 1500);
}
/* The running rules sit in one fixed-height strip above the table, there for the whole card game even when empty, so the
   table never jumps when a rule comes or goes. As many chips as fit in one line (2 on a phone, 3 when wider), newest
   last; with more, the last place is a 「+N」 button that opens every rule in a panel over the table. */
let rulesOpen = false;
function renderRules() {
  const el = $('gRules'), rows = durRows();
  el.hidden = false;
  el.classList.toggle('gr-off', !rows.length);
  if (!rows.length) { rulesOpen = false; el.innerHTML = '<span class="gr-l">継続中</span><p class="gr-none">続くルールは、まだありません</p>'; return; }
  const fit = innerWidth >= 600 ? 3 : 2, many = rows.length > fit;
  const shown = many ? rows.slice(-(fit - 1)) : rows;
  if (!many) rulesOpen = false;
  const fresh = new Set(rows.filter(([, h]) => !rulesShown.has(h.uid)).map(([, h]) => h.uid));
  fresh.forEach(u => rulesShown.add(u));
  const chip = ([i, h]) => {
    const cls = ['gr-chip'];
    if (h.pick && h.who == null) cls.push('wait');
    if (fresh.has(h.uid)) cls.push('in');
    const cups = ruleCups(h);
    return '<button type="button" class="' + cls.join(' ') + '" data-rule="' + h.uid + '" style="--c:' + colorVar(h.color) + ';--p:' + pc(i) + '" aria-label="' + esc(ruleLabel(i, h)) + '（' + ruleAge(h) + 'ターン目・いつ消えるかはランダム）' + (h.pick && h.who == null ? '・タップして指名' : cups ? '・違反したらタップ' : '') + '">' +
      '<span class="gr-mk">' + esc(h.mark || '継') + '</span><span class="gr-t">' + chipLabel(i, h) + '</span>' +
      (cups > 1 ? '<span class="gr-cup">' + cups + '杯</span>' : '') +
      '<span class="gr-left">' + ruleAge(h) + 'ターン目</span></button>';
  };
  el.innerHTML = '<span class="gr-l">継続中</span><div class="gr-grid c' + (many ? fit : shown.length) + '">' + shown.map(chip).join('') +
    (many ? '<button type="button" class="gr-chip gr-more" data-rmore="1" aria-expanded="' + rulesOpen + '">+' + (rows.length - shown.length) + '<small>すべて</small></button>' : '') + '</div>' +
    (many ? '<div class="gr-all"' + (rulesOpen ? '' : ' hidden') + '><p class="gr-all-h">継続中のルール（' + rows.length + '）<small>違反した人がいたらタップ</small></p><div class="gr-grid">' + rows.map(chip).join('') + '</div></div>' : '');
}
function ruleTap(uid) {
  if (!G || picking || G.cur.select) return;
  const row = durRows().find(([, h]) => h.uid === uid);
  if (!row) return;
  const [i, h] = row;
  if (h.pick && h.who == null) openDecide('durpick', { uid });
  else if (ruleCups(h)) openDecide('rule', { uid });
  else openRuleInfo(i, h);
}
function openRuleInfo(i, h) {
  const extra = h.mate ? 'どちらかが飲むと、もう片方にも<b>同じ量が自動で記録</b>されます。'
    : h.fx === 'half' ? '<b>' + esc(pname(i)) + '</b>の飲む量は、記録するとき自動で半分になります。'
    : h.fx === 'nodouble' ? '<b>' + esc(pname(i)) + '</b>は、倍倍FIGHT！の「次の人×2」がかかりません（自動）。'
    : h.pick && h.who != null ? '「' + esc(h.title) + '」は <b>' + esc(pname(h.who)) + '</b>。' : '';
  $('infoBox').innerHTML = '<h2 id="infoTitle">継続中のルール</h2><p class="back-card">' + esc(h.text) + '</p>' +
    (extra ? '<p class="note-s">' + extra + '</p>' : '') + wordsNote(h.text) +
    '<p class="note-s"><span class="sh-mini" style="--p:' + pc(i) + '">' + esc(pname(i)) + '</span>が引いたカード ・ <b>' + ruleAge(h) + '</b>ターン目</p>' +
    '<p class="note-s">4〜10ターンのどこかで<b>突然消えます</b>。消えた瞬間、次にカードを引く人が<b>1杯</b>！</p>' +
    '<div class="dialog-acts"><button type="button" class="pbtn small" data-if="close">閉じる</button></div>';
  openOv('infoOv');
  SE.play('pop');
}
function setDurPick(i, h, p) {
  const cur = G.cur, sn = snap();
  h.who = p;
  if (h.mate) h.text = h.text + '（' + pname(i) + '⇄' + pname(p) + '）';
  cur.drinks.push({ kind: 'name', snap: sn, p, label: h.title || '指名' });
  saveGame();
  renderGame();
  [i, p].forEach((q, k) => { const seat = document.querySelector('.seat[data-seat="' + q + '"]'); if (seat) { const r = relPos(seat); setTimeout(() => FXC.burst(r.x, r.y, 40, { colors: [pcHex(q), '#ffffff', '#ff4fa3'], star: true, speed: 10 }), k * 160); } });
  SE.play('bigheaven');
  if (h.mate) telop('<small>' + esc(pname(i)) + ' ⇄ ' + esc(pname(p)) + '</small>' + esc(h.title) + '結成！', 'pink sm', 1600);
  else telop('<small>' + esc(pname(p)) + '</small>「' + esc(h.title) + '」に決定！', 'pink sm', 1500);
  if (h.mate) setTimeout(() => { if (screen === 'game') telop('どちらかが飲むと<br><b>もう片方にも自動で記録</b>されます', 'hint', 2600); }, 1700);
}

/* ---------- インシュメイト: whenever one of a linked pair drinks, the other gets the same amount (once per record; chains follow) ---------- */
function mateLinks() {
  const out = [];
  durRows().forEach(([i, h]) => { if (h.mate && h.who != null && h.who !== i) out.push([i, h.who]); });
  return out;
}
function mateExtras(items, also) {
  const links = mateLinks();
  if (!links.length) return [];
  const has = new Set(items.map(it => it.p).concat(also || [])), extra = [];
  const queue = items.filter(it => it.amt > 0).map(it => ({ p: it.p, amt: it.amt, root: it.mf != null ? it.mf : it.p }));
  while (queue.length) {
    const x = queue.shift();
    links.forEach(([a, b]) => {
      const o = x.p === a ? b : x.p === b ? a : null;
      if (o == null || has.has(o)) return;
      has.add(o);
      extra.push({ p: o, amt: x.amt, mf: x.root, from: x.p });
      queue.push({ p: o, amt: x.amt, root: x.root });
    });
  }
  return extra;
}

/* ---------- selection actions (swap / give) and rule ending ---------- */
function startSelect(kind) {
  G.cur.select = kind;
  renderGame();
  SE.play('select');
  telop(kind === 'swap' ? '入れ替える相手をタップ！' : 'セーフ券を渡す相手をタップ！', 'cyan sm', 1300);
}
function doSwap(i) {
  const cur = G.cur, d = cur.drawer, s = snap();
  const t = G.players[d].total; G.players[d].total = G.players[i].total; G.players[i].total = t;
  cur.swapDone = true; cur.select = null;
  cur.drinks.push({ kind: 'swap', snap: s, a: d, b: i });
  saveGame(); renderGame();
  SE.play('coin'); SE.play('double', 0.05);
  telop('記録チェンジ！', 'cyan', 1300);
  floatAt(d, fmtAmt(G.players[d].total) + '杯'); floatAt(i, fmtAmt(G.players[i].total) + '杯');
}
function doGive(i) {
  const cur = G.cur, s = snap();
  cur.giveDone = true; cur.select = null;
  const item = giveItem(i, ticket('avoid', 'セーフ券'));
  cur.drinks.push({ kind: 'give', snap: s, to: i });
  saveGame(); renderGame();
  flyGifts([[i, item]]);
}
function openEnd() {
  const rows = [];
  G.players.forEach((pl, i) => pl.hand.forEach(h => { if (h.kind === 'dur') rows.push([i, h]); }));
  if (!rows.length) { closeOv('endOv'); return; }
  $('endBox').innerHTML = '<h2 id="endTitle">ルールを終わらせる</h2><p>終わらせたい継続カードを1枚選んでね。</p>' +
    rows.map(([i, h]) => '<div class="end-item"><span class="dot" style="--p:' + pc(i) + '"></span><span>' + esc(pname(i)) + '：' + esc(h.text) + '（' + ruleAge(h) + 'ターン目）</span>' +
      '<button type="button" class="pbtn pink tiny" data-end="' + h.uid + '" data-p="' + i + '">終了</button></div>').join('') +
    '<div class="dialog-acts"><button type="button" class="pbtn white small" data-end="close">閉じる</button></div>';
  if ($('endOv').hidden) openOv('endOv');
}
function endRule(p, uid) {
  const s = snap();
  G.players[p].hand = G.players[p].hand.filter(h => h.uid !== uid);
  G.cur.drinks.push({ kind: 'end', snap: s });
  saveGame();
  closeOv('endOv');
  renderGame();
  SE.play('poof');
  telop('ルール終了！', 'lime sm', 1200);
}
function openHand(i) {
  const pl = G.players[i];
  $('handBox').innerHTML = '<h2 id="handTitle"><span class="sh-name" style="--p:' + pc(i) + '">' + esc(pl.name) + '</span> の手札</h2>' +
    (pl.hand.length ? '<div class="hand-list">' + pl.hand.map(h => handRow(h)).join('') + '</div>' : '<p>手札はありません。</p>') +
    '<p class="note-s">' + fmtAmt(pl.total) + '杯 ・ 倍倍FIGHT！' + pl.dbl + '回 ・ 天国と地獄' + pl.hh + '回 ・ コスパ' + pl.cospa + '回</p>' +
    '<div class="dialog-acts"><button type="button" class="pbtn small" data-hand="close">閉じる</button></div>';
  openOv('handOv');
  SE.play('pop');
}
function seatTap(i) {
  if (isMini()) return;
  const cur = G.cur;
  if (picking) return;
  if (cur.select) { if (i === cur.drawer) return; if (cur.select === 'swap') doSwap(i); else doGive(i); return; }
  if (cur.phase !== 'drawn') { openHand(i); return; }
  const r = replaceList().find(x => x.p === i);
  if (r) openSheet(i, { replace: r.i }); else openSheet(i);
}

/* ---------- name roulette on the table ---------- */
function runPick() {
  const cur = G.cur;
  if (picking || cur.pickDone != null) return;
  useMini('pick');
  const n = G.players.length, target = Math.floor(Math.random() * n);
  const S = reduceMotion ? 6 : Math.max(18, n * 3 + 7);
  const start = (((target - (S - 1)) % n) + n) % n;
  let j = 0;
  picking = { timer: 0 };
  renderDock();
  telop('ルーレット！', 'cyan sm', 900);
  const P = picking;
  const step = () => {
    if (picking !== P) return;
    const idx = (start + j) % n;
    document.querySelectorAll('.seat').forEach(el => el.classList.toggle('pickon', Number(el.dataset.seat) === idx));
    if (j >= S - 1) {
      picking = null;
      cur.pickDone = target;
      saveGame();
      const seat = document.querySelector('.seat[data-seat="' + target + '"]');
      if (seat) { const q = relPos(seat); FXC.burst(q.x, q.y, 70, { speed: 12 }); }
      SE.play('bigheaven'); vibrate(120);
      telop(esc(pname(target)) + '！', 'pink', 1300);
      setTimeout(() => {
        renderGame();
        if (screen === 'game' && G && G.cur === cur) autoRecord([target], cur.card && cur.card.cups.length ? cur.card.cups[0] : 1, { src: 'game' });
      }, 1100);
      return;
    }
    SE.play('tick');
    j++;
    P.timer = setTimeout(step, 55 + 380 * Math.pow(j / (S - 1), 2.4));
  };
  step();
}

/* ---------- 天国と地獄 (10 s spin; omen at 4.55 s, devil / angel switch at 5 s, angel twist at 6.1 s, heartbeat for the last 3 s) ---------- */
const SLOT_LABEL = { heaven: '天国', hell: '地獄', bigheaven: '大天国', bighell: '大地獄' };
const HUB_RES = { heaven: '天', hell: '獄', bigheaven: '大天', bighell: '大獄' };
const rnd = (a, b) => a + Math.random() * (b - a);
const BAT_SVG = '<svg viewBox="0 0 64 32"><path d="M32 11C29 5 25 5 23 9 19 3 11 2 2 8c6 2 8 6 8 10 4-4 8-4 10 0 2-4 6-4 8 2l4 6 4-6c2-6 6-6 8-2 2-4 6-4 10 0 0-4 2-8 8-10-9-6-17-5-21 1-2-4-6-4-9 2z"/></svg>';
function layoutFor(mode) {
  if (mode === 'angel') {
    const L = Array(16).fill('heaven');
    const a = Math.floor(Math.random() * 16); let b; do { b = Math.floor(Math.random() * 16); } while (b === a);
    L[a] = 'bighell'; L[b] = 'bighell';
    return L;
  }
  if (mode === 'devil') return Array.from({ length: 16 }, (_, i) => ([1, 6, 11].includes(i) ? 'bighell' : 'hell'));
  return Array.from({ length: 16 }, (_, i) => (i === 0 ? 'bigheaven' : i === 9 ? 'bighell' : (i % 2 ? 'hell' : 'heaven')));
}
function slotText(i, k) {
  const chars = Array.from(SLOT_LABEL[k]);
  const top = chars.length === 3 ? -86 : -80;
  return chars.map((ch, j) => '<text class="tx tx-' + k + '" x="0" y="' + (top + j * 12.5) + '" text-anchor="middle" dominant-baseline="central">' + ch + '</text>').join('');
}
function wheelSVG(layout) {
  const R = 100;
  let h = '';
  for (let i = 0; i < 16; i++) {
    const a0 = (i * 22.5 - 90) * Math.PI / 180, a1 = ((i + 1) * 22.5 - 90) * Math.PI / 180;
    h += '<path id="sl-' + i + '" class="sl sl-' + layout[i] + '" d="M0 0L' + (R * Math.cos(a0)).toFixed(2) + ' ' + (R * Math.sin(a0)).toFixed(2) +
      'A' + R + ' ' + R + ' 0 0 1 ' + (R * Math.cos(a1)).toFixed(2) + ' ' + (R * Math.sin(a1)).toFixed(2) + 'Z"/>';
    h += '<g id="tg-' + i + '" transform="rotate(' + (i * 22.5 + 11.25) + ')">' + slotText(i, layout[i]) + '</g>';
  }
  return h;
}
function setSlot(i, k, anim) {
  const p = $('sl-' + i), g = $('tg-' + i);
  if (p) p.setAttribute('class', 'sl sl-' + k + (anim ? ' flip' : ''));
  if (g) g.innerHTML = slotText(i, k);
}
function buildBulbs() {
  let h = '';
  for (let i = 0; i < 24; i++) { const a = i * 15 * Math.PI / 180; h += '<circle cx="' + (112 * Math.sin(a)).toFixed(2) + '" cy="' + (-112 * Math.cos(a)).toFixed(2) + '" r="5.2"/>'; }
  $('wheelBulbs').innerHTML = h;
}
function lightBulbs(k) {
  const cs = $('wheelBulbs').children;
  for (let i = 0; i < cs.length; i++) cs[i].classList.toggle('on', (i + k) % 3 === 0);
}
function setHub(text, cls) {
  const h = $('wHub');
  $('wHubT').textContent = text;
  h.className = 'w-hub' + (cls ? ' ' + cls : '');
  void h.offsetWidth; h.classList.add('pop');
}
function spawnParts(kind) {
  if (reduceMotion) return;
  let h = '';
  if (kind === 'embers') for (let i = 0; i < 30; i++) h += '<i class="ember" style="left:' + rnd(0, 100).toFixed(1) + '%;--s:' + rnd(3, 8).toFixed(1) + 'px;--d:' + rnd(2, 4.2).toFixed(2) + 's;--dl:-' + rnd(0, 4).toFixed(2) + 's;--dx:' + rnd(-70, 70).toFixed(0) + 'px"></i>';
  if (kind === 'bats') for (let i = 0; i < 9; i++) { const a = rnd(0, Math.PI * 2); h += '<i class="bat" style="--tx:' + (Math.cos(a) * 62).toFixed(1) + 'vw;--ty:' + (Math.sin(a) * 52).toFixed(1) + 'vh;--dl:' + (i * 0.08).toFixed(2) + 's;--sc:' + rnd(1.6, 2.8).toFixed(2) + '">' + BAT_SVG + '</i>'; }
  if (kind === 'feathers') for (let i = 0; i < 24; i++) h += '<i class="feather" style="left:' + rnd(0, 100).toFixed(1) + '%;--d:' + rnd(4, 7.5).toFixed(2) + 's;--dl:-' + rnd(0, 7).toFixed(2) + 's;--dx:' + rnd(-90, 90).toFixed(0) + 'px;--rot:' + rnd(-240, 240).toFixed(0) + 'deg;--s:' + rnd(0.7, 1.3).toFixed(2) + '"></i>';
  $('wParts').insertAdjacentHTML('beforeend', h);
}
function stageBox(svg) {
  const r = $('wheelOv').getBoundingClientRect(), W = Math.max(1, r.width), H = Math.max(1, r.height);
  svg.setAttribute('viewBox', '0 0 ' + W.toFixed(0) + ' ' + H.toFixed(0));
  const q = $('wheelWrap').getBoundingClientRect();
  return { W, H, cx: q.left - r.left + q.width / 2, cy: q.top - r.top + q.height / 2, R: q.width / 2 };
}
function strike() {
  if (reduceMotion) return;
  const svg = $('wBolt'), b = stageBox(svg);
  const bolt = (x0, y1) => { let x = x0, y = 0; const pts = [[x, y]]; while (y < y1) { y = Math.min(y1, y + rnd(0.04, 0.09) * b.H); x += rnd(-0.07, 0.07) * b.W; pts.push([x, y]); } return 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L'); };
  svg.innerHTML = [bolt(rnd(0.12, 0.88) * b.W, b.cy - b.R * rnd(0.1, 0.6)), bolt(rnd(0.04, 0.96) * b.W, rnd(0.22, 0.4) * b.H)].map(d => '<path class="bg" d="' + d + '"/><path class="fg" d="' + d + '"/>').join('');
  svg.classList.remove('go'); void svg.getBoundingClientRect(); svg.classList.add('go');
}
function crack() {
  if (reduceMotion) return;
  const svg = $('wCrack'), b = stageBox(svg), n = 12, far = Math.hypot(b.W, b.H), u = far / 100;
  let h = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd(-0.2, 0.2);
    let r = b.R * rnd(0.15, 0.3), d = 'M' + (b.cx + Math.cos(a) * r).toFixed(1) + ' ' + (b.cy + Math.sin(a) * r).toFixed(1);
    while (r < far) { r += rnd(5, 11) * u; const aa = a + rnd(-0.22, 0.22); d += 'L' + (b.cx + Math.cos(aa) * r).toFixed(1) + ' ' + (b.cy + Math.sin(aa) * r).toFixed(1); }
    h += '<path class="bg" pathLength="1" d="' + d + '"/><path class="fg" pathLength="1" d="' + d + '"/>';
  }
  svg.innerHTML = h;
  svg.classList.remove('go'); void svg.getBoundingClientRect(); svg.classList.add('go');
}
function openWheel(free) {
  if (wheel) return;
  wheel = { free, spinning: false, done: false, mode: 'normal', kind: null, raf: 0, passUid: null, timers: [] };
  const ov = $('wheelOv');
  ov.className = 'ov wheel-ov';
  $('wParts').innerHTML = ''; $('wBolt').innerHTML = ''; $('wCrack').innerHTML = '';
  $('wBlur').style.opacity = '0';
  $('wheelWho').textContent = pname(sheet.p) + ' の天国と地獄' + (free ? '（カードの効果）' : '');
  if (!$('wheelBulbs').children.length) buildBulbs();
  lightBulbs(0);
  const svg = $('wheelSvg');
  svg.innerHTML = wheelSVG(layoutFor('normal'));
  svg.style.transform = 'rotate(0deg)';
  setHub('運命');
  const md = $('wheelMode'); md.textContent = '天国か？ 地獄か？'; md.classList.remove('go');
  const res = $('wheelResult'); res.textContent = ''; res.className = 'wheel-result ol';
  $('wheelLegend').textContent = '天国：回避 ／ 地獄：2倍 ／ 大天国：好きな人に押し付け ／ 大地獄：3倍';
  $('wheelSpin').hidden = false; $('wheelSpin').disabled = false;
  $('wheelCancel').hidden = false;
  $('wheelPass').hidden = true;
  $('wheelOk').hidden = true;
  openOv('wheelOv');
  SE.play('pop');
  BGM.play('tension'); BGM.level(1);
  $('wheelSpin').focus({ preventScroll: true });
}
function modeText(el, text) { el.textContent = text; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); }
function spinWheel() {
  if (!wheel || wheel.spinning || wheel.done) return;
  const w = wheel, ov = $('wheelOv');
  w.spinning = true;
  $('wheelSpin').disabled = true;
  $('wheelCancel').hidden = true;
  const r = Math.random();
  w.mode = r < 0.10 ? 'devil' : r < 0.15 ? 'angel' : 'normal';
  const finalLayout = layoutFor(w.mode);
  const k = Math.floor(Math.random() * 16);
  const c = k * 22.5 + 11.25 + (Math.random() * 2 - 1) * 7;
  const TA = 0.4, T1 = 5, T = w.mode === 'normal' ? 10 : T1 + 8;
  const eff = TA / 2 + (T1 - TA) + (T - T1) / 3;
  const total = Math.ceil((560 * eff + c) / 360) * 360 - c;
  const vmax = total / eff;
  const ang = t => (t < TA ? vmax * t * t / (2 * TA)
    : t < T1 ? vmax * (TA / 2 + (t - TA))
    : vmax * (TA / 2 + (T1 - TA) + (T - T1) * (1 - Math.pow(1 - (t - T1) / (T - T1), 3)) / 3));
  const svg = $('wheelSvg'), ptr = $('wheelPtr'), blur = $('wBlur');
  ov.classList.add('spinning');
  setHub('？', 'q');
  modeText($('wheelMode'), 'スタート！');
  SE.play('spin');
  const f = $('wheelFlash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  const t0 = performance.now();
  let lastSlot = -1, lastTick = 0, lastR = 0, lastT = 0;
  const ev = { omen: w.mode === 'normal', sw: w.mode === 'normal', tw: w.mode !== 'angel', fin: false };
  const frame = now => {
    if (wheel !== w) return;
    const t = Math.min(T, (now - t0) / 1000);
    const R = ang(t);
    svg.style.transform = 'rotate(' + R.toFixed(2) + 'deg)';
    if (t > lastT) { blur.style.opacity = Math.min(0.9, (R - lastR) / (t - lastT) / vmax).toFixed(2); lastR = R; lastT = t; }
    lightBulbs(Math.floor(R / 14));
    const slot = Math.floor((((360 - (R % 360)) % 360)) / 22.5);
    if (slot !== lastSlot) {
      lastSlot = slot;
      if (now - lastTick > 38) { SE.play('wheelTick'); lastTick = now; ptr.classList.add('flap'); setTimeout(() => ptr.classList.remove('flap'), 45); }
    }
    if (!ev.omen && t >= T1 - 0.45) { ev.omen = true; omen(); }
    if (!ev.sw && t >= T1) { ev.sw = true; applyWheelMode(w, finalLayout); }
    if (!ev.tw && t >= T1 + 1.1) { ev.tw = true; angelTwist(w, finalLayout); }
    if (!ev.fin && t >= T - 3) { ev.fin = true; finalStretch(w); }
    if (t < T) w.raf = requestAnimationFrame(frame);
    else finishWheel(k, finalLayout);
  };
  w.raf = requestAnimationFrame(frame);
}
function omen() {
  $('wheelOv').classList.add('omen');
  modeText($('wheelMode'), '……！？');
  SE.play('omen'); BGM.level(0, 0.04); vibrate(60);
}
function finalStretch(w) {
  $('wheelOv').classList.add('final');
  if (w.mode === 'normal') modeText($('wheelMode'), '天国か… 地獄か…');
  for (let i = 0; i < 5; i++) SE.play('heart', i * 0.58);
  BGM.level(0.4, 0.3);
}
function applyWheelMode(w, finalLayout) {
  const ov = $('wheelOv');
  ov.classList.remove('omen');
  ov.classList.add(w.mode, 'mode-in');
  w.timers.push(setTimeout(() => ov.classList.remove('mode-in'), 1500));
  const f = $('wheelFlash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  const shown = w.mode === 'angel' ? Array(16).fill('heaven') : finalLayout;
  for (let i = 0; i < 16; i++) w.timers.push(setTimeout(() => { if (wheel === w) setSlot(i, shown[i], true); }, 120 + i * 40));
  BGM.play(w.mode); BGM.level(1, 0.05);
  if (w.mode === 'devil') {
    setHub('魔', 'devil');
    modeText($('wheelMode'), 'デビルモード');
    $('wheelLegend').textContent = '地獄13マス・大地獄3マスに変化！';
    SE.play('devil'); SE.play('bats', 0.45);
    flash('#ff1a3c'); shake(true); vibrate([200, 80, 200, 80, 300]);
    strike();
    w.timers.push(setTimeout(() => { if (wheel === w) { strike(); SE.play('strike'); flash('#ffffff'); } }, 420));
    spawnParts('embers'); spawnParts('bats');
    telop('デビルモード<br>突入！！', 'devil', 1900);
  } else {
    setHub('聖', 'angel');
    modeText($('wheelMode'), '大天使降臨');
    $('wheelLegend').textContent = '全マスが天国に……？';
    SE.play('angel'); SE.play('wings', 0.35);
    flash('#ffffff'); vibrate(120);
    spawnParts('feathers'); FXC.rain(80, GOLD);
    telop('大天使<br>降臨！！', 'angel', 1050);
  }
}
function angelTwist(w, finalLayout) {
  const ov = $('wheelOv');
  ov.classList.add('twist', 'twisted');
  w.timers.push(setTimeout(() => ov.classList.remove('twist'), 1000));
  finalLayout.forEach((k, i) => { if (k === 'bighell') setSlot(i, k, true); });
  modeText($('wheelMode'), '…でも大地獄が2マス！');
  $('wheelLegend').textContent = '天国14マス・大地獄2マス';
  SE.play('scratch'); SE.play('twist', 0.12);
  flash('#ff1a3c'); shake(false); vibrate(150);
  BGM.play('tension');
}
function finishWheel(k, layout) {
  const w = wheel, ov = $('wheelOv');
  w.spinning = false; w.done = true; w.kind = layout[k];
  layout.forEach((kk, i) => setSlot(i, kk));
  const hit = $('sl-' + k); if (hit) hit.setAttribute('class', 'sl sl-' + layout[k] + ' hit');
  $('wBlur').style.opacity = '0';
  ov.classList.remove('spinning', 'final', 'omen');
  ov.classList.add('done', 'res-' + w.kind);
  setHub(HUB_RES[w.kind], 'res ' + w.kind);
  const text = { heaven: '天国！ 回避！', hell: '地獄… 2倍！', bigheaven: '大天国！押し付け！', bighell: '大地獄…3倍！！' }[w.kind];
  const res = $('wheelResult'); res.textContent = text; res.className = 'wheel-result ol go ' + w.kind;
  BGM.level(0.12, 0.05);
  const wp = relPos($('wheelWrap'));
  if (w.kind === 'heaven') {
    SE.play('heaven'); flash('#ffffff'); vibrate(80);
    FXC.burst(wp.x, wp.y, 100, { colors: GOLD, star: true, speed: 14 }); FXC.rain(40, GOLD);
  } else if (w.kind === 'bigheaven') {
    SE.play('bigheaven'); flash('#ffffff'); vibrate([80, 60, 80]);
    FXC.burst(wp.x, wp.y, 150, { speed: 16, star: true }); FXC.rain(110);
    telop('大天国！！', 'angel', 1600);
  } else if (w.kind === 'hell') {
    SE.play('hell'); flash('#e8233f'); vibrate([60, 140, 300]);
    w.timers.push(setTimeout(() => { if (wheel === w) { flash('#ff1a3c'); shake(true); } }, 200));
    if (w.mode === 'normal') spawnParts('embers');
  } else {
    ov.classList.add('black');
    SE.play('bighell'); vibrate([300, 100, 300, 100, 500]);
    w.timers.push(setTimeout(() => {
      if (wheel !== w) return;
      ov.classList.remove('black');
      crack(); strike(); flash('#ff1a3c'); shake(true);
      if (w.mode === 'normal') spawnParts('embers');
      telop('大地獄！！', 'devil', 1700);
    }, 360));
  }
  $('wheelSpin').hidden = true;
  const pass = ticketsOf(sheet.p, 'heavenpass')[0];
  $('wheelPass').hidden = !(w.kind === 'hell' && w.mode === 'normal' && pass);
  $('wheelOk').hidden = false;
  $('wheelOk').focus({ preventScroll: true });
}
function usePass() {
  const w = wheel;
  const pass = w && ticketsOf(sheet.p, 'heavenpass')[0];
  if (!pass || w.kind !== 'hell') return;
  w.kind = 'heaven'; w.passUid = pass.uid;
  const ov = $('wheelOv');
  ov.classList.remove('res-hell'); ov.classList.add('res-heaven');
  $('wParts').innerHTML = '';
  setHub('天', 'res heaven');
  const res = $('wheelResult'); res.textContent = '天国パスで回避！'; res.className = 'wheel-result ol go heaven';
  $('wheelPass').hidden = true;
  SE.play('ticket'); SE.play('heaven', 0.2); flash('#ffffff');
  const wp = relPos($('wheelWrap')); FXC.burst(wp.x, wp.y, 90, { colors: GOLD, star: true, speed: 14 });
}
function leaveWheel() {
  if (wheel) { if (wheel.raf) cancelAnimationFrame(wheel.raf); wheel.timers.forEach(clearTimeout); }
  wheel = null;
  closeOv('wheelOv');
  BGM.play('party'); BGM.level(1, 0.3);
}
function confirmWheel() {
  if (!wheel || !wheel.done) return;
  sheet.hh = wheel.kind; sheet.hhFree = wheel.free; sheet.mode = wheel.mode === 'normal' ? null : wheel.mode; sheet.locked = true; sheet.pass = wheel.passUid;
  leaveWheel();
  if (sheet.direct && !pushPick(sheet)) { recordSheet(); if (ask) askNextLater(1500); return; }
  if (sheet.direct) { sheet.direct = false; sheet.askAfter = true; renderSheet(); openOv('sheetOv'); SE.play('pop'); }   /* 大天国: pick who it goes to first */
  else renderSheet();
  const b = $('sheetRecord'); if (b) b.focus({ preventScroll: true });
}
function cancelWheel() {
  if (!wheel || wheel.spinning || wheel.done) return;
  leaveWheel();
  if (sheet && sheet.direct) { sheet = null; if (ask) { renderAsk(); openOv('askOv'); } }
}

/* ---------- challenges: app-judged mini games — clear = avoid the drink, fail = the card's cups ---------- */
const CHAL_KINDS = ['ch_stop', 'ch_gauge', 'ch_mash', 'ch_circle', 'ch_color', 'ch_order', 'ch_hilo'];
const CHAL = {
  ch_stop: { title: 'ピタリストップ', setup: () => ({ target: (8 + Math.floor(Math.random() * 7)) / 2 }),
    rule: q => '今回の目標は <b>' + q.target.toFixed(2) + '秒</b>！<br>カウントダウンのあとタイマーが動き、<br><b>1.5秒で見えなくなる</b>。<br>誤差<b>0.3秒以内</b>で止めたらクリア', play: playStop },
  ch_gauge: { title: 'ジャストゲージ', setup: () => ({ W: 6 + Math.floor(Math.random() * 13) }),
    rule: q => '左右に動く針を<br><b>緑のゾーン</b>で止めたらクリア！<br>今回のゾーン幅は <b>' + zoneLabel(q.W) + '</b><br>チャンスは1回だけ', play: playGauge },
  ch_mash: { title: '連打チャレンジ', setup: () => ({ need: [30, 40, 50, 60, 70][Math.floor(Math.random() * 5)] }),
    rule: q => '<b>5秒</b>以内に<br><b>' + q.need + '回</b>タップしたらクリア！<br>両手の指を使ってもOK', play: playMash },
  ch_circle: { title: 'まんまるチャレンジ', rule: '指で一筆の<b>まる</b>を描く。<br>きれいさを採点して<br><b>80点以上</b>でクリア！', play: playCircle },
  ch_color: { title: '色当てチャレンジ', rule: '書いてある言葉じゃなく<br><b>文字の色</b>をタップ！<br><b>5問連続</b>正解でクリア（1問1.8秒）', play: playColor },
  ch_order: { title: '数字タッチ', rule: 'バラバラの1〜9を<br><b>順番に</b>タッチ！<br><b>3秒以内</b>でクリア<br><small>1回でも間違えたら、その場で<b>お手つき</b>アウト</small>', play: playOrder },
  ch_hilo: { title: 'ハイ&ロー', rule: 'つぎのトランプが今より<br><b>上（ハイ）</b>か<b>下（ロー）</b>か当てる！<br><b>3連続</b>正解でクリア<br><small>Aがいちばん下、Kがいちばん上。同じ数はやり直し</small>', play: c => playHilo(c) },
};
const zoneLabel = W => (W <= 8 ? 'せまい' : W <= 13 ? 'ふつう' : 'ひろい');
const INKS = [['あか', '#ff3d4f'], ['あお', '#2f8cff'], ['きいろ', '#ffd83d'], ['みどり', '#30d158']];
let chal = null;
const isChal = fx => /^ch_/.test(fx || '');
function chalTimer(fn, ms) { const c = chal; const id = setTimeout(() => { if (chal === c) fn(); }, ms); c.timers.push(id); return id; }
function chalLoop(fn) {
  const c = chal;
  const step = now => { if (chal !== c || c.state !== 'play') return; if (fn(now) !== false) c.raf = requestAnimationFrame(step); };
  c.raf = requestAnimationFrame(step);
}
function onPress(el, fn) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); fn(e); });
  el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); fn(e); } });
}
const playing = () => !!(chal && chal.state === 'play');

function openChallenge() {
  const cur = G.cur, c = cur.card;
  if (chal || !c || cur.chalDone || !isChal(c.fx)) return;
  const rolled = !CHAL[c.fx];
  chal = { p: cur.drawer, kind: rolled ? CHAL_KINDS[Math.floor(Math.random() * CHAL_KINDS.length)] : c.fx, cups: c.cups.length ? c.cups[c.cups.length - 1] : 1, state: 'intro', timers: [], raf: 0, ok: null };
  chal.q = CHAL[chal.kind].setup ? CHAL[chal.kind].setup() : {};
  useMini('chal');
  $('chalWho').innerHTML = '<span class="sh-name" style="--p:' + pc(chal.p) + '">' + esc(pname(chal.p)) + '</span> の挑戦！';
  $('chalStake').innerHTML = '<span>クリア → <b class="ok">回避</b></span><span>失敗 → <b class="ng">' + chal.cups + '杯</b></span>';
  $('chalOv').className = 'ov chal-ov';
  $('chalActs').innerHTML = '';
  openOv('chalOv');
  BGM.play('tension');
  if (rolled && !reduceMotion) rollChallenge(); else chalIntro();
}
function rollChallenge() {
  const t = $('chalTitle');
  $('chalStage').innerHTML = '<p class="cg-roll">チャレンジ抽選中…</p>';
  let i = Math.floor(Math.random() * CHAL_KINDS.length);
  const n = 16;
  let k = 0;
  const step = () => {
    t.textContent = CHAL[CHAL_KINDS[i++ % CHAL_KINDS.length]].title;
    SE.play('tick');
    if (++k < n) chalTimer(step, 55 + k * 9);
    else { chalIntro(); SE.play('go'); flash('#35e0ff'); }
  };
  step();
}
function chalIntro() {
  $('chalOv').classList.toggle('casino', chal.kind === 'ch_hilo');
  modeText($('chalTitle'), CHAL[chal.kind].title);
  const rule = CHAL[chal.kind].rule;
  $('chalStage').innerHTML = '<div class="cg-rule">' + (typeof rule === 'function' ? rule(chal.q) : rule) + '</div>';
  $('chalActs').innerHTML = '<button type="button" class="pbtn white small" data-c="cancel">やめる</button><button type="button" class="pbtn big main pulse" data-c="start">スタート！</button>';
  $('chalActs').querySelector('[data-c="start"]').focus({ preventScroll: true });
}
function startChallenge() {
  if (!chal || chal.state !== 'intro') return;
  chal.state = 'play';
  $('chalActs').innerHTML = '';
  SE.play('pop');
  CHAL[chal.kind].play($('chalStage'), chal.q);
}
function chalCountdown(then, head) {
  const st = $('chalStage');
  ['3', '2', '1', 'GO!'].forEach((s, i) => chalTimer(() => {
    st.innerHTML = (head || '') + '<div class="cg-count">' + s + '</div>';
    SE.play(s === 'GO!' ? 'go' : 'beep');
    if (s === 'GO!') chalTimer(then, 380);
  }, i * 620));
}
function chalEnd(ok, detail) {
  const c = chal;
  if (!c || c.state !== 'play') return;
  c.state = 'done'; c.ok = ok;
  if (c.raf) cancelAnimationFrame(c.raf);
  c.timers.forEach(clearTimeout); c.timers = [];
  const cur = G.cur, s = snap();
  cur.chalDone = true;
  cur.drinks.push({ kind: 'chal', snap: s, p: c.p, ok, items: ok ? [{ p: c.p, amt: 0 }] : [] });
  saveGame();
  $('chalStage').insertAdjacentHTML('beforeend', '<div class="cg-result ' + (ok ? 'ok' : 'ng') + '"><p class="cg-stamp ol">' + (ok ? 'クリア！' : '失敗…') + '</p>' +
    '<p class="cg-detail">' + esc(detail || '') + '</p><p class="cg-verdict">' + (ok ? '回避成功！ 飲まなくてOK' : esc(pname(c.p)) + 'は ' + c.cups + '杯！') + '</p></div>');
  $('chalOv').classList.add(ok ? 'win' : 'lose');
  $('chalActs').innerHTML = ok ? '<button type="button" class="pbtn big main" data-c="close">OK！</button>'
    : '<button type="button" class="pbtn big main" data-c="rec">OK！ ' + c.cups + '杯を記録</button>';
  BGM.level(0.15, 0.05);
  if (ok) {
    SE.play('bigheaven'); flash('#ffffff'); vibrate([60, 40, 60]);
    const q = relPos($('chalStage')); FXC.burst(q.x, q.y, 110, { speed: 15, star: true }); FXC.rain(50, GOLD);
  } else {
    SE.play('hell'); flash('#e8233f'); vibrate([60, 140, 300]);
    setTimeout(() => { flash('#ff1a3c'); shake(true); }, 200);
  }
  const b = $('chalActs').querySelector('.main'); if (b) b.focus({ preventScroll: true });
}
function closeChallenge(rec) {
  const c = chal;
  if (!c || c.state === 'play') return;
  if (c.raf) cancelAnimationFrame(c.raf);
  c.timers.forEach(clearTimeout);
  chal = null;
  closeOv('chalOv');
  BGM.play('party'); BGM.level(1, 0.3);
  if (c.state !== 'done') return;
  renderGame();
  if (c.ok) { floatAt(c.p, 'SAFE!', true); telop('回避成功！', 'lime', 1200); return; }
  /* a failed challenge is always recorded: as it is, or through the sheet with a special rule / ticket */
  if (rec === 'special') openSheet(c.p, { base: c.cups, owed: true, src: 'chal' });
  else autoRecord([c.p], c.cups, { src: 'chal' });
}

/* ピタリストップ: the timer hides after 1.5 s; stop within ±0.3 s of the target */
function playStop(st, q) {
  const target = q.target, goal = '<p class="cg-goal">目標 <b>' + target.toFixed(2) + '</b> 秒</p>';
  chalCountdown(() => runStop(st, target, goal), goal);
}
function runStop(st, target, goal) {
  st.innerHTML = goal + '<div class="cg-timer" id="cgTimer">0.00</div>' +
    '<p class="cg-sub" id="cgSub">1.5秒で見えなくなる！</p><button type="button" class="cg-big" id="cgBtn">ストップ！</button>';
  const el = $('cgTimer'), t0 = performance.now();
  let hidden = false;
  chalLoop(now => {
    const t = (now - t0) / 1000;
    if (t < 1.5) el.textContent = t.toFixed(2);
    else if (!hidden) { hidden = true; el.textContent = '?.??'; el.classList.add('hide'); $('cgSub').textContent = '心の中でカウント…'; SE.play('swoosh'); }
    if (t > target + 3) { chalEnd(false, '止めないまま' + (target + 3).toFixed(1) + '秒が過ぎた'); return false; }
  });
  onPress($('cgBtn'), () => {
    if (!playing()) return;
    const t = (performance.now() - t0) / 1000, diff = Math.abs(t - target);
    el.classList.remove('hide'); el.textContent = t.toFixed(2);
    chalEnd(diff <= 0.3, t.toFixed(2) + '秒（目標' + target.toFixed(2) + '秒・誤差' + diff.toFixed(2) + '秒）');
  });
}
/* ジャストゲージ: a needle sweeps back and forth; stop it inside the green zone (one shot) */
function playGauge(st, q) {
  const W = q.W, Z = 4 + Math.random() * (92 - W), P = 1.3;
  st.innerHTML = '<p class="cg-sub">緑のゾーンで止めろ！ ・ 幅 <b>' + zoneLabel(W) + '</b></p><div class="cg-gauge"><div class="cg-zone" style="left:' + Z.toFixed(1) + '%;width:' + W + '%"></div><div class="cg-needle" id="cgNeedle"></div></div>' +
    '<button type="button" class="cg-big" id="cgBtn">ストップ！</button>';
  const nd = $('cgNeedle'), t0 = performance.now();
  let pos = 0;
  chalLoop(now => {
    const t = (now - t0) / 1000, x = (t / (P / 2)) % 2;
    pos = (x < 1 ? x : 2 - x) * 100;
    nd.style.left = pos.toFixed(2) + '%';
    if (t > 10) { chalEnd(false, '10秒以内に止めなかった'); return false; }
  });
  onPress($('cgBtn'), () => {
    if (!playing()) return;
    nd.classList.add('stop');
    const ok = pos >= Z && pos <= Z + W;
    const off = Math.min(Math.abs(pos - Z), Math.abs(pos - (Z + W)));
    chalEnd(ok, ok ? (Math.abs(pos - (Z + W / 2)) < W * 0.15 ? 'ど真ん中！' : 'ゾーンに入った！') : 'ゾーンまであと' + off.toFixed(1) + '%');
  });
}
/* 連打: 40 taps within 5 s */
function playMash(st, q) {
  const need = q.need;
  chalCountdown(() => {
    const T = 5;
    st.innerHTML = '<div class="cg-num"><b id="cgN">0</b><small> / ' + need + '回</small></div><div class="cg-bar"><i id="cgBar"></i></div>' +
      '<p class="cg-sub">のこり <b id="cgLeft">5.0</b> 秒</p><button type="button" class="cg-big mash" id="cgBtn">連打！</button>';
    let n = 0;
    const t0 = performance.now();
    chalLoop(now => {
      const left = T - (now - t0) / 1000;
      $('cgLeft').textContent = Math.max(0, left).toFixed(1);
      if (left <= 0) { chalEnd(false, n + '回（あと' + (need - n) + '回）'); return false; }
    });
    onPress($('cgBtn'), () => {
      if (!playing()) return;
      n++;
      $('cgN').textContent = n; $('cgBar').style.width = Math.min(100, n / need * 100) + '%';
      if (n % 4 === 0) SE.play('tap');
      const b = $('cgBtn'); b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
      if (n >= need) chalEnd(true, 'のこり' + Math.max(0, T - (performance.now() - t0) / 1000).toFixed(1) + '秒でクリア');
    });
  });
}
/* まんまる: draw one closed stroke; score = roundness (radius spread) minus a penalty for a gap between the ends */
function playCircle(st) {
  st.innerHTML = '<p class="cg-sub" id="cgSub">指で一筆、まるを描いて！</p><canvas class="cg-canvas" id="cgCv" aria-label="まるを描くところ"></canvas>';
  const cv = $('cgCv'), box = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr);
  const cx = cv.getContext('2d');
  cx.scale(dpr, dpr); cx.lineCap = 'round'; cx.lineJoin = 'round';
  let pts = null;
  const at = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const retry = msg => { $('cgSub').textContent = msg + ' もう一回描いて！'; SE.play('buzz'); };
  const judge = P => {
    if (P.length < 12) return retry('短すぎ！');
    let mx = 0, my = 0;
    P.forEach(p => { mx += p[0]; my += p[1]; });
    mx /= P.length; my /= P.length;
    const rs = P.map(p => Math.hypot(p[0] - mx, p[1] - my));
    const R = rs.reduce((a, b) => a + b, 0) / rs.length;
    if (R < 35) return retry('小さすぎ！');
    let sweep = 0;
    for (let i = 1; i < P.length; i++) {
      let a = Math.atan2(P[i][1] - my, P[i][0] - mx) - Math.atan2(P[i - 1][1] - my, P[i - 1][0] - mx);
      while (a > Math.PI) a -= 2 * Math.PI;
      while (a < -Math.PI) a += 2 * Math.PI;
      sweep += a;
    }
    if (Math.abs(sweep) < Math.PI * 1.75) return retry('ちゃんと一周して！');
    const sd = Math.sqrt(rs.reduce((a, b) => a + (b - R) * (b - R), 0) / rs.length);
    const gap = Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) / R;
    const score = Math.max(0, Math.min(100, Math.round(100 * (1 - 3.2 * sd / R) - Math.max(0, gap - 0.35) * 25)));
    cx.setLineDash([8, 8]); cx.strokeStyle = 'rgba(21,7,51,.5)'; cx.lineWidth = 3;
    cx.beginPath(); cx.arc(mx, my, R, 0, Math.PI * 2); cx.stroke(); cx.setLineDash([]);
    chalEnd(score >= 80, score + '点（80点以上でクリア）');
  };
  cv.addEventListener('pointerdown', e => {
    if (!playing()) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    pts = [at(e)];
    cx.clearRect(0, 0, box.width, box.height);
  });
  cv.addEventListener('pointermove', e => {
    if (!pts || !playing()) return;
    const p = at(e), q = pts[pts.length - 1];
    pts.push(p);
    cx.strokeStyle = '#ff4fa3'; cx.lineWidth = 8;
    cx.beginPath(); cx.moveTo(q[0], q[1]); cx.lineTo(p[0], p[1]); cx.stroke();
  });
  const up = () => { if (!pts) return; const P = pts; pts = null; if (playing()) judge(P); };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  chalTimer(() => { if (playing()) chalEnd(false, '20秒以内に描けなかった'); }, 20000);
}
/* 色当て (Stroop): answer the ink colour, not the word; 5 in a row, 1.8 s each */
function playColor(st) {
  chalCountdown(() => {
    const N = 5, LIM = 1800;
    let q = 0, ink = 0, qT = 0;
    st.innerHTML = '<p class="cg-sub"><b id="cgQ">1</b> / ' + N + '問 ・ 文字の<b>色</b>はどれ？</p><div class="cg-word" id="cgWord"></div><div class="cg-bar thin"><i id="cgT"></i></div>' +
      '<div class="cg-choices" id="cgCh">' + INKS.map((c, i) => '<button type="button" data-i="' + i + '">' + c[0] + '</button>').join('') + '</div>';
    const next = () => {
      const w = Math.floor(Math.random() * 4);
      let k; do { k = Math.floor(Math.random() * 4); } while (k === w);
      ink = k;
      $('cgQ').textContent = q + 1;
      const el = $('cgWord');
      el.textContent = INKS[w][0]; el.style.color = INKS[k][1];
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      qT = performance.now();
    };
    next();
    chalLoop(now => {
      const left = 1 - (now - qT) / LIM;
      $('cgT').style.width = Math.max(0, left * 100) + '%';
      if (left <= 0) { chalEnd(false, (q + 1) + '問目で時間切れ（正解は「' + INKS[ink][0] + '」）'); return false; }
    });
    $('cgCh').querySelectorAll('button').forEach(b => onPress(b, () => {
      if (!playing()) return;
      const i = Number(b.dataset.i);
      if (i !== ink) { chalEnd(false, (q + 1) + '問目で「' + INKS[i][0] + '」（正解は「' + INKS[ink][0] + '」）'); return; }
      q++;
      SE.play('select');
      if (q >= N) { chalEnd(true, N + '問連続正解！'); return; }
      next();
    }));
  });
}
/* 数字タッチ: tap 1..9 in order within 3 s; one wrong tap is an instant out */
function playOrder(st) {
  chalCountdown(() => {
    const T = 3, nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    let want = 1;
    st.innerHTML = '<p class="cg-sub">のこり <b id="cgLeft">3.0</b> 秒 ・ 次は <b id="cgNext">1</b></p><div class="cg-grid" id="cgGrid">' +
      nums.map(n => '<button type="button" data-n="' + n + '">' + n + '</button>').join('') + '</div>';
    const t0 = performance.now();
    let out = false;
    chalLoop(now => {
      if (out) return false;
      const left = T - (now - t0) / 1000;
      $('cgLeft').textContent = Math.max(0, left).toFixed(1);
      if (left <= 0) { chalEnd(false, (want - 1) + '個まで（あと' + (10 - want) + '個）'); return false; }
    });
    $('cgGrid').querySelectorAll('button').forEach(b => onPress(b, () => {
      if (!playing() || b.disabled || out) return;
      const n = Number(b.dataset.n);
      if (n !== want) {
        out = true;
        b.classList.add('miss');
        const right = $('cgGrid').querySelector('[data-n="' + want + '"]'); if (right) right.classList.add('hint');
        st.insertAdjacentHTML('beforeend', '<div class="cg-otetsuki" id="cgOut"><span class="ol">お手つき！</span></div>');
        SE.play('bubuu'); flash('#ff1a3c'); vibrate([80, 60, 160]);
        chalTimer(() => { const o = $('cgOut'); if (o) o.remove(); chalEnd(false, '「' + n + '」を押してお手つき（正解は「' + want + '」）'); }, 1100);
        return;
      }
      b.classList.add('ok'); b.disabled = true; want++;
      SE.play('select');
      if (want > 9) { chalEnd(true, ((performance.now() - t0) / 1000).toFixed(2) + '秒でクリア'); return; }
      $('cgNext').textContent = want;
    }));
  });
}

/* ハイ&ロー: casino table, 3D card flips, three-in-a-row lamps. Equal ranks are a push (draw again). */
const SUIT_PATH = {
  s: 'M50 6C50 6 8 42 8 63c0 16 16 25 31 17-3 9-7 15-13 19h48c-6-4-10-10-13-19 15 8 31-1 31-17C92 42 50 6 50 6z',
  h: 'M50 92C50 92 7 62 7 33 7 17 19 7 32 7c9 0 15 6 18 13 3-7 9-13 18-13 13 0 25 10 25 26 0 29-43 59-43 59z',
  d: 'M50 4L87 50 50 96 13 50z',
  c: 'M32 58a18 18 0 1 1 18-26 18 18 0 1 1 18 26 18 18 0 1 1-12 20l8 18H36l8-18a18 18 0 1 1-12-20z',
};
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const suitSvg = (k, cls) => '<svg class="' + cls + '" viewBox="0 0 100 100" aria-hidden="true"><path d="' + SUIT_PATH[k] + '"/></svg>';
function pcardFace(c) {
  const r = RANKS[c.r - 1], red = c.s === 'h' || c.s === 'd';
  return '<div class="pc-face' + (red ? ' red' : '') + '"><span class="pc-i tl"><b>' + r + '</b>' + suitSvg(c.s, 'pc-s') + '</span>' +
    '<span class="pc-mid"><b>' + r + '</b>' + suitSvg(c.s, 'pc-big') + '</span><span class="pc-i br"><b>' + r + '</b>' + suitSvg(c.s, 'pc-s') + '</span></div>';
}
const pcardBack = () => '<div class="pc-back"><span>酒</span></div>';
const flipCard = (id, c, open) => '<div class="flip' + (open ? ' open' : '') + '" id="' + id + '"><div class="flip-in"><div class="flip-b">' + pcardBack() + '</div><div class="flip-f">' + (c ? pcardFace(c) : '') + '</div></div></div>';
const rankName = c => RANKS[c.r - 1];
function playHilo(st) {
  const deck52 = shuffle([].concat(...['s', 'h', 'd', 'c'].map(s => RANKS.map((_, i) => ({ r: i + 1, s })))));
  let cur = deck52.pop(), streak = 0, busy = false;
  const NEED = 3;
  st.innerHTML = '<div class="hl-wrap"><div class="hl-lamps" id="hlLamps">' + '<i></i>'.repeat(NEED) + '</div>' +
    '<div class="hl-row"><div class="hl-slot"><span class="hl-tag">いま</span><div class="hl-card" id="hlCurBox">' + flipCard('hlCur', cur, true) + '</div></div>' +
    '<div class="hl-vs">VS</div>' +
    '<div class="hl-slot"><span class="hl-tag">つぎ</span><div class="hl-card" id="hlNextBox">' + flipCard('hlNext', null, false) + '</div></div></div>' +
    '<p class="hl-msg" id="hlMsg">つぎのカードは<br><b>上</b>か<b>下</b>か？</p></div>' +
    '<div class="hl-btns"><button type="button" class="hl-btn hi" data-h="1"><span class="ar">▲</span>ハイ<small>上</small></button>' +
    '<button type="button" class="hl-btn lo" data-h="-1"><span class="ar">▼</span>ロー<small>下</small></button></div>';
  SE.play('deal');
  const msg = h => { const m = $('hlMsg'); m.innerHTML = h; m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop'); };
  const btns = () => st.querySelectorAll('.hl-btn');
  const lock = on => btns().forEach(b => { b.disabled = on; if (!on) b.classList.remove('picked'); });
  const advance = next => chalTimer(() => {
    cur = next;
    $('hlCurBox').innerHTML = flipCard('hlCur', cur, true);
    $('hlNextBox').innerHTML = flipCard('hlNext', null, false);
    $('hlCurBox').firstElementChild.classList.add('slide');
    $('hlNextBox').firstElementChild.classList.add('deal');
    SE.play('deal');
    msg(streak ? '<b>' + streak + '連続</b>正解中！ あと' + (NEED - streak) + '回<br>つぎは上？下？' : 'もう一回！<br>つぎは上？下？');
    busy = false; lock(false);
  }, 900);
  const guess = (dir, btn) => {
    if (!playing() || busy) return;
    busy = true; lock(true); btn.classList.add('picked');
    if (!deck52.length) deck52.push(...shuffle([].concat(...['s', 'h', 'd', 'c'].map(s => RANKS.map((_, i) => ({ r: i + 1, s }))))));
    const next = deck52.pop();
    const box = $('hlNext');
    box.classList.add('suspense');
    msg(dir > 0 ? '<b>ハイ</b>で勝負…！' : '<b>ロー</b>で勝負…！');
    SE.play('roll');
    chalTimer(() => {
      box.classList.remove('suspense');
      box.querySelector('.flip-f').innerHTML = pcardFace(next);
      box.classList.add('open');
      SE.play('flip');
      chalTimer(() => {
        if (next.r === cur.r) { box.classList.add('push'); msg('同じ <b>' + rankName(next) + '</b>！<br>引き分けでやり直し'); SE.play('poof'); advance(next); return; }
        const ok = dir > 0 ? next.r > cur.r : next.r < cur.r;
        if (!ok) {
          box.classList.add('lose'); msg('ハズレ…');
          chalTimer(() => chalEnd(false, rankName(cur) + ' → ' + rankName(next) + '（' + (dir > 0 ? 'ハイ' : 'ロー') + 'を選んだ）'), 700);
          return;
        }
        streak++;
        const lamp = $('hlLamps').children[streak - 1]; if (lamp) lamp.classList.add('on');
        box.classList.add('win'); msg('正解！');
        SE.play('ding');
        const q = relPos(box); FXC.burst(q.x, q.y, 36, { colors: GOLD, star: true, speed: 9 });
        if (streak >= NEED) { chalTimer(() => chalEnd(true, NEED + '連続正解！（最後は' + rankName(cur) + ' → ' + rankName(next) + '）'), 750); return; }
        advance(next);
      }, 520);
    }, 850);
  };
  btns().forEach(b => onPress(b, () => guess(Number(b.dataset.h), b)));
}

/* ---------- 爆弾パス回し: topic draw, ignite, pass clockwise; a hidden 12–40 s fuse; whoever holds it at the blast drinks ---------- */
const BOMB_TOPICS = ['果物の名前', '野菜の名前', '動物の名前', '魚の名前', '鳥の名前', '国の名前', '都道府県', '山手線の駅', 'お酒の種類', '居酒屋のおつまみ',
  'コンビニで買えるもの', '赤いもの', '白いもの', '丸いもの', '冷たいもの', '甘いもの', 'キッチンにあるもの', '学校にあるもの', '夏といえば', '冬といえば',
  'スポーツ', '楽器', '乗り物', 'お菓子', '寿司ネタ', 'ラーメンの具', '色の名前', '花の名前', '職業', '体の部位', '家電', '世界の首都',
  '「あ」から始まる言葉', '「か」から始まる言葉', 'カタカナ3文字の言葉', 'ゆるキャラ・マスコット'];
const BOMB_SVG = '<svg class="bm-svg" viewBox="0 0 220 230" aria-hidden="true">' +
  '<defs><radialGradient id="bmBody" cx="36%" cy="32%" r="72%"><stop offset="0" stop-color="#77739a"/><stop offset=".38" stop-color="#2c2745"/><stop offset="1" stop-color="#0b0816"/></radialGradient></defs>' +
  '<path class="bm-fuse-bg" d="M128 62C140 36 160 40 172 24S196 10 206 6"/>' +
  '<path class="bm-fuse" id="bmFuse" d="M128 62C140 36 160 40 172 24S196 10 206 6"/>' +
  '<rect x="108" y="50" width="34" height="26" rx="5" transform="rotate(32 125 63)" fill="#3d3858" stroke="#150733" stroke-width="6"/>' +
  '<ellipse cx="104" cy="222" rx="70" ry="8" fill="rgba(0,0,0,.35)"/>' +
  '<circle cx="104" cy="140" r="78" fill="url(#bmBody)" stroke="#150733" stroke-width="7"/>' +
  '<ellipse cx="74" cy="104" rx="20" ry="11" fill="#fff" opacity=".35" transform="rotate(-35 74 104)"/>' +
  '<g><path d="M62 126l30 10M146 126l-30 10" stroke="#fff" stroke-width="7" stroke-linecap="round"/>' +
  '<ellipse cx="80" cy="146" rx="12" ry="14" fill="#fff"/><ellipse cx="128" cy="146" rx="12" ry="14" fill="#fff"/>' +
  '<circle cx="83" cy="149" r="6" fill="#150733"/><circle cx="125" cy="149" r="6" fill="#150733"/>' +
  '<path d="M84 180q20-12 40 0" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round"/></g>' +
  '</svg>';
/* the spark rides the fuse as its own HTML layer (its flicker / spin never forces the bomb SVG to re-draw) */
const BOMB_SPARK = '<i class="bm-spk" id="bmSpk"><svg viewBox="-22 -22 44 44" aria-hidden="true"><path d="M0-20V20M-20 0H20M-14-14L14 14M-14 14L14-14"/></svg></i>';
let bomb = null;
function bombTimer(fn, ms) { const b = bomb; const id = setTimeout(() => { if (bomb === b) fn(); }, ms); b.timers.push(id); return id; }
function openBomb() {
  const cur = G.cur, c = cur.card;
  if (bomb || chal || !c || c.fx !== 'bomb' || cur.bombDone) return;
  const n = G.players.length;
  useMini('bomb');
  bomb = { holder: cur.drawer, n, cups: c.cups.length ? c.cups[c.cups.length - 1] : 1, state: 'intro', timers: [], raf: 0, passes: 0, topic: BOMB_TOPICS[Math.floor(Math.random() * BOMB_TOPICS.length)], lockUntil: 0 };
  const ov = $('bombOv');
  ov.className = 'ov bomb-ov';
  $('bombStage').innerHTML = '<div class="bm-hero"><i class="bm-glow"></i>' + BOMB_SVG + BOMB_SPARK + '</div>';
  $('bombTop').innerHTML = '<h2 class="bm-title ol" id="bombTitle">爆弾パス回し</h2><p class="bm-rule">お題に合うものを1つ言ってから<b>パス</b>！ 左隣へ回す<br>爆発したときに持っていた人が <b>' + amtTxt(bomb.cups) + '</b></p>';
  $('bombBottom').innerHTML = '<p class="bm-topic" id="bombTopic">お題を抽選中…</p><div class="bm-acts"><button type="button" class="pbtn white small" data-b="cancel">やめる</button><button type="button" class="pbtn big main" data-b="ignite" disabled>点火！</button></div>';
  openOv('bombOv');
  BGM.play('tension');
  SE.play('pop');
  let k = 0;
  const roll = () => {
    const t = $('bombTopic');
    if (++k < 14 && !reduceMotion) { t.innerHTML = 'お題：<b>' + esc(BOMB_TOPICS[Math.floor(Math.random() * BOMB_TOPICS.length)]) + '</b>'; SE.play('tick'); bombTimer(roll, 50 + k * 10); return; }
    t.innerHTML = 'お題：<b>' + esc(bomb.topic) + '</b>'; t.classList.add('set'); SE.play('go');
    const ig = $('bombBottom').querySelector('[data-b="ignite"]'); ig.disabled = false; ig.classList.add('pulse'); ig.focus({ preventScroll: true });
  };
  roll();
}
function bombHolderHTML() {
  const h = bomb.holder, nx = (h + 1) % bomb.n;
  return '<p class="bm-now">いま持っているのは</p><p class="bm-name" style="--p:' + pc(h) + '">' + esc(pname(h)) + '</p>' +
    '<p class="bm-meta"><span class="bm-topic-s">お題：<b>' + esc(bomb.topic) + '</b></span><span>パス <b id="bombPasses">' + bomb.passes + '</b>回</span></p>';
}
function igniteBomb() {
  const b = bomb;
  if (!b || b.state !== 'intro') return;
  b.state = 'play';
  b.T = 12 + Math.floor(Math.random() * 281) / 10;
  b.t0 = performance.now();
  b.flares = [0.25, 0.55, 0.8].map(f => f * b.T + (Math.random() - 0.5) * 3).filter(x => x > 3 && x < b.T - 1.5);
  const ov = $('bombOv');
  ov.classList.add('lit');
  $('bombTop').innerHTML = '<div class="bm-holder" id="bombHolder">' + bombHolderHTML() + '</div><button type="button" class="bm-abort" data-b="abort">中断</button>';
  $('bombBottom').innerHTML = '<button type="button" class="bm-pass" id="bombPass"><span class="bm-pass-t">言えた！ パス</span><span class="bm-pass-n" id="bombNext">▶ ' + esc(pname((b.holder + 1) % b.n)) + 'へ</span><i class="bm-cool" id="bombCool"></i></button>';
  onPress($('bombPass'), passBomb);
  SE.play('ignite'); flash('#ffb13b'); vibrate(80);
  telop('点火！！', 'red', 1000);
  const fuse = $('bmFuse'), spark = $('bmSpk'), total = fuse.getTotalLength();
  const svg = ov.querySelector('.bm-svg');
  let nextTick = 0, tickN = 0, tier = -1, lastVis = 2;
  /* per frame this only reads the clock: the fuse is redrawn ~5 times a second (a step of well under 1px),
     and every other effect is a class change or a transform animation the compositor runs on its own */
  const frame = now => {
    if (bomb !== b || b.state !== 'play') return;
    const t = (now - b.t0) / 1000;
    if (t >= b.T) { explodeBomb(); return; }
    b.raf = requestAnimationFrame(frame);
    try { bombFrame(t, now); } catch (_) { /* one bad frame must never stop the fuse */ }
  };
  const bombFrame = (t, now) => {
    const nt = Math.min(5, Math.floor(t / 6));
    if (nt !== tier) { if (tier >= 0) ov.classList.remove('heat' + tier); tier = nt; ov.classList.add('heat' + tier); }
    const vis = Math.max(0.06, 1 - t / 44);
    if (lastVis - vis >= 0.004) {
      lastVis = vis;
      fuse.style.strokeDasharray = (total * vis).toFixed(1) + ' ' + total.toFixed(1);
      const pt = fuse.getPointAtLength(total * vis);
      spark.style.left = (pt.x / 2.2).toFixed(2) + '%';
      spark.style.top = (pt.y / 2.3).toFixed(2) + '%';
    }
    if (now >= nextTick) {
      const iv = Math.max(0.2, 0.72 - t * 0.014);
      nextTick = now + iv * 1000;
      SE.play(tickN++ % 2 ? 'tock' : 'tick2');
      if (!reduceMotion && svg.animate) {
        const s = tier >= 3 ? 1.11 : 1.05;
        try { b.beat = svg.animate([{ transform: 'scale(1)' }, { transform: 'scale(' + s + ')', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' }); } catch (_) { /* ignore */ }
      }
    }
    if (b.flares.length && t >= b.flares[0]) {
      b.flares.shift();
      ov.classList.add('flare');
      bombTimer(() => ov.classList.remove('flare'), 650);
      SE.play('hiss'); vibrate(40);
    }
  };
  b.raf = requestAnimationFrame(frame);
}
function passBomb() {
  const b = bomb;
  if (!b || b.state !== 'play' || performance.now() < b.lockUntil) return;
  b.holder = (b.holder + 1) % b.n; b.passes++;
  b.lockUntil = performance.now() + 700;
  const hd = $('bombHolder');
  hd.classList.add('in');           /* the freshly inserted name plays its slide-in on its own — no forced re-layout */
  hd.innerHTML = bombHolderHTML();
  $('bombNext').textContent = '▶ ' + pname((b.holder + 1) % b.n) + 'へ';
  const cool = $('bombCool');
  if (cool && cool.animate) { try { cool.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: 700, easing: 'linear' }); } catch (_) { /* ignore */ } }
  SE.play('pass'); vibrate(25);
}
function explodeBomb() {
  const b = bomb;
  if (!b || b.state !== 'play') return;
  b.state = 'done';
  if (b.raf) cancelAnimationFrame(b.raf);
  if (b.beat) { try { b.beat.cancel(); } catch (_) { /* ignore */ } }
  const cur = G.cur;
  try { cur.drinks.push({ kind: 'bomb', snap: snap(), p: b.holder, items: [] }); } catch (_) { /* ignore */ }
  cur.bombDone = true;
  saveGame();
  /* the result (who drinks + the buttons) comes first, so nothing below can ever leave the screen without a way out */
  bombTimer(() => {
    $('bombTop').innerHTML = '<p class="bm-now">爆発したとき持っていたのは…</p><p class="bm-name loser charred" style="--p:' + pc(b.holder) + '">' + esc(pname(b.holder)) + '<i class="bm-wisp"></i><i class="bm-wisp w2"></i></p>' +
      '<p class="bm-verdict ol">' + amtTxt(b.cups) + '！</p><p class="bm-meta"><span>パス ' + b.passes + '回</span><span>' + b.T.toFixed(1) + '秒で爆発</span></p>';
    $('bombBottom').innerHTML = '<div class="bm-acts late"><button type="button" class="pbtn big main" data-b="rec">' + recLabel(amtTxt(b.cups)) + '</button></div>';
    $('bombTop').insertAdjacentHTML('beforeend', '<i class="bm-smokeveil" aria-hidden="true"></i>');
    b.resultAt = performance.now(); b.recGuard = 1300;   /* the button fades in once the hanko has landed */
    SE.play('sizzle');
    bombTimer(() => { SE.play('loseBomb'); loseStamp('bombOv', [b.holder]); }, 900);
  }, 2000);
  const ov = $('bombOv');
  ov.classList.remove('lit', 'heat0', 'heat1', 'heat2', 'heat3', 'heat4', 'heat5', 'flare');
  ov.classList.add('boom');
  $('bombBottom').innerHTML = '';
  const fx = (name, fn) => { try { fn(); } catch (_) { /* an effect failing must never hold up the result */ } };
  fx('bgm', () => BGM.level(0, 0.02));
  const st = $('bombStage');
  fx('blast', () => st.insertAdjacentHTML('beforeend', '<div class="bm-blast" aria-hidden="true"><svg viewBox="-100 -100 200 200"><polygon class="bm-star o" points="' + starPts(16, 96, 52) + '"/><polygon class="bm-star y" points="' + starPts(12, 70, 34) + '"/><circle r="24" fill="#fff"/></svg>' +
    '<i class="bm-ring"></i><i class="bm-ring r2"></i>' + Array.from({ length: 6 }, (_, i) => '<i class="bm-smoke" style="--a:' + (i * 60 + Math.random() * 20) + 'deg;--d:' + (60 + Math.random() * 60).toFixed(0) + 'px;--s:' + (0.8 + Math.random() * 0.8).toFixed(2) + '"></i>').join('') + '</div>'));
  fx('se', () => SE.play('boom'));
  fx('flash', () => { flash('#ffffff'); bombTimer(() => flash('#ff8b2b'), 120); });
  fx('shake', () => {
    if (reduceMotion) return;
    const box = ov.querySelector('.bomb-box');
    if (box) { box.classList.remove('shk'); void box.offsetWidth; box.classList.add('shk'); bombTimer(() => box.classList.remove('shk'), 1050); }
  });
  fx('vibrate', () => vibrate([400, 100, 300]));
  fx('burst', () => { const q = relPos(st); FXC.burst(q.x, q.y, 90, { colors: ['#ff3d1f', '#ffb13b', '#ffe066', '#ffffff', '#3a3450'], speed: 22, spread: Math.PI * 2 }); });
  fx('telop', () => telop('ドカーン！！', 'devil', 1500));
}
function starPts(n, R, r) { const a = []; for (let i = 0; i < n * 2; i++) { const rr = i % 2 ? r : R * (0.8 + Math.random() * 0.25), t = i * Math.PI / n; a.push((Math.cos(t) * rr).toFixed(1) + ',' + (Math.sin(t) * rr).toFixed(1)); } return a.join(' '); }
function closeBomb(rec) {
  const b = bomb;
  if (!b) return;
  clearVerdict('bombOv');
  if (b.raf) cancelAnimationFrame(b.raf);
  b.timers.forEach(clearTimeout);
  bomb = null;
  closeOv('bombOv');
  BGM.play('party'); BGM.level(1, 0.3);
  if (G && G.practice) { practiceEnd(); return; }
  if (b.state !== 'done') return;
  if (isMini()) { miniRecord([b.holder], b.cups); return; }
  renderGame();
  if (rec === 'special') openSheet(b.holder, { base: b.cups, owed: true, src: 'bomb' });
  else autoRecord([b.holder], b.cups, { src: 'bomb' });
}

/* ---------- card timer: 「30秒」「10秒で」… get a countdown; 「10秒ストップ」 gets a hidden-stopwatch duel ---------- */
let timer = null;
function tmLater(fn, ms) { const T = timer; const id = setTimeout(() => { if (timer === T) fn(); }, ms); T.timers.push(id); return id; }
function stopTimerWork(T) {
  if (T.raf) cancelAnimationFrame(T.raf);
  T.raf = 0;
  T.timers.forEach(clearTimeout); T.timers = [];
  if (T.anim) { try { T.anim.cancel(); } catch (_) { /* ignore */ } T.anim = null; }
}
function timerTag(c) {
  const tm = timerOf(c);
  return tm ? '<span class="gc-dur tm">' + (tm.stop ? 'ストップ対決' : 'タイマー ' + fmtSec(tm.sec)) + '</span>' : '';
}
/* the people the card names, in the order it names them (at most two); nobody named = the drawer */
function timerPlayers(c) {
  const out = [];
  (String(c.text).match(TAG_RE) || []).forEach(t => { const i = G.cur.names[t.slice(1, -1)]; if (i != null && !out.includes(i)) out.push(i); });
  if (!out.length) out.push(G.cur.drawer);
  return out.slice(0, 2);
}
function openTimer() {
  const c = G.cur.card, tm = timerOf(c);
  if (timer || !tm) return;
  useMini('timer');
  timer = { mode: tm.stop ? 'stop' : 'count', sec: tm.sec, cups: c.cups.length ? c.cups[0] : 1, timers: [], raf: 0, anim: null, state: 'ready', guard: 0 };
  $('tmHead').innerHTML = '<h2 class="tm-title ol" id="tmTitle"><span class="tm-mark" style="--c:' + colorVar(c.color) + '">' + esc(c.mark) + '</span>' +
      (tm.stop ? fmtSec(tm.sec) + 'ストップ対決' : fmtSec(tm.sec) + 'タイマー') + '</h2>' +
    '<p class="tm-card">' + fillGame(c.text) + '</p>';
  openOv('timerOv');
  BGM.play('tension'); BGM.level(0.6, 0.3);
  SE.play('pop');
  if (timer.mode === 'stop') swSetup(); else cdReady();
}
function closeTimer() {
  const T = timer;
  if (!T) return;
  clearVerdict('timerOv');
  const ran = T.mode === 'count' && (T.state === 'over' || T.state === 'stopped');
  stopTimerWork(T);
  timer = null;
  closeOv('timerOv');
  BGM.play('party'); BGM.level(1, 0.3);
  if (G && G.practice) { practiceEnd(); return; }
  if (ran && needsPick()) setTimeout(() => { if (screen === 'game' && needsPick() && noOv()) openDecide(); }, 300);
}
function tmState(cls) { $('timerOv').className = 'ov timer-ov' + (timer && timer.mode === 'stop' ? ' swmode' : '') + (cls ? ' ' + cls : ''); }
function tmActs(h, focus) {
  const a = $('tmActs');
  a.innerHTML = h;
  const f = focus === false ? null : a.querySelector('.main') || a.querySelector('button');
  if (f) f.focus({ preventScroll: true });
}
function tmPop(el) {
  if (!el || !el.animate || reduceMotion) return;
  try { el.animate([{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 280, easing: 'cubic-bezier(.2,1.4,.4,1)' }); } catch (_) { /* ignore */ }
}
const TM_DONE = '<button type="button" class="pbtn white small" data-tm="again">もう一回</button><button type="button" class="pbtn big main" data-tm="close">OK！</button>';

/* countdown: 3-2-1, then a ring that empties, a clock tick every second, red "hurry" for the last seconds, a buzzer at 0 */
function cdReady() {
  const T = timer;
  stopTimerWork(T);
  T.state = 'ready'; T.hurry = false;
  tmState('');
  $('tmStage').innerHTML = '<div class="tm-ring"><svg viewBox="0 0 200 200" aria-hidden="true"><circle class="tm-track" cx="100" cy="100" r="84"/><circle class="tm-arc" id="tmArc" cx="100" cy="100" r="84" pathLength="100"/></svg>' +
    '<div class="tm-center"><b class="tm-num" id="tmNum">' + T.sec + '</b><span class="tm-unit" id="tmUnit">秒</span></div></div>' +
    '<p class="tm-sub" id="tmSub">準備ができたら <b>スタート</b>！</p>';
  tmActs('<button type="button" class="pbtn white small" data-tm="close">閉じる</button><button type="button" class="pbtn big main pulse" data-tm="start">スタート！</button>');
}
function cdStart() {
  const T = timer;
  if (!T || T.state !== 'ready') return;
  T.state = 'countin';
  tmActs('<button type="button" class="pbtn white small" data-tm="cancel">やめる</button>', false);
  $('tmSub').textContent = 'よーい…';
  const num = $('tmNum');
  $('tmUnit').textContent = '';
  ['3', '2', '1'].forEach((s, i) => tmLater(() => { num.textContent = s; tmPop(num); SE.play('beep'); }, i * 650));
  tmLater(cdRun, 3 * 650);
}
function cdRun() {
  const T = timer;
  T.state = 'run';
  T.t0 = performance.now(); T.end = T.t0 + T.sec * 1000;
  T.hurryAt = Math.min(5, Math.max(3, Math.round(T.sec * 0.3)));
  tmState('run');
  const num = $('tmNum'), arc = $('tmArc');
  num.textContent = String(T.sec);
  $('tmUnit').textContent = '秒';
  $('tmSub').innerHTML = '<b>スタート！</b>';
  tmActs('<button type="button" class="pbtn big white main" data-tm="stop">ストップ</button>');
  SE.play('go'); flash('#35e0ff'); vibrate(60);
  BGM.level(0.45, 0.3);
  if (arc.animate) { try { T.anim = arc.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: 100 }], { duration: T.sec * 1000, easing: 'linear', fill: 'forwards' }); } catch (_) { T.anim = null; } }
  let lastWhole = T.sec, shown = '';
  const step = now => {
    if (timer !== T || T.state !== 'run') return;
    const left = Math.max(0, (T.end - now) / 1000);
    if (left <= 0) { cdOver(); return; }
    T.raf = requestAnimationFrame(step);
    const s = left > 3 ? String(Math.ceil(left)) : left.toFixed(1);
    if (s !== shown) { shown = s; num.textContent = s; }
    if (!T.anim) arc.style.strokeDashoffset = (100 - left / T.sec * 100).toFixed(2);
    const whole = Math.ceil(left);
    if (whole < lastWhole) {
      lastWhole = whole;
      if (whole <= T.hurryAt) {
        if (!T.hurry) { T.hurry = true; tmState('run hurry'); $('tmSub').innerHTML = 'のこり <b>' + T.hurryAt + '</b> 秒！'; BGM.level(0.2, 0.2); }
        SE.play('hurry'); tmPop(num);
        if (whole <= 3) vibrate(25);
      } else SE.play(whole % 2 ? 'tock' : 'tick2');
    }
  };
  T.raf = requestAnimationFrame(step);
}
function cdOver() {
  const T = timer;
  T.state = 'over';
  if (T.raf) cancelAnimationFrame(T.raf);
  T.guard = performance.now() + 600;   /* a late tap on ストップ must not land on the new buttons */
  tmState('over');
  $('tmNum').textContent = '0';
  $('tmStage').querySelector('.tm-ring').insertAdjacentHTML('beforeend', '<p class="tm-stamp ol">タイムアップ！</p>');
  $('tmSub').innerHTML = '<b>時間切れ！</b>';
  SE.play('timeup'); flash('#ff1a3c'); vibrate([200, 80, 300]);
  BGM.level(0.12, 0.05);
  const box = $('timerOv').querySelector('.tm-box');
  if (box && !reduceMotion) { box.classList.remove('shk'); void box.offsetWidth; box.classList.add('shk'); tmLater(() => box.classList.remove('shk'), 1050); }
  tmActs(TM_DONE);
}
function cdStop() {
  const T = timer;
  if (!T || T.state !== 'run') return;
  const now = performance.now(), left = Math.max(0, (T.end - now) / 1000), used = (now - T.t0) / 1000;
  T.state = 'stopped';
  if (T.raf) cancelAnimationFrame(T.raf);
  if (T.anim) { try { T.anim.pause(); } catch (_) { /* ignore */ } }
  T.guard = now + 500;
  tmState('stopped');
  $('tmNum').textContent = left.toFixed(1);
  $('tmSub').innerHTML = 'ストップ！ <b>' + used.toFixed(1) + '</b>秒で止めた（のこり' + left.toFixed(1) + '秒）';
  SE.play('ding'); BGM.level(0.6, 0.3);
  tmActs(TM_DONE);
}

/* 「N秒ストップ」: each player starts and stops a stopwatch without seeing it; both times are revealed together, farthest from N drinks */
function swSetup() {
  const T = timer;
  stopTimerWork(T);
  const n = G.players.length, d = G.cur.drawer;
  T.ps = isMini() ? Array.from({ length: n }, (_, k) => (d + k) % n) : timerPlayers(G.cur.card); T.times = []; T.k = 0; T.loser = null; T.losers = null; T.state = 'ready';
  tmState(T.ps.length > 2 ? 'swgroup' : '');
  $('tmStage').innerHTML = (T.ps.length > 2
    ? '<div class="cc-list sw-list' + (T.ps.length > 4 ? ' two' : '') + '">' + T.ps.map((p, i) => '<div class="cc-row sw-r" id="swP' + i + '" style="--p:' + pc(p) + '"><span class="cc-nm">' + esc(pname(p)) + '</span>' +
      '<span class="sw-rv"><b class="sw-time" id="swT' + i + '">--.--</b><span class="sw-diff" id="swD' + i + '"></span></span></div>').join('') + '</div>'
    : '<div class="sw-row">' + T.ps.map((p, i) => (i ? '<span class="sw-vs ol">VS</span>' : '') +
      '<div class="sw-p" id="swP' + i + '" style="--p:' + pc(p) + '"><span class="sw-name">' + esc(pname(p)) + '</span><b class="sw-time" id="swT' + i + '">--.--</b><span class="sw-diff" id="swD' + i + '"></span></div>').join('') + '</div>') +
    '<p class="tm-sub" id="tmSub"></p><button type="button" class="cg-big sw-btn" id="swBtn">スタート</button>';
  onPress($('swBtn'), swPress);
  tmActs('<button type="button" class="pbtn white small" data-tm="close">やめる</button>', false);
  swTurn();
}
function swTurn() {
  const T = timer, i = T.k;
  T.state = 'ready';
  T.ps.forEach((_, j) => { const el = $('swP' + j); el.classList.toggle('now', j === i); el.classList.toggle('wait', j > i); });
  $('tmSub').innerHTML = '<b>' + esc(pname(T.ps[i])) + '</b> の番！<br>画面を見ずに、' + fmtSec(T.sec) + 'だと思ったらストップ';
  const b = $('swBtn');
  b.textContent = 'スタート'; b.classList.remove('run'); b.disabled = false;
  b.focus({ preventScroll: true });
}
function swPress() {
  const T = timer;
  if (!T || T.mode !== 'stop') return;
  const i = T.k, b = $('swBtn');
  if (T.state === 'ready') {
    T.state = 'run'; T.t0 = performance.now();
    b.textContent = 'ストップ！'; b.classList.add('run');
    $('swT' + i).textContent = '計測中'; $('swP' + i).classList.add('measuring');
    $('tmSub').innerHTML = '画面を見ないで！<br>心の中でカウント…';
    SE.play('swClick'); BGM.level(0, 0.15); vibrate(30);
    T.cap = tmLater(swPress, (T.sec * 3 + 5) * 1000);
    return;
  }
  if (T.state !== 'run') return;
  T.times[i] = (performance.now() - T.t0) / 1000;
  clearTimeout(T.cap);
  T.state = 'gap';
  $('swT' + i).textContent = '??.??';
  $('swP' + i).classList.remove('measuring');
  b.disabled = true;
  SE.play('swClack'); vibrate(30);
  if (i + 1 < T.ps.length) { T.k++; $('tmSub').innerHTML = '記録OK！<br>次の人にスマホを渡して'; tmLater(swTurn, 900); }
  else tmLater(swReveal, 600);
}
function swReveal() {
  const T = timer;
  T.state = 'reveal';
  const b = $('swBtn'); if (b) b.remove();
  T.ps.forEach((_, j) => $('swP' + j).classList.remove('now', 'wait'));
  $('tmSub').innerHTML = '<b>結果発表…！</b>';
  BGM.level(0.3, 0.2);
  SE.play('swDrum');
  const diffs = T.times.map(t => Math.abs(t - T.sec));
  const n = T.ps.length, gap = n > 2 ? 650 : 900;
  /* each time counts up to its value; the last one slowly, in a silent beat */
  const countUp = (j, ms, done) => {
    const el = $('swT' + j), t0 = performance.now(), v = T.times[j];
    el.classList.add('show', 'counting');
    const step = () => {
      if (!timer) return;
      const k = Math.min(1, (performance.now() - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = (v * e).toFixed(2);
      if (k < 1) { requestAnimationFrame(step); return; }
      el.classList.remove('counting');
      $('swD' + j).textContent = (n > 2 ? '差 ' : fmtSec(T.sec) + 'との差 ') + diffs[j].toFixed(2) + '秒';
      SE.play('swShow');
      if (done) done();
    };
    step();
  };
  for (let j = 0; j < n - 1; j++) tmLater(() => countUp(j, 500), 800 + j * gap);
  tmLater(() => {
    $('tmSub').innerHTML = '<b>' + esc(pname(T.ps[n - 1])) + '</b> は……';
    /* the room goes dark except the last time still counting up, and the line saying whose it is */
    hushBeat('timerOv', 1800, () => {}, tmLater, false, [$('swP' + (n - 1)), $('tmSub')]);
    countUp(n - 1, 1700, () => tmLater(() => swResult(diffs), 500));
  }, 800 + (n - 1) * gap);
}
function swResult(diffs) {
  const T = timer;
  T.state = 'done';
  T.guard = performance.now() + 500;
  if (T.ps.length < 2) {
    $('tmSub').innerHTML = fmtSec(T.sec) + 'との差 <b>' + diffs[0].toFixed(2) + '</b>秒';
    SE.play(diffs[0] <= 0.3 ? 'bigheaven' : 'ding');
    tmActs(TM_DONE);
    return;
  }
  if (T.ps.length > 2) {
    const ds = diffs.map(x => Math.round(x * 100)), mx = Math.max.apply(null, ds);
    const lj = T.ps.map((_, j) => j).filter(j => ds[j] === mx);
    T.ps.forEach((_, j) => $('swP' + j).classList.add(lj.includes(j) ? 'lose' : 'win', lj.includes(j) ? 'l-spot' : 'dimmed'));
    SE.play('loseStop'); flash('#e8233f'); vibrate([60, 40, 60]);
    T.guard = performance.now() + 1400;
    tmLater(() => loseStamp('timerOv', lj.map(j => T.ps[j])), 160);
    if (lj.length === 1) {
      T.loser = T.ps[lj[0]];
      $('tmSub').innerHTML = 'いちばん遠かった <b>' + esc(pname(T.loser)) + '</b> の負け！ ' + amtTxt(T.cups);
      tmActs('<button type="button" class="pbtn big main" data-tm="rec">' + recLabel(amtTxt(T.cups)) + '</button>');
    } else {
      T.losers = lj.map(j => T.ps[j]);
      $('tmSub').innerHTML = 'まさかの同じ差！ ' + T.losers.map(p => '<b>' + esc(pname(p)) + '</b>').join('・') + ' の負け！ ' + amtTxt(T.cups) + 'ずつ';
      tmActs('<button type="button" class="pbtn big main" data-tm="multi">OK！ ' + T.losers.length + '人に' + amtTxt(T.cups) + 'ずつ記録</button>');
    }
    return;
  }
  const d0 = Math.round(diffs[0] * 100), d1 = Math.round(diffs[1] * 100);
  if (d0 === d1) {
    T.ps.forEach((_, j) => $('swP' + j).classList.add('lose', 'l-spot'));
    T.guard = performance.now() + 1400;
    tmLater(() => loseStamp('timerOv', T.ps.slice()), 160);
    $('tmSub').innerHTML = 'まさかの同じ差！ 2人とも <b>' + amtTxt(T.cups) + '</b>';
    SE.play('loseStop'); flash('#e8233f');
    tmActs('<button type="button" class="pbtn big main" data-tm="multi">OK！ 2人に' + amtTxt(T.cups) + 'ずつ記録</button>');
    return;
  }
  const lose = d0 > d1 ? 0 : 1, win = 1 - lose;
  T.loser = T.ps[lose];
  $('swP' + lose).classList.add('lose', 'l-spot'); $('swP' + win).classList.add('win', 'dimmed');
  T.guard = performance.now() + 1400;
  tmLater(() => loseStamp('timerOv', [T.loser]), 160);
  $('tmSub').innerHTML = '<b>' + esc(pname(T.loser)) + '</b> の負け！ ' + amtTxt(T.cups);
  SE.play('loseStop'); flash('#e8233f'); vibrate([60, 40, 60]);
  tmActs('<button type="button" class="pbtn big main" data-tm="rec">' + recLabel(amtTxt(T.cups)) + '</button>');
}

/* ---------- tap duel ---------- */
function openTap() {
  const a = G.cur.names['引いた人'], b = G.cur.names['ランダム'];
  useMini('tap');
  tap = { sides: [a, b], state: 'count', timers: [], goAt: 0, loser: null };
  const half = (i, id) => '<span class="tap-name">' + esc(pname(tap.sides[i])) + '</span><span class="tap-msg" id="' + id + '">合図が出たらここをタップ！</span>';
  $('tapBottom').innerHTML = half(0, 'tapMsg0');
  $('tapTop').innerHTML = half(1, 'tapMsg1');
  $('tapBottom').className = 'tap-half bottom';
  $('tapTop').className = 'tap-half top';
  $('tapCenter').innerHTML = '<span class="tap-count" id="tapCount">3</span><button type="button" class="pbtn white tiny" data-t="close">やめる</button>';
  openOv('tapOv');
  BGM.play('tension');
  const T = tap;
  const cnt = s => { const el = $('tapCount'); el.textContent = s; el.classList.remove('go', 'wait'); void el.offsetWidth; el.classList.add('go'); };
  const waitMs = (10 + Math.floor(Math.random() * 91)) * 100;
  ['3', '2', '1'].forEach((s, i) => T.timers.push(setTimeout(() => { if (tap !== T || T.state !== 'count') return; cnt(s); SE.play('beep'); }, i * 750)));
  T.timers.push(setTimeout(() => { if (tap !== T || T.state !== 'count') return; T.state = 'wait'; cnt('…'); $('tapCount').classList.add('wait'); }, 3 * 750));
  T.timers.push(setTimeout(() => {
    if (tap !== T || T.state !== 'wait') return;
    T.state = 'go'; T.goAt = performance.now();
    cnt('タップ！');
    SE.play('go'); flash('#ffd83d');
  }, 3 * 750 + waitMs));
}
function tapHit(side) {
  if (!tap || tap.state === 'done') return;
  let loser, winMsg, loseMsg;
  if (tap.state === 'go') {
    loser = 1 - side;
    winMsg = 'はやい！ ' + Math.round(performance.now() - tap.goAt) + 'ミリ秒';
    loseMsg = 'おそい…';
    SE.play('bigheaven');
  } else {
    loser = side;
    winMsg = '相手のフライング！';
    loseMsg = 'フライング！';
    SE.play('buzz');
  }
  tap.state = 'done';
  tap.timers.forEach(clearTimeout);
  tap.loser = tap.sides[loser];
  const els = [$('tapBottom'), $('tapTop')];
  els[loser].classList.add('lose'); els[1 - loser].classList.add('win');
  $('tapMsg' + loser).textContent = loseMsg; $('tapMsg' + (1 - loser)).textContent = winMsg;
  const wp = relPos(els[1 - loser]); FXC.burst(wp.x, wp.y, 50);
  const cups = G.cur.card && G.cur.card.cups.length ? G.cur.card.cups[0] : 1;
  $('tapCenter').innerHTML = '<p class="tap-res"><b>' + esc(pname(tap.loser)) + '</b> の負け！ ' + amtTxt(cups) + '</p><div class="tap-acts">' +
    '<button type="button" class="pbtn small" data-t="rec">OK！ 記録する</button>' +
    '<button type="button" class="pbtn white tiny" data-t="again">もう一回</button></div>';
  const b = $('tapCenter').querySelector('[data-t="rec"]'); if (b) b.focus({ preventScroll: true });
  const T = tap; setTimeout(() => { if (tap === T) loseStamp('tapOv', [T.loser]); }, 300);
}
function closeTap(rec) {
  if (!tap) return;
  clearVerdict('tapOv');
  tap.timers.forEach(clearTimeout);
  const loser = tap.loser;
  tap = null;
  closeOv('tapOv');
  BGM.play('party');
  if (loser == null || rec === 'again') return;
  const cups = G.cur.card && G.cur.card.cups.length ? G.cur.card.cups[0] : 1;
  if (isMini()) { miniRecord([loser], cups); return; }
  if (rec === 'special') openSheet(loser, { base: cups, owed: true, src: 'tap' });
  else autoRecord([loser], cups, { src: 'tap' });
}

/* ---------- 3D dice: thrown into a bowl and settled by real physics (three.js + cannon-es, loaded on demand from ./vendor).
   The result is whatever face ends up on top. If WebGL or the libraries are not available, the flat 2D dice are used.
   Only our own copies are loaded (no outside CDN), so no third-party script ever runs in the page ---------- */
const DICE_SRC = [['./vendor/three.module.min.js', './vendor/cannon-es.min.js']];
let diceLibs = null;
function loadDiceLibs() {
  const get = k => Promise.all(DICE_SRC[k].map(u => import(u))).then(([THREE, CANNON]) => ({ THREE, CANNON }));
  if (!diceLibs) diceLibs = get(0).catch(e => { diceLibs = null; throw e; });
  return diceLibs;
}
/* bowl: flat bottom, then a quarter-circle wall up to the rim. Units: a die is 0.62.
   ts: the physics runs 1.5x faster than the clock (snappier, like real dice). Tuned with a node simulation of thousands of throws:
   spin after a bounce about 2-3x the old one, about 2s of clatter, settled in about 2.7s, ションベン 0.2% (one die) / 0.4% (three dice) */
const BW = { s: 0.62, R: 2.7, H: 1.75, rb: 1.25, base: 0.22, K: 7, N: 28, g: 26, thick: 0.16, ts: 1.5, rest: [0.72, 0.7] };
const DIE_FACES = [[1, 0, 0, 2], [-1, 0, 0, 5], [0, 1, 0, 1], [0, -1, 0, 6], [0, 0, 1, 3], [0, 0, -1, 4]];
function makeDiceBowl(host, L) {
  const { THREE, CANNON } = L, B = BW;
  const prof = [];
  for (let k = 0; k <= B.K; k++) { const t = k / B.K * Math.PI / 2; prof.push([B.rb + (B.R - B.rb) * Math.sin(t), B.base + B.H * (1 - Math.cos(t))]); }

  /* --- view --- */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'd3-cv';
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  const camBase = new THREE.Vector3(0, 6.3, 6.5), look = new THREE.Vector3(0, 0.85, -0.35);
  camera.position.copy(camBase); camera.lookAt(look);
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x3a2030, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 2.3);
  sun.position.set(2.6, 9, 3.2); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 22 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  scene.add(sun);
  const disposables = [];
  const keep = x => { disposables.push(x); return x; };
  const table = new THREE.Mesh(keep(new THREE.CircleGeometry(7, 48)), keep(new THREE.ShadowMaterial({ opacity: 0.4 })));
  table.rotation.x = -Math.PI / 2; table.receiveShadow = true; scene.add(table);
  /* the bowl: glazed white inside, indigo outside, a red rim */
  const inner = [new THREE.Vector2(0.001, B.base)].concat(prof.map(([r, y]) => new THREE.Vector2(r, y)));
  const innerMesh = new THREE.Mesh(keep(new THREE.LatheGeometry(inner, 80)), keep(new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.22, metalness: 0, side: THREE.DoubleSide })));
  innerMesh.receiveShadow = true; scene.add(innerMesh);
  const outer = [new THREE.Vector2(0.001, 0.01), new THREE.Vector2(B.rb * 0.86, 0.01), new THREE.Vector2(B.rb * 0.9, B.base * 0.6)]
    .concat(prof.slice(1).map(([r, y]) => new THREE.Vector2(r + 0.17, Math.max(B.base * 0.6, y - 0.04))));
  const outerMesh = new THREE.Mesh(keep(new THREE.LatheGeometry(outer, 80)), keep(new THREE.MeshStandardMaterial({ color: 0x23357e, roughness: 0.3, metalness: 0, side: THREE.DoubleSide })));
  outerMesh.castShadow = true; scene.add(outerMesh);
  const rim = new THREE.Mesh(keep(new THREE.TorusGeometry(B.R + 0.085, 0.095, 12, 96)), keep(new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.3 })));
  rim.rotation.x = Math.PI / 2; rim.position.y = B.base + B.H; scene.add(rim);
  const band = new THREE.Mesh(keep(new THREE.TorusGeometry(B.R + 0.1, 0.035, 8, 96)), keep(new THREE.MeshStandardMaterial({ color: 0xf2e6c9, roughness: 0.4 })));
  band.rotation.x = Math.PI / 2; band.position.y = B.base + B.H - 0.32; band.scale.set(0.985, 0.985, 1); scene.add(band);

  /* dice: rounded cubes with pips (the 1 is big and red) */
  const geo = keep(new THREE.BoxGeometry(B.s, B.s, B.s, 6, 6, 6));
  {
    const pos = geo.attributes.position, nor = geo.attributes.normal, h = B.s / 2, rr = B.s * 0.15;
    const v = new THREE.Vector3(), inn = new THREE.Vector3(), d = new THREE.Vector3();
    const cl = x => Math.max(-h + rr, Math.min(h - rr, x));
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      inn.set(cl(v.x), cl(v.y), cl(v.z));
      d.copy(v).sub(inn);
      if (d.lengthSq() < 1e-12) continue;
      d.normalize();
      v.copy(inn).addScaledVector(d, rr);
      pos.setXYZ(i, v.x, v.y, v.z); nor.setXYZ(i, d.x, d.y, d.z);
    }
  }
  const faceMat = val => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#fbf8f1'; x.fillRect(0, 0, 128, 128);
    x.fillStyle = val === 1 ? '#d40d22' : '#16161d';
    PIPS[val].forEach(([px, py]) => { x.beginPath(); x.arc(px * 1.28, py * 1.28, val === 1 ? 23 : 12.5, 0, Math.PI * 2); x.fill(); });
    const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0 }));
  };
  const mats = DIE_FACES.map(f => faceMat(f[3]));

  /* --- physics: the bowl as a ring of thin tilted boxes, the table as a plane --- */
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -B.g, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.solver.iterations = 14;
  const mBowl = new CANNON.Material('bowl'), mDie = new CANNON.Material('die');
  /* glazed bowl: springy, so the dice bounce and run round the wall (カラカラ) before they settle */
  const cmBowl = new CANNON.ContactMaterial(mBowl, mDie, { friction: 0.2, restitution: B.rest[0] });
  const cmDie = new CANNON.ContactMaterial(mDie, mDie, { friction: 0.2, restitution: B.rest[1] });
  world.addContactMaterial(cmBowl); world.addContactMaterial(cmDie);
  const ground = new CANNON.Body({ mass: 0, material: mBowl, shape: new CANNON.Plane() });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); world.addBody(ground);
  const floor = new CANNON.Body({ mass: 0, material: mBowl });
  floor.addShape(new CANNON.Cylinder(B.rb + 0.25, B.rb + 0.25, 0.3, 24), new CANNON.Vec3(0, B.base - 0.15, 0));
  world.addBody(floor);
  const wall = new CANNON.Body({ mass: 0, material: mBowl });
  for (let k = 0; k < prof.length - 1; k++) {
    const [r1, y1] = prof[k], [r2, y2] = prof[k + 1];
    const len = Math.hypot(r2 - r1, y2 - y1), th = Math.atan2(y2 - y1, r2 - r1), rm = (r1 + r2) / 2, ym = (y1 + y2) / 2;
    const arc = 2 * Math.PI * rm / B.N * 1.12, nr = -Math.sin(th), ny = Math.cos(th);
    for (let j = 0; j < B.N; j++) {
      const ph = j / B.N * Math.PI * 2, cr = rm - nr * B.thick / 2, cy = ym - ny * B.thick / 2;
      const q = new CANNON.Quaternion().setFromEuler(0, -ph, 0).mult(new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 0, 1), th));
      wall.addShape(new CANNON.Box(new CANNON.Vec3(len / 2 + 0.02, B.thick / 2, arc / 2)), new CANNON.Vec3(cr * Math.cos(ph), cy, cr * Math.sin(ph)), q);
    }
  }
  world.addBody(wall);

  let dice = [], job = null, raf = 0, last = 0, dead = false, shakeT = 0, lastClink = 0;
  const up = new CANNON.Vec3(), tmp = new CANNON.Vec3();
  function readDie(b) {
    let best = -2, val = 0;
    DIE_FACES.forEach(([x, y, z, v]) => { tmp.set(x, y, z); b.quaternion.vmult(tmp, up); if (up.y > best) { best = up.y; val = v; } });
    const rr = Math.hypot(b.position.x, b.position.z);
    return { val, flat: best, out: (rr > B.R - 0.05 && b.position.y < B.base + B.H - 0.2) || rr > B.R + 0.12 };
  }
  function clear() { dice.forEach(d => { world.removeBody(d.body); scene.remove(d.mesh); }); dice = []; }
  /* a bounce off the bowl sets the die tumbling the way it is going, like a real die scraping the glaze.
     (the physics library's friction is far too weak during a hit, so the dice used to bounce without spinning up)
     It fades out after the first moments so the dice still come to rest */
  const kn = new CANNON.Vec3(), kt = new CANNON.Vec3(), kx = new CANNON.Vec3();
  function spinUp(e, vn) {
    const c = e.contact, die = e.target, other = c.bi === die ? c.bj : c.bi;
    if (other.type === CANNON.Body.DYNAMIC || vn < 1.5 || !job) return;
    const fade = Math.max(0, Math.min(1, 1.8 - job.time));
    if (!fade) return;
    c.ni.scale(c.bi === die ? -1 : 1, kn);
    die.velocity.vsub(kn.scale(die.velocity.dot(kn), kx), kt);
    const sp = kt.length();
    if (sp < 0.3) return;
    kn.cross(kt, kt); kt.scale(1 / sp, kt);
    const cur = die.angularVelocity.dot(kt), want = Math.min(40, Math.max(cur, 1.2 * fade * sp / (B.s / 2)));
    if (want > cur) die.angularVelocity.vadd(kt.scale(want - cur, kx), die.angularVelocity);
  }
  function clink(e) {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal()), now = performance.now();
    spinUp(e, v);
    if (v < 1.6 || now - lastClink < 45) return;
    lastClink = now;
    SE.play(v > 5 ? 'clink' : 'clinks');
  }
  /* a good throw: near the rim, a die heading out loses most of its outward speed (like the bowl's lip catching it),
     so ションベン stays rare. One die is caught fully, three dice can still now and then fly out */
  function lip(b) {
    const rr = Math.hypot(b.position.x, b.position.z);
    if (b.position.y < B.base + B.H - 0.35 || rr < B.R - 0.75) return;
    const ux = b.position.x / rr, uz = b.position.z / rr, vo = b.velocity.x * ux + b.velocity.z * uz;
    if (vo > 0) { const k = vo * (dice.length === 1 ? 1 : 0.7); b.velocity.x -= ux * k; b.velocity.z -= uz * k; }
  }
  function resize() {
    const w = host.clientWidth || 300, h = host.clientHeight || 220;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    /* keep the whole bowl in view on narrow / short boxes */
    camera.fov = w / h < 1.3 ? 34 * 1.3 / Math.max(0.8, w / h) : 34;
    camera.updateProjectionMatrix();
  }
  const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(host);
  resize();
  let slow = 1;
  function frame(now) {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, ((now - (last || now)) / 1000) || 0);
    last = now;
    if (dice.length) { world.step(1 / 60, dt * B.ts * slow, 6); if (job) dice.forEach(d => lip(d.body)); }
    dice.forEach(d => { d.mesh.position.copy(d.body.interpolatedPosition); d.mesh.quaternion.copy(d.body.interpolatedQuaternion); });
    if (shakeT > 0) { shakeT -= dt; const a = Math.max(0, shakeT) * 0.25; camera.position.set(camBase.x + (Math.random() - 0.5) * a, camBase.y + (Math.random() - 0.5) * a, camBase.z); camera.lookAt(look); }
    if (job) watch(dt * slow);
    renderer.render(scene, camera);
  }
  /* settled = every die has been (nearly) still for a moment. After the lively part the bounces go dead, as real dice do,
     so dice resting against each other don't jitter forever. A die leaning on the wall or on another die gets a little tap (like knocking the bowl) */
  function watch(dt) {
    const J = job;
    J.time += dt;
    if (J.time > 2.2 && !J.late) {
      J.late = true;
      cmBowl.restitution = cmDie.restitution = 0.15;
      dice.forEach(d => { d.body.linearDamping = d.body.angularDamping = 0.4; });
    }
    dice.forEach(d => { d.rest = d.body.velocity.length() < 0.3 && d.body.angularVelocity.length() < 0.8 ? d.rest + dt : 0; });
    if (J.time < 0.6 || (Math.min.apply(null, dice.map(d => d.rest)) < 0.35 && J.time < 7)) return;
    const reads = dice.map(d => readDie(d.body));
    const bad = dice.filter((d, i) => !reads[i].out && reads[i].flat < 0.78);
    if (bad.length && J.nudges < 4 && J.time < 7) {
      J.nudges++;
      bad.forEach(d => {
        d.rest = 0;
        d.body.wakeUp();
        d.body.applyImpulse(new CANNON.Vec3((Math.random() - 0.5) * 1.6, 2.4, (Math.random() - 0.5) * 1.6), new CANNON.Vec3((Math.random() - 0.5) * 0.2, 0, (Math.random() - 0.5) * 0.2));
        d.body.angularVelocity.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      });
      shakeT = 0.25; SE.play('clink');
      return;
    }
    job = null;
    dice.forEach(d => { const b = d.body; b.sleep(); b.previousPosition.copy(b.position); b.previousQuaternion.copy(b.quaternion); });
    J.resolve({ values: reads.map(r => r.val), out: reads.map(r => r.out) });
  }
  function throwDice(n) {
    clear();
    cmBowl.restitution = B.rest[0]; cmDie.restitution = B.rest[1];
    const swirl = (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 2.2) * 1.4, spin = Math.random() < 0.5 ? -18 : 18;
    for (let i = 0; i < n; i++) {
      const body = new CANNON.Body({ mass: 1, material: mDie, shape: new CANNON.Box(new CANNON.Vec3(B.s / 2, B.s / 2, B.s / 2)), linearDamping: 0.01, angularDamping: 0.03 });
      const x = (i - (n - 1) / 2) * (B.s * 1.8) + (Math.random() - 0.5) * 0.3; /* far enough apart not to knock each other in the air */
      body.position.set(x, B.base + B.H + 0.9 + Math.random() * 0.5, B.R * 0.55 + Math.random() * 0.3);
      body.quaternion.setFromEuler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
      body.velocity.set(swirl - x * 1.2 + (Math.random() - 0.5) * 1.5, -1.5 - Math.random() * 2, -(3.6 + Math.random() * 2.4) * 1.4);
      body.angularVelocity.set((Math.random() - 0.5) * 44, (Math.random() - 0.5) * 44 + spin, (Math.random() - 0.5) * 44);
      body.previousPosition.copy(body.position); body.interpolatedPosition.copy(body.position);
      body.previousQuaternion.copy(body.quaternion); body.interpolatedQuaternion.copy(body.quaternion);
      body.addEventListener('collide', clink);
      world.addBody(body);
      const mesh = new THREE.Mesh(geo, mats);
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh);
      dice.push({ body, mesh, rest: 0 });
    }
    return new Promise(resolve => { job = { resolve, time: 0, nudges: 0, late: false }; });
  }
  function dispose() {
    dead = true; job = null;
    cancelAnimationFrame(raf);
    if (ro) ro.disconnect();
    clear();
    disposables.forEach(x => { try { x.dispose(); } catch (_) { /* ignore */ } });
    try { renderer.dispose(); renderer.forceContextLoss(); } catch (_) { /* ignore */ }
    renderer.domElement.remove();
  }
  raf = requestAnimationFrame(frame);
  return { throwDice, clear, dispose, setSlow: f => { slow = f; } };
}
/* the tool games' bowl: 3D when it can load (within a few seconds), the flat dice otherwise */
function toolBowl(T) {
  const host = $('tlBowl');
  host.innerHTML = '<p class="d3-load">サイコロを準備中…</p>';
  T.bowlReady = new Promise(res => {
    let settled = false;
    const flat = () => { if (settled) return; settled = true; T.flat = true; res(); };
    setTimeout(flat, 6000);
    loadDiceLibs().then(L => {
      if (settled || tool !== T) return;
      try { host.innerHTML = ''; T.bowl = makeDiceBowl(host, L); settled = true; res(); } catch (_) { host.innerHTML = ''; flat(); }
    }).catch(flat);
  });
  return T.bowlReady;
}

/* ---------- 道具ゲーム: チンチロ・サイコロ・トランプ・インディアンポーカー・ダーツ in the app. The loser is recorded automatically.
   (Playing with real tools still works: close the card and choose in 「誰が飲む？」) ---------- */
const TOOL_INFO = {
  chinchiro: { title: 'チンチロ', act: 'アプリでチンチロ！', cls: 'chin', stake: 'いちばん弱い役の人が' },
  react: { title: '早押し', act: '早押しスタート！', cls: 'react', stake: 'いちばん遅い人が（フライングも負け）' },
  dice: { title: 'サイコロ勝負', act: 'アプリでサイコロ！', cls: 'dice', stake: '小さい目の方が' },
  cards: { title: 'トランプ勝負', act: 'アプリでトランプ！', cls: 'casino', stake: '低い方（A=1）が' },
  indian: { title: 'インディアンポーカー', act: 'アプリでインディアンポーカー！', cls: 'casino', stake: '低い方が（JOKERは2人とも）' },
  darts: { title: 'ダーツ勝負', act: 'アプリでダーツ！', cls: 'darts', stake: '得点の低い方が' },
  taru: { title: '酒樽危機一髪', act: '酒樽危機一髪スタート！', cls: 'taru pg', stake: '親父を飛ばした人が', btn: 'pink' },
  wani: { title: 'パクッとワニ', act: 'パクッとワニスタート！', cls: 'wani pg', stake: 'パクッとされた人が', btn: 'pink' },
  mine: { title: 'マインスイーパー', act: 'マインスイーパー スタート！', cls: 'mine pg', stake: '地雷を踏んだ人が', btn: 'pink' },
  skull: { title: 'ドクロめくり', act: 'ドクロめくりスタート！', cls: 'skull pg', stake: 'ドクロを引いた人が', btn: 'pink' },
  balloon: { title: '風船パンク', act: '風船パンクスタート！', cls: 'balloon pg', stake: '割った人が', btn: 'pink' },
  champ: { title: 'シャンパン振り', act: 'シャンパン振りスタート！', cls: 'champ pg', stake: '栓を飛ばした人が', btn: 'pink' },
};
const TOOL_CLOSE = '<button type="button" class="pbtn white small" data-tl="close">やめる</button>';
let tool = null;
function toolLater(fn, ms) { const T = tool; const id = setTimeout(() => { if (tool === T) fn(); }, ms); T.timers.push(id); return id; }
function toolActs(h, focus) {
  const a = $('toolActs');
  a.innerHTML = h;
  const f = focus === false ? null : a.querySelector('.main') || a.querySelector('button');
  if (f) f.focus({ preventScroll: true });
}
function openTool(force) {
  const cur = G.cur, c = cur.card, kind = typeof force === 'string' ? force : toolOf(c);
  if (tool || !kind || cur.phase !== 'drawn') return;
  const n = G.players.length;
  let ps;
  /* the mini game mode: everyone plays every game, starting from this round's first player */
  if (kind === 'chinchiro' || PARTY_FX.includes(kind) || isMini()) ps = Array.from({ length: n }, (_, k) => (cur.drawer + k) % n);
  else {
    ps = cardPeople(c).slice(0, 2);
    const a = ps.length ? ps[0] : cur.drawer;
    if (ps.length < 2) { const r = cur.names['ランダム']; ps = [a, r != null && r !== a ? r : (a + 1) % n]; }
  }
  const base = c.cups.length ? c.cups[0] : 1;
  useMini(kind === 'react' ? 'tap' : kind);
  clearVerdict('toolOv');
  tool = { kind, ps, base, cups: base, k: 0, res: [], state: 'play', timers: [], raf: 0, guard: 0, losers: null, busy: false, bowl: null, flat: false };
  $('toolOv').className = 'ov timer-ov tool-ov ' + TOOL_INFO[kind].cls;
  $('toolHead').innerHTML = '<h2 class="tm-title ol" id="toolTitle">' + TOOL_INFO[kind].title + '</h2><p class="tm-card">' + fillGame(c.text) + '</p>';
  openOv('toolOv');
  BGM.play('tension'); BGM.level(0.7, 0.3);
  SE.play('pop');
  if (PARTY_FX.includes(kind)) partySetup(); else if (kind === 'chinchiro') chinSetup(); else if (kind === 'darts') dartsSetup(); else if (kind === 'dice') diceSetup(); else if (kind === 'react') reactSetup(); else if (kind === 'memo') memoSetup(); else if (TOOLX[kind]) TOOLX[kind].setup(); else duelSetup();
}
function closeTool(mode) {
  const T = tool;
  if (!T) return;
  T.timers.forEach(clearTimeout);
  if (T.raf) cancelAnimationFrame(T.raf);
  tool = null;
  if (T.bowl) { T.bowl.dispose(); T.bowl = null; }
  if (TOOLX[T.kind] && TOOLX[T.kind].close) TOOLX[T.kind].close(T);
  clearVerdict('toolOv');
  closeOv('toolOv');
  BGM.play('party'); BGM.level(1, 0.3);
  if (G && G.practice) { practiceEnd(); return; }
  if (T.state !== 'done' || !T.losers || !T.losers.length) return;
  if (isMini()) { miniRecord(T.losers, T.cups); return; }
  renderGame();
  if (mode === 'special' && T.losers.length === 1) openSheet(T.losers[0], { base: T.cups, owed: true, src: 'tool' });
  else autoRecord(T.losers, T.cups, { src: 'tool', decided: true });
}
function toolAct(a, el) {
  const T = tool;
  if (a === 'close') { closeTool(false); return; }
  if (a === 'rec' || a === 'special') { closeTool(a); return; }
  if (PARTY_FX.includes(T.kind)) { partyAct(a, el); return; }
  if (T.kind === 'react') { reactAct(a); return; }
  if (T.kind === 'memo') { memoAct(a); return; }
  if (TOOLX[T.kind]) { TOOLX[T.kind].act(a, el); return; }
  if (T.kind === 'indian' && a === 'peek') { indianPeek(); return; }
  if (T.kind === 'indian' && a === 'hide') { indianHide(); return; }
  if (T.kind === 'indian' && a === 'redraw') { indianRedraw(+el.dataset.j); return; }
  if (T.kind === 'chinchiro') { if (a === 'go') chinRoll(); else if (a === 'next') { T.k++; chinTurn(); } }
  else if (T.kind === 'darts') { if (a === 'go') dartsThrow(); }
  else if (T.kind === 'dice') { if (a === 'go') diceThrow(); }
  else if (a === 'go') duelDraw();
  else if (a === 'open') indianOpen();
}
/* the result: losers drink the card's cups (OK), or one loser goes through the sheet for a special rule / ticket */
function toolFinish(losers, msg, panel) {
  const T = tool;
  T.state = 'done'; T.losers = losers; T.guard = performance.now() + 1400;
  /* the loser in the spotlight, everyone else dims */
  T.ps.forEach((p, j) => {
    const el = panel(j);
    if (!el) return;
    const lose = losers.includes(p);
    el.classList.remove('now', 'wait');
    el.classList.add(lose ? 'lose' : 'win', lose ? 'l-spot' : 'dimmed');
    const f = el.querySelector('.flip'); if (f) f.classList.add(lose ? 'lose' : 'win');
  });
  $('toolSub').innerHTML = msg;
  SE.play(LOSE_SE[T.kind] || 'hell'); flash('#e8233f');
  vibrate([60, 40, 120]);
  BGM.level(0.15, 0.05);
  toolActs('', false);
  toolLater(() => loseStamp('toolOv', losers, T.stamp), 160);
  toolLater(() => toolActs(losers.length === 1
    ? '<button type="button" class="pbtn big main" data-tl="rec">' + recLabel(amtTxt(T.cups)) + '</button>'
    : '<button type="button" class="pbtn big main" data-tl="rec">' + (G.practice ? recLabel('') : 'OK！ ' + losers.length + '人に' + amtTxt(T.cups) + 'ずつ記録') + '</button>'), 1400);
}
/* 3 or more people (the mini game mode): a list of everyone instead of the 1-on-1 「VS」 row */
const tlGroup = T => T.ps.length > 2;
const tlList = (T, val, extra) => '<div class="cc-list tl-list' + (T.ps.length > 4 ? ' two' : '') + '">' + T.ps.map((p, j) =>
  '<div class="cc-row tl-r" id="tlP' + j + '" style="--p:' + pc(p) + '"><span class="cc-nm">' + esc(pname(p)) + '</span>' + (extra ? extra(j) : '') + '<b class="cc-hand tl-v" id="tlV' + j + '">' + val + '</b></div>').join('') + '</div>';
function loseLine(T, losers, tie) {
  if (losers.length === 1) return '<b>' + esc(pname(losers[0])) + '</b> の負け！ ' + amtTxt(T.cups);
  if (T.ps.length === 2) return tie + ' 2人とも <b>' + amtTxt(T.cups) + '</b>';
  return tie + ' ' + losers.map(p => '<b>' + esc(pname(p)) + '</b>').join('・') + ' の負け！ ' + amtTxt(T.cups) + 'ずつ';
}
const SUIT_CH = { s: '♠', h: '♥', d: '♦', c: '♣' };
const cardTxt = c => '<span class="' + (c.s === 'h' || c.s === 'd' ? 'cs-red' : 'cs-blk') + '">' + SUIT_CH[c.s] + '</span>' + rankName(c);
/* インディアン for 3+: a seat per person in two rows that never change shape during the game —
   2×2 for 4 (3 = 2 + 1), 3 + 3 / 3 + 2 for 5–6, 4 + 4 / 4 + 3 for 7–8; an odd last row sits in the middle.
   Each seat's card is as big as its seat lets it be */
const ipSeats = T => {
  const n = T.ps.length, cols = Math.ceil(n / 2);
  return '<div class="ip-seats' + (cols >= 4 ? ' tight' : '') + '" id="ipSeats" style="grid-template-columns:repeat(' + cols * 2 + ', minmax(0, 1fr))">' + T.ps.map((p, j) =>
    '<div class="cc-row tl-r ip-seat" id="tlP' + j + '" style="--p:' + pc(p) + (n % 2 && j === cols ? ';grid-column:2 / span 2' : '') + '"><span class="cc-nm">' + esc(pname(p)) + '</span>' +
    '<div class="ip-cardbox"><span class="tl-slot card-slot ip-card" id="tlS' + j + '">' + flipCard('tlC' + j, null, false) + '</span></div>' +
    '<span class="ip-act" id="tlA' + j + '"></span><b class="tl-v" id="tlV' + j + '" hidden></b></div>').join('') + '</div>';
};
const GROUP_STAKE = { dice: 'いちばん小さい目の人が', cards: 'いちばん低い人（A=1）が', indian: 'いちばん低い人とJOKERの人が' };
/* ---------- 負け演出 (every mini game): B = at the deciding moment the music cuts out and the screen goes dark and still for a beat,
   then the hit lands; A = the loser is spotlit (everyone else dims) and stamped across the screen like a red hanko ---------- */
function hushBeat(ov, ms, fn, later, white, lit) {
  const root = typeof ov === 'string' ? $(ov) : ov;
  if (!root) { (later || toolLater)(fn, ms); return; }
  /* two veils: one over the whole box (title, buttons), and one inside the stage — the stage is its own stacking context,
     so whatever is in `lit` (the card about to open, the barrel…) can only stay bright above a veil that lives in there too */
  const box = root.querySelector(':scope > .tm-box'), stage = box && box.querySelector('.tm-stage');
  const veil = cls => '<i class="hush-veil' + (white ? ' white' : '') + cls + '" aria-hidden="true"></i>';
  lit = (lit || []).filter(Boolean);
  BGM.level(0, 0.04);
  root.querySelectorAll('.hush-veil').forEach(e => e.remove());
  if (box) box.insertAdjacentHTML('beforeend', veil(' outer'));
  if (stage) { stage.classList.add('hushed'); stage.insertAdjacentHTML('beforeend', veil('')); }
  if (!box) root.insertAdjacentHTML('beforeend', veil(''));
  lit.forEach(e => { e.classList.add('hushed'); if (getComputedStyle(e).position === 'static') e.classList.add('hushed-rel'); });
  (later || toolLater)(() => {
    root.querySelectorAll('.hush-veil').forEach(e => { e.classList.add('off'); setTimeout(() => e.remove(), 450); });
    setTimeout(() => { if (stage) stage.classList.remove('hushed'); }, 360);
    lit.forEach(e => e.classList.remove('hushed', 'hushed-rel'));
    fn();
  }, reduceMotion ? 150 : ms);
}
/* alt = { names: [players], word }: a stamp that names someone else (「○○ 以外 全員の負け！！」) */
function loseStamp(ov, losers, alt) {
  const el = typeof ov === 'string' ? $(ov) : ov;
  if (!el || !losers || !losers.length) return;
  el.querySelectorAll('.lose-stamp').forEach(e => e.remove());
  const names = alt ? alt.names : losers;
  el.insertAdjacentHTML('beforeend', '<div class="lose-stamp" aria-hidden="true"><div class="ls-in"><div class="ls-names' + (names.length > 2 ? ' many' : '') + '">' +
    names.map(p => '<span style="--p:' + pc(p) + '">' + esc(pname(p)) + '</span>').join('') + '</div><b class="ls-word' + (alt ? ' alt' : '') + '">' + (alt ? alt.word : 'の負け！！') + '</b></div></div>');
  SE.play('hanko'); shake(true); vibrate([90, 40, 160]);
}
const clearVerdict = ov => {
  const el = $(ov); if (!el) return;
  el.querySelectorAll('.lose-stamp, .hush-veil, .fx-fly').forEach(e => e.remove());
  el.querySelectorAll('.hushed').forEach(e => e.classList.remove('hushed', 'hushed-rel'));
};
/* something flying across the overlay (a cork, a falling oyaji…), positioned in the overlay's own coordinates */
function ovPoint(ov, target) {
  const o = $(ov).getBoundingClientRect(), r = target.getBoundingClientRect();
  return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, h: r.height };
}
function flyIn(ov, html, from, to, opts) {
  opts = opts || {};
  $(ov).insertAdjacentHTML('beforeend', '<i class="fx-fly' + (opts.cls ? ' ' + opts.cls : '') + '" aria-hidden="true">' + html + '</i>');
  const el = $(ov).lastElementChild;
  const mid = { x: (from.x + to.x) / 2 + (opts.bend || 0), y: Math.min(from.y, to.y) - (opts.arc || 160) };
  const tf = (p, r, s) => 'translate(' + p.x.toFixed(0) + 'px,' + p.y.toFixed(0) + 'px) translate(-50%,-50%) rotate(' + r + 'deg) scale(' + s + ')';
  const anim = el.animate([
    { transform: tf(from, 0, opts.s0 || 1) },
    { transform: tf(mid, (opts.spin || 720) * 0.5, opts.s1 || 1.2), offset: 0.45 },
    { transform: tf(to, opts.spin || 720, opts.s2 || 1) },
  ], { duration: reduceMotion ? 200 : opts.ms || 1200, easing: 'cubic-bezier(.35,.1,.55,1)', fill: 'forwards' });
  return { el, anim };
}

const LOSE_SE = { taru: 'loseTaru', wani: 'loseWani', mine: 'loseMine', skull: 'loseSkull', balloon: 'loseBalloon', champ: 'loseChamp', chinchiro: 'loseChin',
  dice: 'loseDice', cards: 'loseCards', indian: 'loseIndian', darts: 'loseDarts', react: 'loseReact' };
const stakeLine = T => '<p class="tl-stake">' + ((tlGroup(T) && GROUP_STAKE[T.kind]) || TOOL_INFO[T.kind].stake) + ' <b>' + amtTxt(T.cups) + '</b></p>';

/* dice faces */
const PIPS = { 1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[28, 28], [50, 50], [72, 72]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]], 6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]] };
function dieSVG(v) {
  return '<svg class="die" viewBox="0 0 100 100" aria-label="' + (v ? v : '?') + '"><rect x="5" y="5" width="90" height="90" rx="18" class="die-b"/>' +
    (v ? PIPS[v].map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="' + (v === 1 ? 14 : 9) + '" class="die-p' + (v === 1 ? ' red' : '') + '"/>').join('') : '<text x="50" y="66" class="die-q">?</text>') + '</svg>';
}
function rollDie(slot, v, frames, done) {
  slot.classList.add('rolling');
  let k = 0;
  const N = reduceMotion ? 1 : frames;
  const step = () => {
    if (++k < N) { slot.innerHTML = dieSVG(1 + Math.floor(Math.random() * 6)); toolLater(step, 45 + k * 9); return; }
    slot.innerHTML = dieSVG(v);
    slot.classList.remove('rolling'); slot.classList.add('land');
    toolLater(() => slot.classList.remove('land'), 460);
    done();
  };
  step();
}
const jokerFace = () => '<div class="pc-face joker"><span class="pc-mid"><svg class="jk-s" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 5l13 30 32 3-24 21 7 32-28-17-28 17 7-32L5 38l32-3z"/></svg><b class="jk">JOKER</b></span></div>';

/* トランプ・インディアンポーカー: two people, one card each, the lower one drinks (a tie = both) */
function duelSetup() {
  const T = tool;
  T.deck = shuffle([].concat(...['s', 'h', 'd', 'c'].map(s => RANKS.map((_, i) => ({ r: i + 1, s })))).concat(T.kind === 'indian' ? [{ joker: true }] : []));
  if (tlGroup(T)) {
    /* everyone: トランプ draws into one big card in the middle; インディアン deals a small card to each person's row */
    $('toolStage').innerHTML = stakeLine(T) + (T.kind === 'indian'
      ? ipSeats(T)
      : '<div class="tl-slot card-slot tl-one" id="tlS"></div>' + tlList(T, '?')) + '<p class="tm-sub" id="toolSub"></p>';
    if (T.kind === 'indian') { T.phase = 'deal'; T.redrawn = T.ps.map(() => false); }
    duelTurn();
    return;
  }
  $('toolStage').innerHTML = stakeLine(T) + '<div class="sw-row tl-row">' + T.ps.map((p, i) => (i ? '<span class="sw-vs ol">VS</span>' : '') +
    '<div class="sw-p tl-p" id="tlP' + i + '" style="--p:' + pc(p) + '"><span class="sw-name">' + esc(pname(p)) + '</span>' +
    '<div class="tl-slot ' + (T.kind === 'dice' ? 'die-slot' : 'card-slot') + '" id="tlS' + i + '">' + (T.kind === 'dice' ? dieSVG(0) : flipCard('tlC' + i, null, false)) + '</div>' +
    '<b class="tl-val" id="tlV' + i + '">&nbsp;</b>' + (T.kind === 'indian' ? '<span class="ip-act" id="tlA' + i + '"></span>' : '') + '</div>').join('') + '</div><p class="tm-sub" id="toolSub"></p>';
  if (T.kind === 'indian') { T.phase = 'deal'; T.redrawn = [false, false]; }
  duelTurn();
}
function duelTurn() {
  const T = tool, i = T.k;
  if (T.kind === 'indian') {
    $('toolSub').innerHTML = (tlGroup(T) ? '全員' : '2人') + 'にカードを1枚ずつ配ります';
    toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main pulse" data-tl="go">カードを配る！</button>');
    return;
  }
  T.ps.forEach((_, j) => { const el = $('tlP' + j); el.classList.toggle('now', j === i); el.classList.toggle('wait', j > i); });
  if (tlGroup(T) && T.kind === 'cards') $('tlS').innerHTML = flipCard('tlC', null, false);
  $('toolSub').innerHTML = (i ? 'スマホを渡して…<br>' : '') + '<b>' + esc(pname(T.ps[i])) + '</b> の番！';
  toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main pulse" data-tl="go">' + (T.kind === 'dice' ? 'サイコロを振る！' : 'カードを引く！') + '</button>');
}
function duelDraw() {
  const T = tool;
  if (T.busy) return;
  T.busy = true;
  toolActs('', false);
  if (T.kind === 'indian') {
    T.ps.forEach((_, j) => { T.res[j] = T.deck.pop(); toolLater(() => { const box = $('tlS' + j); box.innerHTML = flipCard('tlC' + j, null, false); box.firstElementChild.classList.add('deal'); SE.play(T.kind === 'indian' ? 'ipDeal' : 'deal'); }, j * 380); });
    toolLater(() => { T.busy = false; T.k = 0; indianPeekTurn(); }, Math.max(1000, T.ps.length * 380 + 300));
    return;
  }
  const i = T.k;
  const after = () => { T.busy = false; if (i + 1 < T.ps.length) { T.k++; toolLater(duelTurn, 700); } else toolLater(duelResult, 750); };
  if (T.kind === 'dice') {
    const v = 1 + Math.floor(Math.random() * 6);
    SE.play('dcRattle');
    rollDie($('tlS' + i), v, 13, () => { T.res[i] = v; const el = $('tlV' + i); el.textContent = v; tmPop(el); SE.play('dcLand'); after(); });
    return;
  }
  const c = T.deck.pop(), box = $(tlGroup(T) ? 'tlC' : 'tlC' + i);
  T.res[i] = c;
  const lastCard = i + 1 >= T.ps.length;
  box.classList.add('suspense');
  if (!lastCard) SE.play('cdShuffle');
  (lastCard ? (fn, ms) => hushBeat('toolOv', ms, fn, null, false, [box, $('tlP' + i), $('toolSub')]) : toolLater)(() => {
    box.classList.remove('suspense');
    box.querySelector('.flip-f').innerHTML = pcardFace(c);
    box.classList.add('open'); SE.play('cdFlip');
    const el = $('tlV' + i); el.innerHTML = tlGroup(T) ? cardTxt(c) : rankName(c); tmPop(el);
    after();
  }, lastCard ? 1700 : 850);
}
/* each player in turn looks at the OTHER one's card (never their own — it is "on their forehead") */
const ipName = j => '<b>' + esc(pname(tool.ps[j])) + '</b>';
function indianPeekTurn() {
  const T = tool, i = T.k, o = 1 - i;
  T.phase = 'peek';
  if (tlGroup(T)) {
    T.ps.forEach((_, j) => { const el = $('tlP' + j); el.classList.toggle('now', j === i); el.classList.remove('wait', 'peek'); });
    $('toolSub').innerHTML = (i ? 'スマホを渡して… ' : '') + ipName(i) + ' の番！ みんなのカードを見よう<small>ほかの人は画面を見ないで！ 自分のカードは見えないよ</small>';
    toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main pulse" data-tl="peek">自分以外のカードを見る</button>');
    return;
  }
  T.ps.forEach((_, j) => { const el = $('tlP' + j); el.classList.toggle('now', j === i); el.classList.remove('wait', 'peek'); });
  $('toolSub').innerHTML = (i ? 'スマホを渡して… ' : '') + ipName(i) + ' の番！ ' + ipName(o) + ' のカードを見よう' +
    '<small>' + esc(pname(T.ps[o])) + ' は画面を見ないで！ 自分のカードは見えないよ</small>';
  toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main pulse" data-tl="peek">' + esc(pname(T.ps[o])) + ' のカードを見る</button>');
}
function indianPeek() {
  const T = tool, i = T.k, o = 1 - i, c = T.res[o], box = $('tlC' + o);
  if (T.phase !== 'peek' || T.busy) return;
  T.phase = 'peeking';
  if (tlGroup(T)) {
    const last = i + 1 >= T.ps.length;
    T.ps.forEach((_, j) => {
      if (j === i) return;
      const b = $('tlC' + j), cj = T.res[j];
      b.querySelector('.flip-f').innerHTML = cj.joker ? jokerFace() : pcardFace(cj);
      b.classList.add('open'); $('tlP' + j).classList.add('peek');
    });
    SE.play('ipPeek');
    $('toolSub').innerHTML = 'みんなのカードはこれ！<small>覚えたら閉じて' + (last ? '、引き直すか決めよう' : '、スマホを ' + esc(pname(T.ps[i + 1])) + ' に渡そう') + '</small>';
    toolActs('<button type="button" class="pbtn big main" data-tl="hide">' + (last ? '見た！ 次へ' : '見た！ ' + esc(pname(T.ps[i + 1])) + ' に渡す') + '</button>');
    return;
  }
  box.querySelector('.flip-f').innerHTML = c.joker ? jokerFace() : pcardFace(c);
  box.classList.add('open'); $('tlP' + o).classList.add('peek');
  SE.play('ipPeek');
  $('toolSub').innerHTML = ipName(o) + ' のカードはこれ！<small>覚えたら閉じて' + (i ? '、引き直すか決めよう' : '、スマホを ' + esc(pname(T.ps[o])) + ' に渡そう') + '</small>';
  toolActs('<button type="button" class="pbtn big main" data-tl="hide">' + (i ? '見た！ 次へ' : '見た！ ' + esc(pname(T.ps[o])) + ' に渡す') + '</button>');
}
function indianHide() {
  const T = tool, i = T.k, o = 1 - i;
  if (T.phase !== 'peeking') return;
  if (tlGroup(T)) {
    T.ps.forEach((_, j) => { $('tlC' + j).classList.remove('open'); $('tlP' + j).classList.remove('peek'); });
    SE.play('ipHide');
    toolActs('', false);
    toolLater(() => {
      T.ps.forEach((_, j) => { $('tlC' + j).querySelector('.flip-f').innerHTML = ''; });
      if (i + 1 < T.ps.length) { T.k = i + 1; indianPeekTurn(); } else indianRedrawPhase();
    }, 520);
    return;
  }
  $('tlC' + o).classList.remove('open'); $('tlP' + o).classList.remove('peek');
  SE.play('ipHide');
  toolActs('', false);
  /* wait for the card to turn back over before the next person sees the screen */
  toolLater(() => { $('tlC' + o).querySelector('.flip-f').innerHTML = ''; if (i === 0) { T.k = 1; indianPeekTurn(); } else indianRedrawPhase(); }, 520);
}
/* both have seen the other's card: each may swap their own (still unseen) card once, then the showdown */
function indianRedrawPhase() {
  const T = tool;
  T.phase = 'redraw';
  T.ps.forEach((_, j) => { $('tlP' + j).classList.remove('now', 'wait'); ipRedrawBtn(j); });
  $('toolSub').innerHTML = '自分のカード、<b>引き直す？</b><small>自分のカードは見えないまま。' + (tlGroup(T) ? 'みんなの顔色' : '相手の顔色') + 'を読んで決めよう（1人1回まで）</small>';
  toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main pulse" data-tl="open">勝負！ オープン</button>');
}
function ipRedrawBtn(j) {
  const T = tool, a = $('tlA' + j);
  a.innerHTML = T.redrawn[j] ? '<span class="ip-done">引き直した</span>' : '<button type="button" class="pbtn white small ip-btn" data-tl="redraw" data-j="' + j + '">引き直す</button>';
}
function indianRedraw(j) {
  const T = tool;
  if (T.phase !== 'redraw' || T.busy || T.redrawn[j]) return;
  T.redrawn[j] = true; T.busy = true;
  T.deck.unshift(T.res[j]);
  T.res[j] = T.deck.pop();
  $('tlA' + j).innerHTML = '';
  const box = $('tlS' + j);
  box.firstElementChild.classList.add('toss');
  SE.play('ipToss');
  toolLater(() => {
    box.innerHTML = flipCard('tlC' + j, null, false);
    box.firstElementChild.classList.add('deal'); SE.play('ipDeal');
    ipRedrawBtn(j);
    T.busy = false;
    $('toolSub').innerHTML = ipName(j) + ' が引き直した！<small>' + (T.redrawn.every(Boolean) ? (tlGroup(T) ? '全員' : '2人とも') + '引き直したら、いざ勝負！' : (tlGroup(T) ? 'ほかに引き直す人は？' : 'もう1人も引き直す？') + ' このままでよければ「勝負！」') + '</small>';
  }, 420);
}
function indianOpen() {
  const T = tool;
  if (T.busy || T.opened || T.phase !== 'redraw') return;
  T.opened = true; T.busy = true; T.phase = 'open';
  T.ps.forEach((_, j) => { $('tlA' + j).innerHTML = ''; });
  toolActs('', false);
  $('toolSub').innerHTML = '<b>せーの…！</b>';
  SE.play('ipDrum');
  T.ps.forEach((_, j) => $('tlC' + j).classList.add('suspense'));
  const openOne = j => {
    const box = $('tlC' + j), c = T.res[j];
    box.classList.remove('suspense');
    box.querySelector('.flip-f').innerHTML = c.joker ? jokerFace() : pcardFace(c);
    box.classList.add('open');
    $('tlV' + j).innerHTML = c.joker ? 'JOKER' : tlGroup(T) ? cardTxt(c) : rankName(c);
    SE.play('ipOpen');
    if (c.joker) { flash('#b17cff'); telop('JOKER!!', 'devil', 1500); SE.play('ipJoker'); }
  };
  const n = T.ps.length;
  for (let k = 0; k < n - 1; k++) toolLater(() => openOne(k), 1100 + k * 550);
  toolLater(() => {
    $('toolSub').innerHTML = '<b>' + esc(pname(T.ps[n - 1])) + '</b> のカードは……';
    hushBeat('toolOv', 1300, () => { openOne(n - 1); toolLater(duelResult, T.res.some(c => c.joker) ? 1500 : 900); }, null, false, [$('tlP' + (n - 1)), $('toolSub')]);
  }, 1100 + (n - 1) * 550);
}
function duelResult() {
  const T = tool;
  let losers, msg;
  const jk = T.kind === 'indian' ? T.ps.filter((_, j) => T.res[j].joker) : [];
  if (jk.length && !tlGroup(T)) { losers = T.ps.slice(); msg = 'JOKERが出た！ 2人とも <b>' + amtTxt(T.cups) + '</b>'; }
  else if (jk.length) { losers = jk; msg = 'JOKERを持っていた <b>' + esc(pname(jk[0])) + '</b> の負け！ ' + amtTxt(T.cups); }
  else {
    const vals = T.res.map(x => (typeof x === 'number' ? x : x.r)), mn = Math.min.apply(null, vals);
    losers = T.ps.filter((_, j) => vals[j] === mn);
    msg = loseLine(T, losers, '同じ数！');
  }
  toolFinish(losers, msg, j => $('tlP' + j));
}

/* ダーツ: a soft-tip board like DARTSLIVE (black/white singles, red/blue doubles and triples, red outer bull, black inner bull,
   numbers round the edge). An aim drifts over it; 「投げる！」 lands the dart near the aim.
   Score: single = the number, double ×2, triple ×3, bull 50 (inner and outer alike), off the board = 0 */
const DART_NUMS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const DB = { ib: 4.6, ob: 11, ti: 55, to: 62, di: 92, do: 100, num: 115, vb: 120 };
function dartScore(x, y) {
  const r = Math.hypot(x, y);
  if (r > DB.do) return { score: 0, label: 'MISS', kind: 'miss' };
  if (r <= DB.ob) return { score: 50, label: 'BULL', kind: 'bull', inner: r <= DB.ib };
  let a = Math.atan2(x, -y) * 180 / Math.PI;
  if (a < 0) a += 360;
  const n = DART_NUMS[Math.floor(((a + 9) % 360) / 18)];
  if (r >= DB.di) return { score: n * 2, label: 'D' + n, kind: 'double', n };
  if (r >= DB.ti && r <= DB.to) return { score: n * 3, label: 'T' + n, kind: 'triple', n };
  return { score: n, label: 'S' + n, kind: 'single', n };
}
function dartBoardSVG() {
  const pt = (r, deg) => { const t = deg * Math.PI / 180; return (r * Math.sin(t)).toFixed(2) + ' ' + (-r * Math.cos(t)).toFixed(2); };
  const sector = (r1, r2, a0, a1, fill) => '<path d="M' + pt(r1, a0) + ' L' + pt(r2, a0) + ' A' + r2 + ' ' + r2 + ' 0 0 1 ' + pt(r2, a1) + ' L' + pt(r1, a1) + ' A' + r1 + ' ' + r1 + ' 0 0 0 ' + pt(r1, a0) + 'Z" fill="' + fill + '"/>';
  let h = '<svg class="dt-svg" viewBox="' + -DB.vb + ' ' + -DB.vb + ' ' + DB.vb * 2 + ' ' + DB.vb * 2 + '" aria-hidden="true">' +
    '<defs><pattern id="dtHoles" width="3.6" height="6.235" patternUnits="userSpaceOnUse"><circle cx="1.8" cy="1.56" r="0.95" fill="rgba(0,0,0,.42)"/><circle cx="0" cy="4.68" r="0.95" fill="rgba(0,0,0,.42)"/><circle cx="3.6" cy="4.68" r="0.95" fill="rgba(0,0,0,.42)"/></pattern>' +
    '<radialGradient id="dtShine" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>' +
    '<circle r="' + (DB.num + 4) + '" fill="#2b2d33"/><circle r="' + DB.num + '" fill="#111114"/>';
  DART_NUMS.forEach((n, i) => {
    const a0 = i * 18 - 9, a1 = i * 18 + 9, dark = i % 2 === 0;
    const single = dark ? '#18181c' : '#ece5d3', ring = dark ? '#d61f2c' : '#1f62c4';
    h += sector(DB.ob, DB.ti, a0, a1, single) + sector(DB.ti, DB.to, a0, a1, ring) + sector(DB.to, DB.di, a0, a1, single) + sector(DB.di, DB.do, a0, a1, ring);
  });
  h += '<circle r="' + DB.ob + '" fill="#d61f2c"/><circle r="' + DB.ib + '" fill="#141416"/>';
  h += '<circle r="' + DB.do + '" fill="url(#dtHoles)"/>';
  /* the plastic spider between the segments */
  DART_NUMS.forEach((_, i) => { h += '<path d="M' + pt(DB.ob, i * 18 - 9) + ' L' + pt(DB.do, i * 18 - 9) + '" stroke="#c3c8d0" stroke-width=".55"/>'; });
  [DB.ib, DB.ob, DB.ti, DB.to, DB.di, DB.do].forEach(r => { h += '<circle r="' + r + '" fill="none" stroke="#c3c8d0" stroke-width=".55"/>'; });
  DART_NUMS.forEach((n, i) => { const t = i * 18 * Math.PI / 180, r = (DB.do + DB.num) / 2 + 0.5; h += '<text x="' + (r * Math.sin(t)).toFixed(2) + '" y="' + (-r * Math.cos(t) + 3.6).toFixed(2) + '" class="dt-n">' + n + '</text>'; });
  h += '<circle r="' + DB.do + '" fill="url(#dtShine)"/>';
  return h + '</svg>';
}
/* a dart as you see it stuck in a board from the front: the tip pinned at the hit spot (top of the picture),
   the barrel coming towards you and dropping a little, the flights nearest you as a small X.
   The tip sits at (30, 6) of the 60x90 box, so the element is placed with that point on the hit */
const DART_SVG = '<svg viewBox="0 0 60 90" aria-hidden="true"><defs><linearGradient id="dtBar" x1="0" x2="1"><stop offset="0" stop-color="#6c7480"/><stop offset=".45" stop-color="#eef1f5"/><stop offset="1" stop-color="#5a616c"/></linearGradient></defs>' +
  '<circle cx="30" cy="6" r="2" fill="#0c0c10" stroke="#fff" stroke-width=".7"/><path d="M30 6 L31.6 15 L28.9 15.4 Z" fill="#f4f4f6" stroke="#150733" stroke-width=".9" stroke-linejoin="round"/>' +
  '<path d="M28.9 15.4 L31.6 15 L35.6 37 L30.2 38 Z" fill="url(#dtBar)" stroke="#150733" stroke-width="1"/>' +
  '<path d="M29.8 21 L32.6 20.6 M30.3 25 L33.4 24.5 M30.8 29 L34.1 28.5 M31.2 33 L34.8 32.4" stroke="#3a3f48" stroke-width=".9"/>' +
  '<path d="M30.2 38 L35.6 37 L37.4 50 L32.4 50.8 Z" fill="var(--p)" stroke="#150733" stroke-width="1"/>' +
  '<g transform="translate(35 56) scale(1 .82)" stroke="#150733" stroke-width="1.2" stroke-linejoin="round">' +
  '<path d="M0 0 L-19 -16 L-12 -19 Z" fill="var(--p)"/><path d="M0 0 L19 -16 L12 -19 Z" fill="var(--p)"/>' +
  '<path d="M0 0 L-19 17 L-12 21 Z" fill="var(--p)" opacity=".92"/><path d="M0 0 L19 17 L12 21 Z" fill="var(--p)" opacity=".92"/>' +
  '<circle r="2.6" fill="#1d1d22"/></g></svg>';
const dartPct = v => (50 + v / (DB.vb * 2) * 100).toFixed(2) + '%';
function dartsSetup() {
  const T = tool;
  $('toolStage').innerHTML = '<p class="tl-stake dt-stake">' + (tlGroup(T) ? 'いちばん得点の低い人が' : '得点の低い方が') + ' <b>' + amtTxt(T.cups) + '</b><small>トリプル3倍・ダブル2倍・ブル50点（インもアウトも）</small></p>' +
    (tlGroup(T) ? tlList(T, '--') : '<div class="sw-row tl-row dt-row">' + T.ps.map((p, i) => (i ? '<span class="sw-vs ol">VS</span>' : '') +
    '<div class="sw-p tl-p" id="tlP' + i + '" style="--p:' + pc(p) + '"><span class="sw-name">' + esc(pname(p)) + '</span><b class="tl-val" id="tlV' + i + '">--</b></div>').join('') + '</div>') +
    '<div class="dt-wrap"><div class="dt-board" id="dtBoard"><i class="dt-led" aria-hidden="true"></i>' + dartBoardSVG() + '<div class="dt-hits" id="dtHits"></div><i class="dt-aim" id="dtAim"></i></div></div><p class="tm-sub dt-sub" id="toolSub"></p>';
  dartsTurn();
}
function dartsTurn() {
  const T = tool, i = T.k;
  T.ps.forEach((_, j) => { const el = $('tlP' + j); el.classList.toggle('now', j === i); el.classList.toggle('wait', j > i); });
  $('toolSub').innerHTML = (i ? 'スマホを渡して… ' : '') + '<b>' + esc(pname(T.ps[i])) + '</b> の番！<small>狙いが来たらボードか「投げる！」をタップ</small>';
  toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main" data-tl="go">投げる！</button>');
  const aim = $('dtAim');
  aim.hidden = false;
  T.aimOn = true;
  const t0 = performance.now(), ph = Math.random() * 6.28, sp = 0.85 + Math.random() * 0.25;
  const step = now => {
    if (tool !== T || !T.aimOn) return;
    const t = (now - t0) / 1000 * sp;
    /* drifts over the whole board, now and then just past the edge */
    T.ax = 82 * Math.sin(t * 2.2 + ph) + 18 * Math.sin(t * 5.7 + 1);
    T.ay = 82 * Math.sin(t * 2.9 + ph * 1.7) + 18 * Math.cos(t * 6.3);
    aim.style.left = dartPct(T.ax); aim.style.top = dartPct(T.ay);
    T.raf = requestAnimationFrame(step);
  };
  T.raf = requestAnimationFrame(step);
}
function dartsThrow() {
  const T = tool, i = T.k;
  if (!T.aimOn) return;
  T.aimOn = false;
  if (T.raf) cancelAnimationFrame(T.raf);
  T.raf = 0;
  toolActs('', false);
  /* the dart flies to where the aim was the moment the finger touched (not where it drifted to by the time the tap ended) */
  const at = T.snap && performance.now() - T.snap.t < 600 ? T.snap : { x: T.ax, y: T.ay };
  const lastDart = i + 1 >= T.ps.length && T.ps.length > 1, flyMs = lastDart ? 1150 : 230;
  T.snap = null;
  const ex = at.x + (Math.random() - 0.5) * 12, ey = at.y + (Math.random() - 0.5) * 12;
  const hit = dartScore(ex, ey);
  T.res[i] = hit.score;
  if (!lastDart) SE.play('dtThrow');
  $('dtAim').hidden = true;
  const x = dartPct(ex), y = dartPct(ey);
  /* it flies in from the thrower (below the board, big and close), shrinks onto the spot and sticks with a little wobble */
  const bw = $('dtBoard').clientWidth / (DB.vb * 2), rot = (Math.random() - 0.5) * 34;
  const fly = '--fx:' + Math.round((0 - ex) * 0.45 * bw) + 'px;--fy:' + Math.round((175 - ey) * 0.45 * bw) + 'px;--rot:' + rot.toFixed(1) + 'deg';
  $('dtHits').insertAdjacentHTML('beforeend', '<i class="dt-mark" style="left:' + x + ';top:' + y + (lastDart ? ';animation-delay:.9s' : '') + '"></i><i class="dt-dart' + (lastDart ? ' slow' : '') + '" style="left:' + x + ';top:' + y + ';--p:' + pc(T.ps[i]) + ';' + fly + '">' + DART_SVG + '</i>');
  const dtB = $('dtBoard');
  if (lastDart) {
    dtB.style.transformOrigin = x + ' ' + y;
    dtB.classList.add('chase');
    hushBeat('toolOv', flyMs, () => {}, null, false, [dtB.parentElement]);
  }
  toolLater(() => {
    if (lastDart) toolLater(() => dtB.classList.remove('chase'), 900);
    if (hit.kind === 'miss') {
      $('dtHits').insertAdjacentHTML('beforeend', '<span class="dt-missfall">MISS</span>'); SE.play('missFall');
      const mf = $('dtHits').lastElementChild; toolLater(() => mf.remove(), 2600);
    }
    const big = hit.kind === 'bull' ? 'BULL!!' : hit.kind === 'miss' ? 'MISS' : hit.label + ' ' + hit.score;
    $('dtHits').insertAdjacentHTML('beforeend', '<span class="dt-pop ' + hit.kind + '" style="left:' + x + ';top:' + y + '">' + big + '</span>');
    const el = $('tlV' + i);
    el.innerHTML = hit.kind === 'miss' ? 'MISS' : hit.score + (hit.kind === 'single' ? '' : '<small>' + (hit.kind === 'bull' ? (hit.inner ? 'インブル' : 'アウターブル') : hit.label) + '</small>');
    tmPop(el);
    const board = $('dtBoard'), q = relPos(board);
    if (hit.kind === 'bull') {
      SE.play('dtBull'); flash('#ffd83d');
      board.classList.remove('lit'); void board.offsetWidth; board.classList.add('lit');
      FXC.burst(q.x, q.y, 90, { colors: GOLD, star: true, speed: 13 });
      telop('BULL!!', 'angel', 1400);
    } else if (hit.kind === 'triple') {
      SE.play('dtTriple');
      FXC.burst(q.x, q.y, 40, { colors: ['#35e0ff', '#ffffff', '#ff4fa3'], star: true, speed: 9 });
      telop('TRIPLE!<small>' + hit.label + ' ' + hit.score + '点</small>', 'cyan sm', 1200);
    } else if (hit.kind === 'double') {
      SE.play('dtDouble');
      telop('DOUBLE!<small>' + hit.label + ' ' + hit.score + '点</small>', 'lime sm', 1200);
    } else if (hit.kind !== 'miss') SE.play('dtHit');
    vibrate(hit.kind === 'bull' ? [60, 40, 90] : 40);
    if (i + 1 < T.ps.length) { T.k++; toolLater(dartsTurn, 1400); }
    else toolLater(() => {
      dtB.style.transformOrigin = '';
      const mn = Math.min.apply(null, T.res), losers = T.ps.filter((_, j) => T.res[j] === mn);
      toolFinish(losers, loseLine(T, losers, '同点！'), j => $('tlP' + j));
    }, 1600);
  }, flyMs);
}

/* サイコロ勝負: each of the two throws one die into the bowl; the smaller number drinks (same number = both) */
function diceSetup() {
  const T = tool;
  $('toolStage').innerHTML = stakeLine(T) + (tlGroup(T) ? tlList(T, '?') : '<div class="sw-row tl-row dc3-row">' + T.ps.map((p, i) => (i ? '<span class="sw-vs ol">VS</span>' : '') +
    '<div class="sw-p tl-p" id="tlP' + i + '" style="--p:' + pc(p) + '"><span class="sw-name">' + esc(pname(p)) + '</span><b class="tl-val big" id="tlV' + i + '">?</b></div>').join('') + '</div>') +
    '<div class="dice3d" id="tlBowl"></div><p class="tm-sub" id="toolSub"></p>';
  toolBowl(T).then(() => { if (tool === T && T.flat) $('tlBowl').innerHTML = '<div class="tl-slot die-slot flat-die" id="tlDie">' + dieSVG(0) + '</div>'; });
  diceTurn();
}
function diceTurn() {
  const T = tool, i = T.k;
  T.ps.forEach((_, j) => { const el = $('tlP' + j); el.classList.toggle('now', j === i); el.classList.toggle('wait', j > i); });
  $('toolSub').innerHTML = (i ? 'スマホを渡して…<br>' : '') + '<b>' + esc(pname(T.ps[i])) + '</b> の番！ お椀にサイコロを振ろう';
  toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main pulse" data-tl="go">サイコロを振る！</button>');
}
function diceThrow() {
  const T = tool, i = T.k;
  if (T.busy) return;
  T.busy = true;
  toolActs('', false);
  const last = i + 1 >= T.ps.length;
  const show = v => {
    T.res[i] = v;
    const el = $('tlV' + i); el.classList.remove('shiver'); el.textContent = v; tmPop(el);
    SE.play('dcLand');
    $('toolSub').innerHTML = '<b>' + esc(pname(T.ps[i])) + '</b>：<b class="big-v">' + v + '</b>！';
    T.busy = false;
    if (!last) { T.k++; toolLater(diceTurn, 1300); } else toolLater(diceResult, 900);
  };
  const done = v => {
    if (!last) { show(v); return; }
    const el = $('tlV' + i); el.textContent = '？'; el.classList.add('shiver');
    $('toolSub').innerHTML = '<b>' + esc(pname(T.ps[i])) + '</b>：……';
    hushBeat('toolOv', 800, () => show(v), null, false, [$('tlP' + i), $('toolSub')]);
  };
  $('toolSub').innerHTML = T.bowl || T.flat ? 'カラカラ…' : 'サイコロを準備中…';
  T.bowlReady.then(() => {
    if (tool !== T) return;
    if (T.bowl) {
      SE.play('dcThrow');
      T.bowl.setSlow(last ? 0.5 : 1);
      T.bowl.throwDice(1).then(res => {
        if (tool !== T) return;
        T.bowl.setSlow(1);
        if (res.out[0]) { T.busy = false; $('toolSub').innerHTML = '<b>お椀の外に出た！</b> もう一回振ってね'; SE.play('dcOut'); toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main pulse" data-tl="go">もう一回振る！</button>'); return; }
        done(res.values[0]);
      });
    } else {
      const v = 1 + Math.floor(Math.random() * 6);
      SE.play('dcRattle');
      rollDie($('tlDie'), v, 13, () => done(v));
    }
  });
}
function diceResult() {
  const T = tool, mn = Math.min.apply(null, T.res);
  const losers = T.ps.filter((_, j) => T.res[j] === mn);
  toolFinish(losers, loseLine(T, losers, '同じ目！'), j => $('tlP' + j));
}

/* チンチロ: everyone throws three dice into the bowl (up to 3 tries for a hand). Strong → weak:
   ピンゾロ > ゾロ目 > シゴロ > 目（6〜1） > 目なし・ションベン（お椀の外） > ヒフミ.
   The weakest drinks (a tie = all of them). Big rolls anywhere in the round multiply what the loser drinks:
   ピンゾロ ×5, ゾロ目 ×3, シゴロ ×2, ヒフミ ×2 — each kind once, and kinds multiply together (シゴロ+ヒフミ = ×4, ピンゾロ+ヒフミ = ×10) */
const CHIN_MULT = [['ピンゾロ', 5, h => h.rank === 100], ['ゾロ目', 3, h => h.rank > 90 && h.rank < 100], ['シゴロ', 2, h => h.name === 'シゴロ'], ['ヒフミ', 2, h => h.name === 'ヒフミ']];
function chinHand(d) {
  const s = d.slice().sort((a, b) => a - b);
  if (s[0] === 1 && s[2] === 1) return { rank: 100, name: 'ピンゾロ' };
  if (s[0] === s[2]) return { rank: 90 + s[0], name: s[0] + 'のゾロ目' };
  if (s[0] === 4 && s[1] === 5 && s[2] === 6) return { rank: 80, name: 'シゴロ' };
  if (s[0] === 1 && s[1] === 2 && s[2] === 3) return { rank: -10, name: 'ヒフミ' };
  if (s[0] === s[1]) return { rank: s[2], name: s[2] + 'の目' };
  if (s[1] === s[2]) return { rank: s[0], name: s[0] + 'の目' };
  return null;
}
function chinSetup() {
  const T = tool;
  T.hands = [];
  $('toolStage').innerHTML = '<p class="tl-stake">いちばん弱い役の人が <b>' + amtTxt(T.base) + '</b><small>ピンゾロ×5・ゾロ目×3・シゴロ×2・ヒフミ×2<br>出たら負けた人の' + (isMini() ? 'カウント' : '杯数') + 'にかかる（重なったら掛け算）</small></p>' +
    '<div class="cc-list' + (T.ps.length > 4 ? ' two' : '') + '">' + T.ps.map((p, j) =>
    '<div class="cc-row" id="ccR' + j + '" style="--p:' + pc(p) + '"><span class="cc-nm">' + esc(pname(p)) + '</span><b class="cc-hand" id="ccH' + j + '">—</b></div>').join('') + '</div>' +
    '<div class="dice3d" id="tlBowl"></div><p class="tm-sub" id="toolSub"></p>';
  toolBowl(T).then(() => {
    if (tool !== T || !T.flat) return;
    $('tlBowl').innerHTML = '<div class="cc-bowl" id="ccBowl">' + [0, 1, 2].map(j => '<span class="cc-die" id="ccD' + j + '">' + dieSVG(0) + '</span>').join('') + '</div>';
  });
  chinTurn();
}
function chinTurn() {
  const T = tool, i = T.k;
  T.tries = 0;
  T.ps.forEach((_, j) => $('ccR' + j).classList.toggle('now', j === i));
  const fate = T.ps.length > 1 && i === T.ps.length - 1;
  $('toolSub').innerHTML = (i ? 'スマホを渡して…<br>' : '') + '<b>' + esc(pname(T.ps[i])) + '</b> の番！' + (fate ? '<small>運命の一投…</small>' : '');
  if (fate) { BGM.level(0, 0.3); telop('運命の一投', 'white', 1400); }
  toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main pulse" data-tl="go">サイコロを振る！</button>');
}
function chinRoll() {
  const T = tool;
  if (T.busy) return;
  T.busy = true;
  T.tries++;
  toolActs('', false);
  $('toolSub').innerHTML = T.bowl || T.flat ? 'チンチロリン…' : 'サイコロを準備中…';
  T.bowlReady.then(() => {
    if (tool !== T) return;
    if (T.bowl) {
      const fate = T.ps.length > 1 && T.k === T.ps.length - 1;
      T.bowl.setSlow(fate ? 0.45 : 1);
      SE.play('ccThrow');
      T.bowl.throwDice(3).then(res => { if (tool !== T) return; T.bowl.setSlow(1); chinJudge(res.values, res.out); });
      return;
    }
    const d = [0, 1, 2].map(() => 1 + Math.floor(Math.random() * 6));
    SE.play('ccRattle');
    const bowl = $('ccBowl');
    if (bowl && !reduceMotion) bowl.classList.add('shake');
    let left = 3;
    d.forEach((v, j) => rollDie($('ccD' + j), v, 10 + j * 4, () => { SE.play('ccTick'); if (--left === 0) { if (bowl) bowl.classList.remove('shake'); toolLater(() => chinJudge(d, null), 250); } }));
  });
}
function chinJudge(d, out) {
  const T = tool, i = T.k, p = T.ps[i];
  T.busy = false;
  const sho = !!(out && out.some(Boolean));
  const h = sho ? { rank: 0, name: 'ションベン' } : chinHand(d);
  const shown = sho ? '' : '（' + d.join('・') + '）';
  if (!h && T.tries < 3) {
    $('toolSub').innerHTML = d.join('・') + ' は<b>目なし</b>…！ あと<b>' + (3 - T.tries) + '</b>回振れる';
    SE.play('ccMenashi');
    toolActs(TOOL_CLOSE + '<button type="button" class="pbtn big main pulse" data-tl="go">もう一回振る！</button>');
    return;
  }
  const hand = h || { rank: 0, name: '目なし' };
  T.hands[i] = hand;
  const el = $('ccH' + i);
  el.textContent = hand.name + shown;
  el.className = 'cc-hand' + (hand.rank >= 80 ? ' great' : hand.rank <= 0 ? ' bad' : '');
  tmPop(el);
  $('toolSub').innerHTML = '<b>' + esc(pname(p)) + '</b>：' + (sho ? 'サイコロがお椀の外へ！ <b>ションベン</b>…' : d.join('・') + ' → <b>' + hand.name + '</b>' + (hand.rank >= 80 ? '！！' : hand.rank <= 0 ? '…' : ''));
  if (hand.rank >= 80) {
    SE.play('ccGreat');
    const q = relPos($('tlBowl')); FXC.burst(q.x, q.y, 70, { colors: GOLD, star: true, speed: 12 });
    telop(hand.rank === 100 ? 'ピンゾロ！！<small>負けた人は×5</small>' : hand.name === 'シゴロ' ? 'シゴロ！<small>負けた人は×2</small>' : hand.name + '！<small>負けた人は×3</small>', hand.rank === 100 ? 'angel' : 'sm', 1500);
  } else if (hand.rank <= 0) {
    SE.play('ccBad'); flash('#e8233f');
    if (hand.rank < 0 || sho) { const bw = $('tlBowl'); if (bw) { restartAnim(bw, 'flipbowl'); toolLater(() => bw.classList.remove('flipbowl'), 1500); } }
    if (hand.rank < 0) telop('ヒフミ……<small>負けたら×2</small>', 'devil', 1500);
    else if (sho) telop('ションベン！', 'red sm', 1300);
  } else SE.play('ccHand');
  if (i + 1 < T.ps.length) toolActs('<button type="button" class="pbtn big main" data-tl="next">次は ' + esc(pname(T.ps[i + 1])) + ' ▶</button>');
  else toolLater(chinResult, 1300);
}
function chinResult() {
  const T = tool, ranks = T.hands.map(x => x.rank), mn = Math.min.apply(null, ranks);
  const losers = T.ps.filter((_, j) => ranks[j] === mn);
  const hits = CHIN_MULT.filter(([, , is]) => T.hands.some(is)), mult = hits.reduce((m, [, k]) => m * k, 1);
  T.cups = T.base * mult;
  const who = losers.length > 1 ? losers.map(q => '<b>' + esc(pname(q)) + '</b>').join('・') + ' が同じ役で負け！' : '<b>' + esc(pname(losers[0])) + '</b> の負け！（' + T.hands[T.ps.indexOf(losers[0])].name + '）';
  const msg = who + (mult > 1
    ? '<br><span class="cc-mult">' + hits.map(([n, k]) => n + '×' + k).join('・') + '<br>' + amtTxt(T.base) + ' × ' + mult + ' = <b>' + amtTxt(T.cups) + '</b>' + (losers.length > 1 ? 'ずつ' : '') + '</span>'
    : ' ' + amtTxt(T.cups) + (losers.length > 1 ? 'ずつ' : ''));
  hushBeat('toolOv', 700, () => {
    toolFinish(losers, msg, j => $('ccR' + j));
    if (mult > 1) toolLater(() => { telop('×' + mult + '！！<small>' + amtTxt(T.cups) + '</small>', 'red', 1500); shake(true); }, 1300);
  });
}

/* ---------- パーティーゲーム: 黒ひげ系（1人1つずつ。ハズレを引いた人の負け）と 度胸系（何回進めるかを自分で決めて次の人へ）.
   Everyone plays, in turn from the drawer, passing the phone round. Whoever sets it off drinks the card's cups:
   recorded like any other drink, so 倍倍FIGHT！/天国と地獄 can follow ---------- */
const PARTY_HINT = {
  taru: '穴をタップして、剣を1本刺す', wani: '歯を1本タップして押す', mine: 'マスを1つタップして掘る',
  skull: '好きな枚数めくって「次の人へ」（1枚以上）', balloon: '空気を1〜3回入れて「次の人へ」', champ: 'ボトルを1〜5回振って「次の人へ」',
};
const PARTY_LOSE = { taru: 'が親父を飛ばした！', wani: 'がパクッとされた！', mine: 'が地雷を踏んだ！', skull: 'がドクロを引いた！', balloon: 'が風船を割った！', champ: 'が栓を飛ばした！' };
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pips = (n, max) => '●'.repeat(n) + '○'.repeat(Math.max(0, max - n));
const pgNow = () => tool.ps[tool.k % tool.ps.length];
const restartAnim = (el, cls) => { el.classList.remove(cls); void el.getBoundingClientRect(); el.classList.add(cls); };
const PARTY = {};
function partySetup() {
  const T = tool, kind = T.kind, P = PARTY[kind];
  Object.assign(T, { turns: 0, acts: 0 });
  P.init(T);
  $('toolStage').innerHTML = '<p class="tl-stake pg-stake" id="pgStake"></p>' +
    '<div class="pg-order" id="pgOrder">' + T.ps.map((p, j) => '<span class="pg-o" id="pgO' + j + '" style="--p:' + pc(p) + '">' + esc(pname(p)) + '</span>').join('') + '</div>' +
    '<div class="pg-stage pg-' + kind + '" id="pgArt">' + P.art(T) + '</div><p class="tm-sub pg-sub" id="toolSub"></p>';
  if (P.mounted) P.mounted(T);
  partyStake();
  partyTurn();
}
function partyStake() {
  const T = tool, P = PARTY[T.kind];
  $('pgStake').innerHTML = TOOL_INFO[T.kind].stake + ' <b id="pgCups">' + amtTxt(T.cups) + '</b>' + (P.info ? '<small>' + P.info(T) + '</small>' : '');
}
function partyTurn() {
  const T = tool, j = T.k % T.ps.length, p = T.ps[j];
  T.busy = false; T.acts = 0;
  T.ps.forEach((_, i) => $('pgO' + i).classList.toggle('now', i === j));
  $('pgArt').style.setProperty('--p', pc(p));
  $('toolSub').innerHTML = (T.turns ? 'スマホを渡して… ' : '') + '<b>' + esc(pname(p)) + '</b> の番！<small>' + PARTY_HINT[T.kind] + '</small>';
  partyButtons();
  if (T.turns) SE.play('pass');
}
function partyButtons() { const T = tool, P = PARTY[T.kind]; toolActs(TOOL_CLOSE + (P.buttons ? P.buttons(T) : ''), false); }
/* P.next: a game that decides for itself whose turn comes next (21ゲーム and its events) */
function partyNext(ms) {
  const T = tool, P = PARTY[T.kind];
  T.busy = true;
  if (P.next) { P.next(T, ms); return; }
  T.turns++; T.k++;
  toolLater(partyTurn, ms == null ? 650 : ms);
}
function partyLose(ms) {
  const T = tool, p = pgNow();
  T.state = 'boom'; T.busy = true;
  toolActs('', false);
  vibrate([80, 50, 160]);
  toolLater(() => toolFinish([p], '<b>' + esc(pname(p)) + '</b> ' + PARTY_LOSE[T.kind] + ' <b>' + amtTxt(T.cups) + '</b>', j => $('pgO' + j)), ms || 1500);
}
function partyAct(a, el) {
  const T = tool;
  if (T.state !== 'play' || T.busy) return;
  const P = PARTY[T.kind];
  if (a === 'hit' && P.hit) P.hit(T, Number(el.dataset.i), el);
  else if (a === 'go' && P.go) P.go(T);
  else if (a === 'pass' && T.acts > 0) { SE.play('swoosh'); partyNext(250); }
}

/* 酒樽危機一髪: a straw-wrapped sake barrel (菰樽) with 12 holes; one hidden hole sends the old man flying out of the lid */
const TARU_N = 12;
const TARU_HOLES = (() => {
  const out = [];
  [[128, 114], [250, 111]].forEach(([y, R]) => [-62, -37, -12, 12, 37, 62].forEach(deg => {
    const a = deg * Math.PI / 180;
    out.push({ x: 160 + R * Math.sin(a), y: y + 13 * Math.cos(a), rx: 3.5 + 8.5 * Math.cos(a), a: deg });
  }));
  return out;
})();
const TARU_BODY = 'M48 78 C 36 160, 36 250, 58 318 A102 20 0 0 0 262 318 C 284 250, 284 160, 272 78 A112 22 0 0 1 48 78 Z';
const OYAJI_SVG = '<g class="tr-oyaji">' +
  '<path d="M116 98 C 118 70, 202 70, 204 98 Z" fill="#1f62c4" stroke="#150733" stroke-width="2.5"/>' +
  '<path d="M146 73 L160 94 L174 73" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>' +
  '<path d="M190 82 L210 56" stroke="#1f62c4" stroke-width="14" stroke-linecap="round"/><path d="M190 82 L210 56" stroke="#150733" stroke-width="18" stroke-linecap="round" opacity=".0"/>' +
  '<path d="M209 58 L217 42" stroke="#150733" stroke-width="11" stroke-linecap="round"/><path d="M209 58 L217 42" stroke="#ffd7b0" stroke-width="7.5" stroke-linecap="round"/>' +
  '<g transform="translate(220 30) rotate(14)"><path d="M-13 -11 L13 -11 L10 11 L-10 11 Z" fill="#e7c27a" stroke="#150733" stroke-width="2.2" stroke-linejoin="round"/><path d="M-11 -8 L11 -8" stroke="#fff3cf" stroke-width="3"/></g>' +
  '<circle cx="134" cy="45" r="6.5" fill="#ffd7b0" stroke="#150733" stroke-width="2.2"/><circle cx="186" cy="45" r="6.5" fill="#ffd7b0" stroke="#150733" stroke-width="2.2"/>' +
  '<circle cx="160" cy="42" r="27" fill="#ffd7b0" stroke="#150733" stroke-width="2.6"/>' +
  '<path d="M153 17 Q160 3 167 17 Z" fill="#2a2a30" stroke="#150733" stroke-width="1.5"/><rect x="150" y="8" width="20" height="6" rx="3" fill="#2a2a30"/>' +
  '<path d="M133 27 Q160 19 187 27 L187 36 Q160 28 133 36 Z" fill="#fff" stroke="#150733" stroke-width="2"/>' +
  '<path d="M139 28 l6 6 M149 25 l6 6 M159 24 l6 6 M169 25 l6 6 M179 27 l5 5" stroke="#e8233f" stroke-width="3.2"/>' +
  '<path d="M186 29 l15 -9 l-2 11 Z M186 33 l13 9 l-11 2 Z" fill="#fff" stroke="#150733" stroke-width="1.6" stroke-linejoin="round"/>' +
  '<path d="M141 40 l11 -2 M168 38 l11 2" stroke="#150733" stroke-width="3" stroke-linecap="round"/>' +
  '<path class="tr-eye" d="M143 47 q5 -6 10 0 M167 47 q5 -6 10 0" fill="none" stroke="#150733" stroke-width="2.8" stroke-linecap="round"/>' +
  '<ellipse cx="142" cy="55" rx="6" ry="4" fill="#ff8fa3" opacity=".85"/><ellipse cx="178" cy="55" rx="6" ry="4" fill="#ff8fa3" opacity=".85"/>' +
  '<circle cx="160" cy="52" r="5.5" fill="#ff5a6e" stroke="#150733" stroke-width="1.6"/>' +
  '<path d="M150 59 Q160 71 170 59 Z" fill="#8a1f2b" stroke="#150733" stroke-width="2" stroke-linejoin="round"/>' +
  '<path class="tr-sweat" d="M190 40 q-6 8 0 12 q6 -4 0 -12 Z" fill="#7fd3ff" stroke="#150733" stroke-width="1.3"/>' +
  '<path class="tr-sweat" d="M129 34 q-4 6 0 9 q4 -3 0 -9 Z" fill="#7fd3ff" stroke="#150733" stroke-width="1.2"/>' +
  '</g>';
function taruSVG() {
  const ropes = [[100, 44], [204, 38], [306, 54]].map(([y, x]) => {
    const d = 'M' + x + ' ' + y + ' A' + (160 - x) + ' 21 0 0 0 ' + (320 - x) + ' ' + y;
    return '<path d="' + d + '" class="tr-rope"/><path d="' + d + '" class="tr-rope2"/>';
  }).join('');
  const holes = TARU_HOLES.map(h => '<ellipse cx="' + h.x.toFixed(1) + '" cy="' + h.y.toFixed(1) + '" rx="' + h.rx.toFixed(1) + '" ry="11" class="tr-hole"/>' +
    '<path d="M' + (h.x - h.rx * 0.8).toFixed(1) + ' ' + (h.y + 7).toFixed(1) + ' Q' + h.x.toFixed(1) + ' ' + (h.y + 13).toFixed(1) + ' ' + (h.x + h.rx * 0.8).toFixed(1) + ' ' + (h.y + 7).toFixed(1) + '" class="tr-hole-lip"/>').join('');
  const hits = TARU_HOLES.map((h, i) => '<circle cx="' + h.x.toFixed(1) + '" cy="' + h.y.toFixed(1) + '" r="22" class="pg-hit" data-tl="hit" data-i="' + i + '"/>').join('');
  return '<svg class="tr-svg" id="trSvg" viewBox="0 0 320 360" role="img" aria-label="酒樽">' +
    '<defs><linearGradient id="trStraw" x1="0" x2="1"><stop offset="0" stop-color="#9c7434"/><stop offset=".2" stop-color="#e2c37c"/><stop offset=".45" stop-color="#f8e6b0"/><stop offset=".72" stop-color="#dcb76c"/><stop offset="1" stop-color="#86601f"/></linearGradient>' +
    '<pattern id="trWeave" width="5" height="9" patternUnits="userSpaceOnUse"><path d="M1 0v9M3.5 0v9" stroke="#7a5418" stroke-opacity=".3" stroke-width=".8"/><path d="M0 4.5h5" stroke="#fff" stroke-opacity=".14" stroke-width=".7"/></pattern>' +
    '<radialGradient id="trHoleG" cx="50%" cy="38%" r="62%"><stop offset="0" stop-color="#000"/><stop offset=".7" stop-color="#190b02"/><stop offset="1" stop-color="#4a2a0c"/></radialGradient>' +
    '<linearGradient id="trLid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c38c52"/><stop offset="1" stop-color="#8b5829"/></linearGradient>' +
    '<clipPath id="trClip"><rect x="-200" y="-500" width="720" height="580"/><ellipse cx="160" cy="80" rx="37" ry="10"/></clipPath></defs>' +
    '<ellipse cx="160" cy="338" rx="134" ry="15" class="tr-shadow"/>' +
    '<g class="tr-barrel">' +
    '<ellipse cx="160" cy="78" rx="112" ry="22" fill="url(#trLid)" stroke="#150733" stroke-width="2.5"/>' +
    '<path d="M66 70h188M60 80h200M72 90h176" stroke="#6b4220" stroke-opacity=".3" stroke-width="1.3"/>' +
    '<ellipse cx="160" cy="80" rx="37" ry="10" fill="#1a0c03" stroke="#5a3510" stroke-width="2"/>' +
    '<path class="tr-spring" d="M160 82 l-10 -6 l20 -7 l-20 -7 l20 -7 l-20 -7 l20 -7 l-10 -4" fill="none" stroke="#c9ced6" stroke-width="3.2" stroke-linejoin="round"/>' +
    '<g class="tr-fly" id="trOyaji"><g clip-path="url(#trClip)">' + OYAJI_SVG + '</g></g>' +
    '<path d="' + TARU_BODY + '" fill="url(#trStraw)"/><path d="' + TARU_BODY + '" fill="url(#trWeave)"/>' +
    '<path d="' + TARU_BODY + '" fill="none" stroke="#150733" stroke-width="3"/>' +
    '<path d="M272 78 A112 22 0 0 1 48 78" fill="none" stroke="#d9ad66" stroke-width="7"/><path d="M272 78 A112 22 0 0 1 48 78" fill="none" stroke="#150733" stroke-width="2"/>' +
    ropes +
    '<g transform="translate(160 196)"><rect x="-47" y="-52" width="94" height="104" rx="3" fill="#fffaf0" stroke="#c8102e" stroke-width="4.5"/>' +
    '<rect x="-39" y="-44" width="78" height="88" fill="none" stroke="#c8102e" stroke-width="1.3"/>' +
    '<text x="0" y="16" class="tr-kanji">酒</text><rect x="14" y="22" width="20" height="18" rx="2" fill="#c8102e"/><text x="24" y="35.5" class="tr-seal">GO</text></g>' +
    holes + '<g id="trSwords"></g></g>' + hits + '</svg>';
}
function taruSword(h, p) {
  const r = h.a * 1.05, L = Math.round(16 + 30 * Math.abs(Math.sin(h.a * Math.PI / 180)));
  let ito = '';
  for (let y = 9; y < L - 3; y += 8) ito += '<path d="M-4 ' + -(y + 4) + ' l4 -4 l4 4 l-4 4 Z" fill="#fff" opacity=".85"/>';
  return '<g transform="translate(' + h.x.toFixed(1) + ' ' + h.y.toFixed(1) + ') rotate(' + r.toFixed(1) + ')"><g class="tr-sword">' +
    '<rect x="-5.5" y="' + -(L + 4) + '" width="11" height="' + L + '" rx="3" fill="' + pcHex(p) + '" stroke="#150733" stroke-width="2"/>' + ito +
    '<rect x="-6.5" y="' + -(L + 10) + '" width="13" height="7" rx="2.5" fill="#2b2b33" stroke="#150733" stroke-width="1.6"/>' +
    '<ellipse cx="0" cy="-3" rx="11.5" ry="4.6" fill="#e3b448" stroke="#150733" stroke-width="2"/><ellipse cx="-3" cy="-4" rx="4" ry="1.4" fill="#fff4c8"/></g></g>';
}
PARTY.taru = {
  init(T) { T.trap = rint(0, TARU_N - 1); T.stuck = []; },
  info: T => 'のこりの穴 <b>' + (TARU_N - T.stuck.length) + '</b>（当たりは1つ）',
  art: () => taruSVG(),
  hit(T, i) {
    if (T.stuck.includes(i)) return;
    T.busy = true; T.stuck.push(i);
    $('trSwords').insertAdjacentHTML('beforeend', taruSword(TARU_HOLES[i], pgNow()));
    const svg = $('trSvg');
    restartAnim(svg, 'thud');
    SE.play('stab'); vibrate(30);
    partyStake();
    if (i === T.trap) { toolLater(() => { svg.classList.add('brink'); hushBeat('toolOv', 800, taruPop, null, false, [$('pgArt')]); }, 330); return; }
    const left = TARU_N - T.stuck.length;
    svg.classList.toggle('lv1', left <= 6); svg.classList.toggle('lv2', left <= 3);
    toolLater(() => partyNext(420), 380);
  },
};
function taruPop() {
  const svg = $('trSvg'), man = $('trOyaji'), q = relPos(man);
  svg.appendChild(man);   /* in front of the barrel while it flies and lands */
  const cl = man.firstElementChild; if (cl) cl.removeAttribute('clip-path');
  svg.classList.remove('brink');
  svg.classList.add('pop', 'slow');
  SE.play('boing'); flash('#ffe066'); shake(true);
  FXC.burst(q.x, q.y, 70, { colors: ['#ffd23f', '#ff4fa3', '#35e0ff', '#ffffff', '#e8233f'], star: true, speed: 14 });
  telop('ポーン！！', 'red', 1300);
  /* …and he comes down on the loser's name */
  const j = tool.k % tool.ps.length, chip = $('pgO' + j);
  toolLater(() => {
    if (!chip) return;
    const to = ovPoint('toolOv', chip), from = { x: to.x + 40, y: -80 };
    flyIn('toolOv', '<svg viewBox="104 14 116 92" class="fx-oyaji">' + OYAJI_SVG + '</svg>', from, { x: to.x, y: to.y - to.h * 0.9 }, { ms: 700, arc: 0, spin: 360, s0: 1.4, s2: 1 });
    SE.play('dropLand');
    toolLater(() => { chip.classList.remove('bonk'); void chip.offsetWidth; chip.classList.add('bonk'); }, 700);
  }, 1500);
  partyLose(2500);
}

/* パクッとワニ: a cute crocodile with its mouth wide open and 10 teeth; one hidden tooth makes it snap shut (パクッ).
   Pressing a tooth zooms in on it for about 2 seconds — どっちかな〜 — before it either lets you off or bites */
const WANI_N = 10;
const WANI_TEETH = (() => { const out = []; for (let k = 0; k < WANI_N; k++) { const ph = (162 - k * 16) * Math.PI / 180; out.push({ x: 160 + 115 * Math.cos(ph), y: 171 + 46 * Math.sin(ph), s: 0.82 + 0.3 * Math.sin(ph) }); } return out; })();
function waniSVG() {
  const INK = '#150733';
  const qb = t => { const u = 1 - t; return [u * u * 296 + 2 * u * t * 160 + t * t * 24, u * u * 150 + 2 * u * t * 108 + t * t * 150]; };
  /* little round teeth along the upper jaw */
  let top = '';
  for (let k = 1; k <= 9; k++) { const [x, y] = qb(k / 10); top += '<path d="M' + (x - 7).toFixed(1) + ' ' + (y - 2).toFixed(1) + ' Q' + (x - 7).toFixed(1) + ' ' + (y + 11).toFixed(1) + ' ' + x.toFixed(1) + ' ' + (y + 11).toFixed(1) + ' Q' + (x + 7).toFixed(1) + ' ' + (y + 11).toFixed(1) + ' ' + (x + 7).toFixed(1) + ' ' + (y - 2).toFixed(1) + ' Z" fill="#fff" stroke="#cfc6dd" stroke-width="1.4"/>'; }
  const teeth = WANI_TEETH.map((t, i) => '<g transform="translate(' + t.x.toFixed(1) + ' ' + t.y.toFixed(1) + ') scale(' + t.s.toFixed(2) + ')"><g class="wn-tooth" id="wnT' + i + '">' +
    '<path d="M-10 3 L-10 -12 Q-10 -25 0 -25 Q10 -25 10 -12 L10 3 Z" fill="#fff" stroke="#c9bfd9" stroke-width="1.8"/><path d="M-4.5 -4 L-4.5 -14 Q-4.5 -19 -1 -20.5" stroke="#eef3ff" stroke-width="3" fill="none" stroke-linecap="round"/></g></g>').join('');
  /* a round tap area per tooth, as big as it can be without reaching into the next tooth's */
  const hits = WANI_TEETH.map((t, i) => {
    const near = WANI_TEETH.filter((_, j) => Math.abs(j - i) === 1).map(u => Math.hypot(u.x - t.x, u.y - t.y));
    return '<circle cx="' + t.x.toFixed(1) + '" cy="' + (t.y - 12 * t.s).toFixed(1) + '" r="' + Math.min(19, Math.min.apply(null, near) / 2).toFixed(1) + '" class="pg-hit" data-tl="hit" data-i="' + i + '"/>';
  }).join('');
  /* big round eyes on top of the head, shiny pupils, blinking lids */
  const eye = x => '<g class="wn-eye" transform="translate(' + x + ' 40)"><circle r="31" fill="url(#wnSkin)" stroke="' + INK + '" stroke-width="3.2"/>' +
    '<circle r="23" fill="#fff" stroke="' + INK + '" stroke-width="2.4"/>' +
    '<g class="wn-pupil"><circle r="13.5" fill="' + INK + '"/><circle cx="-5" cy="-5.5" r="5" fill="#fff"/><circle cx="4.5" cy="4.5" r="2.2" fill="#fff"/></g>' +
    '<path class="wn-lid" d="M-24 0 A24 24 0 0 1 24 0 A24 24 0 0 1 -24 0 Z" fill="#7fdc78" stroke="' + INK + '" stroke-width="2.4"/>' +
    '<path class="wn-shut" d="M-14 5 Q0 -9 14 5" fill="none" stroke="' + INK + '" stroke-width="4.2" stroke-linecap="round"/>' +
    '<path class="wn-brow" d="M-22 -34 Q-4 -44 20 -32" fill="none" stroke="' + INK + '" stroke-width="4.5" stroke-linecap="round"/></g>';
  return '<svg class="wn-svg" id="wnSvg" viewBox="0 0 320 304" role="img" aria-label="ワニ">' +
    '<defs><linearGradient id="wnSkin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b6f5a0"/><stop offset=".55" stop-color="#78d977"/><stop offset="1" stop-color="#4fbf63"/></linearGradient>' +
    '<linearGradient id="wnSkin2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fdc78"/><stop offset="1" stop-color="#47b45c"/></linearGradient>' +
    '<radialGradient id="wnMouth" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#b8325b"/><stop offset=".6" stop-color="#ff6f93"/><stop offset="1" stop-color="#ffa5bd"/></radialGradient></defs>' +
    '<ellipse cx="160" cy="294" rx="140" ry="10" fill="rgba(0,0,0,.25)"/>' +
    '<g class="wn-mouth"><ellipse cx="160" cy="166" rx="125" ry="56" fill="url(#wnMouth)" stroke="' + INK + '" stroke-width="3"/>' +
    '<path d="M112 206 Q160 158 208 206 Q160 230 112 206 Z" fill="#ffc0cf" stroke="#d94f73" stroke-width="2.2"/><path d="M160 186 L160 214" stroke="#ef7d9a" stroke-width="2.2" stroke-linecap="round"/></g>' +
    /* lower jaw: a soft round chin with a cream belly */
    '<path d="M30 172 A130 52 0 0 0 290 172 C 292 236, 236 290, 160 292 C 84 290, 28 236, 30 172 Z" fill="url(#wnSkin2)" stroke="' + INK + '" stroke-width="3"/>' +
    '<path d="M78 236 Q160 268 242 236 Q228 280 160 282 Q92 280 78 236 Z" fill="#fff6c9" stroke="' + INK + '" stroke-width="2.2" opacity=".95"/>' +
    '<path d="M104 252 Q160 270 216 252 M124 268 Q160 278 196 268" fill="none" stroke="#f0d98a" stroke-width="3" stroke-linecap="round"/>' +
    teeth +
    '<g class="wn-top" id="wnTop"><g class="wn-growl">' +
    '<path d="M24 150 C 20 96, 72 50, 160 48 C 248 50, 300 96, 296 150 Q 160 108 24 150 Z" fill="url(#wnSkin)" stroke="' + INK + '" stroke-width="3"/>' + top +
    /* soft spots, a round snout with two little nostrils, pink cheeks */
    '<circle cx="92" cy="104" r="7" fill="#a8ef94"/><circle cx="228" cy="104" r="7" fill="#a8ef94"/><circle cx="118" cy="90" r="4.5" fill="#a8ef94"/><circle cx="202" cy="90" r="4.5" fill="#a8ef94"/>' +
    '<ellipse cx="160" cy="108" rx="30" ry="13" fill="#8ee485" stroke="' + INK + '" stroke-width="2.4"/>' +
    '<ellipse cx="149" cy="107" rx="4.2" ry="5.4" fill="' + INK + '"/><ellipse cx="171" cy="107" rx="4.2" ry="5.4" fill="' + INK + '"/>' +
    '<ellipse class="wn-cheek" cx="66" cy="126" rx="15" ry="8" fill="#ff9fbf"/><ellipse class="wn-cheek" cx="254" cy="126" rx="15" ry="8" fill="#ff9fbf"/>' +
    eye(104) + eye(216) + '<g class="wn-sweat"><path d="M268 58 Q276 72 268 80 Q260 72 268 58 Z" fill="#9fe2ff" stroke="' + INK + '" stroke-width="2"/></g>' +
    '</g></g>' + hits + '</svg>';
}
PARTY.wani = {
  init(T) { T.trap = rint(0, WANI_N - 1); T.down = []; },
  info: T => 'のこりの歯 <b>' + (WANI_N - T.down.length) + '</b>（パクッとする歯は1本）',
  art: () => waniSVG(),
  hit(T, i) {
    if (T.down.includes(i)) return;
    T.busy = true; T.down.push(i);
    const t = WANI_TEETH[i], svg = $('wnSvg');
    $('wnT' + i).classList.add('down');
    /* the eyes look at the tooth; the zoom heads most of the way toward it */
    svg.style.setProperty('--lx', ((t.x - 160) / 22).toFixed(1) + 'px');
    svg.style.setProperty('--zx', ((160 - t.x) / 320 * 70).toFixed(1) + '%');
    svg.style.setProperty('--zy', ((150 - (t.y - 10)) / 304 * 40).toFixed(1) + '%');
    SE.play('tooth'); vibrate(20);
    partyStake();
    const left = WANI_N - T.down.length, wait = 2150 + Math.max(0, 5 - left) * 260;
    toolLater(() => { svg.classList.add('zoom', 'tense'); svg.classList.toggle('smug', left <= 4); SE.play('wnHmm'); if (wait > 2300) toolLater(() => SE.play('wnHmm'), 1600); $('toolSub').innerHTML = '<b class="wn-hmm">どっちかな〜…</b>'; }, 150);
    toolLater(() => {
      if (i === T.trap) {
        /* a feint: it looks like it's letting you off… */
        svg.classList.remove('tense', 'smug'); svg.classList.add('phew');
        $('toolSub').innerHTML = '<b>セーフ…？</b>';
        hushBeat('toolOv', 750, () => { svg.classList.remove('phew'); waniBite(); }, null, false, [$('pgArt')]);
        return;
      }
      svg.classList.remove('tense');
      svg.classList.add('phew');
      svg.classList.remove('smug');
      SE.play('wnSafe'); vibrate(15);
      $('toolSub').innerHTML = '<b>セーフ！</b>';
      const q = relPos(svg); FXC.burst(q.x, q.y, 24, { colors: ['#ffffff', '#b6f5a0', '#ffd83d'], star: true, speed: 7 });
      toolLater(() => {
        svg.classList.remove('zoom', 'phew');
        const left = WANI_N - T.down.length;
        svg.classList.toggle('lv1', left <= 5); svg.classList.toggle('lv2', left <= 3);
        toolLater(() => partyNext(300), 450);
      }, 650);
    }, wait);
  },
};
function waniBite() {
  const svg = $('wnSvg');
  svg.classList.remove('tense');
  svg.classList.add('bite');
  $('toolSub').innerHTML = '<b>パクッ！！</b>';
  SE.play('bite'); flash('#ff2a3a'); shake(true);
  toolLater(() => { const q = relPos(svg); FXC.burst(q.x, q.y + q.h * 0.15, 40, { colors: ['#ffffff', '#ff2a3a', '#ffd23f'], star: true, speed: 11 }); }, 90);
  toolLater(() => svg.classList.remove('zoom'), 900);
  telop('パクッ！！', 'red', 1300);
  partyLose(1900);
}

/* マインスイーパー: 5×5 ground, 6 mines (never under the first spade); an opened square shows how many mines touch it */
const MINE_SIZE = 5, MINE_COUNT = 6;
const MINE_SVG = '<svg class="mn-mine" viewBox="-20 -20 40 40" aria-hidden="true"><g stroke="#150733" stroke-width="3" stroke-linecap="round"><path d="M0 -17v34M-17 0h34M-12 -12l24 24M12 -12l-24 24"/></g>' +
  '<circle r="11.5" fill="#2b2d33" stroke="#150733" stroke-width="2"/><circle cx="-4" cy="-4.5" r="3.2" fill="#fff" opacity=".55"/><circle class="mn-led" cx="3.5" cy="3.5" r="2.8" fill="#ff3b30"/></svg>';
function mineCount(T, i) {
  const r = Math.floor(i / MINE_SIZE), c = i % MINE_SIZE;
  let n = 0;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = r + dr, cc = c + dc;
    if ((dr || dc) && rr >= 0 && rr < MINE_SIZE && cc >= 0 && cc < MINE_SIZE && T.mines.includes(rr * MINE_SIZE + cc)) n++;
  }
  return n;
}
PARTY.mine = {
  init(T) { T.mines = null; T.open = []; },
  info: T => '地雷 <b>' + MINE_COUNT + '</b>コ ・ 数字はとなりの地雷の数',
  art() {
    let h = '<div class="mn-field"><div class="mn-sign"><span>危険</span>マインスイーパー</div><div class="mn-grid" id="mnGrid">';
    for (let i = 0; i < MINE_SIZE * MINE_SIZE; i++) h += '<button type="button" class="mn-c" data-tl="hit" data-i="' + i + '" aria-label="マス' + (i + 1) + '" style="--gr:' + rint(0, 3) + '"></button>';
    return h + '</div></div>';
  },
  hit(T, i, el) {
    if (T.open.includes(i) || el.disabled) return;
    if (!T.mines) T.mines = shuffle(Array.from({ length: MINE_SIZE * MINE_SIZE }, (_, k) => k).filter(k => k !== i)).slice(0, MINE_COUNT);
    T.busy = true; T.open.push(i); el.disabled = true;
    if (T.mines.includes(i)) { mineBoom(T, i, el); return; }
    const n = mineCount(T, i);
    el.classList.add('op');
    el.innerHTML = '<i class="mn-turf"></i>' + (n ? '<b class="mn-n n' + n + '">' + n + '</b>' : '<i class="mn-zero"></i>');
    el.setAttribute('aria-label', n ? 'となりに地雷' + n + 'コ' : '地雷なし');
    SE.play('dig');
    if (n >= 3) { el.classList.add('warn'); toolLater(() => SE.play('mnWarn'), 160); }
    const q = relPos(el); FXC.burst(q.x, q.y, 14, { colors: ['#8a5a2b', '#5e3d22', '#b98552', '#4caf3a'], speed: 6 });
    toolLater(() => partyNext(420), 380);
  },
};
function mineBoom(T, i, el) {
  el.classList.add('op', 'armed'); el.innerHTML = MINE_SVG;
  hushBeat('toolOv', 750, () => mineBlast(T, i, el), null, true);
}
function mineBlast(T, i, el) {
  el.classList.remove('armed'); el.classList.add('boom');
  const f = $('pgArt'), r = el.getBoundingClientRect(), fr = f.getBoundingClientRect(), q = relPos(el);
  const at = 'left:' + (r.left - fr.left + r.width / 2).toFixed(0) + 'px;top:' + (r.top - fr.top + r.height / 2).toFixed(0) + 'px';
  f.insertAdjacentHTML('beforeend', '<i class="mn-blast" style="' + at + '"></i>' + [[-46, -64], [38, -72], [4, -100], [-10, -40]].map(([x, y], k) => '<i class="mn-smoke" style="' + at + ';--sx:' + x + 'px;--sy:' + y + 'px;animation-delay:' + (k * 0.08) + 's"></i>').join(''));
  SE.play('mnBoom'); flash('#ff7a1a'); shake(true);
  FXC.burst(q.x, q.y, 80, { colors: ['#ffe066', '#ff9f1c', '#ff3b30', '#6b6b6b', '#2b2b2b'], speed: 14 });
  telop('ドカーン！！', 'red', 1400);
  /* the rest go up one after another */
  const rest = T.mines.filter(m => m !== i);
  rest.forEach((m, k) => toolLater(() => {
    const c = $('mnGrid').children[m]; c.classList.add('op', 'mine', 'boom'); c.innerHTML = MINE_SVG; c.disabled = true;
    const rr = c.getBoundingClientRect(), p2 = 'left:' + (rr.left - fr.left + rr.width / 2).toFixed(0) + 'px;top:' + (rr.top - fr.top + rr.height / 2).toFixed(0) + 'px';
    f.insertAdjacentHTML('beforeend', '<i class="mn-blast sm" style="' + p2 + '"></i>');
    SE.play('mnPop'); shake(false);
    const q2 = relPos(c); FXC.burst(q2.x, q2.y, 24, { colors: ['#ffe066', '#ff9f1c', '#ff3b30', '#6b6b6b'], speed: 9 });
  }, 650 + k * 230));
  partyLose(950 + rest.length * 230);
}

/* ドクロめくり: 16 face-down cards — 1 skull, two "+1杯" (each makes the skull 1 cup heavier), the rest SAFE.
   On your turn flip as many as you dare (at least one), then hand it on */
const SK_N = 16;
const SK_FACE = {
  safe: '<div class="sk-face safe"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="#2fbf71" stroke="#150733" stroke-width="2.5"/><path d="M12 20.5l5.5 5.5L29 14.5" fill="none" stroke="#fff" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/></svg><b>SAFE</b></div>',
  plus: '<div class="sk-face plus"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3c3 7 11 10 11 20a11 11 0 0 1-22 0c0-5 3-8 5-10 0 4 2 6 4 6-2-6 0-12 2-16z" fill="#ff5a1f" stroke="#150733" stroke-width="2.2" stroke-linejoin="round"/><path d="M20 20c2 3 5 4 5 8a5 5 0 0 1-10 0c0-3 3-5 5-8z" fill="#ffd23f"/></svg><b>+1杯</b></div>',
  skull: '<div class="sk-face skull"><svg viewBox="0 0 40 40" aria-hidden="true"><g stroke-linecap="round"><path d="M6 33L34 9M6 9l28 24" stroke="#150733" stroke-width="7.5"/><path d="M6 33L34 9M6 9l28 24" stroke="#f1ece0" stroke-width="4.5"/></g>' +
    '<path d="M20 4.5c-8 0-13 5.5-13 12.5 0 4 2 6.6 4.6 8.2V30h16.8v-4.8C31 23.6 33 21 33 17 33 10 28 4.5 20 4.5z" fill="#f6f1e4" stroke="#150733" stroke-width="2.2"/>' +
    '<circle class="sk-eye" cx="15" cy="17" r="3.8" fill="#ff2a3a"/><circle class="sk-eye" cx="25" cy="17" r="3.8" fill="#ff2a3a"/><path d="M20 21l-2.2 4h4.4z" fill="#150733"/>' +
    '<path d="M15.5 30v-3.4M18.5 30v-3.4M21.5 30v-3.4M24.5 30v-3.4" stroke="#150733" stroke-width="1.5"/></svg><b>ドクロ</b></div>',
};
PARTY.skull = {
  init(T) { T.faces = shuffle(['skull', 'plus', 'plus'].concat(Array(SK_N - 3).fill('safe'))); T.open = []; },
  info: T => 'のこり <b>' + (SK_N - T.open.length) + '</b>枚 ・ ドクロ1枚・' + (isMini() ? '+1' : '+1杯') + 'が2枚 ・ 何枚めくってもOK',
  buttons: T => '<button type="button" class="pbtn big main pg-pass sk-pass" data-tl="pass"' + (T.acts ? '' : ' disabled') + '>' + (T.acts ? T.acts + '枚めくった！ 次の人へ ▶' : '1枚以上めくってね') + '</button>',
  art() {
    let h = '<div class="sk-grid">';
    for (let i = 0; i < SK_N; i++) h += '<button type="button" class="sk-card" data-tl="hit" data-i="' + i + '" aria-label="カード' + (i + 1) + '"><span class="flip" id="skC' + i + '"><span class="flip-in"><span class="flip-b"><span class="sk-back"><i>?</i></span></span><span class="flip-f"></span></span></span></button>';
    return h + '</div>';
  },
  hit(T, i, el) {
    if (T.open.includes(i) || el.disabled) return;
    T.busy = true; T.open.push(i); T.acts++; el.disabled = true;
    toolActs(TOOL_CLOSE, false);
    const f = T.faces[i], box = $('skC' + i);
    box.querySelector('.flip-f').innerHTML = isMini() ? SK_FACE[f].replace('+1杯', '+1') : SK_FACE[f];
    const unseen = SK_N - T.open.length + 1, risk = 1 / unseen;
    const lv = risk >= 0.25 ? 2 : risk >= 0.12 ? 1 : 0, hold = [560, 900, 1350][lv];
    el.classList.add('lift', 'risk' + lv); SE.play('skLift');
    if (lv === 2) toolLater(() => SE.play('skLift'), 600);
    toolLater(() => {
      el.classList.remove('risk1', 'risk2');
      box.classList.add('open'); SE.play('skFlip');
      toolLater(() => skullResult(T, f, el), 420);
    }, hold);
  },
};
function skullResult(T, f, el) {
  partyStake();
  if (f === 'skull') {
    el.classList.add('hit-skull');
    T.busy = true; toolActs('', false);
    hushBeat('toolOv', 700, () => {
      /* the skull comes at the screen and laughs */
      $('toolOv').insertAdjacentHTML('beforeend', '<i class="fx-fly sk-giant" aria-hidden="true">' + SK_FACE.skull + '</i>');
      SE.play('skDoom'); SE.play('skLaugh', 0.15); flash('#7a1fff'); shake(true);
      telop('ドクロ……！', 'devil', 1500);
      partyLose(2300);
    });
    return;
  }
  if (f === 'plus') {
    T.cups++;
    partyStake(); tmPop($('pgCups'));
    SE.play('skPlus');
    telop((isMini() ? '+1！' : '+1杯！') + '<small>ドクロが重くなった…</small>', 'sm', 1200);
  } else SE.play('skSafe');
  /* still your turn: flip another, or hand it on */
  T.busy = false;
  partyButtons();
}

/* 風船パンク: pump 1–3 times, then hand it on. It bursts at a hidden number of pumps (5–20); its size never gives that away */
const BL_COLORS = [['#ff3b5c', '#ffc2cc', '#a8102b'], ['#2f8cff', '#c2dcff', '#0f4aa0'], ['#ffcf2e', '#fff3b8', '#b98000'], ['#33d17a', '#c3f5d8', '#13763a'], ['#ff6fd8', '#ffd6f4', '#a5168f'], ['#ff8a2a', '#ffd8b8', '#ad4b06']];
const BL_PATH = 'M150 20 C 222 20, 262 80, 254 142 C 246 200, 196 244, 158 256 L142 256 C 104 244, 54 200, 46 142 C 38 80, 78 20, 150 20 Z';
function balloonSVG(T) {
  const [c, cl, cd] = T.col;
  let shards = '';
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * Math.PI * 2 + Math.random() * 0.4, d = 90 + Math.random() * 70;
    shards += '<path class="bl-sh" style="--dx:' + (Math.cos(a) * d).toFixed(0) + 'px;--dy:' + (Math.sin(a) * d + 40).toFixed(0) + 'px;--r:' + rint(-300, 300) + 'deg" d="M-17 -4 Q-4 -18 17 -6 Q4 2 -17 -4 Z" fill="' + c + '" stroke="#150733" stroke-width="2"/>';
  }
  let star = '';
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, r = k % 2 ? 46 : 74; star += (k ? 'L' : 'M') + (Math.cos(a) * r).toFixed(1) + ' ' + (Math.sin(a) * r * 0.72).toFixed(1) + ' '; }
  return '<svg class="bl-svg" id="blSvg" viewBox="0 0 320 380" data-tl="hit" data-i="0" role="img" aria-label="風船">' +
    '<defs><radialGradient id="blG" cx="36%" cy="28%" r="78%"><stop offset="0" stop-color="' + cl + '"/><stop offset=".42" stop-color="' + c + '"/><stop offset="1" stop-color="' + cd + '"/></radialGradient>' +
    '<linearGradient id="blMetal" x1="0" x2="1"><stop offset="0" stop-color="#8b939e"/><stop offset=".45" stop-color="#eef2f6"/><stop offset="1" stop-color="#6b737e"/></linearGradient>' +
    '<linearGradient id="blPumpG" x1="0" x2="1"><stop offset="0" stop-color="#1f4fa8"/><stop offset=".45" stop-color="#4f8cff"/><stop offset="1" stop-color="#173f8a"/></linearGradient></defs>' +
    '<ellipse cx="170" cy="366" rx="128" ry="10" fill="rgba(0,0,0,.25)"/>' +
    '<path d="M234 344 C 196 362, 150 346, 150 268" fill="none" stroke="#150733" stroke-width="8" stroke-linecap="round"/><path d="M234 344 C 196 362, 150 346, 150 268" fill="none" stroke="#3a3d48" stroke-width="4.5" stroke-linecap="round"/>' +
    '<g class="bl-pump"><rect x="212" y="350" width="84" height="12" rx="5" fill="#2b2d33" stroke="#150733" stroke-width="2.5"/>' +
    '<g class="bl-handle"><rect x="251" y="222" width="6" height="46" fill="url(#blMetal)" stroke="#150733" stroke-width="1.5"/><rect x="224" y="212" width="60" height="13" rx="6.5" fill="#2b2d33" stroke="#150733" stroke-width="2.5"/><rect x="230" y="215" width="20" height="3" rx="1.5" fill="#fff" opacity=".25"/></g>' +
    '<rect x="238" y="262" width="32" height="90" rx="7" fill="url(#blPumpG)" stroke="#150733" stroke-width="2.5"/><rect x="235" y="257" width="38" height="10" rx="3" fill="#2b2d33" stroke="#150733" stroke-width="2"/>' +
    '<path d="M246 276v64" stroke="#fff" stroke-opacity=".35" stroke-width="4" stroke-linecap="round"/><rect x="226" y="338" width="14" height="10" rx="2" fill="#2b2d33" stroke="#150733" stroke-width="1.8"/></g>' +
    '<g id="blBody" class="bl-body"><g class="bl-tight"><g class="bl-wob">' +
    '<path d="' + BL_PATH + '" fill="url(#blG)" stroke="#150733" stroke-width="3" vector-effect="non-scaling-stroke"/>' +
    '<path d="M142 255 L158 255 L163 268 Q150 272 137 268 Z" fill="' + cd + '" stroke="#150733" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
    '<ellipse cx="104" cy="80" rx="17" ry="32" transform="rotate(28 104 80)" fill="#fff" opacity=".5"/><ellipse cx="118" cy="130" rx="6" ry="10" transform="rotate(20 118 130)" fill="#fff" opacity=".32"/>' +
    '</g></g></g>' +
    '<g id="blShards" class="bl-shards">' + shards + '</g>' +
    '<g id="blBang" class="bl-bang"><g class="bl-bang-in"><path d="' + star + 'Z" fill="#ffe066" stroke="#150733" stroke-width="3.5" stroke-linejoin="round"/><text y="10" class="bl-bang-t">パーン!!</text></g></g>' +
    '</svg>';
}
function balloonSize(T) {
  const s = 0.36 + 0.64 * Math.min(1, T.pumps / 21);
  $('blBody').style.transform = 'scale(' + s.toFixed(3) + ')';
  $('blSvg').classList.toggle('tight', s > 0.8);
  return s;
}
PARTY.balloon = {
  init(T) { T.limit = rint(5, 20); T.pumps = 0; T.col = BL_COLORS[rint(0, BL_COLORS.length - 1)]; },
  info: () => '1人1〜3回 ・ どこで割れるかは誰にも分からない',
  art: T => balloonSVG(T),
  buttons: T => '<button type="button" class="pbtn big main pg-go" data-tl="go"' + (T.acts >= 3 ? ' disabled' : '') + '>シュッ！<small>' + pips(T.acts, 3) + '</small></button>' +
    '<button type="button" class="pbtn cyan small pg-pass" data-tl="pass"' + (T.acts ? '' : ' disabled') + '>次の人へ ▶</button>',
  hit(T) { this.go(T); },
  go(T) {
    if (T.acts >= 3) return;
    T.acts++; T.pumps++;
    restartAnim($('blSvg'), 'pumpA');
    SE.play('pump'); vibrate(15);
    if (T.pumps >= T.limit) { T.busy = true; toolActs('', false); toolLater(() => { $('blSvg').classList.add('brink'); hushBeat('toolOv', 700, balloonPop, null, false, [$('pgArt')]); }, 240); return; }
    const sz = balloonSize(T);
    if (sz > 0.5 && Math.random() < (sz - 0.4) * 1.6) toolLater(() => SE.play('squeak'), 120);
    if (sz > 0.78) toolLater(() => SE.play('squeak'), 300);
    partyButtons();
    if (T.acts >= 3) { T.busy = true; toolLater(() => partyNext(300), 650); }
  },
};
function balloonPop() {
  const T = tool, svg = $('blSvg'), s = balloonSize(T);
  const cy = 268 - 136 * s;
  $('blShards').setAttribute('transform', 'translate(150 ' + cy.toFixed(0) + ')');
  $('blBang').setAttribute('transform', 'translate(150 ' + cy.toFixed(0) + ')');
  svg.classList.remove('brink');
  svg.classList.add('popped', 'slow');
  const q = relPos($('blBang'));
  SE.play('burst'); flash('#ffffff'); shake(true);
  FXC.burst(q.x, q.y, 70, { colors: [T.col[0], T.col[1], '#ffffff', '#ffd23f'], speed: 15, star: true });
  const chip = $('pgO' + (T.k % T.ps.length));
  toolLater(() => { if (!chip) return; const c = relPos(chip); FXC.burst(c.x, c.y - 70, 80, { colors: [T.col[0], T.col[1], '#ffffff', '#ffd23f', '#35e0ff'], speed: 5, angle: Math.PI / 2, spread: 1.6, g: 0.18 }); chip.classList.add('bonk'); }, 700);
  partyLose(2200);
}

/* シャンパン振り: shake 1–5 times, then hand it on. Each shake adds a hidden 1–3 of pressure; the cork flies at a hidden 14–30 */
const CH_BODY = 'M134 96 L134 156 C 134 186, 94 196, 94 236 L94 394 Q94 408 108 408 L192 408 Q206 408 206 394 L206 236 C 206 196, 166 186, 166 156 L166 96 Z';
function champSVG() {
  let bub = '';
  for (let k = 0; k < 18; k++) bub += '<circle class="ch-b" cx="' + rint(102, 198) + '" cy="' + rint(330, 404) + '" r="' + (1.8 + Math.random() * 2.8).toFixed(1) + '" style="--d:' + (-Math.random() * 1.6).toFixed(2) + 's"/>';
  return '<svg class="ch-svg" id="chSvg" viewBox="0 0 300 430" data-tl="hit" data-i="0" data-fz="0" role="img" aria-label="シャンパン">' +
    '<defs><linearGradient id="chGlass" x1="0" x2="1"><stop offset="0" stop-color="#062b18"/><stop offset=".22" stop-color="#14663d"/><stop offset=".36" stop-color="#2c9e62"/><stop offset=".55" stop-color="#11552f"/><stop offset="1" stop-color="#041d10"/></linearGradient>' +
    '<linearGradient id="chFoil" x1="0" x2="1"><stop offset="0" stop-color="#8a6116"/><stop offset=".3" stop-color="#f6dd7a"/><stop offset=".5" stop-color="#d4a83a"/><stop offset=".75" stop-color="#f0cf63"/><stop offset="1" stop-color="#7a5410"/></linearGradient>' +
    '<linearGradient id="chCorkG" x1="0" x2="1"><stop offset="0" stop-color="#a8743e"/><stop offset=".45" stop-color="#e9bd80"/><stop offset="1" stop-color="#94622f"/></linearGradient>' +
    '<clipPath id="chIn"><path d="' + CH_BODY + '"/></clipPath></defs>' +
    '<ellipse cx="150" cy="414" rx="98" ry="12" fill="rgba(0,0,0,.35)"/>' +
    '<g class="ch-bottle">' +
    '<g class="ch-cork" id="chCork"><path d="M134 98 L134 70 Q134 52 150 52 Q166 52 166 70 L166 98 Z" fill="url(#chCorkG)" stroke="#150733" stroke-width="2.5"/>' +
    '<path d="M138 63h24M137 73h26M137 83h26" stroke="#7a4e22" stroke-opacity=".45" stroke-width="1.5"/>' +
    '<path d="M139 58 L136 100 M161 58 L164 100 M150 52 L150 100" stroke="#d6dbe1" stroke-width="2.2"/><ellipse cx="150" cy="54" rx="10.5" ry="4.2" fill="#e3e7ec" stroke="#150733" stroke-width="1.6"/></g>' +
    '<path d="' + CH_BODY + '" fill="url(#chGlass)" stroke="#150733" stroke-width="3"/>' +
    '<g clip-path="url(#chIn)" class="ch-bubbles">' + bub + '</g>' +
    '<path d="M106 250 L106 388" stroke="#fff" stroke-opacity=".28" stroke-width="7" stroke-linecap="round"/><path d="M112 216 Q120 198 140 188" stroke="#fff" stroke-opacity=".22" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<path d="M130 92 L170 92 L173 152 Q150 160 127 152 Z" fill="url(#chFoil)" stroke="#150733" stroke-width="2.5" stroke-linejoin="round"/>' +
    '<path d="M138 100 l4 40 M150 100 l-2 48 M161 100 l3 42" stroke="#7a5410" stroke-opacity=".35" stroke-width="1.3"/>' +
    '<path d="M114 198 Q150 210 186 198 L191 216 Q150 230 109 216 Z" fill="#c8102e" stroke="#150733" stroke-width="2.2" stroke-linejoin="round"/>' +
    '<g transform="translate(150 306)"><rect x="-50" y="-42" width="100" height="84" rx="10" fill="#f7eed6" stroke="#d4a83a" stroke-width="3"/><rect x="-44" y="-36" width="88" height="72" rx="7" fill="none" stroke="#150733" stroke-opacity=".3" stroke-width="1"/>' +
    '<path d="M0 -31 l3 6.2 6.8 1 -4.9 4.8 1.2 6.8 -6.1 -3.2 -6.1 3.2 1.2 -6.8 -4.9 -4.8 6.8 -1z" fill="#d4a83a"/><text y="7" class="ch-l1">SAKE</text><text y="29" class="ch-l2">GO!!</text></g>' +
    '<g class="ch-foam"><path d="M134 100 C 130 120, 128 138, 133 150 C 137 158, 141 150, 140 136 C 139 122, 142 110, 142 100 Z M160 100 C 162 116, 166 132, 168 140 C 170 148, 175 144, 174 132 C 172 118, 168 108, 166 100 Z" fill="#fffdf4" stroke="#150733" stroke-width="2"/>' +
    '<path d="M124 98 C 108 86, 114 62, 132 64 C 134 44, 162 40, 168 58 C 186 54, 196 76, 178 88 C 190 100, 170 112, 158 102 C 150 116, 130 112, 124 98 Z" fill="#fffdf4" stroke="#150733" stroke-width="2.2"/></g>' +
    '</g></svg>';
}
PARTY.champ = {
  init(T) { T.limit = rint(14, 30); T.pres = 0; T.shakes = 0; },
  info: () => '1人1〜5回 ・ いつ栓が飛ぶかは誰にも分からない',
  art: () => champSVG(),
  buttons: T => '<button type="button" class="pbtn big main pg-go" data-tl="go"' + (T.acts >= 5 ? ' disabled' : '') + '>振る！<small>' + pips(T.acts, 5) + '</small></button>' +
    '<button type="button" class="pbtn cyan small pg-pass" data-tl="pass"' + (T.acts ? '' : ' disabled') + '>次の人へ ▶</button>',
  hit(T) { this.go(T); },
  go(T) {
    if (T.acts >= 5) return;
    T.acts++; T.shakes++; T.pres += rint(1, 3);
    const svg = $('chSvg');
    restartAnim(svg, 'shk');
    svg.setAttribute('data-fz', String(Math.min(3, Math.floor(T.shakes / 4))));
    SE.play('slosh'); vibrate(25);
    if (T.shakes >= 3) { const qn = relPos($('chCork')); FXC.burst(qn.x, qn.y + 30, Math.min(18, T.shakes * 2), { colors: ['#ffffff', '#fff8e1', '#ffeab0'], speed: 4, angle: -Math.PI / 2, spread: 1.4, g: 0.25 }); }
    if (T.pres >= T.limit) { T.busy = true; toolActs('', false); toolLater(() => { svg.classList.add('brink'); hushBeat('toolOv', 650, champPop, null, false, [$('pgArt')]); }, 420); return; }
    partyButtons();
    if (T.acts >= 5) { T.busy = true; toolLater(() => partyNext(300), 700); }
  },
};
function champPop() {
  const svg = $('chSvg'), q = relPos($('chCork')), cork = $('chCork');
  const T = tool, chip = $('pgO' + (T.k % T.ps.length));
  const from = ovPoint('toolOv', cork);
  svg.classList.remove('brink');
  svg.classList.add('popped', 'flown');
  if (chip) {
    const to = ovPoint('toolOv', chip);
    flyIn('toolOv', '<svg viewBox="128 46 44 58" class="fx-cork"><path d="M134 98 L134 70 Q134 52 150 52 Q166 52 166 70 L166 98 Z" fill="#e2b06f" stroke="#150733" stroke-width="2.5"/><path d="M138 63h24M137 73h26M137 83h26" stroke="#7a4e22" stroke-opacity=".45" stroke-width="1.5"/></svg>',
      from, to, { ms: 1400, arc: 220, bend: -40, spin: 1080, s0: 1, s1: 2.2, s2: 1.1 });
    SE.play('corkFly', 0.1);
    toolLater(() => { SE.play('corkBonk'); chip.classList.remove('bonk'); void chip.offsetWidth; chip.classList.add('bonk'); const c = relPos(chip); FXC.burst(c.x, c.y, 26, { colors: ['#ffffff', '#ffd23f', '#e2b06f'], star: true, speed: 8 }); }, 1450);
  }
  SE.play('cork'); flash('#fff4c2'); shake(true);
  const foam = ['#ffffff', '#fff8e1', '#ffeab0', '#f3d36b', '#d4af37'];
  FXC.burst(q.x, q.y + 14, 90, { colors: foam, speed: 17, angle: -Math.PI / 2, spread: 0.9, g: 0.34 });
  toolLater(() => FXC.burst(q.x, q.y + 20, 60, { colors: foam, speed: 13, angle: -Math.PI / 2, spread: 1.3, g: 0.34 }), 180);
  telop('ポンッ！！', '', 1300);
  partyLose(2400);
}


/* ---------- あそびの記録（この端末だけ）と、全員分の利用状況（自前の集計サーバー server/collector.js。STAT_URL を入れたときだけ動く）.
   Only counts are kept or sent: never player names. The artifact version keeps its own device record and sends nothing ---------- */
const USE_KEY = 'sakego-usage';
const PRIVACY_URL = 'https://shugodensetsu.github.io/privacy.html', TERMS_URL = 'https://shugodensetsu.github.io/terms.html';
const USE_GAP = 10 * 60 * 1000;   /* play time: a pause longer than 10 minutes isn't counted */
let USE = null;
const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function useLoad() {
  if (USE) return USE;
  try { USE = JSON.parse(localStorage.getItem(USE_KEY) || 'null'); } catch (_) { USE = null; }
  if (!USE || typeof USE !== 'object' || USE.v !== 1) USE = { v: 1 };
  /* only numbers are kept, whatever was saved: the record screen shows these values as they are */
  const num = x => (Number.isFinite(Number(x)) ? Number(x) : 0);
  ['first', 'games', 'done', 'draws', 'ms', 'cups', 'cur', 'last', 'ended'].forEach(k => { USE[k] = num(USE[k]); });
  if (!USE.first) USE.first = Date.now();
  ['days', 'players', 'cards', 'fx', 'mini', 'special', 'modes'].forEach(k => {
    const o = USE[k] && typeof USE[k] === 'object' ? USE[k] : {}, clean = {};
    Object.keys(o).forEach(j => { if (/^[\w-]{1,24}$/.test(j)) clean[j] = num(o[j]); });
    USE[k] = clean;
  });
  return USE;
}
function useSave() {
  const U = USE, keys = Object.keys(U.days).sort();
  if (keys.length > 200) keys.slice(0, keys.length - 200).forEach(k => delete U.days[k]);
  try { localStorage.setItem(USE_KEY, JSON.stringify(U)); } catch (_) { /* ignore */ }
}
const bump = (o, k, n) => { o[k] = (o[k] || 0) + (n == null ? 1 : n); };
/* time only: called as turns go by, so the time spent in a long mini game still counts if the game is left unfinished */
function useTick() {
  if (G && G.demo) return;
  const U = useLoad(), now = Date.now(), gid = G && G.gid;
  if (!gid) return;
  if (U.cur === gid && U.last) U.ms += Math.min(Math.max(0, now - U.last), USE_GAP);
  U.cur = gid; U.last = now;
  useSave();
  statTouch();
}
/* ホーム画面に追加: Android/Chrome give an install prompt (kept from beforeinstallprompt and shown as a button);
   iPhone/iPad Safari has none, so the button shows how to do it; inside LINE / Instagram / X's own browsers it can't be
   done at all, so it says to open the page in Safari/Chrome first. Hidden once it runs as an installed app */
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inAppBrowser = () => /\bLine\/|Instagram|FBAN|FBAV|Twitter|TikTok|BytedanceWebview/i.test(navigator.userAgent);
let installEvt = null;
function installSync() {
  const b = $('installBtn');
  if (b) b.hidden = !IS_APP || isStandalone() || !(installEvt || isIOS() || inAppBrowser());
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; installSync(); });
window.addEventListener('appinstalled', () => { installEvt = null; installSync(); useTrack('install', { how: 'done' }); });
async function installApp() {
  SE.play('tap');
  if (installEvt && !inAppBrowser()) {
    const e = installEvt; installEvt = null;
    try { e.prompt(); const r = await e.userChoice; if (r && r.outcome === 'dismissed') useTrack('install', { how: 'dismissed' }); } catch (_) { /* ignore */ }
    installSync();
    return;
  }
  const share = '<svg class="ins-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  $('insBody').innerHTML = inAppBrowser()
    ? '<p>いま開いているのは<b>LINEなどのアプリの中のブラウザ</b>なので、ここからは追加できません。</p><ol class="ins-steps"><li>画面の「…」や「︙」メニューを開く</li><li>「' + (isIOS() ? 'Safari' : 'ブラウザ') + 'で開く」を選ぶ</li><li>開いた画面で、もう一度このボタンを押す</li></ol>'
    : isIOS()
      ? '<ol class="ins-steps"><li>画面の下（iPadは上）の<b>共有ボタン</b> ' + share + ' をタップ</li><li>メニューを下へスクロールして<b>「ホーム画面に追加」</b></li><li>右上の<b>「追加」</b>で完了</li></ol>'
      : '<ol class="ins-steps"><li>ブラウザのメニュー（︙）を開く</li><li><b>「ホーム画面に追加」</b>または<b>「アプリをインストール」</b>を選ぶ</li></ol>';
  useTrack('install', { how: inAppBrowser() ? 'guide_inapp' : isIOS() ? 'guide_ios' : 'guide' });
  openOv('installOv');
}
/* 結果を画像でシェア: the ranking drawn on a canvas (1080×1350), previewed in a dialog, then sent through the phone's
   share sheet as a picture. Where pictures can't be shared (LINE's own browser, a computer…) it is saved instead,
   or, on iPhone, kept on screen to be saved by a long press. Names can be swapped for プレイヤー1・2… first */
let shot = null;
function cssVar(name, fb) { try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb; } catch (_) { return fb; } }
function rrect(x, c, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function fitFont(c, text, weight, size, family, maxW, min) {
  let s = size;
  for (; s > min; s -= 2) { c.font = weight + ' ' + s + 'px ' + family; if (c.measureText(text).width <= maxW) break; }
  return s;
}
async function resultImage(hide) {
  const W = 1080, H = 1350, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const DISP = '"Dela Gothic One","Hiragino Sans","Noto Sans JP",sans-serif', BODY = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif';
  const mini = isMini(), n = G.players.length;
  const key = p => (mini ? p.pts : p.total);
  const order = G.players.map((p, i) => Object.assign({ i }, p)).sort((a, b) => key(b) - key(a) || a.i - b.i);
  const maxK = key(order[0]), minK = key(order[order.length - 1]), spread = maxK > minK;
  const names = order.map(p => (hide ? 'プレイヤー' + (p.i + 1) : String(p.name)));
  try {
    await Promise.all([document.fonts.load('80px "Dela Gothic One"', APP_NAME + '結果発表0123456789杯'), document.fonts.load('800 44px "M PLUS Rounded 1c"', names.join('') + '不運王セーフ王無敗')]);
  } catch (_) { /* the fallback fonts are fine */ }
  const ink = cssVar('--ink', '#150733'), paper = cssVar('--paper', '#fffaf0'), yellow = cssVar('--yellow', '#ffd83d'), pink = cssVar('--pink', '#ff4fa3'), cyan = cssVar('--cyan', '#35e0ff');
  /* background: deep purple with rays from the top, like the app */
  c.fillStyle = cssVar('--bg', '#2a1266'); c.fillRect(0, 0, W, H);
  c.save(); c.translate(W / 2, 250); c.fillStyle = cssVar('--bg-ray', '#33197a');
  for (let k = 0; k < 18; k++) { c.rotate(Math.PI / 9); c.beginPath(); c.moveTo(0, 0); c.lineTo(-90, -1700); c.lineTo(90, -1700); c.closePath(); c.fill(); }
  c.restore();
  c.fillStyle = 'rgba(255,255,255,.07)';
  for (let y = 8; y < H; y += 30) for (let x = 8 + ((y / 30) % 2) * 15; x < W; x += 30) { c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fill(); }
  const outlined = (t, x, y, font, fill, stroke, lw, align) => {
    c.font = font; c.textAlign = align || 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    c.lineWidth = lw; c.strokeStyle = stroke; c.strokeText(t, x, y); c.fillStyle = fill; c.fillText(t, x, y);
  };
  outlined(APP_NAME, W / 2, 112, '64px ' + DISP, yellow, ink, 14);
  c.save(); c.translate(W / 2, 246); c.rotate(-0.03);
  outlined('結果発表！！', 6, 8, '112px ' + DISP, pink, ink, 22);
  outlined('結果発表！！', 0, 0, '112px ' + DISP, '#ffffff', ink, 14);
  c.restore();
  const d = new Date(), sub = [d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(), n + '人', mini ? 'ミニゲーム' + G.mini.log.length + '戦' : isPM() ? PM[G.mode].title + ' ' + G.turn + PM[G.mode].word : G.turn + 'ターン'];
  if (unitNote(G)) sub.push(unitNote(G));
  c.font = '800 34px ' + BODY; c.fillStyle = cssVar('--muted', '#c7b8f5'); c.textAlign = 'center'; c.fillText(sub.join(' ・ '), W / 2, 318);
  /* layout: the 不運王 (most drunk) gets a big card of their own, then everyone's ranking; the block sits in the middle */
  const areaTop = 345, areaBottom = H - 170, pad = 24;
  const heroH = spread ? (n >= 7 ? 190 : 230) : 0, heroGap = spread ? (n >= 7 ? 22 : 28) : 0;
  const rowH = Math.min(124, (areaBottom - areaTop - heroH - heroGap - pad * 2) / n);
  const listH = n * rowH + pad * 2, blockH = heroH + heroGap + listH;
  let y0 = areaTop + Math.max(0, (areaBottom - areaTop - blockH) / 2);
  const cardX = 60, cardW = W - 120;
  const shadowCard = (y, h, fill) => {
    c.fillStyle = ink; rrect(cardX, c, y + 12, cardW, h, 44); c.fill();
    c.fillStyle = fill; c.strokeStyle = ink; c.lineWidth = 8; rrect(cardX, c, y, cardW, h, 44); c.fill(); c.stroke();
  };
  const totalOf = p => (mini ? String(p.total) : fmtAmt(p.total));
  if (spread) {
    const p = order[0], nm = names[0], y = y0, h = heroH;
    shadowCard(y, h, yellow);
    /* badge */
    c.font = '800 34px ' + BODY; const bw = c.measureText('不運王').width + 40;
    c.fillStyle = pink; rrect(cardX + 40, c, y + 30, bw, 54, 27); c.fill(); c.lineWidth = 5; c.strokeStyle = ink; c.stroke();
    c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('不運王', cardX + 40 + bw / 2, y + 58);
    c.font = '800 28px ' + BODY; c.fillStyle = ink; c.textAlign = 'left'; c.fillText(mini ? 'いちばん負けたのは…' : 'いちばん飲んだのは…', cardX + 60 + bw, y + 58);
    /* total on the right */
    const tt = totalOf(p), right = cardX + cardW - 44;
    c.textBaseline = 'alphabetic'; c.textAlign = 'right';
    c.font = '800 46px ' + BODY; const cw = c.measureText('杯').width;
    const tBase = unitOf(G) !== 'cup' ? y + h - 64 : y + h - 40;
    c.fillStyle = ink; c.fillText('杯', right, tBase);
    c.font = '120px ' + DISP; const tw = c.measureText(tt).width; c.fillText(tt, right - cw - 6, tBase);
    if (unitOf(G) !== 'cup') { c.font = '800 28px ' + BODY; c.fillStyle = cssVar('--ink-muted', '#5d4f7c'); c.fillText(UNITS[unitOf(G)].long + '×' + tt, right, y + h - 26); }
    /* the name, as big as fits */
    const nx = cardX + 44, maxW = right - cw - tw - 40 - nx;
    const sz = fitFont(c, nm, '', 84, DISP, maxW, 36);
    let shown = nm; c.font = sz + 'px ' + DISP;
    while (c.measureText(shown).width > maxW && shown.length > 1) shown = shown.slice(0, -1);
    if (shown !== nm) shown = shown.slice(0, -1) + '…';
    c.textAlign = 'left'; c.fillStyle = ink; c.fillText(shown, nx, y + h - 46);
    y0 += heroH + heroGap;
  }
  const top = y0;
  shadowCard(top, listH, paper);
  order.forEach((p, idx) => {
    const k = key(p), rank = 1 + order.filter(q => key(q) > k).length;
    const title = spread && k === maxK ? '不運王' : spread && k === minK ? (mini && !p.loss ? '無敗！' : 'セーフ王') : '';
    const y = top + pad + idx * rowH, h = rowH - Math.min(12, rowH * 0.1), x = cardX + 26, w = cardW - 52;
    c.fillStyle = spread && rank === 1 ? 'rgba(255,216,61,.55)' : 'rgba(21,7,51,.05)'; rrect(x, c, y, w, h, 24); c.fill();
    const cy = y + h / 2, r = Math.min(40, h * 0.36);
    c.fillStyle = cssVar('--p' + ((p.i % 8) + 1), pink); c.beginPath(); c.arc(x + 22 + r, cy, r, 0, 7); c.fill();
    c.lineWidth = 6; c.strokeStyle = ink; c.stroke();
    c.font = Math.round(r * 1.05) + 'px ' + DISP; c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(rank), x + 22 + r, cy + 2);
    const total = totalOf(p), numSize = Math.min(64, h * 0.6);
    c.font = Math.round(numSize) + 'px ' + DISP; const numW = c.measureText(total).width;
    c.font = '800 ' + Math.round(numSize * 0.5) + 'px ' + BODY; const cupW = c.measureText('杯').width;
    const right = x + w - 26;
    c.textBaseline = 'alphabetic'; c.textAlign = 'right'; c.fillStyle = ink;
    const unitLine = unitOf(G) !== 'cup' && h > 70;
    const base = unitLine ? cy + numSize * 0.22 : cy + numSize * 0.36;
    c.fillText('杯', right, base);
    c.font = Math.round(numSize) + 'px ' + DISP; c.fillText(total, right - cupW - 4, base);
    if (unitLine) { c.font = '800 ' + Math.round(Math.min(24, h * 0.2)) + 'px ' + BODY; c.fillStyle = cssVar('--ink-muted', '#5d4f7c'); c.fillText(UNITS[unitOf(G)].long + '×' + total, right, base + Math.min(30, h * 0.26)); }
    /* name, shrunk to fit, then the title badge */
    const nameX = x + 22 + r * 2 + 22, nameMax = Math.max(120, right - cupW - numW - 40 - nameX - (title ? 150 : 0));
    const ns = fitFont(c, names[idx], '800', Math.min(46, h * 0.42), BODY, nameMax, 22);
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = ink; c.font = '800 ' + ns + 'px ' + BODY;
    let nm = names[idx];
    while (c.measureText(nm).width > nameMax && nm.length > 1) nm = nm.slice(0, -1);
    if (nm !== names[idx]) nm = nm.slice(0, -1) + '…';
    c.fillText(nm, nameX, cy + 2);
    if (title) {
      const tx = nameX + c.measureText(nm).width + 14, ts = Math.round(Math.min(28, h * 0.26));
      c.font = '800 ' + ts + 'px ' + BODY; const tw = c.measureText(title).width + 24;
      c.fillStyle = title === '不運王' ? pink : cyan; rrect(tx, c, cy - ts * 0.75, tw, ts * 1.5, ts * 0.75); c.fill();
      c.lineWidth = 4; c.strokeStyle = ink; c.stroke();
      c.fillStyle = title === '不運王' ? '#ffffff' : ink; c.textAlign = 'center'; c.fillText(title, tx + tw / 2, cy + 2);
    }
  });
  /* footer: what this is and where to get it */
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.font = '800 32px ' + BODY; c.fillStyle = '#ffffff'; c.fillText('スマホ1台で2〜8人。飲み会が盛り上がるパーティーゲーム', W / 2, H - 92);
  outlined(SHARE_URL.replace(/^https?:\/\//, '').replace(/\/$/, ''), W / 2, H - 40, '36px ' + DISP, yellow, ink, 10);
  return new Promise(ok => cv.toBlob(b => ok(b), 'image/png'));
}
async function shotRender() {
  if (!shot) return;
  const n = ++shot.n;
  $('shotSend').disabled = true;
  const blob = await resultImage($('shotHide').checked);
  if (!shot || n !== shot.n || !blob) return;
  if (shot.url) URL.revokeObjectURL(shot.url);
  shot.blob = blob; shot.url = URL.createObjectURL(blob);
  $('shotImg').src = shot.url;
  $('shotSend').disabled = false;
}
function openShot() {
  if (!validGame(G)) return;
  SE.play('tap');
  shot = { n: 0, blob: null, url: null };
  $('shotHint').hidden = true;
  $('shotImg').removeAttribute('src');
  openOv('shotOv');
  shotRender();
}
function closeShot() {
  closeOv('shotOv');
  if (shot && shot.url) setTimeout(() => URL.revokeObjectURL(shot && shot.url), 60000);
  shot = null;
}
async function sendShot() {
  if (!shot || !shot.blob) return;
  SE.play('tap');
  const file = new File([shot.blob], 'sakego-result.png', { type: 'image/png' });
  useTrack('share', { from: 'image' });
  if (!inAppBrowser() && navigator.canShare && navigator.share) {
    let can = false;
    try { can = navigator.canShare({ files: [file] }); } catch (_) { can = false; }
    if (can) {
      try { await navigator.share({ files: [file], text: '「' + APP_NAME + '」で遊んだよ！ ' + SHARE_URL }); } catch (_) { /* closed without sharing */ }
      return;
    }
  }
  const hint = $('shotHint');
  if (!IS_APP || isIOS() || inAppBrowser()) {
    hint.innerHTML = isIOS() || inAppBrowser() ? '上の画像を<b>長押し</b>して「写真に保存」や「共有」を選んでね' : '上の画像を<b>右クリック</b>（スマホは長押し）して保存してね';
  } else {
    const a = document.createElement('a');
    a.href = shot.url; a.download = 'sakego-result.png';
    document.body.appendChild(a); a.click(); a.remove();
    hint.textContent = '画像を保存しました。LINE や X に貼って送ってね';
  }
  hint.hidden = false;
}
/* 友達に教える: the phone's own share sheet (LINE, X, AirDrop…); without one, the link is copied */
const SHARE_URL = 'https://shugodensetsu.github.io/';
async function shareApp(from) {
  SE.play('tap');
  const text = from === 'result'
    ? '「' + APP_NAME + '」で遊んだよ！ スマホ1台で2〜8人、飲み会・宅飲みが盛り上がるパーティーゲーム（基本無料・広告なし）'
    : '飲み会・宅飲みが盛り上がるパーティーゲーム「' + APP_NAME + '」。スマホ1台で2〜8人、基本無料・広告なし！';
  useTrack('share', { from });
  if (navigator.share) {
    try { await navigator.share({ title: APP_NAME, text, url: SHARE_URL }); } catch (_) { /* closed without sharing */ }
    return;
  }
  try { await navigator.clipboard.writeText(text + '\n' + SHARE_URL); telop('リンクをコピーしました<small>LINEなどに貼り付けて送ってね</small>', 'white sm', 2000); }
  catch (_) { telop(SHARE_URL, 'white sm', 3000); }
}
function useTrack(ev, p) {
  if (G && G.demo) return;
  p = p || {};
  const U = useLoad(), now = Date.now(), gid = G && G.gid;
  if (gid && U.cur === gid && U.last) U.ms += Math.min(Math.max(0, now - U.last), USE_GAP);
  if (gid) { U.cur = gid; U.last = now; }
  if (ev === 'game_start') { U.games++; bump(U.days, dayKey(now)); bump(U.players, p.players); bump(U.modes, p.mode || 'card'); }
  else if (ev === 'card_draw') { U.draws++; bump(U.cards, p.card_id); if (p.kind) bump(U.fx, p.kind); }
  else if (ev === 'mini_game') bump(U.mini, p.kind);
  else if (ev === 'special_rule') bump(U.special, p.type);
  else if (ev === 'game_end') { statDone(); if (U.ended === gid) return; U.ended = gid; U.done++; U.cups += p.cups || 0; }
  useSave();
  statTrack(ev, p);
}
/* what a card is, for the counts: its mini game / app effect, if any */
const cardKind = c => (c ? toolOf(c) || (/^ch_/.test(c.fx || '') ? 'chal' : c.fx === 'bomb' || c.fx === 'pick' || c.fx === 'tap' ? c.fx : timerOf(c) ? 'timer' : '') : '');

/* ---------- 利用状況の集計: 1ゲームにつき「始まった」と「終わった（または途中でアプリをしまった）」の2通だけを、自前の受け口へ送る.
   送るのは数だけ: 人数・ラウンド数・ターン数・杯数の合計・遊んだ時間、出た組み込みカードの番号と回数（自作・書きかえたカードは枚数だけ）、
   ミニゲーム・特殊ルールの種類と回数、ホーム画面から開いたか、タブレットか、この端末で何回目のゲームか.
   名前・カードの文章・端末を見分けるIDは送らない（sid はゲーム1回ごとの使い捨ての乱数）. STAT_URL が空のあいだと、アプリ版以外では何も送らない ---------- */
const STAT_URL = 'https://sakego.shugodensetsu.workers.dev/v1/p';   /* server/ の Worker（GitHub Actions がデプロイ。server/README.md）。空にすると何も送らない */
const STAT_OFF_KEY = 'sakego-stat-off';
const statOff = () => { try { return localStorage.getItem(STAT_OFF_KEY) === '1'; } catch (_) { return false; } };
const statOn = () => IS_APP && !!STAT_URL && !statOff();
/* 「自分の端末」: the owner's own phone (testing). Its reports carry dev:1 and the dashboard counts them apart.
   The switch is hidden: tap 「あそびの記録」 (the title of the record screen) 5 times to show it */
const STAT_DEV_KEY = 'sakego-stat-dev';
const statDev = () => { try { return localStorage.getItem(STAT_DEV_KEY) === '1'; } catch (_) { return false; } };
/* turned on: the games this phone played before go to 「自分の端末」 too. The phone keeps only how many games it started on
   each day, and its games are numbered 1, 2, 3 … (nth), so each day becomes "the n-th to m-th game of this phone".
   Sent when the switch is turned on, and once for a phone that had it on before this was added */
const STAT_CLAIM_KEY = 'sakego-stat-claim';
function statClaim() {
  if (!statOn() || !statDev()) return;
  const U = useLoad(), days = Object.keys(U.days).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  let n = Math.max(0, U.games - days.reduce((a, k) => a + (U.days[k] || 0), 0));
  const ranges = [];
  days.forEach(k => { const c = Math.round(U.days[k] || 0); if (c > 0) ranges.push([k, n + 1, n + c]); n += Math.max(0, c); });
  const form = Math.min(window.screen.width || 0, window.screen.height || 0) >= 700 ? 'tablet' : 'phone';
  const rec = { at: Date.now(), games: U.games, days: ranges.length, ok: 0 };
  lsSet(STAT_CLAIM_KEY, JSON.stringify(rec));
  if (!ranges.length) return;
  /* sent the slow way, so the switch can say whether it arrived (kept for later without signal, like any report) */
  const parts = [];
  for (let i = 0; i < ranges.length; i += 100) parts.push({ k: 'claim', ranges: ranges.slice(i, i + 100), form, at: Date.now(), dev: 1 });
  Promise.all(parts.map(o => { const b = JSON.stringify(o); return statPost(b).then(r => { if (r === 'later') statKeep(b); return r; }); }))
    .then(rs => { rec.ok = rs.every(r => r === 'done') ? 1 : -1; lsSet(STAT_CLAIM_KEY, JSON.stringify(rec)); if ($('statsOv') && !$('statsOv').hidden) renderUsage(); });
}
function statClaimInfo() {
  let r = null; try { r = JSON.parse(lsGet(STAT_CLAIM_KEY) || 'null'); } catch (_) { r = null; }
  if (!r || typeof r !== 'object') return '';
  const d = new Date(r.at), t = (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  return !r.games ? 'この端末では、まだゲームの記録がありません。' :
    'これまでの分（この端末の1〜' + r.games + 'ゲーム目、' + r.days + '日ぶん）を' + t + 'に' + (r.ok === 1 ? '送りました' : r.ok === -1 ? '送ろうとしましたが、まだ届いていません（電波が戻ったら送ります）' : '送っています') + '。';
}
let stCur = null, builtinText = null;
/* a built-in card as it ships (not one the players added or rewrote): only these are counted by number */
function builtinCard(c) {
  if (!builtinText) {
    builtinText = new Map();
    try { JSON.parse($('deck-data').textContent).cards.forEach(x => builtinText.set(x.id, x.text)); } catch (_) { /* ignore */ }
  }
  return !!c && builtinText.get(c.id) === c.text;
}
const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
/* reports that couldn't go out (no signal in a basement bar, say) wait on the phone and go when the signal is back.
   Each report carries the time it was made (at), so it's counted on the right day. At most 100 wait, for 7 days */
const STAT_Q_KEY = 'sakego-stat-q', STAT_Q_MAX = 100, STAT_Q_DAYS = 7;
function statQ() {
  try { const q = JSON.parse(localStorage.getItem(STAT_Q_KEY) || '[]'); return Array.isArray(q) ? q.filter(x => typeof x === 'string') : []; } catch (_) { return []; }
}
function statQSave(q) {
  try { if (q.length) localStorage.setItem(STAT_Q_KEY, JSON.stringify(q.slice(-STAT_Q_MAX))); else localStorage.removeItem(STAT_Q_KEY); } catch (_) { /* ignore */ }
}
const statKeep = body => statQSave(statQ().concat(body));
/* one report, the slow way: so we know whether it arrived. 2xx = done; 4xx other than 429 = never will (dropped) */
async function statPost(body) {
  try {
    const r = await fetch(STAT_URL, { method: 'POST', body, mode: 'cors', credentials: 'omit', keepalive: true, headers: { 'content-type': 'text/plain' } });
    return r.ok || (r.status >= 400 && r.status < 500 && r.status !== 429) ? 'done' : 'later';
  } catch (_) { return 'later'; }
}
let statFlushing = false;
async function statFlush() {
  if (statFlushing || !statOn() || navigator.onLine === false) return;
  statFlushing = true;
  try {
    const old = Date.now() - STAT_Q_DAYS * 86400e3;
    let q = statQ().filter(b => { try { return (JSON.parse(b).at || 0) > old; } catch (_) { return false; } });
    statQSave(q);
    while (q.length) {
      if (await statPost(q[0]) === 'later') break;
      q = statQ().slice(1); statQSave(q);   /* re-read: a new report may have been kept meanwhile */
    }
  } finally { statFlushing = false; }
}
/* away: the page may be closing, so sendBeacon (it outlives the page). Otherwise a normal request, kept for later if it fails */
function statSend(o, away) {
  if (!statOn()) return;
  o.at = Date.now();
  if (statDev()) o.dev = 1;
  const body = JSON.stringify(o);
  if (navigator.onLine === false) { statKeep(body); return; }
  if (away) {
    /* text/plain: a "simple" request, so the browser sends it straight away without asking the server first */
    try { if (navigator.sendBeacon && navigator.sendBeacon(STAT_URL, new Blob([body], { type: 'text/plain' }))) return; } catch (_) { /* ignore */ }
    statKeep(body); return;
  }
  statPost(body).then(r => { if (r === 'later') statKeep(body); else statFlush(); });
}
/* play time grows only while the app is in use: a gap longer than USE_GAP (put away, then picked up again) counts as USE_GAP at most */
function statTouch() {
  const st = G && G.st;
  if (!st) return null;
  const now = Date.now();
  st.ms += Math.min(Math.max(0, now - (st.last || now)), USE_GAP);
  st.last = now;
  st.turns = clampInt(G.turn, 0, 9999);
  st.cups = clampInt(G.players.reduce((a, q) => a + (Number(q.total) || 0), 0), 0, 99999);
  st.dirty = true;
  return st;
}
function statEnd(st, away) {
  if (!st || !st.sid) return;
  st.seq = (st.seq || 0) + 1;
  statSend({ k: 'end', sid: st.sid, seq: st.seq, mode: st.mode, mix: st.mix || undefined, unit: st.unit || undefined, players: st.players, rounds: st.rounds, form: st.form, inst: st.inst, nth: st.nth,
    turns: st.turns, done: st.done, ms: clampInt(st.ms, 0, 864e5), cups: st.cups, own: clampInt(st.own, 0, 9999), cards: st.cards, fx: st.fx, mini: st.mini, sp: st.sp, q: st.q && Object.keys(st.q).length ? st.q : undefined }, away);
  st.dirty = false;
}
function statStart(p) {
  /* a game left unfinished and replaced by a new one: its last state goes first */
  if (stCur && stCur !== (G && G.st) && stCur.dirty) statEnd(stCur);
  if (!G) return;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  const st = G.st = {
    sid: id, seq: 0, mode: G.mode === 'mini' || isPM() ? G.mode : 'card', mix: G.mode === 'mini' ? null : isPM() ? G.lvl : G.mix, unit: unitOf(G), players: clampInt(p.players, 2, 8), rounds: clampInt(p.rounds, 0, 99),
    form: Math.min(window.screen.width || 0, window.screen.height || 0) >= 700 ? 'tablet' : 'phone', inst: isStandalone() ? 1 : 0, nth: clampInt(useLoad().games, 1, 99999),
    turns: 0, ms: 0, last: Date.now(), cups: 0, own: 0, done: 0, dirty: false, cards: {}, fx: {}, mini: {}, sp: {}, q: {},
  };
  stCur = st;
  saveGame();   /* the game was saved just before this: keep the record with it, or a reopened game would lose it */
  statSend({ k: 'start', sid: st.sid, mode: st.mode, mix: st.mix || undefined, unit: st.unit || undefined, players: st.players, rounds: st.rounds, form: st.form, inst: st.inst, nth: st.nth });
}
function statDone() {
  const st = statTouch();
  if (st) { st.done = 1; statEnd(st); }
}
function statTrack(ev, p) {
  if (ev === 'share') { statSend({ k: 'ev', kind: 'share', detail: ['result', 'image'].includes(p.from) ? p.from : 'title' }); return; }
  if (ev === 'install') { statSend({ k: 'ev', kind: 'install', detail: p.how || 'done' }); return; }
  if (ev === 'plus') { statSend({ k: 'ev', kind: 'plus', detail: p.d }); return; }
  if (ev === 'game_start') { statStart(p); return; }
  if (ev === 'game_end') return;
  const st = statTouch();
  if (!st) return;
  if (ev === 'card_draw') { if (p.own) st.own++; else bump(st.cards, String(p.card_id)); if (p.kind) bump(st.fx, p.kind); }
  else if (ev === 'mini_game') bump(st.mini, p.kind);
  else if (ev === 'special_rule') bump(st.sp, p.type);
  else if (ev === 'pm_item') { if (!st.q || typeof st.q !== 'object') st.q = {}; bump(st.q, String(p.id)); }
}
/* put away mid-game (home button, screen off, app closed): send what there is so far; it is updated if the game goes on */
function statPause() {
  const st = G && G.st;
  if (!st || G.done || !st.dirty) return;
  statTouch(); statEnd(st, true); saveGame();
}

const MINI_NAMES = { taru: '酒樽危機一髪', wani: 'パクッとワニ', mine: 'マインスイーパー', skull: 'ドクロめくり', balloon: '風船パンク', champ: 'シャンパン振り', chinchiro: 'チンチロ', dice: 'サイコロ勝負', cards: 'トランプ勝負',
  indian: 'インディアンポーカー', darts: 'ダーツ勝負', bomb: '爆弾パス回し', chal: 'チャレンジ', pick: '名前ルーレット', tap: '早押し対決', timer: 'タイマー' };
const SPECIAL_NAMES = [['double', '倍倍FIGHT！'], ['heaven_hell', '天国と地獄'], ['cospa', 'コスパ'], ['ticket', '券']];
function fmtDur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return ms > 0 ? '1分未満' : '0分';
  return m >= 60 ? Math.floor(m / 60) + '時間' + (m % 60 ? (m % 60) + '分' : '') : m + '分';
}
let usageReset = false, usageDay = null, usageDevShow = false, usageDevTaps = [];
function openUsage() {
  USE = null;   /* read it fresh: another tab may have written to it */
  usageReset = false; usageDay = null;
  if (PAGERS.get('statsBody')) PAGERS.get('statsBody').i = 0;
  renderUsage();
  if ($('statsOv').hidden) { openOv('statsOv'); SE.play('pop'); }
  $('statsClose').focus({ preventScroll: true });
}
function usageNav(i, n) {
  $('statsNav').hidden = n < 2;
  $('statsPg').textContent = (i + 1) + ' / ' + n;
  $('statsPrev').disabled = i === 0;
  $('statsNext').disabled = i === n - 1;
}
function renderUsage() {
  const U = useLoad(), now = Date.now();
  const days = Object.keys(U.days).length;
  const pl = Object.entries(U.players), plN = pl.reduce((a, [, v]) => a + v, 0);
  const avgP = plN ? pl.reduce((a, [k, v]) => a + Number(k) * v, 0) / plN : 0;
  const tile = (v, l, s) => '<div class="us-tile"><b>' + v + '</b><span>' + l + '</span>' + (s ? '<small>' + s + '</small>' : '') + '</div>';
  /* the last 14 days, one bar each */
  const span = [];
  for (let i = 13; i >= 0; i--) { const t = now - i * 86400000; span.push({ k: dayKey(t), d: new Date(t) }); }
  const vals = span.map(x => U.days[x.k] || 0), mx = Math.max(1, ...vals);
  if (usageDay == null) usageDay = span.length - 1;
  const sel = span[usageDay], selV = vals[usageDay];
  const week = vals.slice(7).reduce((a, b) => a + b, 0), prevWeek = vals.slice(0, 7).reduce((a, b) => a + b, 0);
  const bars = span.map((x, i) => {
    /* every other day is labelled (today always), with the month on the first label and on the 1st */
    const lab = (span.length - 1 - i) % 2 === 0, first = i <= 1 || x.d.getDate() === 1;
    return '<button type="button" class="us-bar' + (i === usageDay ? ' on' : '') + (x.d.getDay() === 0 || x.d.getDay() === 6 ? ' we' : '') + '" data-us="day" data-i="' + i + '" aria-label="' + (x.d.getMonth() + 1) + '月' + x.d.getDate() + '日 ' + vals[i] + '回">' +
      '<span class="us-col"><i style="height:' + (vals[i] ? Math.max(6, vals[i] / mx * 100) : 0) + '%"></i></span><span class="us-d">' + (lab ? (first ? (x.d.getMonth() + 1) + '/' : '') + x.d.getDate() : '') + '</span></button>';
  }).join('');
  /* mini games: how often each was played, and how often it was played when its card came up (使用率) */
  const kinds = Object.keys(MINI_NAMES).filter(k => U.mini[k] || U.fx[k]);
  kinds.sort((a, b) => (U.mini[b] || 0) - (U.mini[a] || 0) || (U.fx[b] || 0) - (U.fx[a] || 0));
  const mMax = Math.max(1, ...kinds.map(k => U.mini[k] || 0));
  const minis = kinds.length ? '<div class="us-grid">' + kinds.map(k => {
    const n = U.mini[k] || 0, seen = U.fx[k] || 0, rate = seen ? Math.min(100, Math.round(n / seen * 100)) : null;
    return '<div class="us-row"><span class="us-nm">' + esc(MINI_NAMES[k]) + '</span><span class="us-track"><i style="width:' + (n / mMax * 100) + '%"></i></span>' +
      '<span class="us-v">' + n + '回' + (rate != null ? '<small>出た' + seen + '回中 ' + rate + '%</small>' : '') + '</span></div>';
  }).join('') + '</div>' : '<p class="us-none">まだミニゲームで遊んでいません</p>';
  /* cards that came up most, and how many never did */
  const byId = new Map(deck.cards.map(c => [String(c.id), c]));
  const top = Object.entries(U.cards).filter(([id]) => byId.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const cMax = Math.max(1, ...top.map(x => x[1]));
  const onCards = deck.cards.filter(c => c.on), never = onCards.filter(c => !U.cards[c.id]).length;
  const plain = t => String(t).replace(TAG_RE, (_, k) => k);
  const cards = top.length ? '<div class="us-grid cards">' + top.map(([id, n]) => '<div class="us-row"><span class="us-nm">' + esc(plain(byId.get(id).text)) + '</span><span class="us-track"><i style="width:' + (n / cMax * 100) + '%"></i></span><span class="us-v">' + n + '回</span></div>').join('') + '</div>'
    : '<p class="us-none">まだカードを引いていません</p>';
  const special = SPECIAL_NAMES.map(([k, l]) => '<span class="us-chip">' + l + '<b>' + (U.special[k] || 0) + '</b></span>').join('');
  const modes = [['card', 'カード'], ['mini', 'ミニゲーム']].concat(PM_MODES.map(m => [m, PM[m].title])).map(([k, l]) => '<span class="us-chip' + (U.modes[k] ? '' : ' zero') + '">' + l + '<b>' + (U.modes[k] || 0) + '</b></span>').join('');
  const people = [2, 3, 4, 5, 6, 7, 8].map(n => '<span class="us-chip' + (U.players[n] ? '' : ' zero') + '">' + n + '人<b>' + (U.players[n] || 0) + '</b></span>').join('');
  const since = new Date(U.first);
  pagerSet('statsBody',
    '<p class="us-lead">この端末で遊んだ記録です（' + (since.getMonth() + 1) + '月' + since.getDate() + '日から）。</p>' +
    '<div class="us-tiles">' + tile(U.games, '遊んだ回数', U.done < U.games ? '最後まで ' + U.done + '回' : '') + tile(days, '遊んだ日数') + tile(fmtDur(U.ms), 'プレイ時間') +
      tile(U.games ? fmtDur(U.ms / U.games) : '—', '1回の平均') + tile(avgP ? avgP.toFixed(1) + '人' : '—', '平均人数') + tile(U.draws, '引いたカード', U.games ? '1回 ' + Math.round(U.draws / U.games) + '枚' : '') + '</div>' +
    '<section class="us-card"><h3>最近2週間<span class="us-sum">今週 <b>' + week + '</b>回 ・ 先週 ' + prevWeek + '回</span></h3>' +
      '<p class="us-sel"><b>' + (sel.d.getMonth() + 1) + '/' + sel.d.getDate() + '</b>（' + '日月火水木金土'[sel.d.getDay()] + '）' + (selV ? ' <b>' + selV + '</b>回遊んだ' : ' 遊んでいない') + '</p>' +
      '<div class="us-bars">' + bars + '</div></section>' +
    '<section class="us-card"><h3>ミニゲーム<span class="us-sum">遊んだ回数 ・ カードが出たときに遊んだ割合</span></h3>' + minis + '</section>' +
    '<section class="us-card"><h3>よく出たカード<span class="us-sum">まだ出ていない ' + never + '枚 / ' + onCards.length + '枚</span></h3>' + cards + '</section>' +
    '<section class="us-card"><h3>モード・特殊ルール・人数</h3><div class="us-chips">' + modes + '</div><div class="us-chips">' + special + '</div><div class="us-chips">' + people + '</div>' +
      (U.cups ? '<p class="us-note">最後まで遊んだゲームで記録した杯数：合計 <b>' + fmtAmt(U.cups) + '</b>杯</p>' : '') + '</section>' +
    (IS_APP && STAT_URL ? '<section class="us-card us-ga"><h3>利用状況の集計</h3><p>アプリをよくするため、遊んだ回数・人数・出たカードの番号・遊んだミニゲームの数を集計しています。名前・カードの文章・端末を見分けるIDは送りません。</p>' +
      '<button type="button" class="us-opt" data-us="stat" aria-pressed="' + !statOff() + '"><span class="us-sw"></span>' + (statOff() ? '集計に協力しない' : '集計に協力する') + '</button>' +
      (usageDevShow || statDev() ? '<button type="button" class="us-opt us-dev" data-us="dev" aria-pressed="' + statDev() + '"><span class="us-sw"></span>この端末は「自分の端末」</button>' +
        '<p class="us-note">' + (statDev() ? 'この端末で遊んだ分は、<b>これまでの分も</b>集計ページの<b>「自分の端末」</b>の別枠に入ります。ふだんの集計には入りません。' : 'オンにすると、この端末で遊んだ分は<b>これまでの分も</b>集計ページで「自分の端末」の別枠に入り、ふだんの集計には入らなくなります（開発・テスト用）。') +
        ' ホーム画面のアプリとSafariなどのブラウザは、記録が別々です（それぞれでオンにします）。</p>' +
        (statDev() ? '<p class="us-note">' + esc(statClaimInfo()) + (statOff() ? '<br><b>「集計に協力する」がオフなので、送っていません。</b>' : '') + '</p><button type="button" class="pbtn white small" data-us="claim">これまでの分をもう一度送る</button>' : '') : '') +
      '</section>' : '') +
    '<p class="us-fine">名前は保存していません。この記録はこの端末だけのもので、ほかの人には見えません。<br><a href="' + TERMS_URL + '" target="_blank" rel="noopener">利用規約</a> ・ <a href="' + PRIVACY_URL + '" target="_blank" rel="noopener">プライバシーポリシー</a></p>' +
    '<button type="button" class="pbtn white small us-reset" data-us="reset">' + (usageReset ? 'もう一度押すと消します' : '記録をリセット') + '</button>', { keep: true, onNav: usageNav });
}
function usageAct(a, el) {
  if (a === 'day') { usageDay = Number(el.dataset.i); renderUsage(); SE.play('tick'); return; }
  if (a === 'stat') {
    const off = !statOff();
    try { if (off) localStorage.setItem(STAT_OFF_KEY, '1'); else localStorage.removeItem(STAT_OFF_KEY); } catch (_) { /* ignore */ }
    renderUsage(); SE.play('tap'); return;
  }
  if (a === 'dev') {
    const on = !statDev();
    try { if (on) localStorage.setItem(STAT_DEV_KEY, '1'); else localStorage.removeItem(STAT_DEV_KEY); } catch (_) { /* ignore */ }
    if (on) statClaim();
    renderUsage(); SE.play(on ? 'coin' : 'tap'); return;
  }
  if (a === 'claim') { statClaim(); renderUsage(); telop('これまでの分を送りました', 'white sm', 1600); return; }
  if (a === 'reset') {
    if (!usageReset) { usageReset = true; renderUsage(); return; }
    try { localStorage.removeItem(USE_KEY); } catch (_) { /* ignore */ }
    USE = null; usageReset = false; usageDay = null;
    renderUsage(); SE.play('poof');
  }
}
/* a mini game counts once per card, even if it's opened again */
function useMini(kind) {
  const cur = G && G.cur;
  if (!cur || cur.miniT === kind) return;
  cur.miniT = kind;
  useTrack('mini_game', { kind });
}

/* ---------- ミニゲームモード: only the app's mini games, 8 rounds, a different one each round (a roulette down the list of games).
   Everyone plays every game (the timing ones one person at a time) and the loser(s) of each round get +2 counts;
   every 3 counts is 1 cup, and what's left over carries on toward the next cup (2 counts + 2 = 1 cup and 1 count).
   Each round starts from the next person round the table ---------- */
const MINI_TOTAL = 8, MINI_LOSS = 2, MINI_PER_CUP = 3;
const isMini = () => !!(G && G.mode === 'mini');
const amtTxt = n => (isMini() ? '+' + n : n + '杯');
const MG = {
  taru: { short: '酒樽', text: '{引いた人}から順番に、樽の穴に剣を1本ずつ刺す。親父を飛ばした人の負け' },
  wani: { short: 'ワニ', text: '{引いた人}から順番に、ワニの歯を1本ずつ押す。パクッとされた人の負け' },
  mine: { short: '地雷', text: '{引いた人}から順番に、マスを1つずつ掘る。地雷を踏んだ人の負け' },
  skull: { short: 'ドクロ', text: '{引いた人}から順番に、カードを好きな枚数めくって次の人へ（1枚以上）。ドクロを引いた人の負け（「+1」が出るたびに重くなる）' },
  balloon: { short: '風船', text: '{引いた人}から順番に、風船へ空気を1〜3回入れて次の人へ。割った人の負け' },
  champ: { short: 'シャンパン', text: '{引いた人}から順番に、シャンパンを1〜5回振って次の人へ。栓を飛ばした人の負け' },
  bomb: { short: '爆弾', title: '爆弾パス回し', text: '{引いた人}から爆弾パス回し。お題に答えて左隣へパス。爆発したときに持っていた人の負け' },
  chinchiro: { short: 'チンチロ', text: '{引いた人}から順番にチンチロ。いちばん弱い役の人の負け（ピンゾロ×5・ゾロ目×3・シゴロとヒフミ×2）' },
  dice: { short: 'サイコロ', text: '{引いた人}から順番にサイコロを1個ずつ振る。いちばん小さい目の人の負け（同じ目なら全員）' },
  cards: { short: 'トランプ', text: '{引いた人}から順番にトランプを1枚ずつ引く。いちばん低い数字の人の負け（A=1・同じなら全員）' },
  indian: { short: 'インディアン', text: '全員にカードを配り、{引いた人}から順番に自分以外のカードを見る。引き直しは1人1回。いちばん低い人の負け（JOKERを持っていた人も負け）',
    text2: '2人にカードを配り、{引いた人}から順番に相手のカードだけを見る。引き直しは1人1回。低い方の負け（JOKERが出たら2人とも）' },
  darts: { short: 'ダーツ', text: '{引いた人}から順番にダーツを1本ずつ投げる。いちばん得点の低い人の負け' },
  tap: { short: '早押し', title: '早押し', text: '{引いた人}から1人ずつ。合図が出たら画面をタップ。いちばん遅い人の負け（フライングも負け）' },
  stop: { short: '10秒', title: '10秒ストップ', text: '{引いた人}から1人ずつ10秒ストップ。画面を見ずに止めて、10秒からいちばん遠い人の負け' },
};
const MG_ORDER = Object.keys(MG);
const mgTitle = k => MG[k].title || TOOL_INFO[k].title;
const mgText = k => (G.players.length === 2 && MG[k].text2) || MG[k].text;
let mSpin = null;

function beginMini() {
  const n = setup.count;
  const names = Array.from({ length: n }, (_, i) => String(setup.names[i] || '').trim() || 'プレイヤー' + (i + 1));
  saveNames();
  mSpin = null;
  G = {
    v: 2, plusRun: plusOn(), mode: 'mini', gid: Date.now(), rounds: setup.rounds, unit: UNITS[setup.unit] ? setup.unit : 'cup', turn: 0, pile: [], cur: null, pending: freshPending(), last: null, done: false, uid: 1, hist: [],
    stats: { cards: 0, devil: 0, angel: 0, hh: 0 },
    players: names.map(name => ({ name, total: 0, times: 0, dbl: 0, hh: 0, cospa: 0, hand: [], pts: 0, loss: 0 })),
    mini: { total: MINI_TOTAL, used: [], skip: [], log: [] },
  };
  startTurn();
  saveGame();
  useTrack('game_start', { players: n, rounds: MINI_TOTAL, mode: 'mini' });
  coachEnd(false);
  startIntro('mgStart', 'ミニゲームモード！<small>負けたら+2・3つで1杯</small>', () => { if (isMini() && G.turn === 0) miniRoundFx(); });
}
function normalizeMini(g) {
  const m = g.mini && typeof g.mini === 'object' ? g.mini : {};
  g.players.forEach(p => { p.pts = Number(p.pts) || 0; p.loss = Number(p.loss) || 0; p.total = Math.floor(p.pts / MINI_PER_CUP); });
  const kinds = a => (Array.isArray(a) ? a.filter(k => MG[k]) : []);
  g.mini = { total: Number(m.total) || MINI_TOTAL, used: kinds(m.used), skip: kinds(m.skip), log: Array.isArray(m.log) ? m.log.filter(e => e && MG[e.kind] && Array.isArray(e.items)) : [] };
  const c = g.cur;
  if (c.phase !== 'before' && !MG[c.mkind]) c.phase = 'before';
  if (c.phase === 'done' && !c.mres) c.phase = 'drawn';
}
function miniRoundFx() {
  const last = G.turn + 1 === G.mini.total;
  telop(last ? 'FINAL ROUND！' : 'ROUND ' + (G.turn + 1), last ? 'red' : 'white', 1200);
  SE.play('mgRound');
}
const miniAvail = () => {
  const M = G.mini;
  const all = MG_ORDER.filter(k => !mgLocked(k) && !mgSoon(k) && !mgCant(k));
  let a = all.filter(k => !M.used.includes(k) && !M.skip.includes(k));
  if (!a.length) a = all.filter(k => !M.skip.includes(k));
  return a.length ? a : all;
};
/* the roulette: a highlight runs down the list of games still to play (two or three laps, slowing down) and stops on the drawn one */
function miniPick() {
  const cur = G.cur;
  if (!isMini() || cur.phase !== 'before' || mSpin || !noOv()) return;
  const avail = miniAvail(), kind = avail[Math.floor(Math.random() * avail.length)];
  const steps = reduceMotion ? 0 : (avail.length > 1 ? (avail.length < 6 ? 3 : 2) * avail.length : 0) + avail.indexOf(kind);
  mSpin = { cur, kind };
  renderGame();
  let s = reduceMotion ? avail.indexOf(kind) : 0, el = null;
  const tick = () => {
    if (!mSpin || mSpin.cur !== cur || G.cur !== cur) return;
    document.querySelectorAll('#mgList .hot').forEach(e => e.classList.remove('hot'));
    el = document.querySelector('#mgList [data-k="' + avail[s % avail.length] + '"]');
    if (el) el.classList.add('hot');
    SE.play('rlTick');
    if (s < steps) { s++; const f = s / steps; setTimeout(tick, 38 + 250 * f * f * f + (steps - s < 2 ? 140 : 0)); return; }
    if (el) el.classList.add('win');
    SE.play('rlStop'); vibrate(40);
    setTimeout(() => miniLand(cur, kind), 800);
  };
  tick();
}
function miniLand(cur, kind) {
  mSpin = null;
  if (!isMini() || G.cur !== cur || cur.phase !== 'before') return;
  const n = G.players.length, d = cur.drawer;
  cur.names = { '引いた人': d, '左隣': (d + 1) % n, '右隣': (d - 1 + n) % n, 'ランダム': (d + 1) % n };
  cur.card = { id: 0, cat: 'mini', text: mgText(kind), cups: [MINI_LOSS], dur: false, note: '', fx: kind, catName: 'ミニゲーム', mark: '遊', color: 8 };
  cur.mkind = kind; cur.mres = null; cur.msnap = null; cur.bombDone = false; cur.drinks = [];
  mgTry(kind);
  cur.phase = 'drawn';
  G.mini.used.push(kind);
  saveGame();
  renderGame('draw');
  if (screen !== 'game') return;
  SE.play('rlLand');
  const q = relPos($('mgStage')); if (!reduceMotion) FXC.burst(q.x, q.y, 60, { colors: GOLD, star: true, speed: 12 });
}
/* tapping a game in the list picks it without the roulette (a game already played can be played again) */
function miniChoose(kind) {
  const cur = G.cur;
  if (!isMini() || cur.phase !== 'before' || mSpin || !noOv() || !MG[kind] || mgLocked(kind) || mgSoon(kind) || mgCant(kind)) return;
  mSpin = { cur, kind };
  renderGame();
  const el = document.querySelector('#mgList [data-k="' + kind + '"]');
  if (el) el.classList.add('hot', 'win');
  SE.play('rlStop'); vibrate(30);
  setTimeout(() => miniLand(cur, kind), reduceMotion ? 150 : 550);
}
/* 「別のゲーム」: put this one aside for the rest of the game and spin again */
function miniReroll() {
  const cur = G.cur, M = G.mini;
  if (!isMini() || cur.phase !== 'drawn' || mSpin) return;
  const k = cur.mkind, at = M.used.lastIndexOf(k);
  if (at >= 0) M.used.splice(at, 1);
  if (!M.skip.includes(k)) M.skip.push(k);
  cur.phase = 'before'; cur.card = null; cur.names = null; cur.mkind = null;
  saveGame();
  miniPick();
}
function miniStart() {
  const cur = G.cur;
  if (!isMini() || cur.phase !== 'drawn' || mSpin) return;
  const k = cur.mkind;
  if (k === 'bomb') openBomb(); else if (k === 'stop') openTimer(); else if (k === 'tap') openTool('react'); else openTool(k);
}
/* ---------- おためし: any mini game straight from 遊び方 (ミニゲーム), to show how it goes or just to try it.
   It runs as a one-round mini game of its own: nothing is recorded or saved, and a game in progress is put aside
   and given back untouched when the overlay closes (then 遊び方 opens again where it was) ---------- */
let practice = null;
function practiceStart(kind) {
  if (practice || tool || bomb || timer || !MG[kind] || mgLocked(kind) || mgSoon(kind) || mgCant(kind)) return;
  const real = G && !G.done && validGame(G) ? G : null;
  const n = real ? real.players.length : Math.max(2, Math.min(8, setup.count || 4));
  const names = real ? real.players.map(p => p.name) : Array.from({ length: n }, (_, i) => String(setup.names[i] || '').trim() || 'プレイヤー' + (i + 1));
  practice = { G, page: guidePage, sub: pagerAt('gdBody')[0] };
  closeOv('howOv');
  G = {
    v: 2, mode: 'mini', practice: true, gid: 0, rounds: 1, unit: real ? real.unit : 'cup', turn: 0, pile: [], cur: null, pending: freshPending(), last: null, done: false, uid: 1, hist: [],
    stats: { cards: 0, devil: 0, angel: 0, hh: 0 },
    players: names.map(name => ({ name, total: 0, times: 0, dbl: 0, hh: 0, cospa: 0, hand: [], pts: 0, loss: 0 })),
    mini: { total: 1, used: [kind], skip: [], log: [] },
  };
  startTurn();
  const cur = G.cur;
  cur.names = { '引いた人': 0, '左隣': 1 % n, '右隣': n - 1, 'ランダム': 1 % n };
  cur.card = { id: 0, cat: 'mini', text: mgText(kind), cups: [MINI_LOSS], dur: false, note: '', fx: kind, catName: 'ミニゲーム', mark: '遊', color: 8 };
  cur.mkind = kind; cur.miniT = kind; cur.mres = null; cur.msnap = null; cur.bombDone = false; cur.phase = 'drawn';
  const tag = document.createElement('div');
  tag.className = 'practice-tag'; tag.id = 'practiceTag'; tag.textContent = 'おためし（記録しません）';
  document.body.appendChild(tag);
  miniStart();
}
/* the overlay of the practice game has closed: back to the real game (if any) and to 遊び方 */
function practiceEnd() {
  const P = practice;
  if (!P) return;
  practice = null;
  G = P.G;
  const tag = $('practiceTag'); if (tag) tag.remove();
  sceneBGM();
  if (screen === 'game' && validGame(G)) renderGame();
  setTimeout(() => { if (!practice && noOv()) { openGuide('games'); if (GUIDE[P.page]) { guidePage = P.page; renderGuide(); const st = PAGERS.get('gdBody'); if (st && P.sub < st.pages.length) { st.i = P.sub; pagerShow('gdBody'); } } } }, 220);
}
const recLabel = amt => (G && G.practice ? 'OK！（記録しません）' : 'OK！ ' + amt + 'を記録');
/* the result of a round: +2 counts each, turned into cups at 3 */
function miniRecord(losers, amt) {
  const cur = G.cur;
  if (!isMini() || cur.phase !== 'drawn' || !losers || !losers.length) return;
  cur.msnap = JSON.stringify(G.players.map(p => [p.pts, p.total, p.loss]));
  const items = losers.map(p => {
    const pl = G.players[p], before = pl.total;
    pl.pts += amt; pl.total = Math.floor(pl.pts / MINI_PER_CUP); pl.loss++;
    return { p, amt, cups: pl.total - before };
  });
  cur.mres = { losers: losers.slice(), amt, items };
  cur.phase = 'done';
  G.mini.log.push({ r: G.turn, kind: cur.mkind, items });
  saveGame();
  renderGame();
  items.forEach((it, k) => setTimeout(() => { if (G && G.cur === cur) floatAt(it.p, '+' + it.amt); }, k * 220));
  SE.play('mgMark');
  miniPour(cur, items);
}
function miniUndo() {
  const cur = G.cur;
  if (!isMini() || cur.phase !== 'done' || !cur.msnap) return;
  JSON.parse(cur.msnap).forEach(([pts, total, loss], i) => Object.assign(G.players[i], { pts, total, loss }));
  G.mini.log.pop();
  cur.mres = null; cur.msnap = null; cur.phase = 'drawn'; cur.bombDone = false; cur.drinks = [];
  saveGame();
  renderGame();
  SE.play('mgRewind');
}
function miniNext() {
  const cur = G.cur;
  if (!isMini() || cur.phase !== 'done') return;
  useTick();
  G.turn++;
  if (G.turn >= G.mini.total) { finishGame(); return; }
  startTurn();
  saveGame();
  renderGame();
  miniRoundFx();
  waterCheck();
}

/* rendering: a score board for everyone on top, the roulette list / the drawn game's name in the middle */
/* the count meter: a glass with 3 marks. n = marks filled (0–2; the 3rd fills it and it becomes 1 cup).
   fresh: marks just poured in (they rise), brim: it filled up and overflowed into a cup this round (foam spills over the rim) */
const GLASS_IN = 'M3.4 3 L22.6 3 L19.6 29.2 Q19.4 30.6 18 30.6 L8 30.6 Q6.6 30.6 6.4 29.2 Z';
let glassN = 0;
function glassSVG(n, o) {
  o = o || {};
  const id = 'gl' + (++glassN), fresh = o.fresh || [];
  const seg = [0, 1, 2].map(j => j < n ? '<rect class="gl-s' + (fresh.includes(j) ? ' nw' + (o.slow ? ' slow' : '') : '') + '" style="--d:' + (fresh.indexOf(j) * 0.18).toFixed(2) + 's" x="0" y="' + (30.6 - (j + 1) * 8.4).toFixed(1) + '" width="26" height="8.6"/>' : '').join('');
  return '<svg class="glass' + (o.brim ? ' brim' : '') + (o.cls ? ' ' + o.cls : '') + '" viewBox="0 -4 26 36" aria-hidden="true"><defs><clipPath id="' + id + '"><path d="' + GLASS_IN + '"/></clipPath></defs>' +
    '<path class="gl-bg" d="' + GLASS_IN + '"/><g clip-path="url(#' + id + ')">' + seg +
    (n ? '<rect class="gl-top" x="0" y="' + (30.6 - n * 8.4 - 0.6).toFixed(1) + '" width="26" height="1.8"/>' : '') +
    '<path class="gl-mk" d="M15 22.2 H22 M15 13.8 H22"/></g>' +
    '<path class="gl-line" d="' + GLASS_IN + '"/><path class="gl-hi" d="M6 6.5 L8.4 26"/>' +
    (o.brim ? '<g class="gl-foam"><circle cx="7" cy="2.6" r="3"/><circle cx="12.5" cy="1.4" r="3.6"/><circle cx="18.5" cy="2.4" r="3.2"/><circle cx="21.6" cy="5" r="2"/></g>' : '') + '</svg>';
}

const miniRound = () => (G.turn + 1 === G.mini.total ? '<span class="fin">FINAL</span>' : 'ROUND') + ' <b>' + (G.turn + 1) + '</b><small>/' + G.mini.total + '</small>';
/* after a result the losers' glasses are poured slowly, one mark at a time. When one fills up it waits a beat with the glass
   full, then the cup lands with a show (foam over the rim, sparks, the cup count jumps) and the glass starts again empty.
   The board itself is already drawn in its final state; this only replays the glass and the cup count, and stops if anything redraws */
let mAnim = null;
function miniPour(cur, items) {
  const A = mAnim = { timers: [] };
  const later = (fn, ms) => A.timers.push(setTimeout(() => { if (mAnim === A && G && G.cur === cur && screen === 'game') fn(); }, ms));
  const cupped = items.filter(it => it.cups > 0);
  let first = true, left = items.length;
  items.forEach((it, k) => {
    let pts = G.players[it.p].pts - it.amt, u = 0;
    const chip = () => $('mgBoard').querySelector('[data-seat="' + it.p + '"]');
    const show = (n, o, cups) => {
      const c = chip(); if (!c) return;
      const g = c.querySelector('.glass'); if (g) g.outerHTML = glassSVG(n, o);
      const b = c.querySelector('.mg-pc b'); if (b) b.textContent = cups;
    };
    show(pts % MINI_PER_CUP, null, Math.floor(pts / MINI_PER_CUP));
    const step = () => {
      if (u >= it.amt) { if (--left === 0 && mAnim === A) mAnim = null; return; }
      u++; pts++;
      const n = pts % MINI_PER_CUP || MINI_PER_CUP;
      show(n, { fresh: [n - 1], slow: true }, Math.floor((pts - (n === MINI_PER_CUP ? 1 : 0)) / MINI_PER_CUP));
      SE.play('pour');
      if (n < MINI_PER_CUP) { later(step, 900); return; }
      later(() => {
        const c = chip(); if (!c) return;
        show(MINI_PER_CUP, { brim: true }, Math.floor(pts / MINI_PER_CUP));
        c.classList.remove('cupfx'); void c.offsetWidth; c.classList.add('cupfx');
        const q = relPos(c); FXC.burst(q.x, q.y, 80, { colors: GOLD, star: true, speed: 13 });
        floatAt(it.p, '1杯！');
        SE.play('cupIn'); vibrate([60, 40, 160]);
        if (first) {
          first = false;
          flash('#ffd83d'); shake(false);
          const who = cupped.map(x => '<span style="color:' + pc(x.p) + '">' + esc(pname(x.p)) + '</span>').join('・');
          const many = cupped.some(x => x.cups > 1);
          telop(who + '<small>' + (many ? 'カウントがあふれた！ ' + Math.max(...cupped.map(x => x.cups)) + '杯！' : 'グラスが満タン！ 1杯！') + '</small>', 'red', 1800);
        }
        later(() => { show(0, null, Math.floor(pts / MINI_PER_CUP)); SE.play('glug'); later(step, 500); }, 1400);
      }, 750);
    };
    later(step, 500 + k * 350);
  });
}
function miniBoard() {
  const cur = G.cur, res = cur.phase === 'done' ? cur.mres : null;
  return G.players.map((pl, i) => {
    const lost = !!res && res.losers.includes(i), st = !res && cur.phase !== 'before' && i === cur.drawer, left = pl.pts % MINI_PER_CUP;
    return '<div class="mg-p' + (lost ? ' lose' : '') + (st ? ' start' : '') + '" data-seat="' + i + '" style="--p:' + pc(i) + '" aria-label="' + esc(pl.name) + ' ' + pl.total + '杯・カウント' + left + '">' +
      (st ? '<span class="mg-tag">スタート</span>' : lost ? '<span class="mg-tag lose">+' + res.amt + '</span>' : '') +
      '<span class="mg-pn">' + esc(pl.name) + '</span><span class="mg-row"><span class="mg-pc"><b>' + pl.total + '</b><small>杯</small></span>' + glassSVG(left) + '</span></div>';
  }).join('');
}
function miniStageHTML(anim) {
  const cur = G.cur, M = G.mini;
  if (cur.phase === 'before') {
    const rows = MG_ORDER.length;
    return '<p class="mg-head ol">' + miniRound() + '</p><ol class="mg-list" id="mgList" style="--rows:' + rows + ';--rows2:' + Math.ceil(rows / 2) + '">' + MG_ORDER.map(k => {
      const used = M.used.includes(k), skip = M.skip.includes(k), soon = mgSoon(k), cant = soon ? '' : mgCant(k), lock = mgLocked(k) || !!cant, plus = PLUS_MG.includes(k);
      return '<li class="mg-item' + (used ? ' used' : skip ? ' skip' : lock || soon ? ' lock' : '') + (plus ? ' plus' : '') + '" data-k="' + k + '"' + (lock || soon ? '' : ' data-g="mchoose" role="button" tabindex="0"') + '><span class="mg-it">' + (plus && !soon ? '<b class="mg-new">' + (PLUS_SALE ? '★' : 'NEW') + '</b>' : '') + esc(mgTitle(k)) + '</span>' +
        (soon ? '<i>Coming soon</i>' : cant ? '<i>' + cant + '</i>' : used ? '<i>済</i>' : skip ? '<i>パス</i>' : lock ? '<i>お試し済</i>' : '') + '</li>';
    }).join('') + '</ol>';
  }
  const k = cur.mkind, done = cur.phase === 'done';
  const stamp = done ? '<div class="mg-stamp">' + cur.mres.items.map(it => '<span><i class="dot" style="--p:' + pc(it.p) + '"></i><b>' + esc(pname(it.p)) + '</b> +' + it.amt + (it.cups ? ' <em>' + it.cups + '杯！</em>' : '') + '</span>').join('') + '</div>' : '';
  return '<div class="mg-big' + (anim === 'draw' ? ' enter' : '') + (done ? ' done' : '') + '"' + (done ? '' : ' data-g="mstart" role="button" tabindex="0" aria-label="' + esc(mgTitle(k)) + 'をスタート"') + '>' +
    '<p class="mg-head ol">' + miniRound() + '</p>' +
    '<h2 class="mg-name ol" id="mgName">' + esc(mgTitle(k)) + '</h2>' +
    '<p class="mg-rule">' + fillGame(mgText(k)) + '</p>' +
    (done ? stamp : '<p class="mg-stake">負けたら <b>+' + MINI_LOSS + '</b><small>メモリ3つで1杯</small></p>') + '</div>';
}
function miniDock() {
  const cur = G.cur, last = G.turn + 1 >= G.mini.total;
  if (cur.phase === 'before') {
    return '<div class="dock-row">' + (mSpin ? '<div class="dock-note">ルーレット中…</div>' : '<button type="button" class="pbtn big main pulse" data-g="mpick">ルーレットスタート！<span class="sub">ゲームをタップして選んでもOK</span></button>') + '</div>';
  }
  if (cur.phase === 'drawn') {
    return '<div class="dock-row"><button type="button" class="pbtn white small" data-g="mreroll">別のゲーム<span class="sub">にする</span></button>' +
      '<button type="button" class="pbtn big main pulse pink" data-g="mstart">スタート！</button></div>';
  }
  return '<div class="dock-row"><button type="button" class="pbtn white small" data-g="mundo">やり直す<span class="sub">結果を取り消す</span></button>' +
    '<button type="button" class="pbtn big main" data-g="mnext">' + (last ? '結果発表へ！' : '次へ ▶ ' + (G.turn + 2) + '戦目') + '</button></div>';
}
function miniLog() {
  const log = G.mini.log;
  if (!log.length) return '<span class="lg-hint">負けた人は <b>+2</b>。グラスのメモリが3つたまると <b>1杯</b>（あふれた分は次の1杯へ）</span>';
  return log.map(e => '<span class="lg mg-lg"><i class="lg-r">' + (e.r + 1) + '</i>' + esc(MG[e.kind].short) + '</span>' +
    e.items.map(it => '<span class="lg"><span class="dot" style="--p:' + pc(it.p) + '"></span>' + esc(pname(it.p)) + '<b>+' + it.amt + (it.cups ? ' ' + it.cups + '杯' : '') + '</b></span>').join('')).join('');
}
function renderMini(anim) {
  const n = G.players.length;
  if (mAnim) { mAnim.timers.forEach(clearTimeout); mAnim = null; }
  $('gRound').innerHTML = (G.turn + 1) + '<small>/' + G.mini.total + '戦</small>' + unitBadge(G);
  $('gPending').hidden = true; $('gPending').parentNode.classList.remove('has-pend');
  $('gRules').hidden = true;
  $('tableWrap').hidden = true;
  $('mgWrap').hidden = false;
  const board = $('mgBoard');
  const cols = n <= 4 ? n : n <= 6 ? 3 : 4;
  board.style.setProperty('--cols', cols);
  board.classList.toggle('c4', cols === 4);
  board.innerHTML = miniBoard();
  $('mgStage').className = 'mg-stage';
  $('mgStage').innerHTML = miniStageHTML(anim);
  $('dock').innerHTML = miniDock();
  const box = $('gLog');
  box.innerHTML = miniLog();
  fitLog(box);
  miniFit();
}
/* the list goes into two columns when one column of 14 would be too cramped; the game's name is as big as fits */
function miniFit() {
  if (!isMini() || screen !== 'game') return;
  const L = $('mgList');
  if (L) { L.classList.remove('two'); L.classList.toggle('two', L.clientHeight / MG_ORDER.length < 31); }
  const nm = $('mgName');
  if (nm) {
    let fs = Math.max(26, Math.min(76, (nm.parentElement.clientWidth - 16) / Math.max(3, nm.textContent.length)));
    nm.style.fontSize = fs + 'px';
    while (nm.scrollWidth > nm.clientWidth + 1 && fs > 18) { fs -= 2; nm.style.fontSize = fs + 'px'; }
  }
}
function renderMiniResult() {
  const n = G.players.length;
  const order = G.players.map((p, i) => Object.assign({ i }, p)).sort((a, b) => b.pts - a.pts || a.i - b.i);
  const maxP = order[0].pts, minP = order[order.length - 1].pts, spread = maxP > minP;
  const cups = G.players.reduce((s, p) => s + p.total, 0), losses = G.players.reduce((s, p) => s + p.loss, 0);
  $('resSub').textContent = 'ミニゲームモード ・ ' + G.mini.log.length + '戦しました' + (unitNote(G) ? ' ・ ' + unitNote(G) : '');
  const unitX = t => (unitOf(G) === 'cup' ? '' : '<small class="res-unit">' + UNITS[unitOf(G)].long + '×' + t + '</small>');
  $('resList').innerHTML = order.map((p, idx) => {
    const rank = 1 + order.filter(q => q.pts > p.pts).length;
    const title = spread && p.pts === maxP ? '不運王' : spread && p.pts === minP ? (p.loss ? 'セーフ王' : '無敗！') : '';
    const delay = reduceMotion ? 0 : 1.5 + (n - 1 - idx) * 0.35;
    const left = p.pts % MINI_PER_CUP;
    return '<li class="res-item' + (spread && rank === 1 ? ' first' : '') + '" style="--p:' + pc(p.i) + ';--d:' + delay.toFixed(2) + 's">' +
      '<span class="res-rank">' + rank + '</span>' +
      '<span class="res-mid"><span class="res-name"><span class="res-nm">' + esc(p.name) + '</span>' + (title ? '<span class="res-title">' + title + '</span>' : '') + '</span>' +
      '<span class="res-sub2">負け ' + p.loss + '回 ・ カウント合計 ' + p.pts + (left ? ' ・ のこり' + glassSVG(left, { cls: 'sm' }) : '') + '</span></span>' +
      '<span class="res-total">' + p.total + '<small>杯</small>' + unitX(p.total) + '</span></li>';
  }).join('');
  $('resStats').innerHTML = '<div class="stat"><b>' + cups + '</b><span>合計杯数</span></div><div class="stat"><b>' + G.mini.log.length + '</b><span>ミニゲーム</span></div>' +
    '<div class="stat"><b>' + losses + '</b><span>負けの合計</span></div><div class="stat"><b>' + G.players.filter(p => !p.loss).length + '</b><span>無敗の人</span></div>';
}

/* 早押し（反応速度）: one at a time — tap to get ready, wait for the signal (1.5–4.5 s, at random), then tap as fast as you can.
   Tapping before the signal is a false start. The slowest loses; anyone who false-starts loses instead (all of them) */
function reactSetup() {
  const T = tool;
  T.times = T.ps.map(() => null);
  $('toolStage').innerHTML = stakeLine(T) + tlList(T, '--') +
    '<button type="button" class="rc-pad" id="rcPad"><b id="rcBig"></b><small id="rcSmall"></small></button><p class="tm-sub" id="toolSub"></p>';
  onPress($('rcPad'), reactPress);
  reactTurn();
}
function reactTurn() {
  const T = tool, i = T.k;
  T.rc = 'ready';
  T.ps.forEach((_, j) => { const el = $('tlP' + j); el.classList.toggle('now', j === i); el.classList.toggle('wait', j > i); });
  $('rcPad').className = 'rc-pad ready';
  $('rcBig').textContent = 'タップで準備'; $('rcSmall').textContent = '色が変わったら、すぐタップ！';
  $('toolSub').innerHTML = (i ? 'スマホを渡して…<br>' : '') + '<b>' + esc(pname(T.ps[i])) + '</b> の番！';
  toolActs(TOOL_CLOSE, false);
}
function reactPress() {
  const T = tool;
  if (!T || T.kind !== 'react' || T.state === 'done' || T.rc === 'gap') return;
  const i = T.k, pad = $('rcPad');
  if (T.rc === 'ready') {
    T.rc = 'wait';
    pad.className = 'rc-pad wait'; $('rcBig').textContent = 'まだ…'; $('rcSmall').textContent = 'ガマン！';
    SE.play('rcReady');
    T.goT = toolLater(() => {
      if (T.rc !== 'wait') return;
      T.rc = 'go'; T.goAt = performance.now();
      pad.className = 'rc-pad go'; $('rcBig').textContent = 'タップ！'; $('rcSmall').textContent = '';
      SE.play('rcGo'); vibrate(30);
    }, 1500 + Math.random() * 3000);
    return;
  }
  if (T.rc === 'wait') {
    clearTimeout(T.goT);
    T.times[i] = Infinity; T.rc = 'gap';
    pad.className = 'rc-pad foul'; $('rcBig').textContent = 'フライング！'; $('rcSmall').textContent = '';
    const el = $('tlV' + i); el.innerHTML = '<span class="rc-foul">フライング</span>'; tmPop(el);
    SE.play('rcFoul'); vibrate([80, 40, 80]);
    reactNext();
    return;
  }
  if (T.rc === 'go') {
    const ms = Math.round(performance.now() - T.goAt);
    T.times[i] = ms; T.rc = 'gap';
    pad.className = 'rc-pad hit'; $('rcBig').textContent = (ms / 1000).toFixed(3) + '秒'; $('rcSmall').textContent = ms < 250 ? 'はやい！' : ms < 380 ? 'いい反応！' : 'おそい…';
    const el = $('tlV' + i); el.textContent = (ms / 1000).toFixed(3) + '秒'; tmPop(el);
    SE.play('rcHit');
    reactNext();
  }
}
function reactNext() {
  const T = tool;
  toolActs('', false);
  if (T.k + 1 < T.ps.length) { T.k++; toolLater(reactTurn, 1300); }
  else toolLater(reactResult, 1100);
}
function reactResult() {
  const T = tool, pad = $('rcPad');
  if (pad) pad.remove();
  T.ps.forEach((_, j) => $('tlP' + j).classList.remove('now', 'wait'));
  const fouls = T.ps.filter((_, j) => T.times[j] === Infinity);
  let losers, msg;
  if (fouls.length) { losers = fouls; msg = fouls.length === 1 ? 'フライングした <b>' + esc(pname(fouls[0])) + '</b> の負け！ ' + amtTxt(T.cups) : loseLine(T, fouls, 'フライング！'); }
  else {
    const mx = Math.max.apply(null, T.times);
    losers = T.ps.filter((_, j) => T.times[j] === mx);
    msg = losers.length === 1 ? 'いちばん遅かった <b>' + esc(pname(losers[0])) + '</b> の負け！ ' + amtTxt(T.cups) : loseLine(T, losers, '同じタイム！');
  }
  $('toolSub').innerHTML = '<b>結果は……</b>';
  hushBeat('toolOv', 800, () => toolFinish(losers, msg, j => $('tlP' + j)));
}
function reactAct() { /* the pad is pressed directly (onPress); the buttons (やめる / OK) are handled by toolAct */ }

/* ---------- 遊び方ガイド: a full-screen manual (tabs + pages), opened from the title, the ？ button in the game and the record sheet ---------- */
const GUIDE_SEEN_KEY = 'sakego-guide-seen', COACH_KEY = 'sakego-coach', RECS_KEY = 'sakego-recs';
const lsGet = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* ignore */ } };
const CAT_DESC = {
  hit: '書かれた人が、そのまま飲む', duel: '2人で勝負して、負けた方が飲む', name: '引いた人が、飲む人を指名する',
  all: '全員参加。当てはまった人が飲む', topic: 'お題で遊ぶ。答えられなかった人が飲む', rule: 'しばらく続くルールが増える（継続カード）',
  app: 'アプリの集計・ルーレット・早押しを使う', chal: 'アプリのミニゲームに挑戦。クリアで回避', safe: '飲まなくていい・助かる効果',
  c1: 'サイコロ・トランプ・ダーツなど、道具を使う遊び',
};
/* look-alikes of the app's own parts, so the guide shows exactly what to look for (they are pictures, not buttons) */
const gBtn = (t, cls) => '<span class="gd-b pbtn ' + (cls || 'small') + '">' + t + '</span>';
const gSeat = (name, total, i, role, tap) => '<span class="gd-seat' + (tap ? ' tap' : '') + '" style="--p:' + pc(i) + '">' + (role ? '<span class="gd-role">' + role + '</span>' : '') + name + '<small>' + total + '杯</small></span>';
const gTip = h => '<p class="gd-tip">' + h + '</p>';
const gCard = (title, body, num) => '<section class="gd-card"><h3>' + (num ? '<span class="gd-num">' + num + '</span>' : '') + title + '</h3>' + body + '</section>';
const GUIDE = [
  { k: 'start', tab: 'はじめに', html: () =>
    '<p class="gd-lead">スマホ1台をみんなで回して遊ぶカードゲームです。アプリは<b>「カードを出す係」</b>と<b>「飲んだ量を記録する係」</b>。飲む人が決まっているカードは<b>アプリが自動で記録</b>、ジャンケンなどの勝ち負けはみんなで判定して、アプリに教えてあげます。</p>' +
    gCard('メンバーを登録', '<p>人数・名前・何周あそぶか・カードの出かた・1杯の量を決めて「スタート！」。名前は<b>座っている順</b>に入れると、画面の席の並びが実際と同じになります。</p>', 1) +
    gCard('カードを引く', '<div class="gd-mock">' + gBtn('カードを引く！', 'big') + '</div><p>自分の番の人がタップ。カードが大きく出るので<b>声に出して読み上げ</b>、書いてあるとおりに遊びます。</p>', 2) +
    gCard('飲む人の記録', '<div class="gd-mock">' + gSeat('ユウキ', 0, 0, '引いた人') + '<span class="gd-tok">+1<small>杯</small></span>' + gSeat('サキ', 1, 1, 'ランダム') + '</div>' +
      '<p>「左隣は1杯」のように<b>飲む人が決まっているカードは、閉じると自動で記録</b>されます。</p>' +
      '<p>ジャンケンや指名のカードは<b>「誰が飲む？」画面</b>が出るので、飲む人をタップして「飲む！」。</p>' +
      '<p>記録されたら<b>「特殊ルールを使う？」</b>と聞かれるので、使うか「素直に飲む」かを選ぶだけ。</p>', 3) +
    gCard('次の人へ', '<div class="gd-mock">' + gBtn('次へ ▶ サキ', 'big') + '</div><p>「次へ」で、登録順に次の人の番になります。これをくり返すだけ！</p>', 4) +
    gTip('誰も飲まないカード（セーフなど）は、そのまま「次へ」でOK。飲む人を選ばずに「次へ」を押すと、アプリが確認してくれます。')
  },
  { k: 'record', tab: '記録のしかた', html: () =>
    '<p class="gd-lead">飲む人が分かるカードは<b>アプリが自動で記録</b>します。分からないときだけ、<b>飲む人を教えてあげて</b>ください。杯数はカードの数字が自動で入ります。</p>' +
    gCard('決まっている人は自動', '<div class="gd-mock">' + gSeat('ケンタ', 2, 2, '左隣') + '<span class="gd-tok">+1<small>杯</small></span></div>' +
      '<p>「{左隣}は1杯」「全員でグイ」などは、カードを閉じると<b>「+1杯」が席に飛んでいって</b>自動で記録されます。何もしなくてOK。</p>', 1) +
    gCard('「誰が飲む？」画面', '<div class="gd-mock paper"><span class="gd-pick on" style="--p:var(--p2)">サキ<b>1杯</b></span><span class="gd-pick" style="--p:var(--p3)">ケンタ</span></div>' +
      '<p>ジャンケン・指名・お題など、遊んでみないと分からないカードでは、この画面が出ます。<b>飲む人をタップ</b>して「飲む！」。</p>' +
      '<ul class="gd-list"><li>指名のカードは<b>「誰を指名する？」</b>。指名する人に選んでもらおう</li><li>まだ遊んでいる途中なら「あとで」。画面下の「誰が飲む？」から開き直せます</li>' +
      '<li>誰も飲まなかったら「誰も飲まなかった」</li><li>「1〜3杯」のようなカードは、選んだ人を<b>もう一度タップするたびに+1杯</b>（いちばん多い杯数の次は外れる）。「1人なら2杯、2人なら1杯ずつ」のように人で量が変わるカードは、アプリが杯数を入れます</li><li>ふつうのカードで杯数を変えたいときは −／＋</li></ul>', 2) +
    gCard('特殊ルール・券を使うとき', '<p>飲む人が記録されると、すぐに<b>「特殊ルールを使う？」</b>と聞かれます。</p><ul class="gd-list">' +
      '<li><b>1人のとき</b> → 「倍倍FIGHT！」「天国と地獄」（券を持っていれば「〇〇券を使う」）を押すか、「素直に飲む」</li>' +
      '<li><b>何人もいるとき</b> → まず使う人をタップ。2人以上なら<b>順番をランダムで決めて</b>、1人ずつ選びます。先の人の倍倍FIGHT！は、次の順番の人に×2がかかります</li>' +
      '<li><b>あとから使いたくなった</b> → その人の席をタップ（画面下の「特殊ルール」でもOK）</li></ul>' +
      '<p class="sub">倍倍FIGHT！は押した時点で2倍にして記録し直します。天国と地獄はそのままルーレットが回ります。</p>', 3) +
    gCard('こんなときは', '<ul class="gd-list">' +
      '<li><b>ルール違反などで、カード以外で飲む</b> → その人の席をタップ（何人もいるなら画面下の「追加で記録」）</li>' +
      '<li><b>記録をまちがえた</b> → 記録欄の「取り消す」で、1つ前に戻せる</li>' +
      '<li><b>記録しないで「次へ」を押してしまった</b> → 記録欄の「◀ 前のターンに戻る」。カード・記録・特殊ルールがその時のまま戻る（8ターン前まで。結果発表の画面からも戻れる）</li>' +
      '<li><b>0.5杯と出た</b> → 半分の効果。半分くらい飲めばOK</li></ul>') +
    gTip('記録した杯数は、最後の結果発表のランキングになります。')
  },
  { k: 'special', tab: '特殊ルール', html: () =>
    '<p class="gd-lead">飲む量を変える切り札です。<b>使うかどうかは飲む人が決めます。</b>使わなくても遊べます。</p>' +
    gTip('<b>1ターンに1人1つまで。</b>「倍倍FIGHT！」「天国と地獄」は、飲む人が決まったときにアプリが「使う？」と聞いてくれます。「コストパフォーマンス」だけは、カードを引く前に使います。') +
    gCard('<span class="gd-sp dbl">倍倍FIGHT！</span>', '<p>自分の量が<b>2倍</b>になるかわりに、<b>次に飲む人も2倍</b>にできる勝負の一手。</p>' +
      '<div class="gd-flow"><span>2杯</span>→<span class="hot">倍倍FIGHT！で4杯</span>→<span>次に飲む人 ×2</span></div>' +
      '<p class="sub">画面の上に「NEXT ×2」と出ている間に記録された人の量が2倍になります。その人も倍倍FIGHT！で受けて立てば、次は ×4、×8…と大きくなります。</p>') +
    gCard('<span class="gd-sp hh">天国と地獄</span>', '<p>ルーレットで運命が決まる。<b>回したら取り消せません。</b></p><div class="gd-rows">' +
      '<span class="gd-chip heaven">天国</span><span>飲まなくてOK</span>' +
      '<span class="gd-chip hell">地獄</span><span>2倍</span>' +
      '<span class="gd-chip bigheaven">大天国</span><span>自分は0杯。その量を好きな人に押し付け（記録画面で相手を選ぶ）</span>' +
      '<span class="gd-chip bighell">大地獄</span><span>3倍</span></div>' +
      '<p class="sub">ふつうは10秒で止まります。たまに<b>デビルモード</b>（地獄だらけ）や<b>大天使降臨</b>（ほぼ天国、でも大地獄が2マス）が起きます。</p>') +
    gCard('<span class="gd-sp cospa">コストパフォーマンス</span>', '<div class="gd-mock">' + gBtn('コスパ<span class="sub">先に1杯で半分に</span>', 'pink small') + '</div>' +
      '<p>自分の番で、カードを引く<b>前</b>に使います。先に<b>1杯飲んでおく</b>と、そのあと引いたカードで<b>自分が飲むことになったとき、その量が半分</b>になります。</p>' +
      '<div class="gd-flow"><span>先に1杯飲む</span>→<span>カードで「4杯」</span>→<span class="hot">自分は2杯でOK</span></div>' +
      '<ul class="gd-list">' +
      '<li>半分になるのは<b>コスパを使った本人だけ</b>。ほかの人の量はそのまま</li>' +
      '<li>効くのは<b>そのターンの間だけ</b>（ジャンケンで負けた・指名されたなど、自分が飲むことになったとき全部）</li>' +
      '<li>先払いの1杯は、押した時点で自動で記録されます</li>' +
      '<li>飲まずに済むカードが出たら、先に飲んだ1杯はそのまま。<b>きついカードが来そうなときの保険</b>です</li></ul>')
  },
  { k: 'cards', tab: 'カードと手札', html: () =>
    gCard('カードの種類', '<div class="gd-rows">' + deck.categories.map(c =>
      '<span class="gd-mk" style="--c:' + colorVar(c.color) + '">' + esc(catMark(c)) + '</span><span><span class="gd-rn">' + esc(catName(c)) + '</span>' + esc(CAT_DESC[c.key] || 'カード編集で作った系統') + '</span>').join('') + '</div>') +
    gCard('名前が入るところ', '<p>カードの <span class="tag">{引いた人}</span> などは、ゲーム中は実際の名前に変わります。</p><ul class="gd-list">' +
      '<li><b>引いた人</b>：カードを引いた人</li><li><b>ランダム</b>：引いた人以外から、アプリが選んだ人</li><li><b>左隣・右隣</b>：登録順で次の人・前の人</li></ul>') +
    gCard('継続カード（続くルール）', '<div class="gd-mock"><span class="gr-chip" style="--c:var(--c8)"><span class="gr-mk">則</span><span class="gr-t">カタカナ語禁止</span><span class="gr-left">5ターン目</span></span>' +
      '<span class="gr-chip" style="--c:var(--c8)"><span class="gr-mk">則</span><span class="gr-t"><b class="gr-r">王様</b><small class="gr-w">ユウキ</small></span><span class="gr-left">2ターン目</span></span>' +
      '<span class="gd-seat" style="--p:' + pc(0) + '"><span class="seat-badges"><span class="sb" style="--c:var(--c8)">王様</span></span>ユウキ<small>2杯</small></span></div>' +
      '<p>「継続」と書かれたカードは、<b>画面の上の「継続中」</b>に並びます。増えても折り返して<b>全部が1画面に</b>収まります。出ているのは、始まってから何ターン目か。</p>' +
      '<p>ルールは<b>4〜10ターンのどこかで突然消えます</b>（いつ消えるかは誰にも分かりません）。<b>消えた瞬間、次にカードを引く人が1杯</b>。自動で記録されます（2つ同時に消えたら2杯）。</p>' +
      '<p><b>王様・クエスチョンマスター・インシュメイト・執事</b>のように人につくルールは、<b>その人の席の上に★付きで</b>表示されます。</p>' +
      '<ul class="gd-list"><li><b>違反した人がいたら</b> → 「継続中」のルールをタップ →「違反したのは？」で違反した人を選ぶだけ。杯数は自動</li>' +
      '<li><b>インシュメイト</b> → カードを閉じたら相手を指名。そのあとは、どちらかが飲むと<b>もう片方にも同じ量が自動で記録</b>されます</li>' +
      '<li><b>執事</b>など人を指名するカード → 指名した人の席に「執事」と付きます</li></ul>' +
      '<p class="sub">カードを引く前に席をタップすると、その人の手札（継続カード・券）とここまでの記録が見られます。</p>') +
    gCard('券', '<div class="gd-rows">' +
      '<span class="gd-chip plain">セーフ券・休憩券</span><span>飲む対象になったとき、1回だけ回避</span>' +
      '<span class="gd-chip plain">押し付け券</span><span>飲む量を、好きな人に押し付け（使うときに相手を選ぶ）</span>' +
      '<span class="gd-chip plain">天国パス</span><span>天国と地獄で、地獄を1回だけ天国に</span>' +
      '<span class="gd-chip plain">コスパ無料券</span><span>次のコスパの、前払い1杯が不要</span></div>' +
      '<p class="sub">券は、記録画面に「〇〇を使う」ボタンとして出てきます（天国パスはルーレットの結果画面、コスパ無料券は自動で使われます）。「特殊ルールを使う？」の画面にも出ます。</p>') +
    gCard('次の人への効果', '<p>「次に飲む人は2倍」などのカードを引くと、画面の上に<b>NEXT ×2</b>と出ます。次に記録された人に自動でかかります。</p>')
  },
  { k: 'games', tab: 'ミニゲーム', html: () =>
    '<p class="gd-lead">カードによっては、アプリで遊べるボタンが出ます。カードの下のボタンをタップしてスタート。</p>' +
    gCard('ためしに遊んでみる', '<p>タップしたゲームを、その場ですぐ遊べます。ルールを説明するときに「1回やってみよう」で。<b>記録はされません</b>。</p><div class="gd-try">' +
      MG_ORDER.map(k => {
        const off = mgSoon(k) ? 'Coming soon' : mgLocked(k) ? 'プレミアム' : mgCant(k);
        return '<button type="button" class="gd-try-b' + (PLUS_MG.includes(k) ? ' plus' : '') + '" data-try="' + k + '"' + (off ? ' disabled' : '') + '>' + mgTitle(k) + (off ? '<small>' + off + '</small>' : '') + '</button>';
      }).join('') + '</div>' +
      '<p class="sub">遊ぶメンバーは、ゲーム中ならそのメンバー、それ以外はメンバー登録の人数と名前（未登録なら4人）。終わると、この画面に戻ります。</p>') +
    gCard('チャレンジ', '<p>アプリのミニゲームに挑戦。<b>クリアすれば飲まなくてOK</b>、失敗したらカードの杯数。</p><div class="gd-rows">' +
      [['ピタリストップ', '途中で見えなくなるタイマーを、目標の秒数で止める'], ['ジャストゲージ', '左右に動く針を、緑のゾーンで止める'], ['連打チャレンジ', '5秒で、指定の回数タップする'],
        ['まんまる', '指で一筆、きれいなまるを描く'], ['色当て', '書いてある言葉ではなく、文字の色を答える'], ['数字タッチ', '1〜9を順番にタッチ。お手つきはアウト'], ['ハイ&ロー', '次のトランプが上か下かを3回連続で当てる']]
        .map(([a, b]) => '<span class="gd-chip plain">' + a + '</span><span>' + b + '</span>').join('') + '</div>') +
    gCard('爆弾パス回し', '<p>お題が決まったら「点火！」。お題に合うものを1つ言えたら「パス」を押して、スマホを左隣へ。<b>爆発したときに持っていた人</b>が飲みます。爆発までの時間は毎回ちがいます。</p>') +
    gCard('タイマー・ストップ対決', '<p>「30秒」など時間が書いてあるカードは、ボタンひとつでタイマーが動きます。「10秒ストップ」のカードは、2人が画面を見ずにストップを押して、<b>10秒に近い方の勝ち</b>。</p>') +
    gCard('道具ゲーム', '<p>チンチロ・サイコロ・トランプ・インディアンポーカー・ダーツのカードは、<b>「アプリで〇〇！」</b>ボタンでアプリの中で遊べます。負けた人は自動で記録。</p><div class="gd-rows">' +
      [['チンチロ', '全員が順番にお椀へサイコロ3個。目なしは3回まで振り直し、いちばん弱い役の人が負け。ピンゾロが出たら負けた人は×5、ゾロ目なら×3、シゴロ・ヒフミなら×2。いくつも出たら掛け算（シゴロとヒフミで×4）'], ['サイコロ', '2人がお椀にサイコロを1個ずつ。小さい目の方が負け（同じなら2人とも）'],
        ['トランプ', '2人が1枚ずつ。低い方が負け（A=1、同じなら2人とも）'], ['インディアン', 'インディアンポーカー。2人に伏せて配り、順番に相手のカードだけを見る（自分のは見えない）。そのあと1人1回まで引き直せて、勝負で低い方が負け。JOKERが出たら2人とも'], ['ダーツ', 'ダーツライブ風のボードに1本ずつ。動く狙いを見て、ボードか「投げる！」をタップ。トリプル3倍・ダブル2倍・ブル50点（インもアウトも）で、得点の低い方が負け']]
        .map(([a, b]) => '<span class="gd-chip plain">' + a + '</span><span>' + b + '</span>').join('') + '</div>' +
      '<p class="sub">サイコロは本物そっくりにお椀の中を転がり、止まった目で勝負します（お椀の外に出たら<b>ションベン</b>）。本物の道具で遊ぶときは、カードを閉じて「誰が飲む？」画面で負けた人を選べばOK。</p>' +
      gTip('チンチロの役（強い順）：ピンゾロ（1・1・1）→ ゾロ目 → シゴロ（4・5・6）→ 目（2つそろって残りの1個の数）→ 目なし・ションベン → ヒフミ（1・2・3）')) +
    gCard('パーティーゲーム', '<p>引いた人から順番に<b>スマホを回して</b>遊ぶゲームです。カードの<b>「〇〇スタート！」</b>ボタンから始めて、ハズレを引いた人が負け。負けた人は自動で記録。</p><div class="gd-rows">' +
      [['酒樽危機一髪', '酒樽の穴に剣を1本ずつ刺す。親父を飛ばした人が負け（当たりの穴は1つ）'], ['パクッとワニ', 'ワニの歯を1本ずつ押す。押すとワニがじっと考えて…パクッとされた人が負け（パクッとする歯は1本）'],
        ['マインスイーパー', '5×5のマスを1つずつ掘る。数字はとなりにある地雷の数。地雷（6コ）を踏んだ人が負け'], ['ドクロめくり', '伏せた16枚から、好きな枚数めくって次の人へ（1枚以上）。ドクロを引いた人が負け。「+1杯」が出るたびにドクロが1杯重くなる'],
        ['風船パンク', '空気を1〜3回入れて「次の人へ」。割った人が負け。いつ割れるかは毎回ちがう'], ['シャンパン振り', 'ボトルを1〜5回振って「次の人へ」。栓を飛ばした人が負け']]
        .map(([a, b]) => '<span class="gd-chip plain">' + a + '</span><span>' + b + '</span>').join('') + '</div>' +
      '<p class="sub">風船とシャンパンは、何回進めるかを自分で決める度胸勝負。少なく刻むか、攻めて次の人を追い込むか。</p>') +
    gCard('ミニゲームモード', '<p>タイトルの<b>「ミニゲームモード」</b>から遊ぶ、ミニゲームだけのモードです。全8戦、毎回ちがうミニゲームが抽選で選ばれます。</p>' +
      '<p>どのゲームも<b>全員参加</b>（早押し・10秒ストップは1人ずつ）。負けた人は<b>+2</b>、グラスのメモリが<b>3つたまると1杯</b>。メモリが2つの人がまた負けたら、1杯飲んでメモリ1つから再スタート。</p>' +
      '<p class="sub">スタートする人は毎ラウンド1人ずつずれていきます。やりたくないゲームは「別のゲームにする」でルーレットし直し。<b>一覧のゲームをタップ</b>すれば、ルーレットなしで好きなゲームを選べます。</p>') +
    gCard('早押し・名前ルーレット', '<p><b>早押し対決</b>：スマホを2人の間に置き、「タップ！」が出たら自分の側をタップ。フライングは負け。</p><p><b>名前ルーレット</b>：アプリが1人を選んで、自動で記録します。</p>') +
    gTip('ミニゲームで負けた人は、結果画面の「OK！」で<b>そのまま自動で記録</b>。そのあと「特殊ルールを使う？」と聞かれます。')
  },
  { k: 'more', tab: 'その他', html: () =>
    gCard('何周あそぶ？', '<p><b>3周・5周・10周</b>：全員が決まった回数カードを引いたら結果発表。山札が一巡するまで同じカードは出ません。</p><p><b>∞</b>：「終了」を押すまで続きます。引いたカードも山札に戻り、毎回ランダムに出ます。</p>') +
    gCard('カードの出かた', '<p><b>バランス</b>：どのカードも同じくらい出ます。</p><p><b>にぎやか</b>：「アプリならでは」「ルール追加」「チャレンジ」「遊び系」のカードが、ほかの2倍以上出やすくなります。ミニゲームや特殊ルールで盛り上がりたいときに。</p>') +
    gCard('1杯の量', '<p>カードの「1杯」をどれくらいにするかの目安です。<b>一口</b>・<b>半分</b>（グラス半分）・<b>1杯</b>（グラス1杯）・<b>お酒なし</b>（ソフトドリンク一口）から選べます。</p><p>ゲーム中は画面の上に「1杯＝一口」のように出て、結果発表にも「一口×8」のように出ます。飲めない人がいる日や、ゆっくり飲みたい日に。</p>') +
    gCard('途中でやめる・再開', '<p>ゲーム中の右上「終了」で結果発表へ。アプリを閉じてしまっても、タイトルの「続きから再開」で戻れます。</p>') +
    gCard('結果発表', '<p>飲んだ杯数のランキング。いちばん多かった人は「不運王」、いちばん少ない人は「セーフ王」。</p>') +
    gCard('カード編集', '<p>タイトルの「カード編集」で、カードの追加・書きかえ・ON/OFF、系統ごとのON/OFFができます。「アプリ連動」を選ぶと、チャレンジやルーレットなどアプリの効果を付けられます。指示文に「30秒」と書けばタイマーも付きます。</p>' +
      '<p class="sub">「飲む人の決め方」は、ふつうは「自動で判定」のままでOK。「{左隣}は1杯グイ」のような文章なら自動で記録、それ以外は「誰が飲む？」画面になります。</p>') +
    gCard('音と案内', '<p>画面右上の「BGM」「効果音」で、それぞれON/OFF。メンバー登録画面の「操作の案内を出す」にチェックを入れると、1ターン目に操作の案内がもう一度出ます。</p>') +
    (IS_APP && !(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) && !navigator.standalone
      ? gCard('ホーム画面に追加', '<p>iPhoneなら、Safariの「共有」→「ホーム画面に追加」で、アプリのように全画面で使えます。一度開けばオフラインでも遊べます。</p>') : '') +
    gTip('20歳未満の飲酒は法律で禁止されています。飲めない人はソフトドリンクで参加OK。無理に飲ませるのはやめましょう。お水もこまめに。')
  },
];
let guidePage = 0;
/* the game stage (mini / party games): its contents are made to fit — they are zoomed out a little (never below 70%)
   when a long question or many players need more room than the stage has. Watched on every change */
function fitStage() {
  const st = $('mgStage');
  if (!st || !st.offsetParent) return;
  st.style.removeProperty('--fz');
  if (st.querySelector('#rpList')) return;   /* the chat splits itself into pages: it never needs zooming */
  const over = () => st.scrollHeight > st.clientHeight + 1;
  if (!over()) return;
  let lo = 0.7, hi = 1;
  for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; st.style.setProperty('--fz', m); if (!over()) lo = m; else hi = m; }
  st.style.setProperty('--fz', lo);
}
let fitStageQ = 0;
const fitStageSoon = () => { if (!fitStageQ) fitStageQ = requestAnimationFrame(() => { fitStageQ = 0; fitStage(); }); };
if (window.MutationObserver) new MutationObserver(fitStageSoon).observe(document.getElementById('mgStage'), { childList: true, subtree: true, characterData: true });
if (window.ResizeObserver) new ResizeObserver(fitStageSoon).observe(document.getElementById('mgStage'));

/* ---------- ページ分け: nothing in the app scrolls. Content taller than its box is split into pages that each fit, and the
   player moves through them with ◀ ▶. The box keeps a fixed height (flex) and overflow hidden; its children are placed one
   by one, and a child too tall for a page is itself split by its children (each piece keeps a copy of its parent, so a
   card or list continues on the next page). A single piece that still does not fit is zoomed out a little ---------- */
const PAGERS = new Map();   /* box id -> { html, pages, i, onNav } */
function pageSplit(box) {
  const fits = () => box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1;
  const all = document.createElement('div');
  all.className = 'pg-page';
  all.append(...box.childNodes);
  /* an element is split by its child elements only when it has no text of its own (a paragraph stays whole) */
  /* .pg-keep: a piece that is never cut (an answer board) */
  const splittable = n => !n.classList.contains('pg-keep') && n.children.length > 0 && [...n.childNodes].every(c => c.nodeType === 1 || (c.nodeType === 3 && !c.textContent.trim()));
  /* put as much of n as fits into host (after what host holds already); returns a copy of n holding the rest, or null */
  const fill = (host, n) => {
    const shell = n.cloneNode(false); host.appendChild(shell);
    const kids = [...n.children];
    n.replaceChildren();
    for (let i = 0; i < kids.length; i++) {
      shell.appendChild(kids[i]);
      if (fits()) continue;
      kids[i].remove();
      const rest = splittable(kids[i]) ? fill(shell, kids[i]) : kids[i];
      if (!shell.children.length) shell.remove();
      const left = n.cloneNode(false); left.classList.add('pg-cont');
      if (rest) left.appendChild(rest);
      left.append(...kids.slice(i + 1));
      return left.children.length ? left : null;
    }
    return null;
  };
  box.replaceChildren();
  const pages = [];
  if (box.clientHeight <= 20) return [all];
  let left = all, guard = 0;
  while (left && guard++ < 500) {
    left = fill(box, left);
    let page = box.firstElementChild;
    if (!page) {
      /* not even the first piece fits on an empty page: that piece alone (as small as it splits) gets a page, zoomed out when shown */
      const takeFirst = n => {
        const c = n.firstElementChild, shell = n.cloneNode(false);
        if (splittable(c)) { shell.appendChild(takeFirst(c)); if (!c.children.length) c.remove(); } else shell.appendChild(c);
        return shell;
      };
      page = takeFirst(left);
      if (!left.children.length) left = null;
    }
    page.classList.add('pg-page');
    pages.push(page);
    box.replaceChildren();
  }
  box.replaceChildren();
  return pages;
}
function pagerSet(id, html, o) {
  o = o || {};
  const box = $(id), st = PAGERS.get(id) || { i: 0 };
  st.html = html; st.onNav = o.onNav || st.onNav;
  box.style.zoom = '';
  box.innerHTML = html;
  /* a box sized by its content (a dialog's list): it keeps the height it has while too full, so the pages are cut to it */
  if (o.freeze) { box.style.height = ''; if (box.scrollHeight > box.clientHeight + 1) box.style.height = box.clientHeight + 'px'; }
  /* not laid out yet (its overlay is still hidden): split once it is on screen */
  if (box.clientHeight <= 20) { st.pages = [document.createElement('div')]; st.pages[0].className = 'pg-page'; st.pages[0].append(...box.childNodes); st.i = 0; PAGERS.set(id, st); requestAnimationFrame(() => { if (box.clientHeight > 20) pagerSet(id, html, o); }); return; }
  st.pages = pageSplit(box);
  st.i = o.keep ? Math.max(0, Math.min(st.i, st.pages.length - 1)) : o.last ? st.pages.length - 1 : 0;
  PAGERS.set(id, st);
  pagerShow(id);
}
function pagerShow(id) {
  const st = PAGERS.get(id), box = $(id);
  if (!st) return;
  box.style.zoom = '';
  box.replaceChildren(st.pages[st.i]);
  const over = () => box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1;
  if (over()) {
    /* one piece that cannot be split further: zoom it out until it fits */
    let lo = 0.6, hi = 1;
    for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; box.style.zoom = m; if (!over()) lo = m; else hi = m; }
    box.style.zoom = lo;
  }
  if (st.onNav) st.onNav(st.i, st.pages.length);
}
/* one page on: true if it moved (false at the first / last page) */
function pagerGo(id, d) {
  const st = PAGERS.get(id);
  if (!st || st.i + d < 0 || st.i + d >= st.pages.length) return false;
  st.i += d; pagerShow(id); return true;
}
/* an element by id, also on the pages not shown now */
function pagerFind(boxId, id) {
  const el = document.getElementById(id);
  if (el) return el;
  const st = PAGERS.get(boxId);
  if (!st) return null;
  for (const pg of st.pages) { const x = pg.querySelector('#' + CSS.escape(id)); if (x) return x; }
  return null;
}
const pagerAt = id => { const st = PAGERS.get(id); return st ? [st.i, st.pages.length] : [0, 1]; };
/* the screen changed size: split again where the box is on screen, keeping roughly the same place */
let pagerResizeQ = 0;
window.addEventListener('resize', () => {
  clearTimeout(pagerResizeQ);
  pagerResizeQ = setTimeout(() => PAGERS.forEach((st, id) => { const b = $(id); if (b && b.offsetParent) { const f = st.i / Math.max(1, st.pages.length); pagerSet(id, st.html, { keep: true }); const s2 = PAGERS.get(id); s2.i = Math.min(s2.pages.length - 1, Math.round(f * s2.pages.length)); pagerShow(id); } }), 150);
});

function openGuide(k) {
  guideToc = false;
  const i = GUIDE.findIndex(p => p.k === k);
  guidePage = i >= 0 ? i : 0;
  lsSet(GUIDE_SEEN_KEY, '1');
  if (screen === 'title') renderTitle();
  renderGuide();
  if ($('howOv').hidden) { openOv('howOv'); SE.play('pop'); }
  $('howClose').focus({ preventScroll: true });
}
/* the guide: a section is split into pages (◀ ▶ go through pages, then on to the next section). The sections are chosen
   from a 目次 page instead of a tab strip that would scroll sideways */
let guideToc = false;
function renderGuide(atEnd) {
  const tabs = $('gdTabs');
  tabs.innerHTML = '<button type="button" class="gd-toc-b" data-gtoc="1" aria-pressed="' + guideToc + '">≡ 目次</button><span class="gd-now">' + (guideToc ? '項目を選んでください' : GUIDE[guidePage].tab) + '</span>';
  if (guideToc) {
    pagerSet('gdBody', '<div class="gd-toc">' + GUIDE.map((p, i) => '<button type="button" data-gd="' + i + '"' + (i === guidePage ? ' class="on"' : '') + '>' + p.tab + '</button>').join('') + '</div>', { onNav: guideNav });
    return;
  }
  pagerSet('gdBody', GUIDE[guidePage].html(), { onNav: guideNav, last: !!atEnd });
}
function guideNav(i, n) {
  $('gdDots').innerHTML = guideToc ? '' : GUIDE.map((_, k) => '<i' + (k === guidePage ? ' class="on"' : '') + '></i>').join('') + (n > 1 ? '<span class="gd-pg">' + (i + 1) + '/' + n + '</span>' : '');
  $('gdPrev').disabled = guideToc || (guidePage === 0 && i === 0);
  $('gdNext').textContent = guideToc ? 'とじる' : guidePage === GUIDE.length - 1 && i === n - 1 ? 'とじる' : '次へ →';
}
function guideGo(d) {
  if (guideToc) { if (d > 0) closeOv('howOv'); return; }
  if (pagerGo('gdBody', d)) { SE.play('tap'); return; }
  const n = guidePage + d;
  if (n < 0) return;
  if (n >= GUIDE.length) { closeOv('howOv'); return; }
  guidePage = n; renderGuide(d < 0); SE.play('tap');
}

/* ---------- はじめてガイド: step bubbles during the first game. They point at the next thing to press and never block a tap ---------- */
const coach = { on: false, seen: new Set(), cur: null, t1: 0, t2: 0, moved: false };
const noOv = () => !document.querySelector('.ov:not([hidden])');
const onlyOv = id => { const open = Array.from(document.querySelectorAll('.ov:not([hidden])')); return open.length === 1 && open[0].id === id; };
const COACH = [
  { k: 'draw', when: () => noOv() && G.cur.phase === 'before' && !picking, at: '#dock [data-g="draw"]', above: '#gLog', html: () =>
    '<span class="cb-step">はじめてガイド 1/4</span><p>自分の番の人が<b>「カードを引く！」</b>をタップ。</p>' +
    '<p class="sub">ほかのボタンは慣れてからでOK（「？ 遊び方」でいつでも見られます）。</p>' },
  { k: 'zoom', when: () => onlyOv('zoomOv') && !!zoom, place: 'top', html: () =>
    '<span class="cb-step">2/4</span><p>カードを<b>声に出して読み上げよう！</b>書いてあるとおりに遊んだら「OK！ テーブルへ」。</p>' +
    (zoomHint().auto ? '<p class="sub">下の黄色い文字は、閉じたあとアプリがすること。飲む人が決まっているカードは<b>自動で記録</b>されます。</p>' : '') +
    (cardActs().length ? '<p class="sub">ボタンが付いているカードは、そこからミニゲームやルーレットを始められます。</p>' : '') },
  { k: 'ask', when: () => onlyOv('askOv') && !!ask && ask.step !== 'order', at: '#askBox', point: '#askBox .specials, #askBox .dc-players', html: () =>
    '<span class="cb-step">はじめてガイド</span><p>飲む人が決まると、<b>特殊ルールを使うか</b>聞かれます。</p><p class="sub">倍倍FIGHT！か天国と地獄を押すと、その場で記録し直します。使わないなら「素直に飲む」。</p>',
    link: ['special', '特殊ルールって？'] },
  { k: 'decide', when: () => onlyOv('decideOv') && !!decide && decide.kind !== 'who' && !decide.step, at: '#decideBox', point: '#decideBox .dc-players', html: () =>
    '<span class="cb-step">3/4</span><p>飲む人を<b>タップして選び</b>、「飲む！」で記録。</p><p class="sub">特殊ルールを使うかは、このあと聞かれます。まだ遊んでいる途中なら「あとで」。</p>',
    link: ['special', '特殊ルールって？'] },
  { k: 'later', when: () => noOv() && !picking && needsPick(), at: '#dock [data-g="decide"]', above: '#gLog', html: () =>
    '<span class="cb-step">はじめてガイド</span><p>飲む人が決まったら<b>「誰が飲む？」</b>から選んで記録しよう。</p>' },
  { k: 'rules', when: () => noOv() && !picking && !G.cur.select && durRows().length > 0 && !durWaiting(false), at: '#gRules', html: () =>
    '<span class="cb-step">はじめてガイド</span><p>続くルールは<b>ここに表示</b>されます。4〜10ターンのどこかで突然消えて、<b>消えた瞬間に次に引く人が1杯</b>！</p><p class="sub">違反した人がいたら、<b>ルールをタップ</b>して選ぶだけで記録できます。</p>' },
  { k: 'nodrink', when: () => noOv() && G.cur.phase === 'drawn' && !G.cur.drinks.length && !G.cur.select && !picking && !!G.cur.card && drinkOf(G.cur.card) === 'none',
    at: '#dock [data-g="next"]', above: '#gLog', html: () =>
    '<span class="cb-step">はじめてガイド</span><p>このカードは飲む人がいないので、そのまま<b>「次へ」</b>でOK。</p>' },
  { k: 'sheet', when: () => onlyOv('sheetOv') && !!sheet && !sheet.locked, at: '#sheetBox', point: '#sheetBox .specials', html: () =>
    '<span class="cb-step">記録画面</span><p>特殊ルールは<b>使いたいときだけ</b>押す切り札。下の「飲む量」を確かめて「記録する！」。</p>' +
    '<p class="sub">券を持っている人は「〇〇を使う」ボタンも出ます。</p>', link: ['special', '特殊ルールって？'] },
  { k: 'next', when: () => noOv() && G.cur.phase === 'drawn' && recordedThisTurn() && !picking && !ask && !askWait, at: '#dock [data-g="next"]', above: '#gLog', html: () =>
    '<span class="cb-step">4/4</span><p>終わったら<b>「次へ」</b>で次の人の番。</p><p class="sub">まちがえたら上の「取り消す」。記録し忘れて次へ進んでも、「◀ 前のターンに戻る」で戻れます。</p>' },
  { k: 'help', when: () => noOv() && coach.moved, at: '#helpBtn', last: true, html: () =>
    '<p>これで基本はOK！ わからなくなったら、いつでも<b>右上の「？ 遊び方」</b>から使い方を見られます。</p>' },
];
function coachStart() { coach.on = true; coach.seen = new Set(); coach.cur = null; coach.moved = false; coach.turns = 0; coachQueue(); }
function coachEnd(save) {
  coach.on = false;
  clearTimeout(coach.t1); clearTimeout(coach.t2);
  coachHide();
  if (save) { lsSet(COACH_KEY, 'done'); setup.coach = false; }
}
function coachHide() {
  const el = $('coach');
  el.hidden = true; el.innerHTML = '';
  coach.cur = null;
  document.querySelectorAll('.seat.coach-pick').forEach(s => s.classList.remove('coach-pick'));
}
/* positions are measured after the sheet / zoom has finished sliding in */
function coachQueue() {
  if (!coach.on) return;
  clearTimeout(coach.t1); clearTimeout(coach.t2);
  coach.t1 = setTimeout(coachSync, 60);
  coach.t2 = setTimeout(coachSync, 480);
}
function coachSync() {
  if (!coach.on) return;
  if (screen !== 'game' || !validGame(G)) { coachHide(); return; }
  if (!$('howOv').hidden) { coachHide(); return; }   /* reading the guide doesn't count as having seen the step */
  if (coach.cur) {
    const s = COACH.find(x => x.k === coach.cur);
    if (s && !s.when()) { coach.seen.add(s.k); if (s.last) { coachEnd(true); return; } }
  }
  const step = COACH.find(s => !coach.seen.has(s.k) && s.when());
  if (!step) { coachHide(); return; }
  coachShow(step);
}
function coachShow(s) {
  const el = $('coach'), shell = $('shell').getBoundingClientRect();
  const sel = typeof s.at === 'function' ? s.at() : s.at;
  const target = sel ? document.querySelector(sel) : null;
  if (sel && !target) { coachHide(); return; }
  if (coach.cur !== s.k) {
    el.innerHTML = '<div class="coach-ring" id="coachRing" hidden></div><div class="coach-bub" id="coachBub">' + s.html() +
      '<div class="cb-acts">' + (s.last ? '' : '<button type="button" class="skip" data-cb="end">案内を終わる</button>') +
      (s.link ? '<button type="button" class="link" data-cb="guide" data-p="' + s.link[0] + '">' + s.link[1] + '</button>' : '') +
      '<button type="button" data-cb="ok">' + (s.last ? 'OK！' : 'わかった') + '</button></div></div>';
    coach.cur = s.k;
  }
  el.hidden = false;
  const pick = s.seats ? s.seats() : false;
  document.querySelectorAll('#seats .seat').forEach(x => x.classList.toggle('coach-pick', Array.isArray(pick) ? pick.includes(Number(x.dataset.seat)) : !!pick));
  const ring = $('coachRing'), bub = $('coachBub'), H = shell.height;
  bub.classList.remove('up', 'down', 'noarrow');
  bub.style.top = ''; bub.style.bottom = '';
  ring.hidden = true;
  const atTop = () => { bub.classList.add('noarrow'); bub.style.top = '52px'; };
  if (!target || s.place === 'top') { atTop(); return; }
  const r = target.getBoundingClientRect(), y0 = r.top - shell.top;
  const ringAt = rr => {
    ring.hidden = false;
    const l = Math.max(3, rr.left - shell.left - 6), rgt = Math.min(shell.width - 3, rr.right - shell.left + 6);
    ring.style.left = l + 'px'; ring.style.top = (rr.top - shell.top - 6) + 'px';
    ring.style.width = (rgt - l) + 'px'; ring.style.height = (rr.height + 12) + 'px';
  };
  let px = r.left + r.width / 2;
  if (s.mid) {
    /* over the card in the middle of the table, so no seat is covered; the button it talks about gets the ring */
    const m = document.querySelector(s.mid);
    if (m) ringAt(m.getBoundingClientRect());
    bub.classList.add('noarrow');
    bub.style.top = Math.max(52, y0 + (r.height - bub.offsetHeight) / 2) + 'px';
    return;
  }
  if (s.point) {
    const pt = document.querySelector(s.point);
    if (pt) { const pr = pt.getBoundingClientRect(); ringAt(pr); px = pr.left + pr.width / 2; }
    if (y0 - 12 < bub.offsetHeight + 52) { atTop(); return; }
    bub.classList.add('down'); bub.style.bottom = (H - y0 + 14) + 'px';
  } else {
    ringAt(r);
    /* dock buttons: the bubble also clears the record strip above them (its 「取り消す」 stays tappable) */
    const ab = s.above ? document.querySelector(s.above) : null;
    const edge = ab ? Math.min(y0, ab.getBoundingClientRect().top - shell.top) : y0;
    if (y0 + r.height / 2 > H / 2) { bub.classList.add('down'); bub.style.bottom = (H - edge + 12) + 'px'; }
    else { bub.classList.add('up'); bub.style.top = (y0 + r.height + 14) + 'px'; }
  }
  const br = bub.getBoundingClientRect();
  bub.style.setProperty('--ax', Math.max(22, Math.min(br.width - 22, px - br.left)) + 'px');
}

/* ---------- rendering: game ---------- */
function gameCups(c) {
  if (!c.cups.length) return c.cat === 'safe' ? '<span class="gc-cups safe">SAFE</span>' : '<span class="gc-cups fx">効果カード</span>';
  return '<span class="gc-cups">' + (c.cups.length > 1 ? c.cups[0] + '–' + c.cups[1] : c.cups[0]) + '<small>杯</small></span>';
}
function renderCenter(anim) {
  const cur = G.cur, d = cur.drawer;
  const label = '<div class="turn-label ol" style="--p:' + pc(d) + '"><span class="nm">' + esc(pname(d)) + '</span> のターン</div>';
  let body;
  if (cur.phase === 'before') {
    body = '<button type="button" class="deck" data-g="draw" aria-label="カードを引く"' + (picking ? ' disabled' : '') + '>' +
      '<span class="deck-card b3"></span><span class="deck-card b2"></span><span class="deck-card b1"><span class="back-logo">飲</span></span><span class="tap-bubble">TAP!</span></button>';
  } else {
    const c = cur.card;
    body = '<div class="gcard tcard' + (anim === 'draw' ? ' enter' : '') + '" style="--c:' + colorVar(c.color) + '" data-g="zoom" role="button" tabindex="0" aria-label="カードを大きく表示">' +
      cardInner(c) + '<span class="gc-zoom" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M10.5 8v5M8 10.5h5"/></svg></span></div>';
  }
  $('center').innerHTML = label + body;
}
function seatHTML(i) {
  const pl = G.players[i], cur = G.cur, d = cur.drawer;
  const roles = cur.phase === 'drawn' && cur.names ? ROLE_ORDER.filter(k => cur.names[k] === i) : [];
  const roleText = cur.phase === 'before' && i === d ? 'キミの番！' : roles.join('・');
  let flag = '';
  if (cur.phase === 'drawn' && cur.card && (cur.card.fx === 'least' || cur.card.fx === 'last')) {
    const fx = cur.card.fx, vals = G.players.map(p => p.total);
    const ae = cur.drinks.find(e => e.kind === 'auto' && e.src === 'card');
    const hit = ae ? ae.items.some(it => it.p === i) : fx === 'least' ? pl.total === Math.min.apply(null, vals) : G.last === i;
    if (hit) flag = fx === 'least' ? 'いちばん少ない' : '直前に飲んだ';
  }
  const cls = ['seat'];
  if (i === d) cls.push('now');
  if (cur.select) cls.push(i === d ? 'dim' : 'sel');
  const hs = pl.hand, shown = hs.slice(-3);
  const minis = shown.map((h, k) => '<span class="mini' + (h.kind === 'ticket' ? ' ticket' : '') + '" style="--c:' + colorVar(h.color) + ';--r:' + ((k - (shown.length - 1) / 2) * 12) + 'deg' + (h.fresh ? ';opacity:0' : '') + '">' + esc(h.mark) + '</span>').join('') +
    (hs.length > 3 ? '<span class="mini more">+' + (hs.length - 3) + '</span>' : '');
  const badges = seatBadges(i);
  return '<button type="button" class="' + cls.join(' ') + '" data-seat="' + i + '" style="--p:' + pc(i) + '" aria-label="' + esc(pl.name) + ' ' + fmtAmt(pl.total) + '杯' + (hs.length ? '・手札' + hs.length + '枚' : '') + (badges.length ? '・' + badges.map(b => b[0]).join('・') : '') + '">' +
    (roleText ? '<span class="seat-role">' + roleText + '</span>' : '') +
    (badges.length ? '<span class="seat-badges">' + badges.map(([b, c]) => '<span class="sb" style="--c:' + colorVar(c) + '">' + esc(seatBadgeText(b)) + '</span>').join('') + '</span>' : '') +
    '<span class="seat-name">' + esc(pl.name) + '</span><span class="seat-total">' + fmtAmt(pl.total) + '<small>杯</small></span>' +
    (hs.length ? '<span class="hand" aria-hidden="true">' + minis + '</span>' : '') +
    (flag ? '<span class="seat-flag">' + flag + '</span>' : '') + '</button>';
}
function renderSeats() { const el = $('seats'); el.classList.toggle('narrow', G.players.length >= 6); el.innerHTML = G.players.map((_, i) => seatHTML(i)).join(''); }
function renderDock() {
  const cur = G.cur, d = cur.drawer, n = G.players.length;
  let h = '';
  if (cur.select) {
    h = '<div class="dock-row"><div class="dock-note">' + (cur.select === 'swap' ? '入れ替える相手の席をタップ' : 'セーフ券を渡す相手の席をタップ') + '</div><button type="button" class="pbtn white small" data-g="unselect">やめる</button></div>';
  } else if (picking) {
    h = '<div class="dock-row"><div class="dock-note">ルーレット中…</div></div>';
  } else if (cur.phase === 'before') {
    h = '<div class="dock-row">' + (cur.cospa ? '<div class="dock-note cospa"><span>コスパ中！<small>自分の飲む量は半分</small></span></div>'
      : '<button type="button" class="pbtn pink small" data-g="cospa">コスパ<span class="sub">先に1杯で半分に</span></button>') +
      '<button type="button" class="pbtn big main pulse" data-g="draw">カードを引く！</button></div>';
  } else {
    const acts = cardActs();
    if (acts.length) h += '<div class="dock-row acts">' + acts.map(a => '<button type="button" class="pbtn ' + a[2] + ' small" data-g="' + a[0] + '">' + a[1] + '</button>').join('') + '</div>';
    const last = G.rounds && G.turn + 1 >= G.rounds * n;
    const dw = durWaiting(false);
    const left = needsPick() ? '<button type="button" class="pbtn pink small pulse" data-g="decide">誰が飲む？<span class="sub">タップして選ぶ</span></button>'
      : dw ? '<button type="button" class="pbtn pink small pulse" data-g="durpick">指名する<span class="sub">' + esc(dw[1].title || '') + '</span></button>'
      : replaceList().length ? '<button type="button" class="pbtn cyan small" data-g="special">特殊ルール<span class="sub">・券を使う</span></button>'
      : '<button type="button" class="pbtn white small" data-g="add">追加で記録<span class="sub">ルール違反など</span></button>';
    h += '<div class="dock-row">' + left +
      '<button type="button" class="pbtn big main" data-g="next">' + (last ? '結果発表へ！' : '次へ ▶ ' + esc(pname((d + 1) % n))) + '</button></div>';
  }
  $('dock').innerHTML = h;
}
/* The bottom bar must not change height during a game, or everything above it (the table, the board) jumps:
   - a card's own buttons (アプリで遊ぶ…) sit in the log line's place above the bar (.dock-row.acts), not in a new row;
   - and the bar never gets shorter than it has been in this game on this screen size (a 「ルーレット中…」 note is
     shorter than the button it replaces), so its row stretches instead. Watched on every change of #dock. */
let dockHold = { key: '', h: 0 };
/* from the first moment of a game the bar is at least as tall as a big two-line button, so a game whose first bar is a
   small one (ウソかホントか: 「見る！」) does not grow when the big button arrives */
function bigDockH(d) {
  if (!d.offsetWidth) return 0;
  const pr = d.cloneNode(false);
  pr.removeAttribute('id'); pr.setAttribute('aria-hidden', 'true');
  pr.style.cssText = 'position:absolute; visibility:hidden; pointer-events:none; left:0; top:0; min-height:0; width:' + d.offsetWidth + 'px';
  pr.innerHTML = '<div class="dock-row"><button type="button" class="pbtn white small" tabindex="-1">あ<span class="sub">あ</span></button><button type="button" class="pbtn big main" tabindex="-1">あ<span class="sub">あ</span></button></div>';
  d.parentNode.appendChild(pr);
  const h = layoutH(pr); pr.remove(); return h;
}
/* the height in layout pixels, fractions kept: the game screen may be mid zoom-in (a transform) */
function layoutH(el) {
  const r = el.getBoundingClientRect(), k = el.offsetWidth ? r.width / el.offsetWidth : 1;
  return Math.round(r.height / (k || 1) * 100) / 100;
}
function holdDock() {
  const d = $('dock'); if (!d || !G) return;
  const key = screen + ':' + innerWidth + 'x' + innerHeight + ':' + G.gid + ':' + (G.mode || 'card');
  if (key !== dockHold.key) dockHold = { key, h: bigDockH(d) };
  d.style.minHeight = '';
  const h = layoutH(d);
  if (h > dockHold.h) dockHold.h = h;
  if (dockHold.h > h + 0.05) {
    const cs = getComputedStyle(d), extra = cs.boxSizing === 'border-box' ? 0 : ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce((t, k) => t + (parseFloat(cs[k]) || 0), 0);
    d.style.minHeight = (dockHold.h - extra) + 'px';
  }
}
if (window.MutationObserver) new MutationObserver(() => { if (screen === 'game') holdDock(); }).observe($('dock'), { childList: true });
/* the bar can also grow without a change of its buttons (the web font arriving, a label wrapping): remember that height too */
if (window.ResizeObserver) new ResizeObserver(() => {
  const d = $('dock'); if (screen !== 'game' || !G || !d.offsetParent) return;
  const key = screen + ':' + innerWidth + 'x' + innerHeight + ':' + G.gid + ':' + (G.mode || 'card');
  if (key !== dockHold.key) dockHold = { key, h: bigDockH(d) };
  const h = layoutH(d);
  if (h > dockHold.h) dockHold.h = h;
}).observe($('dock'));
window.addEventListener('resize', () => { dockHold.key = ''; });
function entryPills(e) {
  const pill = (p, text) => '<span class="lg"><span class="dot" style="--p:' + pc(p) + '"></span>' + esc(pname(p)) + '<b>' + text + '</b></span>';
  if (e.kind === 'swap') return '<span class="lg">記録チェンジ<b>' + esc(pname(e.a)) + '⇄' + esc(pname(e.b)) + '</b></span>';
  if (e.kind === 'give') return pill(e.to, 'セーフ券GET');
  if (e.kind === 'end') return '<span class="lg">ルール<b>終了</b></span>';
  if (e.kind === 'chal') return pill(e.p, e.ok ? 'クリア' : '失敗');
  if (e.kind === 'bomb') return pill(e.p, 'ドカーン');
  if (e.kind === 'safe') return '<span class="lg">誰も<b>飲まず</b></span>';
  if (e.kind === 'name') return pill(e.p, e.label);
  return (e.src === 'rule' ? '<span class="lg vio">違反</span>' : e.src === 'vanish' ? '<span class="lg vio">ルール消滅</span>' : '') + (e.items || []).map(it => pill(it.p, it.amt ? fmtAmt(it.amt) + '杯' + (it.mf != null ? '♡' : '') : 'SAFE')).join('');
}
/* the log line under the table never scrolls sideways: when it is too long, the oldest entries give way to 「…」 (the
   buttons — 取り消す, 前のターンに戻る — always stay) */
function fitLog(box) {
  box.scrollLeft = 0;
  const over = () => box.scrollWidth > box.clientWidth + 1;
  let more = box.querySelector('.lg-more');
  for (let k = 0; k < 60 && over(); k++) {
    const x = [...box.children].find(e => !e.matches('button, .lg-more, .lg-hint'));
    if (!x) break;
    x.remove();
    if (!more) { more = document.createElement('span'); more.className = 'lg-more'; more.textContent = '…'; const b = box.querySelector('.lg-undo.back'); if (b) b.after(more); else box.prepend(more); }
  }
}
function renderLog() {
  const cur = G.cur, es = cur.drinks;
  const last = es[es.length - 1];
  const undoable = !!last && !(last.kind === 'cospa' && cur.phase === 'drawn');
  const back = !undoable && canBack() ? '<button type="button" class="lg-undo back" data-g="back">◀ 前のターンに戻る</button>' : '';
  let h = back;
  const drawnHint = () => (needsPick() ? '飲む人が決まったら「誰が飲む？」から記録' : drinkOf(cur.card) === 'app' && cardActs().length ? 'ボタンからスタート！ 結果は自動で記録されます'
    : drinkOf(cur.card) === 'none' ? '飲む人はいないので、そのまま次へ' : '席をタップすると、その人の記録画面が開きます');
  if (!es.length) h += '<span class="lg-hint">' + (cur.phase === 'drawn' ? drawnHint() : back ? '記録し忘れたら戻れます' : '席をタップするとその人の手札が見られます') + '</span>';
  else es.forEach((e, i) => {
    h += entryPills(e);
    if (i === es.length - 1 && undoable) h += '<button type="button" class="lg-undo" data-g="undo">取り消す</button>';
  });
  const box = $('gLog');
  box.innerHTML = h;
  fitLog(box);
}
function renderGame(anim) {
  if (!validGame(G)) { showScreen('title'); return; }
  if (isMini()) { renderMini(anim); return; }
  if (isPM()) { renderPM(anim); return; }
  $('mgStage').className = 'mg-stage';
  $('tableWrap').hidden = false; $('mgWrap').hidden = true;
  const n = G.players.length, d = G.cur.drawer;
  const round = Math.floor(G.turn / n) + 1;
  $('gRound').innerHTML = round + '<small>' + (G.rounds ? '/' + G.rounds + '周' : '周目') + '</small>' + unitBadge(G);
  const pe = $('gPending');
  pe.parentNode.classList.toggle('has-pend', pendingActive());
  if (pendingActive()) {
    pe.hidden = false;
    pe.textContent = 'NEXT ' + (G.pending.mult !== 1 ? '×' + G.pending.mult : '') + (G.pending.half ? (G.pending.mult !== 1 ? '・' : '') + '半分' : '');
  } else pe.hidden = true;
  renderRules();
  renderSeats();
  renderCenter(anim);
  renderDock();
  renderLog();
  layoutTable();
  coachQueue();
  void d;
}
function layoutTable() {
  if (!validGame(G) || screen !== 'game') return;
  const wrap = $('tableWrap');
  const W = wrap.clientWidth, H = wrap.clientHeight;
  if (!W || !H) return;
  const n = G.players.length;
  const sw = Math.round(Math.max(72, Math.min(n <= 4 ? 132 : 108, W * (n <= 4 ? 0.3 : n === 5 ? 0.235 : 0.205))));
  wrap.style.setProperty('--sw', sw + 'px');
  const seats = Array.from($('seats').children);
  /* every seat is sized as if it wore a role badge (王様…), so a badge coming or going does not shrink the card in the middle */
  const BADGE = $('seats').classList.contains('narrow') ? 16 : 18;
  const sh = seats.length ? Math.max.apply(null, seats.map(s => { const bd = s.querySelector('.seat-badges'); if (!bd) return s.offsetHeight + BADGE; bd.style.display = 'none'; const h = s.offsetHeight; bd.style.display = ''; return h + BADGE; })) : 54;
  const padTop = 16, padBot = 16, padX = 3;
  const innerH = H - padTop - padBot;
  const cy = padTop + innerH / 2;
  const rx = Math.max(10, W / 2 - sw / 2 - padX), ry = Math.max(10, innerH / 2 - sh / 2);
  const per = 4 * (rx + ry), step = per / n;
  const boxes = [], pos = [];
  seats.forEach((el, i) => {
    let s = i * step, x, y;
    if (s <= rx) { x = -s; y = ry; }
    else if ((s -= rx) <= 2 * ry) { x = -rx; y = ry - s; }
    else if ((s -= 2 * ry) <= 2 * rx) { x = -rx + s; y = -ry; }
    else if ((s -= 2 * rx) <= 2 * ry) { x = rx; y = -ry + s; }
    else { s -= 2 * ry; x = rx - s; y = ry; }
    pos.push([x, y]);
    el.style.left = (W / 2 + x).toFixed(1) + 'px'; el.style.top = (cy + y).toFixed(1) + 'px';
    boxes.push({ x0: x - sw / 2 - 8, x1: x + sw / 2 + 12, y0: y - sh / 2 - 16, y1: y + sh / 2 + 14 });
  });
  const felt = $('tblFelt');
  const fx = Math.round(sw * 0.3), fy = Math.round(sh * 0.4);
  felt.style.left = fx + 'px'; felt.style.right = fx + 'px'; felt.style.top = (padTop + fy) + 'px'; felt.style.bottom = (padBot + fy) + 'px';
  let hw = W / 2 - 10, hh = innerH / 2 - 4;
  for (const b of boxes) {
    if (b.x1 <= -hw || b.x0 >= hw || b.y1 <= -hh || b.y0 >= hh) continue;
    const nhw = b.x0 > 0 ? b.x0 - 4 : b.x1 < 0 ? -b.x1 - 4 : 0;
    const nhh = b.y0 > 0 ? b.y0 - 4 : b.y1 < 0 ? -b.y1 - 4 : 0;
    if (nhw * hh >= hw * nhh) hw = Math.max(0, Math.min(hw, nhw)); else hh = Math.max(0, Math.min(hh, nhh));
  }
  const center = $('center');
  center.style.left = (W / 2 - hw) + 'px'; center.style.top = (cy - hh) + 'px';
  center.style.width = (2 * hw) + 'px'; center.style.height = (2 * hh) + 'px';
  const tl = Math.max(14, Math.min(22, hh * 0.09));
  center.style.setProperty('--tl', tl + 'px');
  const availH = 2 * hh - tl * 1.3 - 12, availW = 2 * hw - 16;
  const cw = Math.max(108, Math.min(availW, availH * 0.72, 290));
  center.style.setProperty('--cw', cw.toFixed(1) + 'px');
  center.style.setProperty('--ch', (cw / 0.72).toFixed(1) + 'px');
  const dp = pos[G.cur.drawer] || [0, 1];
  const target = Math.atan2(dp[1], dp[0]) * 180 / Math.PI + 90;
  const delta = ((target - spotRot) % 360 + 540) % 360 - 180;
  spotRot += delta;
  $('spot').style.transform = 'rotate(' + spotRot.toFixed(1) + 'deg)';
  fitText(document.querySelector('#center .gc-body'), cw, Math.min(26, cw * 0.1));
  if (zoom) sizeZoom();
}
function fitText(body, cw, start) {
  if (!body) return;
  let fs = start;
  body.style.fontSize = fs + 'px';
  let guard = 0;
  while (body.scrollHeight > body.clientHeight + 1 && fs > 9 && guard++ < 90) { fs -= 0.5; body.style.fontSize = fs + 'px'; }
}

/* ---------- results ---------- */
function renderResult() {
  if (!validGame(G)) { showScreen('title'); return; }
  $('resBack').hidden = !canBack();
  if (isMini()) { renderMiniResult(); return; }
  if (isPM()) { renderPMResult(); return; }
  const n = G.players.length;
  const order = G.players.map((p, i) => Object.assign({ i }, p)).sort((a, b) => b.total - a.total || a.i - b.i);
  const maxT = order[0].total, minT = order[order.length - 1].total, spread = maxT > minT;
  const sum = G.players.reduce((s, p) => s + p.total, 0);
  $('resSub').textContent = G.turn + 'ターン（' + Math.ceil(G.turn / n) + '周）遊びました' + (unitNote(G) ? ' ・ ' + unitNote(G) : '');
  const unitX = t => (unitOf(G) === 'cup' ? '' : '<small class="res-unit">' + UNITS[unitOf(G)].long + '×' + fmtAmt(t) + '</small>');
  $('resList').innerHTML = order.map((p, idx) => {
    const rank = 1 + order.filter(q => q.total > p.total).length;
    const title = spread && p.total === maxT ? '不運王' : spread && p.total === minT ? 'セーフ王' : '';
    const delay = reduceMotion ? 0 : 1.5 + (n - 1 - idx) * 0.35;
    return '<li class="res-item' + (spread && rank === 1 ? ' first' : '') + '" style="--p:' + pc(p.i) + ';--d:' + delay.toFixed(2) + 's">' +
      '<span class="res-rank">' + rank + '</span>' +
      '<span class="res-mid"><span class="res-name"><span class="res-nm">' + esc(p.name) + '</span>' + (title ? '<span class="res-title">' + title + '</span>' : '') + '</span>' +
      '<span class="res-sub2">倍倍' + p.dbl + ' ・ 天国と地獄' + p.hh + ' ・ コスパ' + p.cospa + '</span></span>' +
      '<span class="res-total">' + fmtAmt(p.total) + '<small>杯</small>' + unitX(p.total) + '</span></li>';
  }).join('');
  $('resStats').innerHTML = '<div class="stat"><b>' + fmtAmt(sum) + '</b><span>合計杯数</span></div><div class="stat"><b>' + G.stats.cards + '</b><span>引いたカード</span></div>' +
    '<div class="stat"><b>' + G.stats.devil + '</b><span>デビル</span></div><div class="stat"><b>' + G.stats.angel + '</b><span>大天使</span></div>';
}
function fitResults() {
  const L = $('resList');
  L.classList.remove('tight');
  const it = L.querySelector('.res-item');
  if (it && screen === 'result' && it.offsetHeight < 46) L.classList.add('tight');   /* offsetHeight: the rows fly in rotated, which would inflate a bounding box */
}
function playResultFx() {
  const n = G.players.length;
  SE.play('drumroll');
  const end = reduceMotion ? 300 : (1.5 + (n - 1) * 0.35 + 0.3) * 1000;
  setTimeout(() => {
    if (screen !== 'result') return;
    SE.play('fanfare');
    BGM.play('party', 2.4);
    FXC.rain(140);
    const first = document.querySelector('.res-item.first');
    if (first) { const q = relPos(first); FXC.burst(q.x, q.y, 60, { colors: GOLD, star: true, speed: 12 }); }
  }, end);
}

/* ---------- events ---------- */
function wireGame() {
  $('brandBtn').addEventListener('click', () => { closeAllOverlays(); showScreen('title'); });
  /* both buttons open the same 音の設定 panel */
  $('bgmBtn').addEventListener('click', e => { e.stopPropagation(); SE.ensure(); bgmPop(); });
  $('seBtn').addEventListener('click', e => { e.stopPropagation(); SE.ensure(); bgmPop(); });
  $('bgmOnOff').addEventListener('click', () => { BGM.toggle(); renderSE(); SE.play('tap'); });
  $('seOnOff').addEventListener('click', () => { SE.toggle(); renderSE(); });
  $('bgmVol').addEventListener('input', e => { BGM.setVol(Number(e.target.value)); $('bgmVolN').textContent = String(BGM.vol); if (!BGM.on) { BGM.toggle(); renderSE(); } });
  /* master / sound effects / button sounds: set as it moves, a sample sound when let go */
  const volIn = (id, k, sample) => {
    $(id).addEventListener('input', e => { SE.setVol(k, Number(e.target.value)); $(id + 'N').textContent = String(SE.vol[k]); });
    $(id).addEventListener('change', () => { if (k !== 'master' && !SE.on) { SE.toggle(); renderSE(); } else SE.play(sample); });
  };
  volIn('volMaster', 'master', 'coin'); volIn('volSe', 'se', 'coin'); volIn('volUi', 'ui', 'tap');
  $('bgmPop').addEventListener('click', e => e.stopPropagation());
  document.addEventListener('click', () => { if (!$('bgmPop').hidden) bgmPop(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('bgmPop').hidden) { bgmPop(false); $('bgmBtn').focus(); } });
  const unlock = () => { if (SE.ensure()) BGM.sync(); };
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);
  $('goSetup').addEventListener('click', () => { loadSetup(); setup.mode = 'card'; SE.play('tap'); showScreen('setup'); });
  $('goMini').addEventListener('click', () => { loadSetup(); setup.mode = 'mini'; SE.play('tap'); showScreen('setup'); });
  document.querySelectorAll('.t-mode[data-pm]').forEach(b => b.addEventListener('click', () => {
    const m = b.dataset.pm;
    if (!PLUS_OPEN) { SE.play('tap'); telop('Coming soon！<small>もうすぐ遊べるようになります</small>', 'white sm', 1600); return; }
    loadSetup(); setup.mode = m; if (setup.count < PM[m].min) setup.count = PM[m].min;
    SE.play('tap'); showScreen('setup');
  }));
  $('plusBtn').addEventListener('click', () => openPlus('title'));
  $('plusBox').addEventListener('click', e => { const b = e.target.closest('[data-pl]'); if (b) plusAct(b.dataset.pl); });
  $('plusBox').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'plCode') { e.preventDefault(); plusAct('restoreGo'); } });
  $('resumeBtn').addEventListener('click', () => { if (validGame(G) && !G.done) { SE.play('tap'); showScreen('game'); requestWake(); } });
  $('goEditor').addEventListener('click', () => { SE.play('tap'); showScreen('editor'); });
  $('howBtn').addEventListener('click', () => openGuide('start'));
  $('helpBtn').addEventListener('click', () => openGuide(G && G.cur && G.cur.phase === 'drawn' ? 'record' : 'start'));
  $('gdTabs').addEventListener('click', e => { if (!e.target.closest('[data-gtoc]')) return; guideToc = !guideToc; renderGuide(); SE.play('tap'); });
  $('gdBody').addEventListener('click', e => {
    const g = e.target.closest('[data-gd]');
    if (g) { guideToc = false; guidePage = Number(g.dataset.gd); renderGuide(); SE.play('tap'); return; }
    const b = e.target.closest('[data-try]'); if (!b || b.disabled) return; SE.play('tap'); practiceStart(b.dataset.try);
  });
  $('gdPrev').addEventListener('click', () => guideGo(-1));
  $('gdNext').addEventListener('click', () => guideGo(1));
  {
    /* swipe left / right between pages */
    let sx = 0, sy = 0, on = false;
    const body = $('gdBody');
    body.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; on = e.touches.length === 1; }, { passive: true });
    body.addEventListener('touchend', e => {
      if (!on) return; on = false;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) { const [pi, pn] = pagerAt('gdBody'); if (dx < 0 && (guidePage < GUIDE.length - 1 || pi < pn - 1)) guideGo(1); else if (dx > 0) guideGo(-1); }
    }, { passive: true });
  }
  $('coach').addEventListener('click', e => {
    const b = e.target.closest('[data-cb]'); if (!b || !coach.on) return;
    const a = b.dataset.cb;
    if (a === 'end') { coachEnd(true); telop('「？ 遊び方」でいつでも見られます', 'white sm', 1600); }
    else if (a === 'guide') openGuide(b.dataset.p);
    else { const s = COACH.find(x => x.k === coach.cur); if (coach.cur) coach.seen.add(coach.cur); if (s && s.last) coachEnd(true); else coachSync(); }
  });
  $('coachOpt').addEventListener('change', e => { setup.coach = e.target.checked; SE.play('tap'); });
  $('howClose').addEventListener('click', () => closeOv('howOv'));
  $('statsBtn').addEventListener('click', () => { SE.play('tap'); openUsage(); });
  $('tellBtn').addEventListener('click', () => shareApp('title'));
  $('installBtn').addEventListener('click', installApp);
  $('insClose').addEventListener('click', () => { SE.play('tap'); closeOv('installOv'); });
  $('shotClose').addEventListener('click', () => { SE.play('tap'); closeShot(); });
  $('shotSend').addEventListener('click', sendShot);
  $('shotLink').addEventListener('click', () => shareApp('result'));
  $('shotHide').addEventListener('change', () => { SE.play('tap'); shotRender(); });
  $('ageActs').addEventListener('click', e => {
    const b = e.target.closest('[data-age]'); if (!b) return;
    const a = b.dataset.age;
    SE.play('tap');
    if (a === 'yes') { try { localStorage.setItem(AGE_KEY, '1'); } catch (_) { /* ignore */ } $('ageOv').hidden = true; syncCover(); }
    else ageAsk(a === 'no');
  });
  $('resTell').addEventListener('click', openShot);
  $('statsClose').addEventListener('click', () => closeOv('statsOv'));
  $('statsBody').addEventListener('click', e => { const b = e.target.closest('[data-us]'); if (b) usageAct(b.dataset.us, b); });
  $('statsPrev').addEventListener('click', () => { if (pagerGo('statsBody', -1)) SE.play('tap'); });
  $('statsNext').addEventListener('click', () => { if (pagerGo('statsBody', 1)) SE.play('tap'); });
  /* the hidden 「自分の端末」 switch: 5 taps on the title within 3 seconds */
  $('statsTitle').addEventListener('click', () => {
    const now = Date.now();
    usageDevTaps = usageDevTaps.filter(t => now - t < 3000).concat(now);
    if (usageDevTaps.length >= 5 && !usageDevShow) { usageDevShow = true; usageDevTaps = []; renderUsage(); SE.play('pop'); const st = PAGERS.get('statsBody'); const at = st ? st.pages.findIndex(pg => pg.querySelector('.us-dev')) : -1; if (at >= 0) { st.i = at; pagerShow('statsBody'); } }
  });
  $('editorBack').addEventListener('click', () => showScreen('title'));

  $('countGrid').addEventListener('click', e => {
    const b = e.target.closest('button[data-cnt]'); if (!b) return;
    setup.count = Number(b.dataset.cnt); renderSetup(true); SE.play('pop');
    const again = $(b.id); if (again) again.focus({ preventScroll: true });
  });
  $('roundGrid').addEventListener('click', e => {
    const b = e.target.closest('button[data-rnd]'); if (!b) return;
    setup.rounds = Number(b.dataset.rnd); renderSetup(false); SE.play('pop');
    const again = $(b.id); if (again) again.focus({ preventScroll: true });
  });
  $('unitSel').addEventListener('change', e => {
    if (!UNITS[e.target.value]) return;
    setup.unit = e.target.value; renderSetup(false); SE.play('pop');
  });
  $('mixGrid').addEventListener('click', e => {
    const o = e.target.closest('button[data-opt]');
    if (o && PM_MODES.includes(setup.mode)) { setup[setup.mode] = o.dataset.opt; renderSetup(false); SE.play('pop'); const again = $(o.id); if (again) again.focus({ preventScroll: true }); return; }
    const b = e.target.closest('button[data-mix]'); if (!b) return;
    setup.mix = b.dataset.mix === 'lively' ? 'lively' : 'even'; renderSetup(false); SE.play('pop');
    const again = $(b.id); if (again) again.focus({ preventScroll: true });
  });
  $('nameList').addEventListener('input', e => {
    const i = Number(e.target.dataset.i); if (Number.isNaN(i)) return;
    setup.names[i] = e.target.value;
  });
  $('nameList').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const i = Number(e.target.dataset.i); if (Number.isNaN(i)) return;
    e.preventDefault();
    const nx = $('pname-' + (i + 1));
    if (nx) nx.focus({ preventScroll: true }); else e.target.blur();
  });
  $('setupBack').addEventListener('click', () => showScreen('title'));
  $('startGame').addEventListener('click', beginGame);

  const gameAct = (g, el) => {
    if (!G) return;
    if (pmAct(g, el)) return;
    if (g === 'draw') drawCard();
    else if (g === 'mpick') miniPick();
    else if (g === 'mchoose') miniChoose(el.dataset.k);
    else if (g === 'mstart') miniStart();
    else if (g === 'mreroll') miniReroll();
    else if (g === 'mundo') miniUndo();
    else if (g === 'mnext') miniNext();
    else if (g === 'cospa') useCospa();
    else if (g === 'decide') openDecide();
    else if (g === 'special') openSpecial();
    else if (g === 'add') openDecide('free');
    else if (g === 'durpick') openDecide('durpick');
    else if (g === 'tool') openTool();
    else if (g === 'plain') { if (!G.cur.chalDone && G.cur.card) autoRecord([G.cur.drawer], G.cur.card.cups[0] || 1, { src: 'card', mark: 'chalDone' }); }
    else if (g === 'timer') openTimer();
    else if (g === 'undo') undoLast();
    else if (g === 'back') openBack();
    else if (g === 'next') nextTurn();
    else if (g === 'pick') runPick();
    else if (g === 'tap') openTap();
    else if (g === 'hhfree') { openSheet(G.cur.drawer); openWheel(true); }
    else if (g === 'swap') startSelect('swap');
    else if (g === 'give') startSelect('give');
    else if (g === 'unselect') { G.cur.select = null; renderGame(); }
    else if (g === 'endrule') { SE.play('pop'); openEnd(); }
    else if (g === 'zoom') openZoom(false);
    else if (g === 'chal') openChallenge();
    else if (g === 'bomb') openBomb();
  };
  const onGame = e => { const b = e.target.closest('[data-g]'); if (b && !b.disabled) gameAct(b.dataset.g, b); };
  $('center').addEventListener('click', onGame);
  $('mgStage').addEventListener('click', onGame);
  $('mgStage').addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-g="mstart"]')) { e.preventDefault(); miniStart(); }
  });
  $('center').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target.closest('[data-g="zoom"]')) { e.preventDefault(); openZoom(false); }
    else if (e.target.closest('[data-g="mstart"]')) { e.preventDefault(); miniStart(); }
  });
  $('zoomOv').addEventListener('click', e => {
    if (!zoom) return;
    const gl = e.target.closest('[data-gl]');
    if (gl) { wordsAct(gl); return; }
    const b = e.target.closest('[data-z]');
    const z = b ? b.dataset.z : 'ok';
    closeZoom(z === 'ok' ? null : () => gameAct(z));
  });
  $('dock').addEventListener('click', onGame);
  $('gLog').addEventListener('click', onGame);
  $('seats').addEventListener('click', e => { const b = e.target.closest('[data-seat]'); if (b && G) seatTap(Number(b.dataset.seat)); });
  $('endBtn').addEventListener('click', () => { SE.play('pop'); openOv('confirmOv'); $('confirmNo').focus({ preventScroll: true }); });
  $('confirmNo').addEventListener('click', () => closeOv('confirmOv'));
  $('confirmYes').addEventListener('click', () => { closeOv('confirmOv'); finishGame(); });
  const sameMembers = () => {
    if (!validGame(G)) return;
    setup.count = G.players.length; setup.names = G.players.map(p => p.name); setup.rounds = G.rounds; if (G.mode !== 'mini') setup.mix = G.mix === 'lively' ? 'lively' : 'even'; setup.unit = unitOf(G); setup.loaded = true; setup.mode = G.mode === 'mini' || PM_MODES.includes(G.mode) ? G.mode : 'card'; if (PM_MODES.includes(G.mode)) setup[G.mode] = G.lvl;
  };
  $('againBtn').addEventListener('click', () => { if (G && G.demo) { ogdStart(); return; } sameMembers(); beginGame(); });
  $('changeBtn').addEventListener('click', () => { sameMembers(); showScreen('setup'); });
  $('titleBtn').addEventListener('click', () => showScreen('title'));
  $('resBack').addEventListener('click', openBack);
  $('backBox').addEventListener('click', e => {
    const b = e.target.closest('[data-back]'); if (!b) return;
    if (b.dataset.back === 'yes') goBack(); else closeOv('backOv');
  });

  $('sheetBox').addEventListener('click', e => {
    const b = e.target.closest('button[data-s]'); if (!b || !sheet || b.disabled) return;
    const s = b.dataset.s;
    const refocus = sel => { const x = $('sheetBox').querySelector(sel); if (x && !x.disabled) x.focus({ preventScroll: true }); };
    if (s === 'minus') { sheet.base = Math.max(1, sheet.base - 1); renderSheet(); SE.play('tap'); refocus('[data-s="minus"]'); }
    else if (s === 'plus') { sheet.base = Math.min(99, sheet.base + 1); renderSheet(); SE.play('tap'); refocus('[data-s="plus"]'); }
    else if (s === 'dbl') { sheet.dbl = !sheet.dbl; if (sheet.dbl) { SE.play('double'); flash('#ff8b2b'); } else SE.play('tap'); renderSheet(); refocus('[data-s="dbl"]'); }
    else if (s === 'hh') openWheel(false);
    else if (s === 'hhfree') openWheel(true);
    else if (s === 'to') { sheet.to = Number(b.dataset.to); SE.play('select'); renderSheet(); refocus('[data-to="' + sheet.to + '"]'); }
    else if (s === 'ticket') { const u = Number(b.dataset.uid); sheet.ticket = sheet.ticket === u ? null : u; SE.play(sheet.ticket ? 'ticket' : 'tap'); renderSheet(); refocus('[data-uid="' + u + '"]'); }
    else if (s === 'close') closeSheet();
    else if (s === 'record') { const after = sheet.askAfter; recordSheet(); if (after && ask) askNextLater(1300); }
    else if (s === 'help') openGuide('special');
    else if (s === 'asnew') { sheet.replace = null; delete sheet.pend; renderSheet(); SE.play('tap'); }
  });
  const decideLater = () => { if (!decide) return; if (decide.step === 'who' && decide.kind !== 'who') { decide.step = null; renderDecide(); SE.play('tap'); } else closeDecide(); };
  $('decideBox').addEventListener('click', e => {
    const g = e.target.closest('[data-gl]');
    if (g) { wordsAct(g); return; }
    const b = e.target.closest('button[data-d]'); if (!b || !decide || b.disabled) return;
    const a = b.dataset.d, d = decide;
    const refocus = sel => { const x = $('decideBox').querySelector(sel); if (x && !x.disabled) x.focus({ preventScroll: true }); };
    if (a === 'sel') decideSel(Number(b.dataset.i));
    else if (a === 'minus') { d.base = Math.max(1, d.base - 1); SE.play('tap'); renderDecide(); refocus('[data-d="minus"]'); }
    else if (a === 'plus') { d.base = Math.min(99, d.base + 1); SE.play('tap'); renderDecide(); refocus('[data-d="plus"]'); }
    else if (a === 'go') decideGo();
    else if (a === 'special') decideSpecial();
    else if (a === 'who') decideWho(Number(b.dataset.i));
    else if (a === 'none') decideNone();
    else if (a === 'back') { if (d.kind === 'who') closeDecide(); else { d.step = null; renderDecide(); SE.play('tap'); } }
    else if (a === 'later') decideLater();
  });
  $('askBox').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) askAct(b.dataset.a, b); });
  $('gRules').addEventListener('click', e => {
    if (e.target.closest('[data-rmore]')) { rulesOpen = !rulesOpen; SE.play('tap'); renderRules(); return; }
    const b = e.target.closest('[data-rule]');
    if (b) { if (rulesOpen) { rulesOpen = false; renderRules(); } ruleTap(Number(b.dataset.rule)); }
  });
  document.addEventListener('click', e => { if (rulesOpen && e.target.isConnected && !e.target.closest('#gRules')) { rulesOpen = false; renderRules(); } });
  $('infoBox').addEventListener('click', e => { if (e.target.closest('[data-if="close"]')) closeOv('infoOv'); });
  /* darts: remember the aim at the touch itself */
  $('toolOv').addEventListener('pointerdown', e => {
    if (tool && tool.kind === 'darts' && tool.aimOn && e.target.closest('#dtBoard, [data-tl="go"]')) tool.snap = { x: tool.ax, y: tool.ay, t: performance.now() };
  }, true);
  $('toolStage').addEventListener('click', e => {
    const b = tool && e.target.closest('[data-tl]');
    if (b) { if (!b.disabled && performance.now() >= (tool.guard || 0)) toolAct(b.dataset.tl, b); return; }
    if (!tool || !e.target.closest('#tlBowl, #dtBoard')) return;
    const go = $('toolActs').querySelector('[data-tl="go"]');
    if (go && !go.disabled) toolAct('go');
  });
  $('toolActs').addEventListener('click', e => {
    const b = e.target.closest('[data-tl]'); if (!b || !tool || b.disabled) return;
    if (performance.now() < (tool.guard || 0)) return;
    toolAct(b.dataset.tl);
  });
  $('nextBox').addEventListener('click', e => {
    const b = e.target.closest('[data-nx]'); if (!b) return;
    closeOv('nextOv');
    if (b.dataset.nx === 'skip') nextTurn(true);
    else if (b.dataset.nx === 'go') gameAct(b.dataset.go);
  });
  $('handBox').addEventListener('click', e => { if (e.target.closest('[data-hand="close"]')) closeOv('handOv'); });
  $('endBox').addEventListener('click', e => {
    const b = e.target.closest('[data-end]'); if (!b) return;
    if (b.dataset.end === 'close') closeOv('endOv'); else endRule(Number(b.dataset.p), Number(b.dataset.end));
  });
  const backdrop = (id, fn) => $(id).addEventListener('click', e => { if (e.target === $(id)) fn(); });
  backdrop('sheetOv', closeSheet);
  backdrop('decideOv', decideLater);
  backdrop('nextOv', () => closeOv('nextOv'));
  backdrop('infoOv', () => closeOv('infoOv'));
  backdrop('askOv', () => { if (ask && ask.step !== 'order') askAct('none'); });
  backdrop('handOv', () => closeOv('handOv'));
  backdrop('endOv', () => closeOv('endOv'));
  backdrop('howOv', () => closeOv('howOv'));
  backdrop('statsOv', () => closeOv('statsOv'));
  backdrop('catOv', () => closeOv('catOv'));
  backdrop('edToolsOv', () => closeOv('edToolsOv'));
  backdrop('confirmOv', () => closeOv('confirmOv'));
  backdrop('backOv', () => closeOv('backOv'));
  backdrop('plusOv', () => plusAct('close'));
  backdrop('glossOv', closeWords);
  $('glossBox').addEventListener('click', e => { const b = e.target.closest('[data-gl]'); if (b) wordsAct(b); });

  $('wheelSpin').addEventListener('click', spinWheel);
  $('wheelOk').addEventListener('click', confirmWheel);
  $('wheelPass').addEventListener('click', usePass);
  $('wheelCancel').addEventListener('click', cancelWheel);
  ['tapTop', 'tapBottom'].forEach(id => {
    $(id).addEventListener('pointerdown', e => { e.preventDefault(); tapHit(Number($(id).dataset.side)); });
    $(id).addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapHit(Number($(id).dataset.side)); } });
  });
  $('bombOv').addEventListener('click', e => {
    const b = e.target.closest('[data-b]'); if (!b || !bomb || b.disabled) return;
    const a = b.dataset.b;
    if (a === 'ignite') igniteBomb();
    else if ((a === 'rec' || a === 'special') && performance.now() - (bomb.resultAt || 0) < (bomb.recGuard || 600)) { /* a pass-tap still landing as the result appears */ }
    else if (a === 'rec' || a === 'special') closeBomb(a);
    else closeBomb(false);
  });
  $('timerOv').addEventListener('click', e => {
    const b = e.target.closest('[data-tm]'); if (!b || !timer || b.disabled) return;
    const a = b.dataset.tm, T = timer;
    if (a !== 'start' && a !== 'stop' && a !== 'cancel' && performance.now() < T.guard) return;
    if (a === 'start') cdStart();
    else if (a === 'stop') cdStop();
    else if (a === 'cancel') cdReady();
    else if (a === 'again') { if (T.mode === 'stop') swSetup(); else cdReady(); }
    else if (a === 'rec') { const p = T.loser, cups = T.cups; closeTimer(); if (p != null) { if (isMini()) miniRecord([p], cups); else autoRecord([p], cups, { src: 'game' }); } }
    else if (a === 'special') { const p = T.loser, cups = T.cups; closeTimer(); if (p != null) openSheet(p, { base: cups, owed: true, src: 'game' }); }
    else if (a === 'multi') { const ps = (T.losers || T.ps).slice(), cups = T.cups; closeTimer(); if (isMini()) miniRecord(ps, cups); else autoRecord(ps, cups, { src: 'game' }); }
    else closeTimer();
  });
  $('chalActs').addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b || !chal) return;
    const c = b.dataset.c;
    if (c === 'start') startChallenge();
    else if (c === 'rec' || c === 'special') closeChallenge(c);
    else closeChallenge(false);
  });
  $('tapCenter').addEventListener('click', e => {
    const b = e.target.closest('button[data-t]'); if (!b) return;
    if (b.dataset.t === 'rec' || b.dataset.t === 'special') closeTap(b.dataset.t);
    else if (b.dataset.t === 'close') closeTap(false);
    else if (b.dataset.t === 'again') { closeTap('again'); openTap(); }
  });

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('glossOv').hidden) { closeWords(); return; }
    if (zoom) { closeZoom(); return; }
    if (chal) { closeChallenge(false); return; }
    if (timer) { closeTimer(); return; }
    if (bomb) { if (bomb.state !== 'play') closeBomb(false); return; }
    if (!$('tapOv').hidden) { closeTap(false); return; }
    if (!$('wheelOv').hidden) { if (wheel && wheel.done) confirmWheel(); else cancelWheel(); return; }
    if (tool) { closeTool(false); return; }
    if (ask && !$('askOv').hidden) { if (ask.step !== 'order') askAct('none'); return; }
    if (!$('shotOv').hidden) { closeShot(); return; }
    if (!$('plusOv').hidden) { plusAct('close'); return; }
    for (const id of ['infoOv', 'nextOv', 'backOv', 'confirmOv', 'installOv', 'howOv', 'statsOv', 'catOv', 'edToolsOv', 'handOv', 'endOv']) if (!$(id).hidden) { closeOv(id); return; }
    if (!$('decideOv').hidden) { decideLater(); return; }
    if (!$('sheetOv').hidden) { closeSheet(); return; }
    if (G && G.cur && G.cur.select && screen === 'game') { G.cur.select = null; renderGame(); }
  });
  document.addEventListener('visibilitychange', () => {
    const A = SE.A;
    if (document.visibilityState === 'visible') { if (G && G.st) G.st.last = Date.now(); setTimeout(statFlush, 2000); if (screen === 'game') requestWake(); if (A && A.c.state === 'suspended') { try { A.c.resume(); } catch (_) { /* ignore */ } } }
    else { statPause(); if (A && A.c.state === 'running') { try { A.c.suspend(); } catch (_) { /* ignore */ } } }
  });
  window.addEventListener('pagehide', statPause);
  window.addEventListener('online', () => setTimeout(statFlush, 1500));
  const onResize = () => { FXC.size(); if (screen === 'game') { layoutTable(); miniFit(); } if (screen === 'setup') fitInfo(); fitScreen(); if (screen === 'result') fitResults(); if (zoom) sizeZoom(); coachQueue(); };
  window.addEventListener('resize', onResize);
  if (window.ResizeObserver) { const ro = new ResizeObserver(onResize); ro.observe($('tableWrap')); ro.observe($('mgWrap')); }
}

