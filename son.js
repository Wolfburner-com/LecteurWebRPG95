// Musique et bruitages (étape 5) : reprise de ce que fait game.exe (voir FORMAT.md, « Son »).
// - Tous les fichiers sont cherchés par leur seul nom dans le dossier du jeu (0x434890 : dossier de l'exe + nom).
// - Musique (0x42F898) : un .mid passe par le séquenceur MCI de Windows et reprend du début à la fin du morceau
//   (« play MUSIC from 0 notify », 0x42FAF5) ; un .wav passe par DirectSound et boucle ; un autre nom l'arrête.
// - Bruitages (0x430C07) : trois canaux DirectSound ; p3 bit 2 coupe les autres ; si tous jouent, le premier est remplacé.
// - Réglages d'un son (p2, p3 de la commande, ou de l'entrée système) : p2 = volume << 16 | panoramique ; p3 bits 0-1 =
//   1 son WAV (volume DirectSound −40 × volume centièmes de dB, panoramique (pan − 50) × 20, fréquence (p3 >> 16) × 70 Hz),
//   2 MIDI (mixeur de Windows : (100 − volume) % en linéaire, 0x4153B2).
// Le MIDI est joué par un petit synthétiseur General MIDI intégré (oscillateurs Web Audio).
'use strict';
const SON = (() => {
  let ctx = null, master = null, musicBus = null, seBus = null, noise = null;
  let getFile = () => null;
  const cache = new Map();
  const STOP_NAME = '演奏停止';   // « 演奏停止 » : nom spécial qui arrête la musique (0x464CC4)

  function audio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.connect(master);
      seBus = ctx.createGain(); seBus.connect(master);
      const n = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noise = n;
      setVolume(state.volume);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  // Le navigateur n'autorise le son qu'après un geste de l'utilisateur
  for (const e of ['keydown', 'pointerdown']) addEventListener(e, () => { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); }, true);

  const state = { volume: 0.8, muted: false };
  function setVolume(v) { state.volume = v; if (master) master.gain.value = state.muted ? 0 : v; }
  function setMuted(m) { state.muted = m; setVolume(state.volume); }

  const baseName = s => String(s || '').split(/[\\/]/).pop();
  const ext = s => (baseName(s).match(/\.([^.]*)$/) || [, ''])[1].toLowerCase();

  // Fichier WAV → AudioBuffer, avec sa fréquence d'origine (decodeAudioData la convertit à celle du contexte)
  async function wav(name) {
    const key = baseName(name).toLowerCase();
    if (!cache.has(key)) cache.set(key, (async () => {
      const f = getFile(key);
      if (!f) return null;
      const bytes = await f.arrayBuffer();
      if (bytes.byteLength <= 64) return null;   // NOSOUND.WAV : fichier sans échantillons, « pas de son »
      const v = new DataView(bytes);
      let rate = 22050;
      if (bytes.byteLength > 28 && v.getUint32(0, false) === 0x52494646) rate = v.getUint32(24, true);
      try { return { buf: await audio().decodeAudioData(bytes.slice(0)), rate }; } catch (e) { console.warn('WAV illisible', key, e); return null; }
    })());
    return cache.get(key);
  }
  async function midiFile(name) {
    const key = baseName(name).toLowerCase();
    if (!cache.has(key)) cache.set(key, (async () => {
      const f = getFile(key);
      if (!f) return null;
      try { return parseMidi(new Uint8Array(await f.arrayBuffer())); } catch (e) { console.warn('MIDI illisible', key, e); return null; }
    })());
    return cache.get(key);
  }

  // Réglages DirectSound d'un son WAV (0x42F6FC, 0x42F780)
  function wavGain(a) { return Math.pow(10, -40 * ((a >> 16) & 0xffff) / 2000); }
  function wavPan(a) { return Math.max(-1, Math.min(1, ((a & 0xffff) - 50) / 50)); }
  function midiGain(a) { return Math.max(0, Math.min(100, 100 - ((a >> 16) & 0xffff))) / 100; }   // 0x4153B2 ❓ (mixeur MIDI absent des Windows récents)
  let midiMixer = 1;

  function playBuffer(w, a, b, loop, bus) {
    const c = audio(), src = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    src.buffer = w.buf; src.loop = loop;
    if ((b & 3) === 1) { g.gain.value = wavGain(a); p.pan.value = wavPan(a); }
    const freq = (b >>> 16) * 70;
    if (freq > 0) src.playbackRate.value = freq / w.rate;
    src.connect(g); g.connect(p); p.connect(bus);
    src.start();
    return src;
  }
  function applyMidiMixer(a, b) { if ((b & 3) === 2) { midiMixer = midiGain(a); if (seq) seq.out.gain.value = midiMixer; } }

  // ---------- Bruitages (0x430C07) ----------
  const slots = [null, null, null];
  async function se(name, a = 0x32, b = 1) {
    if (!name) return;
    if (ext(name) !== 'wav') { applyMidiMixer(a, b); return; }
    const w = await wav(name);
    if (!w) return;
    if (b & 4) for (let i = 0; i < 3; i++) if (slots[i]) { try { slots[i].stop(); } catch (e) {} slots[i] = null; }
    let k = slots.findIndex(s => !s);
    if (k < 0) { try { slots[0].stop(); } catch (e) {} k = 0; }
    const src = playBuffer(w, a, b, false, seBus);
    if ((b & 3) === 2) applyMidiMixer(a, b);
    slots[k] = src;
    src.onended = () => { if (slots[k] === src) slots[k] = null; };
  }

  // ---------- Musique (0x42F898) ----------
  let music = { name: null, a: 0, b: 0 };   // 0x46EB9C, 0x46EBA0, 0x46EBA4
  let wavMusic = null, seq = null, token = 0;
  function stopMusic() {                     // 0x42F860 : « stop all », « close all », et le WAV de musique
    token++;
    if (seq) { seq.stop(); seq = null; }
    if (wavMusic) { try { wavMusic.stop(); } catch (e) {} wavMusic = null; }
  }
  async function play(name, a, b, force, record = true) {
    name = name || '';
    if (music.name !== null && sameName(name, music.name) && !force) return;
    stopMusic();
    const my = token;
    let ok = false;
    if (name === STOP_NAME) ok = false;
    else if (ext(name) === 'mid') {
      const m = await midiFile(name);
      if (m && my === token) { seq = new Sequencer(m); seq.start(); ok = true; }
    } else if (ext(name) === 'wav') {
      const w = await wav(name);
      if (w && my === token) { wavMusic = playBuffer(w, a, b, true, musicBus); ok = true; }
    }
    if (ok && (b & 3) === 2) applyMidiMixer(a, b);
    if (record) { if (ok) { music.a = a; music.b = b; } music.name = name; }
  }
  const sameName = (x, y) => String(x).toLowerCase() === String(y).toLowerCase();
  function stop() { return play(STOP_NAME, 0, 0, false); }

  // Entrée système n° k (0x4209F7) : once = 0 → musique en cours ; once = 1 → .mid joué sans devenir la musique
  // en cours (0x42F815, auberge, début de combat), sinon bruitage
  async function sys(list, k, once) {
    const e = list && list[k];
    if (!e || !e.file) return;
    if (!once) return play(e.file, e.a, e.b, false);
    if (ext(e.file) === 'mid') { applyMidiMixer(e.a, e.b); stopMusic(); const my = token; const m = await midiFile(e.file); if (m && my === token) { seq = new Sequencer(m); seq.start(); } return; }
    return se(e.file, e.a, e.b);
  }
  // Musique mise de côté (0x4358B7) puis reprise (0x435923)
  let saved = null;
  function save() { saved = { ...music }; }
  async function restore(force) { if (!saved) return; const s = saved; saved = null; await play(s.name, s.a, s.b, force); }

  // ---------- Fichier MIDI ----------
  function parseMidi(d) {
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
    if (v.getUint32(0) !== 0x4d546864) throw new Error('pas un MIDI');
    const ntr = v.getUint16(10), div = v.getUint16(12);
    let p = 8 + v.getUint32(4);
    const evs = [];
    for (let t = 0; t < ntr && p + 8 <= d.length; t++) {
      if (v.getUint32(p) !== 0x4d54726b) { p += 8 + v.getUint32(p + 4); t--; continue; }
      const end = p + 8 + v.getUint32(p + 4);
      let q = p + 8, tick = 0, run = 0;
      const vlq = () => { let x = 0, c; do { c = d[q++]; x = (x << 7) | (c & 0x7f); } while (c & 0x80 && q < end); return x; };
      while (q < end) {
        tick += vlq();
        let st = d[q];
        if (st & 0x80) q++; else st = run;
        if (st === 0xff) {
          const type = d[q++], len = vlq();
          if (type === 0x51) evs.push({ tick, tempo: (d[q] << 16) | (d[q + 1] << 8) | d[q + 2], ord: 0 });
          if (type === 0x2f) evs.push({ tick, eot: true, ord: 3 });
          q += len;
        } else if (st === 0xf0 || st === 0xf7) { q += vlq(); }
        else {
          run = st;
          const hi = st & 0xf0, a = d[q++], b = (hi === 0xc0 || hi === 0xd0) ? 0 : d[q++];
          evs.push({ tick, st: hi, ch: st & 15, a, b, ord: hi === 0x80 || (hi === 0x90 && b === 0) ? 1 : 2 });
        }
      }
      p = end;
    }
    evs.sort((x, y) => x.tick - y.tick || x.ord - y.ord);
    // ticks → secondes (carte des tempos)
    let us = 500000, lastTick = 0, sec = 0, endSec = 0;
    const smpte = div & 0x8000, tps = smpte ? null : div;
    const out = [];
    for (const e of evs) {
      if (smpte) sec = e.tick / ((256 - (div >> 8)) * (div & 0xff));
      else { sec += (e.tick - lastTick) * us / 1e6 / tps; lastTick = e.tick; }
      if (e.tempo) { us = e.tempo; continue; }
      if (e.eot) { endSec = Math.max(endSec, sec); continue; }
      e.t = sec; out.push(e);
    }
    endSec = Math.max(endSec, out.length ? out[out.length - 1].t : 0);
    return { events: out, length: endSec };
  }

  // ---------- Séquenceur : programme les évènements un peu à l'avance, boucle à la fin ----------
  class Sequencer {
    constructor(m) {
      this.m = m; this.synth = new Synth(); this.out = this.synth.out; this.out.gain.value = midiMixer;
    }
    start() {
      const c = audio();
      this.t0 = c.currentTime + 0.1; this.i = 0;
      this.timer = setInterval(() => this.pump(), 25);
      this.pump();
    }
    pump() {
      const c = audio(), horizon = c.currentTime + 0.2, ev = this.m.events;
      if (this.m.length <= 0) return;
      for (;;) {
        if (this.i >= ev.length) {                 // fin du morceau : on reprend du début (0x42FAF5)
          this.t0 += this.m.length; this.i = 0;
          this.synth.reset(this.t0);
          if (this.t0 > horizon) break;
          continue;
        }
        const e = ev[this.i], t = this.t0 + e.t;
        if (t > horizon) break;
        this.synth.event(e, Math.max(t, c.currentTime));
        this.i++;
      }
    }
    stop() { clearInterval(this.timer); this.synth.kill(); }
  }

  // ---------- Synthétiseur General MIDI ----------
  // Une recette par famille de programmes (programme >> 3) : formes d'onde, filtre, enveloppe.
  const FAM = [
    /* 0 piano */      { osc: [['triangle', 0, 1], ['sine', 1200, 0.25]], cut: 5000, a: 0.004, d: 1.6, s: 0, r: 0.25 },
    /* 1 chrom. perc */{ osc: [['sine', 0, 1], ['sine', 2400, 0.3]], cut: 8000, a: 0.002, d: 1.0, s: 0, r: 0.3 },
    /* 2 orgue */      { osc: [['square', 0, 0.5], ['sine', 1200, 0.4]], cut: 3500, a: 0.01, d: 0.1, s: 0.9, r: 0.08 },
    /* 3 guitare */    { osc: [['sawtooth', 0, 0.7]], cut: 2800, a: 0.003, d: 0.9, s: 0.12, r: 0.2 },
    /* 4 basse */      { osc: [['triangle', 0, 1], ['sawtooth', 0, 0.3]], cut: 900, a: 0.005, d: 0.5, s: 0.45, r: 0.1 },
    /* 5 cordes */     { osc: [['sawtooth', 0, 0.5], ['sawtooth', 8, 0.4]], cut: 3000, a: 0.08, d: 0.3, s: 0.8, r: 0.35, vib: 5 },
    /* 6 ensemble */   { osc: [['sawtooth', -10, 0.4], ['sawtooth', 10, 0.4]], cut: 2500, a: 0.15, d: 0.3, s: 0.85, r: 0.45 },
    /* 7 cuivres */    { osc: [['sawtooth', 0, 0.7]], cut: 2200, a: 0.04, d: 0.2, s: 0.8, r: 0.15 },
    /* 8 anches */     { osc: [['square', 0, 0.5]], cut: 2400, a: 0.03, d: 0.2, s: 0.85, r: 0.12, vib: 4 },
    /* 9 flûtes */     { osc: [['sine', 0, 1], ['triangle', 0, 0.2]], cut: 6000, a: 0.05, d: 0.2, s: 0.9, r: 0.15, vib: 5 },
    /* 10 lead */      { osc: [['square', 0, 0.45], ['sawtooth', 5, 0.3]], cut: 4000, a: 0.01, d: 0.2, s: 0.8, r: 0.12 },
    /* 11 pad */       { osc: [['sawtooth', -7, 0.35], ['sawtooth', 7, 0.35], ['sine', 0, 0.3]], cut: 1800, a: 0.3, d: 0.5, s: 0.8, r: 0.8 },
    /* 12 effets */    { osc: [['sawtooth', -12, 0.35], ['triangle', 12, 0.4]], cut: 2500, a: 0.2, d: 0.6, s: 0.6, r: 0.8 },
    /* 13 ethnique */  { osc: [['sawtooth', 0, 0.5], ['sine', 1200, 0.2]], cut: 3200, a: 0.003, d: 0.7, s: 0.1, r: 0.2 },
    /* 14 percussif */ { osc: [['sine', 0, 1], ['triangle', 700, 0.3]], cut: 5000, a: 0.002, d: 0.35, s: 0, r: 0.1 },
    /* 15 bruitages */ { osc: [['sawtooth', 0, 0.4]], noise: 0.4, cut: 2000, a: 0.01, d: 0.6, s: 0.3, r: 0.3 },
  ];
  const mtof = k => 440 * Math.pow(2, (k - 69) / 12);

  class Synth {
    constructor() {
      const c = audio();
      this.out = c.createGain(); this.out.connect(musicBus);
      this.ch = Array.from({ length: 16 }, () => this.newCh());
      this.voices = [];
    }
    newCh() { return { prog: 0, vol: 100 / 127, expr: 1, pan: 0, bend: 0, range: 2, sus: false, held: [], rpn: 0x3fff, node: null, panNode: null }; }
    chanOut(n) {
      const ch = this.ch[n];
      if (!ch.node) {
        const c = audio();
        ch.node = c.createGain(); ch.panNode = c.createStereoPanner();
        ch.node.connect(ch.panNode); ch.panNode.connect(this.out);
        ch.node.gain.value = ch.vol * ch.expr; ch.panNode.pan.value = ch.pan;
      }
      return ch.node;
    }
    reset(t) {                                   // reprise du morceau : contrôleurs remis à zéro
      for (const v of this.voices) this.release(v, t);
      this.ch.forEach((ch, n) => { ch.prog = 0; ch.bend = 0; ch.sus = false; ch.held = []; ch.expr = 1; ch.vol = 100 / 127; ch.pan = 0;
        if (ch.node) { ch.node.gain.setValueAtTime(ch.vol, t); ch.panNode.pan.setValueAtTime(0, t); } });
    }
    kill() {
      const t = audio().currentTime;
      for (const v of this.voices) { try { v.env.gain.cancelScheduledValues(t); v.env.gain.setTargetAtTime(0, t, 0.02); v.srcs.forEach(s => s.stop(t + 0.1)); } catch (e) {} }
      this.voices = [];
      setTimeout(() => { try { this.out.disconnect(); } catch (e) {} }, 300);
    }
    event(e, t) {
      const ch = this.ch[e.ch];
      switch (e.st) {
        case 0x90: if (e.b > 0) { this.noteOn(e.ch, e.a, e.b, t); break; }   // vélocité 0 = relâchée
        // fallthrough
        case 0x80: this.noteOff(e.ch, e.a, t); break;
        case 0xc0: ch.prog = e.a; break;
        case 0xe0: {
          ch.bend = (((e.b << 7) | e.a) - 8192) / 8192 * ch.range;
          for (const v of this.voices) if (v.ch === e.ch) v.srcs.forEach(s => s.detune && s.detune.setValueAtTime(v.det[s.i] + ch.bend * 100, t));
          break;
        }
        case 0xb0: this.control(e.ch, e.a, e.b, t); break;
      }
    }
    control(n, cc, val, t) {
      const ch = this.ch[n];
      switch (cc) {
        case 7: ch.vol = val / 127; this.chanOut(n).gain.setValueAtTime(ch.vol * ch.expr, t); break;
        case 11: ch.expr = val / 127; this.chanOut(n).gain.setValueAtTime(ch.vol * ch.expr, t); break;
        case 10: this.chanOut(n); ch.pan = (val - 64) / 64; ch.panNode.pan.setValueAtTime(Math.max(-1, Math.min(1, ch.pan)), t); break;
        case 64: ch.sus = val >= 64; if (!ch.sus) { for (const v of ch.held) this.release(v, t); ch.held = []; } break;
        case 101: ch.rpn = (ch.rpn & 0x7f) | (val << 7); break;
        case 100: ch.rpn = (ch.rpn & 0x3f80) | val; break;
        case 6: if (ch.rpn === 0) ch.range = val; break;
        case 120: case 123: for (const v of this.voices) if (v.ch === n) this.release(v, t); break;
        case 121: ch.expr = 1; ch.bend = 0; ch.sus = false; break;
      }
    }
    noteOn(n, key, vel, t) {
      if (this.voices.length > 48) this.release(this.voices[0], t, true);
      const v = n === 9 ? this.drum(n, key, vel, t) : this.tone(n, key, vel, t);
      if (v) this.voices.push(v);
    }
    noteOff(n, key, t) {
      const ch = this.ch[n];
      for (const v of this.voices) if (v.ch === n && v.key === key && !v.off) {
        if (n === 9) continue;                   // percussions : elles finissent seules
        if (ch.sus) { v.off = true; ch.held.push(v); } else this.release(v, t);
      }
    }
    release(v, t, fast) {
      if (v.done) return;
      v.done = v.off = true;
      const r = fast ? 0.02 : v.r;
      try {
        v.env.gain.cancelScheduledValues(t);
        v.env.gain.setValueAtTime(v.env.gain.value, t);
        v.env.gain.setTargetAtTime(0, t, r / 4);
        v.srcs.forEach(s => s.stop(t + r + 0.05));
      } catch (e) {}
      const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1);
    }
    tone(n, key, vel, t) {
      const c = audio(), ch = this.ch[n], f = FAM[ch.prog >> 3], freq = mtof(key);
      const env = c.createGain(), flt = c.createBiquadFilter();
      flt.type = 'lowpass'; flt.frequency.value = Math.min(16000, f.cut * (0.6 + vel / 160)); flt.Q.value = 0.7;
      flt.connect(env); env.connect(this.chanOut(n));
      const peak = 0.22 * Math.pow(vel / 127, 1.6);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(peak, t + f.a);
      env.gain.setTargetAtTime(peak * f.s, t + f.a, f.d / 3);
      const srcs = [], det = [];
      f.osc.forEach(([type, cents, amp], i) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = type; o.frequency.value = freq; o.detune.value = cents + ch.bend * 100; o.i = i; det[i] = cents;
        g.gain.value = amp; o.connect(g); g.connect(flt);
        if (f.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5.5; lg.gain.value = f.vib; l.connect(lg); lg.connect(o.detune); l.start(t + 0.25); srcs.push(l); }
        o.start(t); srcs.push(o);
      });
      if (f.noise) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = noise; s.loop = true; g.gain.value = f.noise; s.connect(g); g.connect(flt); s.start(t); srcs.push(s); }
      if (f.s === 0) srcs.forEach(s => s.stop(t + f.a + f.d * 2 + 0.1));
      return { ch: n, key, env, srcs, det, r: f.r };
    }
    drum(n, key, vel, t) {
      const c = audio(), out = this.chanOut(n), env = c.createGain(), amp = 0.35 * Math.pow(vel / 127, 1.4);
      env.connect(out);
      const srcs = [];
      const noiseThrough = (type, freq, q, dur, gain) => {
        const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
        s.buffer = noise; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4;
        fl.type = type; fl.frequency.value = freq; fl.Q.value = q;
        g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        s.connect(fl); fl.connect(g); g.connect(env); s.start(t); s.stop(t + dur + 0.02); srcs.push(s);
      };
      const tone = (f0, f1, dur, gain, type = 'sine') => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g); g.connect(env); o.start(t); o.stop(t + dur + 0.02); srcs.push(o);
      };
      let len = 0.2;
      if (key === 35 || key === 36) { tone(150, 45, 0.3, 1.2); len = 0.3; }                               // grosse caisse
      else if (key === 38 || key === 40) { tone(220, 160, 0.12, 0.5, 'triangle'); noiseThrough('highpass', 1500, 0.7, 0.2, 0.7); }   // caisse claire
      else if (key === 37) { tone(800, 600, 0.04, 0.5, 'triangle'); len = 0.05; }                         // bord de caisse
      else if (key === 39) { noiseThrough('bandpass', 1200, 1, 0.15, 0.9); }                              // claquement de mains
      else if (key === 42 || key === 44) { noiseThrough('highpass', 7000, 0.7, 0.05, 0.5); len = 0.06; }  // charleston fermé
      else if (key === 46) { noiseThrough('highpass', 7000, 0.7, 0.35, 0.45); len = 0.35; }                 // charleston ouvert
      else if (key === 49 || key === 57 || key === 52 || key === 55) { noiseThrough('highpass', 5000, 0.5, 1.2, 0.5); len = 1.2; }   // cymbales crash
      else if (key === 51 || key === 59 || key === 53) { noiseThrough('bandpass', 6000, 1.5, 0.6, 0.35); tone(3200, 3000, 0.4, 0.05); len = 0.6; }   // ride
      else if ([41, 43, 45, 47, 48, 50].includes(key)) { const f = 70 + (key - 41) * 14; tone(f * 1.6, f, 0.3, 0.9); len = 0.3; }   // toms
      else { noiseThrough('bandpass', 400 + (key - 27) * 90, 3, 0.15, 0.6); }                              // autres percussions
      env.gain.value = amp;
      return { ch: n, key, env, srcs, det: [], r: len, off: false };
    }
  }

  return {
    setFolder(fn) { getFile = fn; cache.clear(); },
    audio, play, stop, stopMusic, se, sys, save, restore, setVolume, setMuted,
    get music() { return { ...music }; },
    set music(m) { music = { name: m.name ?? null, a: m.a | 0, b: m.b | 0 }; },
    STOP_NAME, parseMidi,
    get playing() { return { midi: !!seq, wav: !!wavMusic, slots: slots.map(Boolean) }; },
    get seqInfo() { return seq ? { voices: seq.synth.voices.length, i: seq.i, n: seq.m.events.length, length: seq.m.length } : null; },
  };
})();
