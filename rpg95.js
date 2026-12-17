// Lecture des fichiers RPG Maker 95, commune au visualiseur et au lecteur.
// Format reconstitué d'après game.exe : voir FORMAT.md pour les adresses.
"use strict";

const RPG95 = (() => {
  const dec = new TextDecoder('windows-1252');

  function readerOf(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let p = 0;
    return {
      get pos() { return p; }, set pos(v) { p = v; }, get eof() { return p >= u8.length; }, size: u8.length,
      bytes(n) { const b = u8.subarray(p, p + n); p += n; return b; },
      u16() { const v = dv.getUint16(p, true); p += 2; return v; },
      u32() { const v = dv.getUint32(p, true); p += 4; return v; },
      line() { let e = u8.indexOf(10, p); if (e < 0) e = u8.length; const s = dec.decode(u8.subarray(p, e)); p = e + 1; return s; },
    };
  }
  const cstr = b => { const z = b.indexOf(0); return dec.decode(z < 0 ? b : b.subarray(0, z)); };

  // Fichier .RPG (chargeur 0x41BC94)
  function parseRPG(buf) {
    const r = readerOf(buf);
    const title = cstr(r.bytes(30));
    const version = cstr(r.bytes(5));
    const nMusic = parseFloat(version) >= 0.96 ? 12 : 11;
    const music = [];
    for (let i = 0; i < nMusic; i++) { const a = r.u32(), b = r.u32(); music.push({ a, b, file: r.line() }); }
    const sysTrans = [r.u32(), r.u32(), r.u32()];      // → 0x46EBB4 : transitions système (carte, début et fin de combat ; commande 50)
    const goldUnit = cstr(r.bytes(21));                // → 0x46A270 : unité de l'or ($U dans les messages)
    const itemMax = r.u32() & 0xffff;                  // → 0x46A26C : quantité maximale d'un objet
    const sysFlags = r.u32();                          // → 0x46A268 : bits 0-15 attente des messages (dixièmes de s), 16-31 options
    const msgWait = sysFlags & 0xffff;
    // 8 personnages × 933 octets : +0 image dans chara.bmp, +4 présent dans l'équipe au départ, +8 nom
    const characters = [];
    for (let i = 0; i < 8; i++) {
      const c = r.bytes(933), cv = new DataView(c.buffer, c.byteOffset, 933);
      characters.push({ graphic: cv.getUint32(0, true), inParty: cv.getUint32(4, true), name: cstr(c.subarray(8, 40)), raw: c });
    }
    const inv = r.bytes(200), iv = new DataView(inv.buffer, inv.byteOffset, 200);
    const inventory = Array.from({ length: 100 }, (_, i) => iv.getUint16(i * 2, true));   // → 0x46A2C0
    const gold = r.u32();                                                                 // → 0x46A388
    const start = { map: r.u32(), x: r.u32(), y: r.u32() };                               // → 0x46A290
    const maps = [];
    while (r.pos + 4 <= r.size) {
      const idx = r.u32();
      const h = r.bytes(0x51);
      const hv = new DataView(h.buffer, h.byteOffset, h.byteLength);
      // type (0x19) : 0 = carte bornée, 1 = carte qui boucle sur ses bords, 2 = zone
      const m = { idx, name: cstr(h.subarray(0, 0x15)).trim() || ('Carte ' + idx), type: hv.getUint32(0x19, true) };
      maps.push(m);
      // rencontres (0x420D28) : +0x3D, 10 × u16 (bits 0-8 groupe, 9-15 fréquence) ; zones filles : première +0x2F,
      // suivante +0x2D (0x41F584)
      m.enc = []; for (let k = 0; k < 10; k++) m.enc.push(hv.getUint16(0x3d + 2 * k, true));
      m.child = hv.getUint16(0x2f, true); m.next = hv.getUint16(0x2d, true);
      m.music = hv.getUint32(0x4a, true);   // n° de la musique système de la carte (0x4209F7, au chargement)
      if (m.type === 2) {
        m.rx = hv.getUint32(0x1d, true); m.ry = hv.getUint32(0x21, true); m.rw = hv.getUint16(0x25, true); m.rh = hv.getUint16(0x27, true);                              // zone : carte mère et case d'arrivée (0x43475F : +0x29, +0x35, +0x39)
        m.parent = hv.getUint32(0x29, true); m.zx = hv.getUint32(0x35, true); m.zy = hv.getUint32(0x39, true);
        continue;
      }
      m.w = hv.getUint16(0x25, true); m.h = hv.getUint16(0x27, true);
      m.chips = [r.line(), r.line(), r.line(), r.line()];
      const n = m.w * m.h;
      m.tiles = new Uint16Array(n);
      for (let i = 0; i < n;) {                        // couche 1 : 10 bits tuile + 6 bits répétition
        const v = r.u16(), t = v & 0x3ff; let c = (v >> 10) + 1;
        while (c-- && i < n) m.tiles[i++] = t;
      }
      m.events = new Uint16Array(n);
      for (let i = 0; i < n;) {                        // couche 2 : n° d'événement, bit 15 = cases vides à sauter
        const v = r.u16();
        if (v & 0x8000) i += (v & 0x7fff) + 1; else m.events[i++] = v;
      }
    }
    return { title, version, music, sysTrans, goldUnit, itemMax, msgWait, sysFlags, characters, inventory, gold, start, maps };
  }

  // eveNNNNN.dat (chargeurs 0x430050 et 0x42FF3F) :
  //   en-tête de 0x88 octets (4 pages ; +116 nombre de commandes par page ; +132 taille de la zone des textes),
  //   4 trajets de page (u8 longueur + octets), les commandes des 4 pages (20 octets chacune),
  //   la table des textes (n° sur un octet + chaîne terminée par 0, close par 0x1A),
  //   puis les trajets utilisés par les commandes 33 et 35 (u8 longueur + octets) jusqu'à la fin du fichier.
  function parseEvent(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    if (u8.length < 0x88 || dv.getUint32(0, true) !== 0x88) return null;
    const pages = [];
    for (let p = 0; p < 4; p++) pages.push({
      trigger: u8[12 + p],                       // 0 touche d'action, 1 contact, 2 automatique
      cond: dv.getUint32(16 + 4 * p, true),      // bit 0 objet, bit 1 or, bit 2 interrupteur, bit 3 équipe
      visibility: u8[32 + p],                    // → +0x52 : 25 normal, 26 ?, 27 invisible et traversable
      layer: u8[36 + p],                         // → +0x3E : 0 sous le héros, 1 à son niveau, 2 au-dessus
      move: u8[40 + p],                          // → +0x22 : 0 immobile, 1 approche, 2 fuit, 3 au hasard
      anim: u8[44 + p],                          // → +0x4E : 18..24, manière d'animer
      speed: u8[48 + p],                         // → +0x42 : nombre de tops par sous-pas
      cls: u8[52 + p],                           // → +0x4A : classe de passage (masque 0x461D70)
      condItem: dv.getUint16(56 + 2 * p, true),
      condParty: u8[64 + p],
      condGold: dv.getUint32(68 + 4 * p, true),
      condSwitch: dv.getUint16(84 + 2 * p, true),
      graphic: dv.getUint16(92 + 2 * p, true),   // < 0x100 : perso (bits 0-5) + direction (bits 6-7) ; sinon tuile + 0x100
    });
    for (const pg of pages) pg.type = pg.trigger;   // ancien nom, utilisé par le visualiseur
    let p = 0x88;
    for (let i = 0; i < 4; i++) {                // trajet de chaque page (u8 longueur + octets)
      const n = u8[p] || 0;
      pages[i].route = u8.slice(p + 1, p + 1 + n);
      p += 1 + n;
    }
    // Commandes : i32 code, p1, p2, p3, puis un mot « étiquette » (+0x10) et un mot « niveau d'imbrication » (+0x12)
    for (let i = 0; i < 4; i++) {
      const n = dv.getUint32(116 + 4 * i, true), cmds = [];
      for (let k = 0; k < n && p + 20 <= u8.length; k++, p += 20)
        cmds.push({ op: dv.getInt32(p, true), p1: dv.getInt32(p + 4, true), p2: dv.getInt32(p + 8, true), p3: dv.getInt32(p + 12, true),
                    label: dv.getInt16(p + 16, true), level: dv.getInt16(p + 18, true) });
      pages[i].cmds = cmds;
    }
    // Textes (0x42FF3F) : un octet 0x1A à la place du n° termine la table, sauf s'il suit le texte n° 0x19
    // (c'est alors le texte n° 0x1A) et que la taille annoncée en +132 n'est pas encore atteinte.
    const strings = [], textSize = dv.getUint32(132, true);
    let read = 0, prev = -1;
    while (p < u8.length) {
      const k = u8[p++];
      if (k === 0x1a) { read++; if (prev !== 0x19 || read >= textSize) break; }
      let e = u8.indexOf(0, p); if (e < 0) e = u8.length;
      strings[k] = dec.decode(u8.subarray(p, e));
      read += e - p + 2; p = e + 1; prev = k;
    }
    const moveRoutes = [];
    while (p < u8.length) { const n = u8[p]; moveRoutes.push(u8.slice(p + 1, p + 1 + n)); p += 1 + n; }
    const texts = strings.filter(t => t !== undefined && t.length);     // aperçu pour le visualiseur
    return { pages, strings, texts, moveRoutes, end: p, size: u8.length };
  }

  async function loadImage(file) {
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    return c;
  }
  let keyRGB = [8, 33, 82];          // couleur transparente (bleu nuit), lue dans chara.bmp
  function keyTransparent(src, fromCorner) {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const ctx = c.getContext('2d'); ctx.drawImage(src, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height), a = d.data;
    if (fromCorner) keyRGB = [a[0], a[1], a[2]];
    const [r, g, b] = keyRGB;
    for (let i = 0; i < a.length; i += 4) if (a[i] === r && a[i + 1] === g && a[i + 2] === b) a[i + 3] = 0;
    ctx.putImageData(d, 0, 0); return c;
  }

  // Dossier du jeu : noms insensibles à la casse, chemins absolus ignorés
  function gameFolder(list) {
    const files = new Map();
    for (const f of list) files.set(f.name.toLowerCase(), f);
    return {
      files,
      get: n => files.get(n.toLowerCase().replace(/^.*[\\/]/, '')),
      rpg: () => [...files.values()].find(f => /\.rpg$/i.test(f.name)),
    };
  }

  // Ressources d'un exe Windows d'un type donné (2 = RT_BITMAP, 1 = RT_CURSOR) : Map n° → octets (Uint8Array).
  function exeResources(buf, type) {
    const v = new DataView(buf), out = new Map();
    try {
      if (v.getUint16(0, true) !== 0x5A4D) return out;
      const pe = v.getUint32(0x3C, true);
      if (v.getUint32(pe, true) !== 0x4550) return out;
      const nSec = v.getUint16(pe + 6, true), optSize = v.getUint16(pe + 20, true), opt = pe + 24;
      const dirs = opt + (v.getUint16(opt, true) === 0x20B ? 112 : 96);
      const resRva = v.getUint32(dirs + 2 * 8, true);
      if (!resRva) return out;
      const secs = [];
      for (let i = 0, p = opt + optSize; i < nSec; i++, p += 40)
        secs.push({ va: v.getUint32(p + 12, true), size: Math.max(v.getUint32(p + 8, true), v.getUint32(p + 16, true)), raw: v.getUint32(p + 20, true) });
      const off = rva => { const s = secs.find(s => rva >= s.va && rva < s.va + s.size); return s ? rva - s.va + s.raw : -1; };
      const base = off(resRva);
      const entries = d => { const n = v.getUint16(base + d + 12, true) + v.getUint16(base + d + 14, true), r = [];
        for (let i = 0; i < n; i++) { const e = base + d + 16 + 8 * i; r.push({ id: v.getUint32(e, true), to: v.getUint32(e + 4, true) }); } return r; };
      const types = entries(0).find(e => e.id === type);
      if (!types || !(types.to & 0x80000000)) return out;
      for (const e of entries(types.to & 0x7FFFFFFF)) {
        if (e.id & 0x80000000 || !(e.to & 0x80000000)) continue;         // ressources nommées : sans objet
        const lang = entries(e.to & 0x7FFFFFFF)[0]; if (!lang) continue;
        const de = base + (lang.to & 0x7FFFFFFF), o = off(v.getUint32(de, true)), size = v.getUint32(de + 4, true);
        if (o >= 0) out.set(e.id, new Uint8Array(buf, o, size));
      }
    } catch (e) { /* exe illisible : rien */ }
    return out;
  }

  // Images bitmap intégrées à un exe Windows (ressources RT_BITMAP) : renvoie une Map n° → Blob .bmp.
  // Les écrans de démarrage du jeu sont les bitmaps 1 et 2 de game.exe (0x434A5C) : on les lit dans l'exe du joueur.
  function exeBitmaps(buf) {
    const out = new Map();
    for (const [id, dib] of exeResources(buf, 2)) {
      const v = new DataView(dib.buffer, dib.byteOffset, dib.byteLength);
      const hs = v.getUint32(0, true), bpp = v.getUint16(14, true), comp = v.getUint32(16, true);
      const nPal = v.getUint32(32, true) || (bpp <= 8 ? 1 << bpp : 0);
      const h = new DataView(new ArrayBuffer(14));                          // en-tête de fichier BMP ajouté
      h.setUint16(0, 0x4D42, true); h.setUint32(2, 14 + dib.length, true); h.setUint32(10, 14 + hs + 4 * nPal + (comp === 3 ? 12 : 0), true);
      out.set(id, new Blob([h.buffer, dib], { type: 'image/bmp' }));
    }
    return out;
  }

  // Curseurs de souris d'un exe (RT_CURSOR : point chaud x, y en u16, puis l'image DIB) : Map n° → Blob .cur, le
  // format de fichier que les navigateurs acceptent en curseur CSS (en-tête de 6 octets, une entrée de 16 octets).
  function exeCursors(buf) {
    const out = new Map();
    for (const [id, d] of exeResources(buf, 1)) {
      const v = new DataView(d.buffer, d.byteOffset, d.byteLength), dib = d.subarray(4);
      const w = v.getInt32(8, true), h = v.getInt32(12, true) / 2;
      const head = new DataView(new ArrayBuffer(22));
      head.setUint16(2, 2, true); head.setUint16(4, 1, true);              // type 2 = curseur, une image
      head.setUint8(6, w & 255); head.setUint8(7, h & 255);
      head.setUint16(10, v.getUint16(0, true), true); head.setUint16(12, v.getUint16(2, true), true);   // point chaud
      head.setUint32(14, dib.length, true); head.setUint32(18, 22, true);
      out.set(id, new Blob([head.buffer, dib], { type: 'image/x-icon' }));
    }
    return out;
  }

  // Lecture d'un dossier glissé-déposé
  async function filesFromDrop(e) {
    const out = [];
    const walk = ent => new Promise(res => {
      if (ent.isFile) ent.file(f => { out.push(f); res(); }, res);
      else ent.createReader().readEntries(async es => { for (const x of es) await walk(x); res(); }, res);
    });
    for (const it of e.dataTransfer.items) { const ent = it.webkitGetAsEntry && it.webkitGetAsEntry(); if (ent) await walk(ent); }
    return out;
  }

  // ITEM.DAT et MAGIC.DAT (0x42E560) : 100 fiches de 28 octets, quatre u16 puis le nom (20 octets).
  // Objet : prix, type, valeur, personnages qui peuvent s'équiper (bit n = personnage n).
  // Magie : type, ?, coût en PM, puissance.
  function parseTable(buf) {
    const b = new Uint8Array(buf), v = new DataView(buf), out = [];
    for (let i = 0; i < 100 && (i + 1) * 28 <= b.length; i++) {
      const o = i * 28;
      out.push({ id: i, a: v.getUint16(o, true), b: v.getUint16(o + 2, true), c: v.getUint16(o + 4, true), d: v.getUint16(o + 6, true), name: cstr(b.subarray(o + 8, o + 28)) });
    }
    return out;
  }
  // CHARA.DAT (0x42E560) : 100 monstres de 0xB8 octets, même structure que les fiches des personnages, en jeu + 0xB8FA.
  // Champs recopiés dans le combattant par 0x422B13 : PV +6, PM +0xC, vitesse +0x12, défense +0x18, attaque +0x1A,
  // EXP +0x1E, or +0x22, +0x26 et +0x2A ⬜, nom +0x2C, efficacité des magies +0x41 (100 octets), actions +0xA5 (10 octets ⬜)
  function parseMonsters(buf) {
    const b = new Uint8Array(buf), v = new DataView(buf), out = [];
    for (let i = 0; i < 100 && (i + 1) * 0xb8 <= b.length; i++) {
      const o = i * 0xb8, h = k => v.getInt16(o + k, true);
      out.push({ id: i, name: cstr(b.subarray(o + 0x2c, o + 0x41)), hp: h(6), mp: h(0xc), speed: h(0x12), dfn: h(0x18), atk: h(0x1a),
        exp: v.getInt32(o + 0x1e, true), gold: v.getInt32(o + 0x22, true), w26: h(0x26), w2a: h(0x2a),
        res: b.slice(o + 0x41, o + 0xa5), acts: b.slice(o + 0xa5, o + 0xaf), raw: b.slice(o, o + 0xb8) });
    }
    return out;
  }
  // EPARTY.DAT (0x41ED42, en jeu + 0x32E6) : 250 groupes de 128 octets : u16 décor (bg n° + 1), u16 ⬜, u32 nombre de monstres,
  // puis 10 × (u32 n° du monstre, u32 x, u32 y) (0x422B13)
  function parseParties(buf) {
    const v = new DataView(buf), out = [];
    for (let i = 0; (i + 1) * 128 <= buf.byteLength; i++) {
      const o = i * 128, n = v.getUint32(o + 4, true), mons = [];
      for (let k = 0; k < Math.min(n, 10); k++) mons.push({ mon: v.getUint32(o + 8 + k * 12, true), x: v.getUint32(o + 12 + k * 12, true), y: v.getUint32(o + 16 + k * 12, true) });
      out.push({ id: i, bg: v.getUint16(o, true), w2: v.getUint16(o + 2, true), mons });
    }
    return out;
  }
  // MONSTPIC.DAT (0x41EDAA, 0x42298F) : 100 images à la suite : u16 largeur, u16 hauteur, pixels 8 bits (w × h, lignes de bas en haut
  // comme un BMP), palette 256 × 4 octets (BGRx). Couleur transparente : celle du pixel en haut à gauche (0x417641)
  function parseMonsterPics(buf) {
    const v = new DataView(buf), out = [];
    let p = 0;
    while (p + 4 <= buf.byteLength) {
      const w = v.getUint16(p, true), h = v.getUint16(p + 2, true);
      out.push({ w, h, pix: p + 4, pal: p + 4 + w * h });
      p += 4 + 0x400 + w * h;
    }
    return out;
  }
  // STRINGS.DAT (0x41C420) : 150 lignes lues avec fgets(256)
  function parseStrings(buf) {
    return dec.decode(new Uint8Array(buf)).split('\n').slice(0, 150).map(l => l.replace(/\r$/, ''));
  }

  return { dec, readerOf, cstr, parseRPG, parseEvent, loadImage, keyTransparent, gameFolder, exeBitmaps, exeCursors, filesFromDrop, parseTable, parseStrings, parseMonsters, parseParties, parseMonsterPics };
})();
