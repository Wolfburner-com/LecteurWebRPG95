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
      setVolume(state.volume); musicBus.gain.value = state.music; seBus.gain.value = state.se;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  // Le navigateur n'autorise le son qu'après un geste de l'utilisateur
  for (const e of ['keydown', 'pointerdown']) addEventListener(e, () => { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); }, true);

  const state = { volume: 0.8, muted: false, music: 1, se: 1 };
  function setVolume(v) { state.volume = v; if (master) master.gain.value = state.muted ? 0 : v; }
  // Volumes de la musique et des bruitages (ajout du lecteur, menu Système), par-dessus le volume général
  function setMusicVolume(v) { state.music = v; if (musicBus) musicBus.gain.value = v; }
  function setSeVolume(v) { state.se = v; if (seBus) seBus.gain.value = v; }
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
    if (ext(e.file) === 'mid') { applyMidiMixer(e.a, e.b); stopMusic(); const my = token; const m = await midiFile(e.file); if (m && my === token) { seq = new Sequencer(m, false); seq.start(); } return; }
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
    constructor(m, loop = true) {
      this.m = m; this.loop = loop; this.endAt = 0; this.synth = new Synth(); this.out = this.synth.out; this.out.gain.value = midiMixer;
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
          if (!this.loop) { this.endAt = this.t0 + this.m.length; clearInterval(this.timer); break; }   // auberge : une fois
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

  // ---------- Banques d'instruments : DLS (gm.dls de Windows) et SoundFont 2 ----------
  // Une banque = des instruments (banque MIDI, programme, percussions) faits de régions : plage de notes et de
  // vélocités, échantillon (mono, fréquence, boucle), note de référence, accord, volume, panoramique, enveloppe.
  let bank = null;
  const tc2s = tc => tc <= -32768 ? 0 : Math.pow(2, tc / 1200);          // timecents → secondes
  const lfoHz = c => 8.176 * Math.pow(2, c / 1200);                      // cents absolus → Hz (SF2 : 0 = 8,176 Hz)
  function fourcc(d, p) { return String.fromCharCode(d[p], d[p + 1], d[p + 2], d[p + 3]); }
  function* riff(d, v, s, e) {                                          // morceaux RIFF entre s et e
    for (let p = s; p + 8 <= e;) {
      const id = fourcc(d, p), sz = v.getUint32(p + 4, true);
      if (id === 'LIST' || id === 'RIFF') yield { id: fourcc(d, p + 8), s: p + 12, e: Math.min(e, p + 8 + sz), list: true };
      else yield { id, s: p + 8, e: Math.min(e, p + 8 + sz), list: false };
      p += 8 + sz + (sz & 1);
    }
  }
  const presetKey = (drum, msb, prog) => (drum ? 128 : msb & 127) * 128 + prog;

  // DLS niveau 1 (Microsoft gm.dls) : 'lins' → 'ins ' (insh, lrgn → rgn (rgnh, wsmp, wlnk, lart), lart) ; 'ptbl' + 'wvpl'
  function parseDLS(buf) {
    const d = new Uint8Array(buf), v = new DataView(buf);
    if (fourcc(d, 0) !== 'RIFF' || fourcc(d, 8) !== 'DLS ') return null;
    let lins = null, ptbl = null, wvpl = null;
    for (const c of riff(d, v, 12, d.length)) { if (c.id === 'lins') lins = c; else if (c.id === 'ptbl') ptbl = c; else if (c.id === 'wvpl') wvpl = c; }
    if (!lins || !ptbl || !wvpl) return null;
    const cues = [], cb = v.getUint32(ptbl.s, true), n = v.getUint32(ptbl.s + 4, true);
    for (let i = 0; i < n; i++) cues.push(v.getUint32(ptbl.s + cb + 4 * i, true));
    const wsmp = s => {                                                  // note de référence, accord, gain, boucle
      const cbs = v.getUint32(s, true), w = { root: v.getUint16(s + 4, true), fine: v.getInt16(s + 6, true), gain: v.getInt32(s + 8, true) / 655360, loop: null };
      if (v.getUint32(s + 16, true) > 0) { const l = s + cbs; w.loop = [v.getUint32(l + 8, true), v.getUint32(l + 8, true) + v.getUint32(l + 12, true)]; }
      return w;
    };
    const waves = new Map();
    const wave = i => {                                                  // échantillon n° i de la table
      if (waves.has(i)) return waves.get(i);
      const p = wvpl.s + cues[i];                                        // « LIST » de taille, puis « wave »
      let fmt = null, data = null, ws = null;
      for (const c of riff(d, v, p + 12, p + 8 + v.getUint32(p + 4, true))) {
        if (c.id === 'fmt ') fmt = { tag: v.getUint16(c.s, true), ch: v.getUint16(c.s + 2, true), rate: v.getUint32(c.s + 4, true), bits: v.getUint16(c.s + 14, true) };
        else if (c.id === 'data') data = c; else if (c.id === 'wsmp') ws = wsmp(c.s);
      }
      let smp = null;
      if (fmt && data && fmt.tag === 1) {
        const step = fmt.ch * fmt.bits / 8, len = Math.floor((data.e - data.s) / step), f = new Float32Array(len);
        for (let k = 0; k < len; k++) f[k] = fmt.bits === 16 ? v.getInt16(data.s + k * step, true) / 32768 : (d[data.s + k * step] - 128) / 128;
        smp = { data: f, rate: fmt.rate, ws };
      }
      waves.set(i, smp); return smp;
    };
    // Articulation : connexions source → destination. Reprises : les valeurs fixes, la note ou la vélocité vers les
    // durées de l'enveloppe de volume, et le LFO (vibrato, avec ou sans la molette CC1, et trémolo)
    const art = (c, a) => {
      for (const x of riff(d, v, c.s, c.e)) if (x.id === 'art1' || x.id === 'art2') {
        const cbs = v.getUint32(x.s, true), k = v.getUint32(x.s + 4, true);
        for (let i = 0; i < k; i++) {
          const q = x.s + cbs + 12 * i, src = v.getUint16(q, true), ctl = v.getUint16(q + 2, true), dst = v.getUint16(q + 4, true), sc = v.getInt32(q + 8, true);
          if (src === 1 && dst === 3) { if (ctl === 0) a.lfo.pitch = sc / 65536; else if (ctl === 0x81) a.lfo.cc1 = sc / 65536; continue; }   // LFO → hauteur (cents)
          if (src === 1 && dst === 1 && ctl === 0) { a.lfo.vol = sc / 655360; continue; }   // LFO → atténuation (dB)
          if (ctl) continue;
          if (src === 0) a.fix[dst] = sc;
          else if (src === 3 || src === 2) a.mod.push([src, dst, sc]);   // note (3) ou vélocité (2) → durée
        }
      }
      return a;
    };
    const presets = new Map();
    for (const ins of riff(d, v, lins.s, lins.e)) if (ins.id === 'ins ') {
      let head = null, ia = { fix: {}, mod: [], lfo: {} };
      const regs = [];
      for (const c of riff(d, v, ins.s, ins.e)) {
        if (c.id === 'insh') head = { bank: v.getUint32(c.s + 4, true), prog: v.getUint32(c.s + 8, true) };
        else if (c.id === 'lart' || c.id === 'lar2') art(c, ia);
        else if (c.id === 'lrgn') for (const r of riff(d, v, c.s, c.e)) if (r.id === 'rgn ' || r.id === 'rgn2') {
          const g = { ra: null };
          for (const x of riff(d, v, r.s, r.e)) {
            if (x.id === 'rgnh') { g.kl = v.getUint16(x.s, true); g.kh = v.getUint16(x.s + 2, true); g.vl = v.getUint16(x.s + 4, true); g.vh = v.getUint16(x.s + 6, true); g.group = v.getUint16(x.s + 10, true); }
            else if (x.id === 'wsmp') g.ws = wsmp(x.s);
            else if (x.id === 'wlnk') g.wave = v.getUint32(x.s + 8, true);
            else if (x.id === 'lart' || x.id === 'lar2') g.ra = art(x, { fix: {}, mod: [], lfo: {} });
          }
          regs.push(g);
        }
      }
      if (!head) continue;
      const out = [];
      for (const g of regs) {
        const smp = wave(g.wave);
        if (!smp) continue;
        const ws = g.ws || smp.ws || { root: 60, fine: 0, gain: 0, loop: null }, a = g.ra || ia, f = a.fix;
        const val = (dst, def) => f[dst] !== undefined ? f[dst] : def;
        out.push({
          kl: g.kl, kh: g.kh, vl: g.vl, vh: g.vh, group: g.group || 0, smp, root: ws.root, loop: ws.loop,
          tune: ws.fine + val(3, 0) / 65536, scale: 1,
          gain: Math.pow(10, (ws.gain + val(1, 0) / 655360) / 20),
          pan: Math.max(-1, Math.min(1, val(4, 0) / 65536 / 500)),
          tc: { delay: val(0x20b, -0x80000000) / 65536, attack: val(0x206, -0x80000000) / 65536, hold: val(0x20c, -0x80000000) / 65536,
                decay: val(0x207, -0x80000000) / 65536, release: val(0x209, -0x80000000) / 65536 },
          sustain: f[0x20a] !== undefined ? Math.max(0, Math.min(1, f[0x20a] / 65536 / 1000)) : 1,
          mod: a.mod, dbRange: 96,
          // LFO unique du DLS 1 : fréquence en hauteur absolue (440 Hz = 6900 cents), retard en timecents
          ...(() => {
            const l = a.lfo, hz = f[0x104] !== undefined ? 440 * Math.pow(2, (f[0x104] / 65536 - 6900) / 1200) : 5, dl = val(0x105, -0x80000000) / 65536;
            return { vib: { freq: hz, delay: dl, pitch: l.pitch || 0, wave: 'sine' }, cc1: l.cc1 || 0,
              mlfo: l.vol ? { freq: hz, delay: dl, pitch: 0, fc: 0, vol: l.vol * 10, wave: 'sine' } : null };
          })(),
        });
      }
      const drum = !!(head.bank & 0x80000000);
      presets.set(presetKey(drum, (head.bank >> 8) & 127, head.prog & 127), out);
    }
    return { presets, kind: 'DLS' };
  }

  // SoundFont 2 : sdta/smpl (16 bits) ; pdta : phdr, pbag, pgen, inst, ibag, igen, shdr. Les générateurs d'un préréglage
  // s'ajoutent à ceux de l'instrument (zones globales comprises).
  function parseSF2(buf) {
    const d = new Uint8Array(buf), v = new DataView(buf);
    if (fourcc(d, 0) !== 'RIFF' || fourcc(d, 8) !== 'sfbk') return null;
    let smpl = null; const P = {};
    for (const c of riff(d, v, 12, d.length)) {
      if (c.id === 'sdta') for (const x of riff(d, v, c.s, c.e)) { if (x.id === 'smpl') smpl = x; }
      if (c.id === 'pdta') for (const x of riff(d, v, c.s, c.e)) P[x.id] = x;
    }
    if (!smpl || !P.phdr) return null;
    const recs = (c, size) => { const a = []; for (let p = c.s; p + size <= c.e; p += size) a.push(p); return a; };
    const phdr = recs(P.phdr, 38).map(p => ({ prog: v.getUint16(p + 20, true), bank: v.getUint16(p + 22, true), bag: v.getUint16(p + 24, true) }));
    const pbag = recs(P.pbag, 4).map(p => v.getUint16(p, true)), ibag = recs(P.ibag, 4).map(p => v.getUint16(p, true));
    const gen = c => recs(c, 4).map(p => [v.getUint16(p, true), v.getInt16(p + 2, true), d[p + 2], d[p + 3]]);
    const pgen = gen(P.pgen), igen = gen(P.igen);
    const inst = recs(P.inst, 22).map(p => v.getUint16(p + 20, true));
    const shdr = recs(P.shdr, 46).map(p => ({ start: v.getUint32(p + 20, true), end: v.getUint32(p + 24, true), ls: v.getUint32(p + 28, true), le: v.getUint32(p + 32, true),
      rate: v.getUint32(p + 36, true), root: d[p + 40], corr: v.getInt8(p + 41), type: v.getUint16(p + 44, true) }));
    const cache = new Map();
    const sampleData = (i, s0, s1) => {
      const k = i + ':' + s0 + ':' + s1;
      if (!cache.has(k)) { const f = new Float32Array(Math.max(0, s1 - s0)); for (let j = 0; j < f.length; j++) f[j] = v.getInt16(smpl.s + (s0 + j) * 2, true) / 32768; cache.set(k, { data: f, rate: shdr[i].rate }); }
      return cache.get(k);
    };
    const zones = (bagIdx, bagEnd, bags, gens) => {                    // zones d'un préréglage ou d'un instrument
      const out = []; let glob = null;
      for (let b = bagIdx; b < bagEnd; b++) {
        const z = {};
        for (let g = bags[b]; g < bags[b + 1]; g++) { const [op, val, lo, hi] = gens[g]; z[op] = (op === 43 || op === 44) ? [lo, hi] : val; }
        if (!(41 in z) && !(53 in z)) { if (b === bagIdx) glob = z; continue; }
        out.push(z);
      }
      return { glob: glob || {}, zones: out };
    };
    const presets = new Map();
    for (let i = 0; i + 1 < phdr.length; i++) {
      const ph = phdr[i], pz = zones(ph.bag, phdr[i + 1].bag, pbag, pgen), regs = [];
      for (const z of pz.zones) {
        const pg = Object.assign({}, pz.glob, z), ii = pg[41];
        if (ii === undefined || ii + 1 >= inst.length) continue;
        const iz = zones(inst[ii], inst[ii + 1], ibag, igen);
        for (const zz of iz.zones) {
          const g = Object.assign({}, iz.glob, zz), si = g[53];
          if (si === undefined || !shdr[si]) continue;
          const kr = g[43] || [0, 127], vr = g[44] || [0, 127], pkr = pg[43] || [0, 127], pvr = pg[44] || [0, 127];
          const kl = Math.max(kr[0], pkr[0]), kh = Math.min(kr[1], pkr[1]), vl = Math.max(vr[0], pvr[0]), vh = Math.min(vr[1], pvr[1]);
          if (kl > kh || vl > vh) continue;
          const add = (op, def = 0) => (g[op] ?? def) + (op === 43 || op === 44 ? 0 : (pg[op] ?? 0));
          const sh = shdr[si];
          const s0 = sh.start + (g[0] || 0) + 32768 * (g[4] || 0), s1 = sh.end + (g[1] || 0) + 32768 * (g[12] || 0);
          const ls = sh.ls + (g[2] || 0) + 32768 * (g[45] || 0) - s0, le = sh.le + (g[3] || 0) + 32768 * (g[50] || 0) - s0;
          const mode = (g[54] || 0) & 3;
          regs.push({
            kl, kh, vl, vh, group: g[57] || 0, smp: sampleData(si, s0, s1),
            root: (g[58] !== undefined && g[58] >= 0) ? g[58] : sh.root, loop: (mode === 1 || mode === 3) && le > ls ? [ls, le] : null,
            tune: add(51) * 100 + add(52) + sh.corr, scale: (g[56] ?? 100) / 100,
            gain: Math.pow(10, -0.4 * add(48) / 200),                     // atténuation en centibels (× 0,4 comme les synthés courants)
            pan: Math.max(-1, Math.min(1, add(17) / 500)),
            tc: { delay: add(33, -12000), attack: add(34, -12000), hold: add(35, -12000), decay: add(36, -12000), release: add(38, -12000) },
            sustain: Math.pow(10, -Math.max(0, add(37)) / 200), mod: [], dbRange: 100, keyHold: add(39), keyDecay: add(40),
            // Enveloppe de modulation vers la hauteur : certains instruments sont accordés bas (accord grossier −7)
            // et remontés par elle (+700 cents) : sans elle, ils jouent faux
            // LFO de vibrato (générateurs 6, 23, 24) et LFO de modulation (5, 10, 13, 21, 22) ; modulateur par défaut
            // de la norme : molette (CC1) → profondeur du vibrato, 50 cents. Filtre passe-bas (8, 9), coupure modulée
            // par l'enveloppe de modulation (11). Les modulateurs propres aux instruments (imod, pmod) ne sont pas lus ❓
            vib: { freq: lfoHz(add(24)), delay: add(23, -12000), pitch: add(6), wave: 'triangle' }, cc1: 50,
            mlfo: (add(5) || add(10) || add(13)) ? { freq: lfoHz(add(22)), delay: add(21, -12000), pitch: add(5), fc: add(10), vol: add(13), wave: 'triangle' } : null,
            fc: add(8, 13500), q: add(9),
            menv: (add(7) || add(11)) ? { pitch: add(7), fc: add(11), delay: add(25, -12000), attack: add(26, -12000), hold: add(27, -12000), decay: add(28, -12000),
              sustain: 1 - Math.max(0, Math.min(1000, add(29))) / 1000, release: add(30, -12000), keyHold: add(31), keyDecay: add(32) } : null,
          });
        }
      }
      presets.set(presetKey(ph.bank === 128, ph.bank, ph.prog), regs);
    }
    return { presets, kind: 'SF2' };
  }
  function parseBank(buf) { return parseDLS(buf) || parseSF2(buf); }
  function findPreset(drum, msb, prog) {
    const p = bank.presets;
    return p.get(presetKey(drum, msb, prog)) || p.get(presetKey(drum, 0, prog)) || (drum ? p.get(presetKey(true, 0, 0)) : p.get(presetKey(false, 0, 0))) || null;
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
    newCh() { return { prog: 0, msb: 0, vol: 100 / 127, expr: 1, pan: 0, bend: 0, range: 2, sus: false, held: [], rpn: 0x3fff, node: null, panNode: null, mod: 0 }; }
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
      for (const v of [...this.voices]) this.release(v, t);
      this.ch.forEach((ch, n) => { ch.prog = 0; ch.msb = 0; ch.bend = 0; ch.mod = 0; ch.sus = false; ch.held = []; ch.expr = 1; ch.vol = 100 / 127; ch.pan = 0;
        if (ch.node) { ch.node.gain.setValueAtTime(ch.vol, t); ch.panNode.pan.setValueAtTime(0, t); } });
    }
    kill() {
      const t = audio().currentTime;
      for (const v of [...this.voices]) { try { v.env.gain.cancelScheduledValues(t); v.env.gain.setTargetAtTime(0, t, 0.02); v.srcs.forEach(s => s.stop(t + 0.1)); } catch (e) {} }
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
          for (const v of this.voices) if (v.ch === e.ch) v.srcs.forEach(s => s.detune && s.detune.setValueAtTime((v.det[s.i] || 0) + ch.bend * 100, t));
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
        case 1:                                  // molette de modulation : profondeur du vibrato des voix en cours
          ch.mod = val / 127;
          for (const v of this.voices) if (v.ch === n && v.vibG) v.vibG.gain.setValueAtTime(v.vibBase + v.cc1 * ch.mod, t);
          break;
        case 64: ch.sus = val >= 64; if (!ch.sus) { for (const v of ch.held) this.release(v, t); ch.held = []; } break;
        case 101: ch.rpn = (ch.rpn & 0x7f) | (val << 7); break;
        case 100: ch.rpn = (ch.rpn & 0x3f80) | val; break;
        case 6: if (ch.rpn === 0) ch.range = val; break;
        case 0: ch.msb = val; break;
        case 120: case 123: for (const v of [...this.voices]) if (v.ch === n) this.release(v, t); break;
        case 121: ch.expr = 1; ch.bend = 0; ch.sus = false; break;
      }
    }
    noteOn(n, key, vel, t) {
      if (this.voices.length > 48) this.release(this.voices[0], t, true);
      if (bank) { this.sampled(n, key, vel, t); return; }
      const v = n === 9 ? this.drum(n, key, vel, t) : this.tone(n, key, vel, t);
      if (v) this.voices.push(v);
    }
    noteOff(n, key, t) {
      const ch = this.ch[n];
      for (const v of [...this.voices]) if (v.ch === n && v.key === key && !v.off) {
        if (n === 9 && !v.loop) continue;        // percussions : elles finissent seules
        if (ch.sus) { v.off = true; ch.held.push(v); } else this.release(v, t);
      }
    }
    release(v, t, fast) {
      if (v.done) return;
      v.done = v.off = true;
      const r = fast ? 0.02 : v.r, g = v.env.gain;
      try {
        // Firefox n'a pas cancelAndHoldAtTime, et son g.value ne suit pas les rampes programmées (il vaut 1) : sans
        // la valeur calculée de l'enveloppe, chaque note relâchée remontait à plein volume (son 5 fois plus fort, brouillé)
        if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { g.cancelScheduledValues(t); g.setValueAtTime(v.envAt ? v.envAt(t) : g.value, t); }
        g.setTargetAtTime(0, t, Math.max(0.003, v.sampled ? r / 11 : r / 4));   // DLS : −96 dB en r, linéaire en dB
        v.srcs.forEach(s => s.stop(t + Math.min(r, 8) + 0.05));
        if (v.lfos) v.lfos.forEach(o => o.stop(t + Math.min(r, 8) + 0.05));
        if (v.menv && !fast) {                             // relâchement de l'enveloppe de hauteur
          // Le séquenceur annonce la fin de note jusqu'à 0,2 s d'avance : sans point posé à t, la rampe partirait du
          // dernier point (fin de l'attaque) et toute la note glisserait vers le bas
          const o = v.menv.cs.offset, x = v.menv.at(t);
          o.cancelScheduledValues(t); o.setValueAtTime(x, t);
          o.linearRampToValueAtTime(0, t + v.menv.r * x);
        }
      } catch (e) {}
      const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1);
    }
    // Note jouée avec la banque d'échantillons : une voix par région qui couvre la note et la vélocité
    sampled(n, key, vel, t) {
      const c = audio(), ch = this.ch[n], regs = findPreset(n === 9, ch.msb, n === 9 ? ch.prog : ch.prog);
      if (!regs) return;
      for (const r of regs) {
        if (key < r.kl || key > r.kh || vel < r.vl || vel > r.vh) continue;
        if (r.group) for (const o of [...this.voices]) if (o.ch === n && o.group === r.group) this.release(o, t, true);   // groupe exclusif (charleston)
        const s = r.smp;
        if (!s.buf) { s.buf = c.createBuffer(1, Math.max(1, s.data.length), s.rate); s.buf.getChannelData(0).set(s.data); }
        const src = c.createBufferSource(), env = c.createGain(), pan = c.createStereoPanner();
        src.buffer = s.buf;
        if (r.loop) { src.loop = true; src.loopStart = r.loop[0] / s.rate; src.loopEnd = r.loop[1] / s.rate; }
        src.playbackRate.value = Math.pow(2, ((key - r.root) * 100 * r.scale + r.tune) / 1200);
        src.detune.value = ch.bend * 100;
        pan.pan.value = r.pan;
        // Filtre passe-bas (SF2) : coupure en cents absolus, résonance en centibels ; ouvert au-delà de 13 500 cents
        let flt = null;
        if ((r.fc !== undefined && r.fc < 13500) || (r.menv && r.menv.fc) || (r.mlfo && r.mlfo.fc)) {
          flt = c.createBiquadFilter(); flt.type = 'lowpass';
          flt.frequency.value = Math.min(c.sampleRate / 2 - 100, lfoHz(Math.min(r.fc ?? 13500, 13500)));
          flt.Q.value = Math.max(0, (r.q || 0) / 10);
        }
        // Trémolo : un gain modulé par le LFO de modulation
        let trem = null;
        if (r.mlfo && r.mlfo.vol) { trem = c.createGain(); trem.gain.value = 1; }
        let node = src;
        if (flt) { node.connect(flt); node = flt; }
        node.connect(env); node = env;
        if (trem) { node.connect(trem); node = trem; }
        node.connect(pan); pan.connect(this.chanOut(n));
        // LFO : une oscillation (triangle en SF2, sinus en DLS) qui démarre après son retard
        const lfos = [];
        const lfo = (hz, delay, wave) => { const o = c.createOscillator(); o.type = wave; o.frequency.value = Math.max(0.01, hz); o.start(t + tc2s(delay)); lfos.push(o); return o; };
        let vibG = null, vibBase = 0;
        if (r.vib && (r.vib.pitch || r.cc1)) {
          const o = lfo(r.vib.freq, r.vib.delay, r.vib.wave);
          vibBase = r.vib.pitch; vibG = c.createGain(); vibG.gain.value = vibBase + r.cc1 * (ch.mod || 0);
          o.connect(vibG); vibG.connect(src.detune);
        }
        if (r.mlfo) {
          const m = r.mlfo, o = lfo(m.freq, m.delay, m.wave);
          const to = (amount, param) => { const g = c.createGain(); g.gain.value = amount; o.connect(g); g.connect(param); };
          if (m.pitch) to(m.pitch, src.detune);
          if (m.fc && flt) to(m.fc, flt.detune);
          if (m.vol && trem) { const dpt = 1 - Math.pow(10, -Math.abs(m.vol) / 200); trem.gain.value = 1 - dpt / 2; to(-Math.sign(m.vol) * dpt / 2, trem.gain); }
        }
        // Enveloppe de volume : retard, attaque linéaire, maintien, déclin linéaire en dB jusqu'au palier
        const tc = { ...r.tc };
        for (const [src2, dst, sc] of r.mod) { const x = (src2 === 3 ? key : vel) / 128 * sc / 65536; if (dst === 0x207) tc.decay += x; else if (dst === 0x206) tc.attack += x; }
        if (r.keyHold) tc.hold += r.keyHold * (60 - key);
        if (r.keyDecay) tc.decay += r.keyDecay * (60 - key);
        let menv = null;
        if (r.menv) {                                      // SF2 : enveloppe de modulation (0 → 1 → palier) × cents
          const m = r.menv, cs = c.createConstantSource(), mg = c.createGain(), o = cs.offset;
          mg.gain.value = m.pitch; cs.connect(mg); mg.connect(src.detune);
          if (m.fc && flt) { const fg = c.createGain(); fg.gain.value = m.fc; cs.connect(fg); fg.connect(flt.detune); }
          const md = tc2s(m.delay), ma = Math.max(0.001, tc2s(m.attack)), mh = tc2s(m.hold + m.keyHold * (60 - key)), mdec = tc2s(m.decay + m.keyDecay * (60 - key));
          o.setValueAtTime(0, t);
          if (md > 0) o.setValueAtTime(0, t + md);
          o.linearRampToValueAtTime(1, t + md + ma);
          if (mh > 0) o.setValueAtTime(1, t + md + ma + mh);
          if (m.sustain < 1) o.linearRampToValueAtTime(m.sustain, t + md + ma + mh + Math.max(0.001, mdec) * (1 - m.sustain));
          cs.start(t);
          const tA = t + md, tB = tA + ma, tH = tB + mh, tD = tH + Math.max(0.001, mdec) * (1 - m.sustain);
          // valeur de l'enveloppe à l'instant u (pour partir du bon niveau au relâchement)
          const at = u => u <= tA ? 0 : u < tB ? (u - tA) / ma : u <= tH ? 1 : u < tD ? 1 - (1 - m.sustain) * (u - tH) / (tD - tH) : m.sustain;
          menv = { cs, r: Math.max(0.001, tc2s(m.release)), at };
        }
        const delay = tc2s(tc.delay), att = Math.max(0.001, tc2s(tc.attack)), hold = tc2s(tc.hold), dec = tc2s(tc.decay), rel = Math.max(0.01, tc2s(tc.release));
        const peak = Math.max(1e-5, 0.45 * r.gain * Math.pow(vel / 127, 2)), g = env.gain;
        g.setValueAtTime(0, t);
        if (delay > 0) g.setValueAtTime(0, t + delay);
        const ta = t + delay + att, th = ta + hold;
        g.linearRampToValueAtTime(peak, ta);
        if (hold > 0) g.setValueAtTime(peak, th);
        const sus = Math.max(r.sustain, 1e-4);
        if (r.sustain < 0.999) g.exponentialRampToValueAtTime(peak * sus, th + dec * Math.min(1, -20 * Math.log10(sus) / r.dbRange));
        if (r.sustain <= 1e-4) g.setValueAtTime(0, th + dec);
        // valeur de l'enveloppe à l'instant u, pour le relâchement là où cancelAndHoldAtTime manque (Firefox)
        const td = th + (r.sustain < 0.999 ? dec * Math.min(1, -20 * Math.log10(sus) / r.dbRange) : 0);
        const envAt = u => u <= t + delay ? 0 : u < ta ? peak * (u - t - delay) / att : u <= th ? peak
          : r.sustain <= 1e-4 && u >= th + dec ? 0 : u < td ? peak * Math.pow(sus, (u - th) / (td - th)) : peak * sus;
        src.start(t);
        if (!r.loop) src.stop(t + delay + att + hold + s.data.length / s.rate / src.playbackRate.value + 0.05);
        else if (r.sustain <= 1e-4) src.stop(th + dec + 0.05);
        const voice = { ch: n, key, env, envAt, srcs: [src], det: [0], r: rel, sampled: true, loop: !!r.loop, group: r.group, menv, lfos, vibG, vibBase, cc1: r.cc1 || 0 };
        src.i = 0;
        src.onended = () => {
          const i = this.voices.indexOf(voice); if (i >= 0) this.voices.splice(i, 1);
          if (menv) try { menv.cs.stop(); } catch (e) {}
          for (const o of lfos) try { o.stop(); } catch (e) {}
        };
        this.voices.push(voice);
      }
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
      const ta = t + f.a, sus = peak * f.s;             // valeur de l'enveloppe à l'instant u (relâchement sous Firefox)
      const envAt = u => u <= t ? 0 : u < ta ? peak * (u - t) / f.a : sus + (peak - sus) * Math.exp(-(u - ta) / (f.d / 3));
      return { ch: n, key, env, envAt, srcs, det, r: f.r };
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

  // Banque en cours : celle choisie par l'utilisateur (gardée dans le navigateur), sinon celle du lecteur, sinon le synthé
  const IDB = 'lecteur-rpg95', STORE = 'son';
  function idb(mode, fn) {
    return new Promise((res, rej) => {
      const rq = indexedDB.open(IDB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
      rq.onerror = () => rej(rq.error);
      rq.onsuccess = () => { const tx = rq.result.transaction(STORE, mode), st = tx.objectStore(STORE), r = fn(st); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); };
    });
  }
  let bankName = null;
  function setBank(b, name) {
    if (seq) { seq.synth.kill(); seq.synth = new Synth(); seq.out = seq.synth.out; seq.out.gain.value = midiMixer; }
    bank = b; bankName = b ? name : null;
  }
  async function useBankFile(file, remember = true) {               // fichier choisi par l'utilisateur (gm.dls, .sf2)
    const buf = await file.arrayBuffer(), b = parseBank(buf);
    if (!b) throw new Error('Ce fichier n\'est pas une banque DLS ou SoundFont 2.');
    setBank(b, file.name);
    if (remember) await idb('readwrite', st => st.put({ name: file.name, buf }, 'banque')).catch(() => {});
    return b;
  }
  async function useStoredBank() {
    const r = await idb('readonly', st => st.get('banque')).catch(() => null);
    if (!r) return false;
    const b = parseBank(r.buf); if (!b) return false;
    setBank(b, r.name); return true;
  }
  async function useDefaultBank(url) {                              // banque servie avec le lecteur (absente en file://)
    try { const rs = await fetch(url); if (!rs.ok) return false; const b = parseBank(await rs.arrayBuffer()); if (!b) return false; setBank(b, baseName(url)); return true; }
    catch (e) { return false; }
  }
  async function storedBankName() { const r = await idb('readonly', st => st.get('banque')).catch(() => null); return r ? r.name : null; }
  async function forgetBank() { await idb('readwrite', st => st.delete('banque')).catch(() => {}); }

  return {
    useBankFile, useStoredBank, useDefaultBank, forgetBank, storedBankName, setBank, parseBank,
    get bankName() { return bankName; },
    get bankPresets() { return bank ? bank.presets.size : 0; },
    bankError: null,                                                  // raison d'un échec de chargement (version publiée)
    get debug() { return { ctx, master }; },   // pour les tests (niveau du signal)
    setFolder(fn) { getFile = fn; cache.clear(); },
    audio, play, stop, stopMusic, se, sys, save, restore, setVolume, setMuted, setMusicVolume, setSeVolume,
    get music() { return { ...music }; },
    set music(m) { music = { name: m.name ?? null, a: m.a | 0, b: m.b | 0 }; },
    STOP_NAME, parseMidi,
    get playing() { return { midi: !!seq && !(seq.endAt && audio().currentTime >= seq.endAt), wav: !!wavMusic, slots: slots.map(Boolean) }; },
    get seqInfo() { return seq ? { voices: seq.synth.voices.length, i: seq.i, n: seq.m.events.length, length: seq.m.length } : null; },
  };
})();
